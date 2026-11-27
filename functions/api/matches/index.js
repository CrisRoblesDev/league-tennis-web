import { gRead, gWrite, requireAuth, jsonResponse } from "../../_helpers.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

function text(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function onRequestGet({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  const [matches, players] = await Promise.all([gRead(env, "matches"), gRead(env, "players")]);
  const myPlayerIds = players.filter(player => player.userId === userId).map(player => player.id);
  const visible = matches.filter(match =>
    match && (match.creatorUserId === userId ||
      Object.values(match.slots || {}).some(slot =>
        slot.includes(userId) || slot.some(playerId => myPlayerIds.includes(playerId))) ||
      ["open", "scheduled"].includes(match.status))
  );
  return jsonResponse(visible.sort((a, b) => String(a.date).localeCompare(String(b.date))));
}

export async function onRequestPost({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid data" }, 400);
  }
  if (!["singles", "doubles"].includes(body.format)) {
    return jsonResponse({ error: "Invalid format" }, 400);
  }
  if (!DATE.test(body.date || "")) {
    return jsonResponse({ error: "Invalid date" }, 400);
  }
  if (!TIME.test(body.startTime || "") || (body.endTime && !TIME.test(body.endTime))) {
    return jsonResponse({ error: "Invalid time" }, 400);
  }
  if (body.endTime && body.endTime <= body.startTime) {
    return jsonResponse({ error: "The end time must be after the start time" }, 400);
  }
  if (body.bestOf !== undefined && ![1, 3, 5].includes(body.bestOf)) {
    return jsonResponse({ error: "Invalid configuration" }, 400);
  }
  if (body.cardColor && !COLOR.test(body.cardColor)) {
    return jsonResponse({ error: "Invalid color" }, 400);
  }

  const [players, matches] = await Promise.all([gRead(env, "players"), gRead(env, "matches")]);
  const creator = players.find(player => player.userId === userId);
  if (!creator) return jsonResponse({ error: "You need a player profile" }, 403);
  const findPlayer = id => (typeof id === "string" && id ? players.find(player => player.id === id) : null);
  const requested = [body.teammatePlayerId, body.opponentPlayerId, body.opponent2PlayerId]
    .filter(id => typeof id === "string" && id);
  const resolved = requested.map(findPlayer);
  if (resolved.some(player => !player)) return jsonResponse({ error: "Invalid players" }, 400);
  const teammate = findPlayer(body.teammatePlayerId);
  const opponent = findPlayer(body.opponentPlayerId);
  const opponent2 = findPlayer(body.opponent2PlayerId);
  const ids = [creator.id, ...requested];
  if (new Set(ids).size !== ids.length) return jsonResponse({ error: "Jugadores repetidos" }, 400);
  if (body.format === "singles" && (teammate || opponent2)) {
    return jsonResponse({ error: "The singles format does not allow more players" }, 400);
  }

  const match = {
    id: `match-${crypto.randomUUID()}`,
    creatorUserId: userId,
    creatorPlayerId: creator.id,
    sport: text(body.sport, 40) || "tennis",
    format: body.format,
    date: body.date,
    startTime: body.startTime,
    endTime: TIME.test(body.endTime || "") ? body.endTime : "",
    court: text(body.court, 80),
    zone: text(body.zone, 80) || creator.zone || "",
    level: text(body.level, 10) || creator.level || "",
    notes: text(body.notes, 200),
    bestOf: body.bestOf || 3,
    cardColor: COLOR.test(body.cardColor || "") ? body.cardColor : "#d8f3dc",
    slots: {
      A: [creator.id, ...(teammate ? [teammate.id] : [])],
      B: [opponent, opponent2].filter(Boolean).map(player => player.id)
    },
    status: "open",
    pendingRequests: [opponent, opponent2].filter(Boolean).map(player => player.id),
    dateProposals: [],
    result: null,
    created: new Date().toISOString(),
    updated: new Date().toISOString()
  };
  matches.push(match);
  await gWrite(env, "matches", matches);
  return jsonResponse(match);
}
