import { gRead, gWrite, requireAuth, jsonResponse } from "../../_helpers.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const OPEN_SLOTS = 2;

function isParticipant(match, playerId) {
  return Object.values(match.slots || {}).some(slot => slot.includes(playerId));
}

function participantCount(match) {
  return Object.values(match.slots || {}).reduce((total, slot) => total + (Array.isArray(slot) ? slot.length : 0), 0);
}

export async function onRequestGet({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const match = (await gRead(env, "matches")).find(item => item && item.id === params.id);
  if (!match) return jsonResponse({ error: "Partido no encontrado" }, 404);
  return jsonResponse(match);
}

export async function onRequestPatch({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Solicitud JSON inválida" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Datos inválidos" }, 400);
  }

  const matches = await gRead(env, "matches");
  const index = matches.findIndex(item => item && item.id === params.id);
  if (index < 0) return jsonResponse({ error: "Partido no encontrado" }, 404);
  const match = matches[index];
  const players = await gRead(env, "players");
  const player = players.find(item => item.userId === userId);
  if (!player) return jsonResponse({ error: "Necesitas un perfil de jugador" }, 403);
  const creator = match.creatorUserId === userId;

  if (body.action === "join") {
    if (match.status !== "open") return jsonResponse({ error: "Partido cerrado" }, 409);
    match.pendingRequests = match.pendingRequests || [];
    if (!match.pendingRequests.includes(player.id)) match.pendingRequests.push(player.id);
  } else if (body.action === "acceptJoin") {
    const target = match.pendingRequests?.includes(player.id)
      ? player.id
      : typeof body.playerId === "string" ? body.playerId : "";
    if (!creator && target !== player.id) return jsonResponse({ error: "No autorizado" }, 403);
    if (!target) return jsonResponse({ error: "Solicitud no encontrada" }, 404);
    match.pendingRequests = (match.pendingRequests || []).filter(id => id !== target);
    if (!isParticipant(match, target)) {
      const slot = match.slots.B.length <= match.slots.A.length ? "B" : "A";
      if (match.slots[slot].length >= OPEN_SLOTS) return jsonResponse({ error: "Partido lleno" }, 409);
      match.slots[slot].push(target);
    }
    match.status = "scheduled";
  } else if (body.action === "rejectJoin") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    match.pendingRequests = (match.pendingRequests || []).filter(id => id !== body.playerId);
  } else if (body.action === "proposeDate") {
    if (!isParticipant(match, player.id)) return jsonResponse({ error: "No autorizado" }, 403);
    if (!DATE.test(body.date || "") || !TIME.test(body.startTime || "")) {
      return jsonResponse({ error: "Fecha u horario inválidos" }, 400);
    }
    if (body.endTime && !TIME.test(body.endTime)) {
      return jsonResponse({ error: "Horario inválido" }, 400);
    }
    match.dateProposals = match.dateProposals || [];
    match.dateProposals.push({
      id: `date-${crypto.randomUUID()}`,
      proposedBy: player.id,
      date: body.date,
      startTime: body.startTime,
      endTime: body.endTime || "",
      status: "pending"
    });
  } else if (body.action === "acceptDate") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    const proposal = (match.dateProposals || []).find(item => item.id === body.proposalId);
    if (!proposal || proposal.status !== "pending") {
      return jsonResponse({ error: "Propuesta no encontrada" }, 404);
    }
    match.date = proposal.date;
    match.startTime = proposal.startTime;
    match.endTime = proposal.endTime;
    proposal.status = "accepted";
    match.status = "scheduled";
  } else if (body.action === "removePlayer") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    const target = typeof body.playerId === "string" ? body.playerId : "";
    const slot = ["A", "B"].find(key => (match.slots?.[key] || []).includes(target));
    if (!slot) return jsonResponse({ error: "Jugador no encontrado en el partido" }, 400);
    const creatorPlayer = players.find(item => item.userId === match.creatorUserId);
    if (creatorPlayer && creatorPlayer.id === target) {
      return jsonResponse({ error: "No puedes quitar al creador del partido" }, 400);
    }
    match.slots[slot] = match.slots[slot].filter(id => id !== target);
    match.pendingRequests = (match.pendingRequests || []).filter(id => id !== target);
    if (participantCount(match) < 2) match.status = "open";
  } else if (body.action === "leave") {
    if (!isParticipant(match, player.id)) return jsonResponse({ error: "No perteneces a este partido" }, 403);
    if (creator) return jsonResponse({ error: "Como creador, cancela el partido" }, 403);
    if (match.status === "completed" || match.status === "cancelled") {
      return jsonResponse({ error: "Este partido ya finalizó" }, 409);
    }
    match.slots = Object.fromEntries(Object.entries(match.slots || {}).map(([key, ids]) =>
      [key, (Array.isArray(ids) ? ids : []).filter(id => id !== player.id)]
    ));
    match.pendingRequests = (match.pendingRequests || []).filter(id => id !== player.id);
    if (participantCount(match) < 2) match.status = "open";
  } else if (body.action === "setColor") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    if (!COLOR.test(body.cardColor || "")) return jsonResponse({ error: "Color inválido" }, 400);
    match.cardColor = body.cardColor;
  } else if (body.action === "cancel") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    match.status = "cancelled";
  } else if (body.action === "reportResult") {
    if (!isParticipant(match, player.id)) return jsonResponse({ error: "No autorizado" }, 403);
    if (typeof body.score !== "string" || !/^\d{1,2}-\d{1,2}(,\s*\d{1,2}-\d{1,2})*$/.test(body.score.trim())) {
      return jsonResponse({ error: "Resultado inválido" }, 400);
    }
    match.result = { score: body.score.trim(), reportedBy: player.id };
    match.status = "completed";
  } else {
    return jsonResponse({ error: "Acción no válida" }, 400);
  }

  match.updated = new Date().toISOString();
  await gWrite(env, "matches", matches);
  return jsonResponse(match);
}
