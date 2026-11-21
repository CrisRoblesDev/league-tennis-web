import { gRead, gWrite, requireAdmin, validateMatchScore, jsonResponse, awardRankingPoint, syncTournamentMatch } from "../../_helpers.js";

export async function onRequestPatch({ request, env }) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!user) return jsonResponse({ error: "Not authorized" }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof body.resultId !== "string" || !["confirm", "dispute", "reject", "edit"].includes(body.action)) {
    return jsonResponse({ error: "Invalid moderation action" }, 400);
  }

  const [results, players, users] = await Promise.all([
    gRead(env, "challenges"),
    gRead(env, "players"),
    gRead(env, "users")
  ]);
  const result = results.find(item => item.id === body.resultId);
  if (!result) return jsonResponse({ error: "Result not found" }, 404);
  if (body.action === "edit") {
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
    const score = typeof body.score === "string" ? body.score.trim() : "";
    const parsedScore = validateMatchScore(score);
    if (!winner || !loser || winner.id === loser.id || !parsedScore || parsedScore.winnerIndex !== 0) {
      return jsonResponse({ error: "Verify the players and a valid best-of-3-sets score." }, 400);
    }
    if (players.length > playersBefore) {
      await gWrite(env, "players", players);
    }
    result.winnerId = winner.id;
    result.loserId = loser.id;
    result.category = body.category || result.category || "singles";
    result.tournamentId = body.tournamentId !== undefined ? body.tournamentId : result.tournamentId;
    result.matchId = body.matchId !== undefined ? body.matchId : result.matchId;
    result.score = score;
    if (body.playedAt !== undefined) {
      if (typeof body.playedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.playedAt) ||
          new Date(`${body.playedAt}T00:00:00Z`).toISOString().slice(0, 10) !== body.playedAt) {
        return jsonResponse({ error: "Invalid match date." }, 400);
      }
      result.playedAt = body.playedAt;
    }
    result.status = "confirmed";
    result.reportedBy = userId;
    result.respondedBy = userId;
    result.respondedAt = new Date().toISOString();
    result.moderatedBy = userId;
    result.moderatedAt = new Date().toISOString();
    await gWrite(env, "challenges", results);
    if (result.status === "confirmed") {
      await awardRankingPoint(env, result);
      await syncTournamentMatch(env, result);
    }
    return jsonResponse({ ok: true, status: result.status });
  }
  if (!["pending", "disputed"].includes(result.status)) {
    return jsonResponse({ error: "This result no longer requires moderation" }, 409);
  }

  result.status = body.action === "confirm" ? "confirmed" :
    body.action === "dispute" ? "disputed" : "rejected";
  result.moderatedBy = userId;
  result.moderatedAt = new Date().toISOString();
  await gWrite(env, "challenges", results);
  if (result.status === "confirmed") {
    await awardRankingPoint(env, result);
    await syncTournamentMatch(env, result);
  }
  return jsonResponse({ ok: true, status: result.status });
}

export async function onRequestDelete({ request, env }) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!user) return jsonResponse({ error: "Not authorized" }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body.resultId !== "string") {
    return jsonResponse({ error: "Invalid result" }, 400);
  }
  const results = await gRead(env, "challenges");
  const index = results.findIndex(item => item.id === body.resultId);
  if (index < 0) return jsonResponse({ error: "Result not found" }, 404);
  results.splice(index, 1);
  await gWrite(env, "challenges", results);
  return jsonResponse({ ok: true });
}
