import { gRead, gWrite, requireAuth, jsonResponse, buildRanking, MATCH_CATEGORIES, MODALITIES } from "../../_helpers.js";

const COLOR = /^#[0-9a-fA-F]{6}$/;
const TEXTURES = ["none", "gradient", "lines", "dots", "mesh"];

export async function onRequestGet({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  const [players, follows, results, tournaments] = await Promise.all([
    gRead(env, "players"),
    gRead(env, "follows"),
    gRead(env, "challenges"),
    gRead(env, "tournaments")
  ]);
  const player = players.find(item => item && item.id === params.id);
  if (!player) return jsonResponse({ error: "Player not found" }, 404);
  const ranked = buildRanking(players, results, tournaments);
  const modality = item => (item?.gender === "mujeres" ? "mujeres" : "hombres");
  // El ranking público se muestra por modalidad (pestaña Hombres / Mujeres),
  // así que la posición del perfil debe calcularse dentro de ese mismo grupo.
  const sameModality = ranked.filter(item => modality(item) === modality(player));
  const position = sameModality.findIndex(item => item.id === player.id);
  const generalPosition = ranked.findIndex(item => item.id === player.id);
  const entry = (position >= 0 ? sameModality[position] : ranked[generalPosition]) || player;
  return jsonResponse({
    ...player,
    points: entry.points,
    matches: entry.matches,
    ranking: position >= 0 ? position + 1 : null,
    rankingGeneral: generalPosition >= 0 ? generalPosition + 1 : null,
    following: follows.some(item => item && item.followerUserId === userId && item.targetPlayerId === player.id),
    followers: follows.filter(item => item && item.targetPlayerId === player.id).length,
    followingCount: follows.filter(item => item && item.followerUserId === player.userId).length
  });
}

export async function onRequestPatch({ request, env, params }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);

  const playerId = params.id;
  if (!playerId) return jsonResponse({ error: "Player ID required" }, 400);

  let b;
  try {
    b = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) {
    return jsonResponse({ error: "Invalid data" }, 400);
  }
  const colorFields = ["cardColor", "avatarBorder", "nameColor"];
  if (colorFields.some(field => b[field] !== undefined &&
      !(typeof b[field] === "string" && COLOR.test(b[field])))) {
    return jsonResponse({ error: "Invalid color" }, 400);
  }
  if (b.cardTexture !== undefined && !TEXTURES.includes(b.cardTexture)) {
    return jsonResponse({ error: "Invalid texture" }, 400);
  }
  if (typeof b.tagline === "string") {
    const tagline = b.tagline.trim();
    if (/[\r\n]/.test(tagline) || (tagline.match(/[.!?…]/g) || []).length > 1) {
      return jsonResponse({ error: "Invalid tagline" }, 400);
    }
  }

  const [players, users] = await Promise.all([gRead(env, "players"), gRead(env, "users")]);
  const idx = players.findIndex(p => p.id === playerId);
  if (idx < 0) return jsonResponse({ error: "Player not found" }, 404);
  const isAdmin = users.some(item => item && item.id === userId && item.role === "admin");
  if (players[idx].userId !== userId && !isAdmin) return jsonResponse({ error: "You cannot edit this profile" }, 403);

  const player = players[idx];
  if (typeof b.name === "string" && b.name.trim()) player.name = b.name.trim().slice(0, 100);
  const validLevels = ["2.5","3.0","3.5","4.0","4.5","5.0"];
  if (b.level && validLevels.includes(b.level)) player.level = b.level;
  const validZones = ["Aventura / Sunny Isles","North Miami / Miami Gardens","Downtown / Brickell","Kendall / Doral"];
  if (b.zone && validZones.includes(b.zone)) player.zone = b.zone;
  if (MATCH_CATEGORIES.includes(b.category)) player.category = b.category;
  if (MODALITIES.includes(b.gender)) player.gender = b.gender;
  if (typeof b.country === "string") player.country = b.country.trim() || null;
  if (typeof b.bio === "string") player.bio = b.bio.trim().slice(0, 300) || null;
  if (typeof b.tagline === "string") player.tagline = b.tagline.trim().slice(0, 60) || null;
  if (typeof b.photoUrl === "string") player.photo = b.photoUrl.trim() || null;
  colorFields.forEach(field => {
    if (typeof b[field] === "string") player[field] = b[field];
  });
  if (TEXTURES.includes(b.cardTexture)) player.cardTexture = b.cardTexture;
  if (typeof b.courts === "string" || Array.isArray(b.courts)) {
    const values = Array.isArray(b.courts) ? b.courts : b.courts.split(",");
    const courts = values.map(value => String(value).trim().slice(0, 40)).filter(Boolean).slice(0, 6);
    player.courts = courts.length ? courts : null;
  }
  // Solo el administrador puede ajustar partidos y el base de puntos del ranking.
  if (isAdmin) {
    if (Number.isInteger(b.matches) && b.matches >= 0 && b.matches <= 100000) player.matches = b.matches;
    const pointsSource = b.manualPoints !== undefined ? b.manualPoints : b.points;
    if (pointsSource !== undefined && pointsSource !== "") {
      const points = Number(pointsSource);
      if (!Number.isFinite(points) || points < 0 || points > 1000000) {
        return jsonResponse({ error: "Invalid points" }, 400);
      }
      player.manualPoints = Math.floor(points);
    }
  }

  await gWrite(env, "players", players);
  return jsonResponse(player);
}
