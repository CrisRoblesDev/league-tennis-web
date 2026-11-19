import { gRead, gWrite, requireAuth, jsonResponse } from "../../_helpers.js";

async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export async function onRequestGet({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const follows = await gRead(env, "follows");
  return jsonResponse(follows.filter(item => item && item.followerUserId === userId));
}

export async function onRequestPost({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const body = await readBody(request);
  if (!body || typeof body.targetPlayerId !== "string") {
    return jsonResponse({ error: "Jugador inválido" }, 400);
  }
  const [players, follows] = await Promise.all([gRead(env, "players"), gRead(env, "follows")]);
  if (!players.some(player => player.id === body.targetPlayerId)) {
    return jsonResponse({ error: "Jugador no encontrado" }, 404);
  }
  const existing = follows.find(item =>
    item && item.followerUserId === userId && item.targetPlayerId === body.targetPlayerId
  );
  if (!existing) {
    follows.push({ followerUserId: userId, targetPlayerId: body.targetPlayerId, created: new Date().toISOString() });
    await gWrite(env, "follows", follows);
  }
  return jsonResponse({ following: true, targetPlayerId: body.targetPlayerId });
}

export async function onRequestDelete({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const body = await readBody(request);
  if (!body || typeof body.targetPlayerId !== "string") {
    return jsonResponse({ error: "Jugador inválido" }, 400);
  }
  const follows = await gRead(env, "follows");
  const remaining = follows.filter(item =>
    !(item && item.followerUserId === userId && item.targetPlayerId === body.targetPlayerId)
  );
  if (remaining.length !== follows.length) await gWrite(env, "follows", remaining);
  return jsonResponse({ following: false, targetPlayerId: body.targetPlayerId });
}
