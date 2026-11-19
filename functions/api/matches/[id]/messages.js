import { gRead, gWrite, requireAuth, jsonResponse } from "../../../_helpers.js";

const DAY = 24 * 60 * 60 * 1000;

function chatDeadline(match) {
  if (!["completed", "cancelled"].includes(match.status)) return Number.POSITIVE_INFINITY;
  const base = /^\d{4}-\d{2}-\d{2}$/.test(match.date || "")
    ? Date.parse(`${match.date}T00:00:00Z`)
    : Date.parse(match.created || "");
  return Number.isFinite(base) ? base + 5 * DAY : 0;
}

export async function onRequestGet({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const match = (await gRead(env, "matches")).find(item => item && item.id === params.id);
  if (!match) return jsonResponse({ error: "Partido no encontrado" }, 404);
  if (chatDeadline(match) <= Date.now()) {
    return jsonResponse({ error: "La conversación ha finalizado", expiresAt: chatDeadline(match) }, 410);
  }
  const messages = (await gRead(env, "matchMessages"))
    .filter(item => item && item.matchId === params.id)
    .sort((a, b) => String(a.created).localeCompare(String(b.created)));
  return jsonResponse({ expiresAt: chatDeadline(match), messages });
}

export async function onRequestPost({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Solicitud JSON inválida" }, 400);
  }
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 1000) : "";
  if (!text) return jsonResponse({ error: "Mensaje vacío" }, 400);
  const match = (await gRead(env, "matches")).find(item => item && item.id === params.id);
  if (!match) return jsonResponse({ error: "Partido no encontrado" }, 404);
  if (chatDeadline(match) <= Date.now()) {
    return jsonResponse({ error: "La conversación ha finalizado", expiresAt: chatDeadline(match) }, 410);
  }
  const players = await gRead(env, "players");
  const player = players.find(item => item.userId === userId);
  const message = {
    id: `message-${crypto.randomUUID()}`,
    matchId: params.id,
    userId,
    playerId: player?.id || null,
    name: player?.name || "",
    photo: player?.photo || null,
    text,
    created: new Date().toISOString()
  };
  const messages = await gRead(env, "matchMessages");
  messages.push(message);
  await gWrite(env, "matchMessages", messages);
  return jsonResponse(message);
}
