import { gRead, gWrite, rankPlayers, requireAuth, jsonResponse } from "../../_helpers.js";

function isMonthlyTournament(item) {
  return Boolean(item && String(item.id || "").startsWith("monthly-"));
}

export async function onRequestGet(context) {
  const { env } = context;
  const [players, results, tournaments] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "challenges"),
    gRead(env, "tournaments")
  ]);
  const rankedPlayers = rankPlayers(players, results);
  const month = new Date().toISOString().slice(0, 7);
  const playerById = new Map(players.map(player => [player.id, player]));
  const publicTournaments = tournaments
    .filter(item => !isMonthlyTournament(item))
    .map(item => ({
      ...item,
      entries: (item.entries || []).map(entry => ({
        playerId: entry.playerId,
        userId: entry.userId || null,
        name: playerById.get(entry.playerId)?.name || "Jugador",
        level: playerById.get(entry.playerId)?.level || ""
      })),
      matches: (item.matches || []).map(match => ({
        ...match,
        playerAName: playerById.get(match.playerAId)?.name || "Por definir",
        playerBName: playerById.get(match.playerBId)?.name || "Por definir",
        winnerName: playerById.get(match.winnerId)?.name || null
      }))
    }))
    .sort((left, right) => right.month.localeCompare(left.month));
  return jsonResponse({
    players: rankedPlayers.slice(0, 16),
    total: rankedPlayers.length,
    tournament: publicTournaments.find(item => ["registration", "scheduled", "in_progress"].includes(item.status)) || null,
    tournaments: publicTournaments
  });
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to withdraw from the tournament" }, 401);

  const [players, tournaments] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "tournaments")
  ]);
  const player = players.find(item => item.userId === userId);
  if (!player) return jsonResponse({ error: "You do not have a player profile" }, 400);

  const requestedId = new URL(request.url).searchParams.get("tournamentId");
  const month = new Date().toISOString().slice(0, 7);
  const tournament = requestedId
    ? tournaments.find(item => item.id === requestedId)
    : tournaments.find(item => item.month === month);
  if (!tournament) return jsonResponse({ error: "There is no open tournament this month" }, 404);
  if (tournament.status !== "registration") {
    return jsonResponse({ error: "Registration for this tournament is already closed" }, 409);
  }
  const entries = tournament.entries || [];
  if (!entries.some(entry => entry.userId === userId || entry.playerId === player.id)) {
    return jsonResponse({ error: "You are not registered for this tournament" }, 404);
  }
  if ((tournament.matches || []).some(match =>
    [match.playerAId, match.playerBId].includes(player.id)
  )) {
    return jsonResponse({ error: "Ya tienes partidos en el cuadro; pide al administrador que te retire." }, 409);
  }

  tournament.entries = entries.filter(entry => entry.userId !== userId && entry.playerId !== player.id);
  await gWrite(env, "tournaments", tournaments);
  return jsonResponse({ ok: true, message: "You withdrew from the tournament" });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  const [players, users, tournaments] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "users"),
    gRead(env, "tournaments")
  ]);
  const user = users.find(u => u.id === userId);
  if (!user) return jsonResponse({ error: "User not found" }, 404);

  let player = players.find(item => item.userId === userId);
  if (!player) {
    player = {
      id: `player-${crypto.randomUUID()}`,
      userId,
      name: user.name,
      level: user.level || "3.0",
      zone: user.zone || "Aventura / Sunny Isles",
      matches: 0,
      points: 0,
      created: new Date().toISOString()
    };
    players.push(player);
    await gWrite(env, "players", players);
  }

  let body = {};
  try { body = await request.json(); } catch { /* backward-compatible empty body */ }
  const requestedId = typeof body.tournamentId === "string" ? body.tournamentId : "";
  const month = new Date().toISOString().slice(0, 7);
  let tournament = requestedId
    ? tournaments.find(item => item.id === requestedId)
    : tournaments.find(item => item.month === month && !isMonthlyTournament(item));
  if (!tournament) {
    return jsonResponse({ error: "There is no tournament available for this month" }, 404);
  }
  if (tournament.status !== "registration") {
    return jsonResponse({ error: "Registration for this tournament is already closed" }, 409);
  }
  if ((tournament.entries || []).some(entry => entry.userId === userId || entry.playerId === player.id)) {
    return jsonResponse({ ok: true, message: `You are already registered for ${tournament.title || month}` });
  }
  if (Number.isInteger(tournament.maxParticipants) && tournament.maxParticipants > 0 &&
      (tournament.entries || []).length >= tournament.maxParticipants) {
    return jsonResponse({ error: "The tournament has already filled all its spots." }, 409);
  }
  if (Array.isArray(tournament.levels) && tournament.levels.length && !tournament.levels.includes(player.level)) {
    return jsonResponse({ error: `This tournament has no open category for level ${player.level}` }, 409);
  }
  tournament.entries.push({ userId, playerId: player.id, created: new Date().toISOString() });
  await gWrite(env, "tournaments", tournaments);
  return jsonResponse({ ok: true, message: `Registration confirmed for ${tournament.title || month}`, remainingSlots: Number.isInteger(tournament.maxParticipants) ? Math.max(0, tournament.maxParticipants - tournament.entries.length) : null });
}
