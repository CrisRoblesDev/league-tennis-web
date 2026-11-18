import { gRead, gWrite, requireAdmin, jsonResponse } from "../../../_helpers.js";

async function authorize(request, env) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return { response: jsonResponse({ error: "No autenticado" }, 401) };
  if (!user) return { response: jsonResponse({ error: "No autorizado" }, 403) };
  return { userId };
}

const ACCOUNT_FIELDS = ["photo", "phone", "nationality", "country"];

function remapUserId(tournament, sourceUserId, targetUserId) {
  let touched = false;
  if (Array.isArray(tournament.participants) && tournament.participants.includes(sourceUserId)) {
    tournament.participants = [...new Set(tournament.participants.map(id => id === sourceUserId ? targetUserId : id))];
    touched = true;
  }
  if (Array.isArray(tournament.requests) && tournament.requests.includes(sourceUserId)) {
    tournament.requests = [...new Set(tournament.requests.map(id => id === sourceUserId ? targetUserId : id))];
    touched = true;
  }
  if (tournament.groupAssignments && sourceUserId in tournament.groupAssignments) {
    tournament.groupAssignments[targetUserId] = tournament.groupAssignments[sourceUserId];
    delete tournament.groupAssignments[sourceUserId];
    touched = true;
  }
  return touched;
}

export async function onRequestPost({ request, env }) {
  const auth = await authorize(request, env);
  if (auth.response) return auth.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Solicitud JSON inválida" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof body.sourcePlayerId !== "string" || typeof body.targetPlayerId !== "string") {
    return jsonResponse({ error: "Elige un jugador de origen y uno de destino." }, 400);
  }
  if (body.sourcePlayerId === body.targetPlayerId) {
    return jsonResponse({ error: "El origen y el destino deben ser jugadores distintos." }, 400);
  }

  const [players, users, results, challenges, orders] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "users"),
    gRead(env, "challenges"),
    gRead(env, "leagueChallenges"),
    gRead(env, "orders")
  ]);
  const source = players.find(player => player.id === body.sourcePlayerId);
  const target = players.find(player => player.id === body.targetPlayerId);
  if (!source || !target) return jsonResponse({ error: "Jugador no encontrado" }, 404);
  const sourceUser = users.find(user => user.id === source.userId);
  const targetUser = users.find(user => user.id === target.userId);
  if (!sourceUser || !targetUser) return jsonResponse({ error: "Cuenta de usuario no encontrada" }, 404);
  if (sourceUser.role === "admin") {
    return jsonResponse({ error: "No se puede traspasar los datos de una cuenta administradora." }, 409);
  }
  const headToHead = results.some(result =>
    [result.winnerId, result.loserId].includes(source.id) &&
    [result.winnerId, result.loserId].includes(target.id)
  );
  if (headToHead) {
    return jsonResponse({
      error: "Origen y destino ya se enfrentaron: al unirlos quedaría un partido contra sí mismo. Corrige ese resultado antes de traspasar."
    }, 409);
  }

  const sourcePlayerId = source.id;
  const targetPlayerId = target.id;
  const sourceUserId = source.userId;
  const targetUserId = target.userId;
  const moved = {
    points: Number(source.points) || 0,
    matches: Number(source.matches) || 0,
    manualPoints: Number(source.manualPoints) || 0,
    results: 0,
    challenges: 0,
    orders: 0,
    tournaments: 0
  };

  target.points = (Number(target.points) || 0) + moved.points;
  target.matches = (Number(target.matches) || 0) + moved.matches;
  target.manualPoints = (Number(target.manualPoints) || 0) + moved.manualPoints;

  const touchedResults = new Set();
  for (const result of results) {
    if (result.winnerId === sourcePlayerId) { result.winnerId = targetPlayerId; touchedResults.add(result.id); }
    if (result.loserId === sourcePlayerId) { result.loserId = targetPlayerId; touchedResults.add(result.id); }
  }
  moved.results = touchedResults.size;

  for (const challenge of challenges) {
    let touched = false;
    if (challenge.playerId === sourcePlayerId) { challenge.playerId = targetPlayerId; touched = true; }
    if (challenge.acceptedPlayerId === sourcePlayerId) { challenge.acceptedPlayerId = targetPlayerId; touched = true; }
    if (challenge.creatorUserId === sourceUserId) { challenge.creatorUserId = targetUserId; touched = true; }
    if (challenge.acceptedBy === sourceUserId) { challenge.acceptedBy = targetUserId; touched = true; }
    if (touched) moved.challenges += 1;
  }

  for (const order of orders) {
    if (order.userId === sourceUserId) {
      order.userId = targetUserId;
      if ("userName" in order) order.userName = targetUser.name;
      moved.orders += 1;
    }
  }

  for (const fileKey of ["tournamentsReference", "tournaments"]) {
    const list = await gRead(env, fileKey);
    if (!Array.isArray(list) || !list.length) continue;
    let touched = false;
    for (const tournament of list) {
      if (remapUserId(tournament, sourceUserId, targetUserId)) touched = true;
      for (const match of tournament.matches || []) {
        if (match.a === sourceUserId) { match.a = targetUserId; touched = true; }
        if (match.b === sourceUserId) { match.b = targetUserId; touched = true; }
        if (match.playerAId === sourceUserId) { match.playerAId = targetUserId; touched = true; }
        if (match.playerBId === sourceUserId) { match.playerBId = targetUserId; touched = true; }
      }
    }
    if (touched) {
      await gWrite(env, fileKey, list);
      moved.tournaments += 1;
    }
  }

  for (const field of ACCOUNT_FIELDS) {
    if (!targetUser[field] && sourceUser[field]) targetUser[field] = sourceUser[field];
  }
  if (sourceUser.membershipActive && !targetUser.membershipActive) targetUser.membershipActive = true;
  if (sourceUser.role === "member" && targetUser.role === "user") targetUser.role = "member";
  if (!targetUser.level && sourceUser.level) targetUser.level = sourceUser.level;
  if (!targetUser.zone && sourceUser.zone) targetUser.zone = sourceUser.zone;

  players.splice(players.indexOf(source), 1);
  users.splice(users.indexOf(sourceUser), 1);

  await gWrite(env, "players", players);
  await gWrite(env, "users", users);
  if (moved.results) await gWrite(env, "challenges", results);
  if (moved.challenges) await gWrite(env, "leagueChallenges", challenges);
  if (moved.orders) await gWrite(env, "orders", orders);

  return jsonResponse({ ok: true, moved, deletedUserId: sourceUserId, targetPlayerId });
}
