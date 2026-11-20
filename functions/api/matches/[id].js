import { gRead, gWrite, requireAuth, jsonResponse, validateMatchScore, awardRankingPoint } from "../../_helpers.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

function isParticipant(match, playerId) {
  return Object.values(match.slots || {}).some(slot => slot.includes(playerId));
}

function teamCapacity(match) {
  return match.format === "doubles" ? 2 : 1;
}

function isMatchFull(match) {
  const capacity = teamCapacity(match);
  return (match.slots?.A || []).length >= capacity && (match.slots?.B || []).length >= capacity;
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
  const locked = match.status === "completed" || match.status === "cancelled";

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
      const capacity = teamCapacity(match);
      const aOpen = match.slots.A.length < capacity;
      const bOpen = match.slots.B.length < capacity;
      const slot = aOpen && (!bOpen || match.slots.A.length <= match.slots.B.length) ? "A" : "B";
      if (match.slots[slot].length >= capacity) return jsonResponse({ error: "Partido lleno" }, 409);
      match.slots[slot].push(target);
    }
    if (isMatchFull(match)) match.status = "scheduled";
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
    if (!isMatchFull(match) && match.status === "scheduled") match.status = "open";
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
    if (!isMatchFull(match) && match.status === "scheduled") match.status = "open";
  } else if (body.action === "movePlayer") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    if (locked) return jsonResponse({ error: "Este partido ya finalizó" }, 409);
    const target = typeof body.playerId === "string" ? body.playerId : "";
    const from = ["A", "B"].find(key => (match.slots?.[key] || []).includes(target));
    const to = body.slot === "A" || body.slot === "B" ? body.slot : "";
    if (!from || !to) return jsonResponse({ error: "Jugador o equipo no válido" }, 400);
    const source = match.slots[from] || [];
    const destination = match.slots[to] || [];
    if (from !== to && destination.length >= teamCapacity(match)) {
      return jsonResponse({ error: "El equipo ya tiene dos jugadores" }, 409);
    }
    const index = Number.isInteger(body.index)
      ? Math.max(0, Math.min(destination.length, body.index))
      : destination.length;
    if (from === to) {
      const reordered = source.filter(id => id !== target);
      reordered.splice(index, 0, target);
      match.slots[to] = reordered;
    } else {
      match.slots[from] = source.filter(id => id !== target);
      const moved = [...destination];
      moved.splice(index, 0, target);
      match.slots[to] = moved;
    }
  } else if (body.action === "setColor") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    if (!COLOR.test(body.cardColor || "")) return jsonResponse({ error: "Color inválido" }, 400);
    match.cardColor = body.cardColor;
  } else if (body.action === "cancel") {
    if (!creator) return jsonResponse({ error: "No autorizado" }, 403);
    match.status = "cancelled";
  } else if (body.action === "reportResult") {
    if (!isParticipant(match, player.id)) return jsonResponse({ error: "No autorizado" }, 403);
    if (locked || match.result?.resultId) {
      return jsonResponse({ error: "Este partido ya tiene un resultado registrado" }, 409);
    }
    const parsedScore = validateMatchScore(body.score);
    if (!parsedScore) {
      return jsonResponse({ error: "Ingresa un marcador válido al mejor de 5 sets (por ejemplo 6-4, 4-6, 10-7)." }, 400);
    }
    const winnerSlot = parsedScore.winnerIndex === 0 ? "A" : "B";
    const loserSlot = parsedScore.winnerIndex === 0 ? "B" : "A";
    const winnerIds = [...new Set(match.slots?.[winnerSlot] || [])];
    const loserIds = [...new Set(match.slots?.[loserSlot] || [])];
    if (!winnerIds.length || !loserIds.length) {
      return jsonResponse({ error: "Ambos equipos deben tener jugadores para registrar el resultado" }, 400);
    }
    const score = body.score.trim();
    const now = new Date().toISOString();
    const userIdsFor = ids => ids.map(id => players.find(item => item.id === id)?.userId).filter(Boolean);
    const result = {
      id: `result-${crypto.randomUUID()}`,
      winnerId: winnerIds[0],
      loserId: loserIds[0],
      winnerIds,
      loserIds,
      winnerUserIds: userIdsFor(winnerIds),
      loserUserIds: userIdsFor(loserIds),
      category: match.format === "doubles" ? "dobles" : "singles",
      tournamentId: null,
      matchId: null,
      challengeId: match.id,
      source: "desafio",
      type: "Partido desafío",
      score,
      playedAt: match.date || now,
      reportedBy: player.id,
      status: "confirmed",
      created: now
    };
    const results = await gRead(env, "challenges");
    results.push(result);
    await awardRankingPoint(env, result);
    await gWrite(env, "challenges", results);
    match.result = {
      resultId: result.id,
      score,
      type: result.type,
      source: result.source,
      status: result.status,
      winnerId: result.winnerId,
      loserId: result.loserId,
      winnerIds,
      loserIds,
      reportedBy: player.id
    };
    match.status = "completed";
  } else {
    return jsonResponse({ error: "Acción no válida" }, 400);
  }

  match.updated = new Date().toISOString();
  await gWrite(env, "matches", matches);
  return jsonResponse(match);
}

export async function onRequestDelete({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const matches = await gRead(env, "matches");
  const index = matches.findIndex(item => item && item.id === params.id);
  if (index < 0) return jsonResponse({ error: "Partido no encontrado" }, 404);
  if (matches[index].creatorUserId !== userId) return jsonResponse({ error: "No autorizado" }, 403);

  matches.splice(index, 1);
  await gWrite(env, "matches", matches);
  const messages = await gRead(env, "matchMessages");
  const remaining = messages.filter(message => message && message.matchId !== params.id);
  if (remaining.length !== messages.length) await gWrite(env, "matchMessages", remaining);
  return jsonResponse({ ok: true, id: params.id });
}
