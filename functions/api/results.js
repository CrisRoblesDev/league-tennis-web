import { gRead, gWrite, requireAuth, validateMatchScore, jsonResponse, MATCH_CATEGORIES, awardRankingPoint, syncTournamentMatch } from "../_helpers.js";

export async function onRequestGet(context) {
  const { env } = context;
  const [results, players] = await Promise.all([
    gRead(env, "challenges"),
    gRead(env, "players")
  ]);
  const byId = new Map(players.map(player => [player.id, player]));
  const idsFor = (result, side) => {
    const key = side === "winner" ? "winnerIds" : "loserIds";
    return Array.isArray(result[key]) && result[key].length
      ? result[key]
      : [result[`${side}Id`]].filter(Boolean);
  };
  const sidesFor = (result, side) => {
    const entries = idsFor(result, side).map(id => byId.get(id)).filter(Boolean);
    return {
      [`${side}Ids`]: entries.map(player => player.id),
      [`${side}Names`]: entries.map(player => player.name),
      [`${side}UserIds`]: entries.map(player => player.userId).filter(Boolean)
    };
  };
  return jsonResponse(results
    .map(result => ({
      ...result,
      winnerName: byId.get(result.winnerId)?.name || "Jugador",
      loserName: byId.get(result.loserId)?.name || "Jugador",
      winnerUserId: byId.get(result.winnerId)?.userId,
      loserUserId: byId.get(result.loserId)?.userId,
      ...sidesFor(result, "winner"),
      ...sidesFor(result, "loser")
    }))
    .sort((left, right) => new Date(right.created) - new Date(left.created)));
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to record a result" }, 401);

  // Administrators can record results for any match;
  // regular users can only record their own.
  const users = await gRead(env, "users");
  const isAdmin = users.some(u => u.id === userId && u.role === "admin");

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid result" }, 400);
  }
  const score = typeof body.score === "string" ? body.score.trim() : "";
  const scoreResult = validateMatchScore(score);
  if (typeof body.winnerId !== "string" || typeof body.loserId !== "string" ||
      body.winnerId === body.loserId || !scoreResult) {
    return jsonResponse({ error: "Enter a valid best-of-3-sets score (for example, 6-4, 4-6, 10-7)." }, 400);
  }
  if (typeof body.tournamentId !== "string" || !body.tournamentId.trim() ||
      typeof body.matchId !== "string" || !body.matchId.trim()) {
    return jsonResponse({ error: "Select a MAIN DRAW card to record the result." }, 400);
  }

  const [players, results, tournaments] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "challenges"),
    gRead(env, "tournamentsReference")
  ]);
  // Resolve (or auto-create) the player profile for each participant.
  // Reference tournaments use userId (a/b) values that may not have a player
  // profile; in that case, create a minimal one from the user account.
  const playersBefore = players.length;
  function findOrCreatePlayer(id) {
    let player = players.find(p => p.id === id) || players.find(p => p.userId === id);
    if (player) return player;
    const user = users.find(u => u.id === id);
    if (!user) return null;
    player = {
      id: `player-${crypto.randomUUID()}`,
      userId: user.id,
      name: user.name || user.email || "Jugador",
      level: user.level || "3.0",
      zone: user.zone || "",
      matches: 0,
      points: 0,
      manualPoints: 0,
      category: "singles",
      gender: "hombres",
      created: new Date().toISOString()
    };
    players.push(player);
    return player;
  }
  const winner = findOrCreatePlayer(body.winnerId);
  const loser = findOrCreatePlayer(body.loserId);
  if (!winner || !loser) return jsonResponse({ error: "Player not found" }, 404);

  // The result must come from a real MAIN DRAW card: the tournament and
  // match must exist, and their players must be exactly those on the card.
  const tournament = (Array.isArray(tournaments) ? tournaments : [])
    .find(item => item.id === body.tournamentId);
  const match = tournament && Array.isArray(tournament.matches)
    ? tournament.matches.find(item => item.id === body.matchId)
    : null;
  if (!match || !match.a || !match.b || match.a === match.b ||
      ![match.a, match.b].includes(winner.userId) ||
      ![match.a, match.b].includes(loser.userId) ||
      winner.userId === loser.userId) {
    return jsonResponse({ error: "The players do not match the selected MAIN DRAW card." }, 400);
  }
  if (!match.groupId && (match.slot === null || match.slot === undefined)) {
    return jsonResponse({ error: "Select a MAIN DRAW card to record the result." }, 400);
  }

  if (scoreResult.winnerIndex !== 0) {
    return jsonResponse({ error: "El ganador seleccionado debe coincidir con el marcador ingresado." }, 400);
  }
  if (!isAdmin && ![winner.userId, loser.userId].includes(userId)) {
    return jsonResponse({ error: "Only participants can record this result" }, 403);
  }
  if (results.some(result =>
    result.status === "pending" &&
    result.tournamentId === body.tournamentId &&
    result.matchId === body.matchId
  )) {
    return jsonResponse({ error: "A pending result already exists for this MAIN DRAW card." }, 409);
  }

  // Persist newly created profiles only when the result is accepted.
  if (players.length > playersBefore) {
    await gWrite(env, "players", players);
  }

  const result = {
    id: `result-${crypto.randomUUID()}`,
    winnerId: winner.id,
    loserId: loser.id,
    category: MATCH_CATEGORIES.includes(body.category) ? body.category : (winner.category || "singles"),
    tournamentId: typeof body.tournamentId === "string" ? body.tournamentId : null,
    matchId: typeof body.matchId === "string" ? body.matchId : null,
    score,
    playedAt: typeof body.playedAt === "string" ? body.playedAt : new Date().toISOString(),
    reportedBy: userId,
    status: "pending",
    created: new Date().toISOString()
  };
  results.push(result);
  await gWrite(env, "challenges", results);
  return jsonResponse({ ok: true, result }, 201);
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to respond to the result" }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid result response" }, 400);
  }
  if (typeof body.resultId !== "string" || !["confirm", "dispute"].includes(body.action)) {
    return jsonResponse({ error: "Invalid result response" }, 400);
  }

  const [results, players] = await Promise.all([
    gRead(env, "challenges"),
    gRead(env, "players")
  ]);
  const result = results.find(item => item.id === body.resultId);
  if (!result) return jsonResponse({ error: "Result not found" }, 404);
  if (result.status !== "pending") return jsonResponse({ error: "This result has already been processed" }, 409);

  const winner = players.find(player => player.id === result.winnerId);
  const loser = players.find(player => player.id === result.loserId);
  if (!winner || !loser) return jsonResponse({ error: "Could not find both players" }, 409);
  const respondingPlayer = [winner, loser].find(player => player.userId === userId);
  if (!respondingPlayer || result.reportedBy === userId) {
    return jsonResponse({ error: "Only the opponent who did not report the result can respond" }, 403);
  }

  result.status = body.action === "confirm" ? "confirmed" : "disputed";
  result.respondedBy = userId;
  result.respondedAt = new Date().toISOString();
  await gWrite(env, "challenges", results);
  if (result.status === "confirmed") {
    await awardRankingPoint(env, result);
    await syncTournamentMatch(env, result);
  }
  return jsonResponse({ ok: true, status: result.status });
}

export async function onRequestDelete({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body.resultId !== "string") {
    return jsonResponse({ error: "Invalid result" }, 400);
  }

  const [results] = await Promise.all([
    gRead(env, "challenges"),
    gRead(env, "players")
  ]);
  const result = results.find(item => item.id === body.resultId);
  if (!result) return jsonResponse({ error: "Result not found" }, 404);
  if (result.reportedBy !== userId || result.status !== "pending") {
    return jsonResponse({ error: "Solo puedes eliminar tus propios resultados pendientes" }, 403);
  }

  const index = results.findIndex(item => item.id === body.resultId);
  results.splice(index, 1);
  await gWrite(env, "challenges", results);
  return jsonResponse({ ok: true });
}
