import { gRead, gWrite, requireAuth, jsonResponse, ensureChallengeChat } from "../../_helpers.js";

export async function onRequestGet(context) {
  const { env } = context;
  const [challenges, players] = await Promise.all([
    gRead(env, "leagueChallenges"),
    gRead(env, "players")
  ]);
  const playerById = new Map(players.map(player => [player.id, player]));
  return jsonResponse(challenges
    .filter(challenge => challenge.status === "open" || challenge.status === "accepted")
    .map(challenge => ({
      ...challenge,
      creatorName: playerById.get(challenge.playerId)?.name || "Jugador",
      level: playerById.get(challenge.playerId)?.level || "",
      zone: playerById.get(challenge.playerId)?.zone || ""
    }))
    .sort((left, right) => new Date(right.created) - new Date(left.created)));
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to post a challenge" }, 401);
  const users = await gRead(env, "users");
  const user = users.find(item => item.id === userId);
  if (!user || !["member", "admin"].includes(user.role)) {
    return jsonResponse({ error: "Only members can post challenges" }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid challenge" }, 400);
  }
  const availability = typeof body.availability === "string" ? body.availability.trim() : "";
  if (!availability || availability.length > 200) {
    return jsonResponse({ error: "Enter your availability (maximum 200 characters)" }, 400);
  }

  const [players, challenges] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "leagueChallenges")
  ]);
  const player = players.find(item => item.userId === userId);
  if (!player) return jsonResponse({ error: "Create your player profile before posting a challenge" }, 400);
  if (challenges.some(item => item.playerId === player.id && item.status === "open")) {
    return jsonResponse({ error: "You already have an open challenge" }, 409);
  }

  const challenge = {
    id: `challenge-${crypto.randomUUID()}`,
    playerId: player.id,
    creatorUserId: userId,
    availability,
    status: "open",
    created: new Date().toISOString()
  };
  challenges.push(challenge);
  await gWrite(env, "leagueChallenges", challenges);
  return jsonResponse({ ok: true, challenge }, 201);
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to delete your challenge" }, 401);

  const url = new URL(request.url);
  const challengeId = url.searchParams.get("challengeId");
  if (!challengeId) return jsonResponse({ error: "Invalid challenge" }, 400);

  const challenges = await gRead(env, "leagueChallenges");
  const index = challenges.findIndex(item => item.id === challengeId);
  if (index < 0) return jsonResponse({ error: "Challenge not found" }, 404);
  const challenge = challenges[index];
  if (challenge.creatorUserId !== userId) {
    return jsonResponse({ error: "You can only delete your own challenges" }, 403);
  }
  if (challenge.status !== "open") {
    return jsonResponse({ error: "The challenge has already been accepted; ask the administrator to close it." }, 409);
  }
  challenges.splice(index, 1);
  await gWrite(env, "leagueChallenges", challenges);
  return jsonResponse({ ok: true, message: "Challenge deleted" });
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to accept a challenge" }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid challenge" }, 400);
  }
  if (typeof body.challengeId !== "string") {
    return jsonResponse({ error: "Invalid challenge" }, 400);
  }

  const challenges = await gRead(env, "leagueChallenges");
  const challenge = challenges.find(item => item.id === body.challengeId);
  if (!challenge) return jsonResponse({ error: "Challenge not found" }, 404);
  if (challenge.status !== "open") return jsonResponse({ error: "The challenge is no longer available" }, 409);
  if (challenge.creatorUserId === userId) return jsonResponse({ error: "You cannot accept your own challenge" }, 403);

  const players = await gRead(env, "players");
  const acceptingPlayer = players.find(item => item.userId === userId);
  if (!acceptingPlayer) return jsonResponse({ error: "Create your player profile before accepting a challenge" }, 400);
  challenge.status = "accepted";
  challenge.acceptedBy = userId;
  challenge.acceptedPlayerId = acceptingPlayer.id;
  challenge.acceptedAt = new Date().toISOString();
  await gWrite(env, "leagueChallenges", challenges);
  // Al aceptar el desafío se abre su chat en el Club.
  let chat = null;
  try {
    chat = await ensureChallengeChat(env, challenge);
  } catch (error) {
    console.error("Could not create the challenge chat:", error.message);
  }
  return jsonResponse({ ok: true, status: challenge.status, chatId: chat?.id || null });
}
