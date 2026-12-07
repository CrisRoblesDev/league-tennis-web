import { gRead, gWrite, requireAdmin, requireAuth, jsonResponse } from "../../_helpers.js";

const MODES = ["robin", "knockout", "groups", "double", "league"];
const STATUSES = ["abierto", "en proceso", "cerrado"];
const STAGE_KINDS = ["groups", "bracket"];
const MAX_TOURNAMENTS = 200;
const MAX_STAGES = 20;
const MAX_GROUPS = 32;
const MAX_MATCHES = 400;

function cleanText(value, maxLength, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLength);
}

function cleanId(value, prefix = "x") {
  if (typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value)) return value;
  return `${prefix}-${crypto.randomUUID()}`;
}

function cleanDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value ? value : "";
}

function cleanDateTime(value) {
  if (typeof value !== "string") return "";
  return value.slice(0, 40);
}

function cleanSets(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 5 ? number : null;
}

function normalizeTournament(raw, userById) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid tournament data.");
  }

  const name = cleanText(raw.name, 120);
  if (!name) throw new Error("The tournament needs a name.");

  const mode = MODES.includes(raw.mode) ? raw.mode : "knockout";
  const status = STATUSES.includes(raw.status) ? raw.status : "abierto";
  const capacityValue = Number(raw.capacity);
  const capacity = Number.isInteger(capacityValue) ? Math.min(128, Math.max(2, capacityValue)) : 8;

  const participants = [];
  if (Array.isArray(raw.participants)) {
    const seen = new Set();
    for (const value of raw.participants) {
      if (typeof value !== "string" || !userById.has(value) || seen.has(value)) continue;
      seen.add(value);
      participants.push(value);
    }
  }
  if (participants.length > capacity) {
    throw new Error("The number of participants exceeds the available spots.");
  }

  const participantSet = new Set(participants);
  const requests = [];
  if (Array.isArray(raw.requests)) {
    const seen = new Set();
    for (const value of raw.requests) {
      if (typeof value !== "string" || !userById.has(value) || participantSet.has(value) || seen.has(value)) continue;
      seen.add(value);
      requests.push(value);
    }
  }

  const stages = [];
  if (Array.isArray(raw.stages)) {
    for (const stage of raw.stages.slice(0, MAX_STAGES)) {
      if (!stage || typeof stage !== "object") continue;
      const stageName = cleanText(stage.name, 80);
      if (!stageName) continue;
      stages.push({
        id: cleanId(stage.id, "stage"),
        name: stageName,
        kind: STAGE_KINDS.includes(stage.kind) ? stage.kind : "bracket"
      });
    }
  }
  if (!stages.length) {
    stages.push({ id: cleanId(null, "stage"), name: "Final", kind: "bracket" });
  }

  const groups = [];
  if (Array.isArray(raw.groups)) {
    for (const group of raw.groups.slice(0, MAX_GROUPS)) {
      if (!group || typeof group !== "object") continue;
      const groupName = cleanText(group.name, 80);
      if (!groupName) continue;
      groups.push({ id: cleanId(group.id, "group"), name: groupName });
    }
  }

  const stageById = new Map(stages.map(stage => [stage.id, stage]));
  const groupIds = new Set(groups.map(group => group.id));
  const matches = [];
  if (Array.isArray(raw.matches)) {
    const seen = new Set();
    for (const match of raw.matches.slice(0, MAX_MATCHES)) {
      if (!match || typeof match !== "object") continue;
      const stageId = typeof match.stageId === "string" && stageById.has(match.stageId) ? match.stageId : null;
      if (!stageId) continue;
      const groupId = typeof match.groupId === "string" && groupIds.has(match.groupId) ? match.groupId : null;
      const a = typeof match.a === "string" && participantSet.has(match.a) ? match.a : null;
      const b = typeof match.b === "string" && participantSet.has(match.b) ? match.b : null;
      const sa = cleanSets(match.sa);
      const sb = cleanSets(match.sb);
      const hasResult = sa !== null && sb !== null;
      const slot = Number.isInteger(Number(match.slot)) && match.slot !== null && match.slot !== ""
        ? Math.max(0, Number(match.slot))
        : null;
      const id = cleanId(match.id, "match");
      if (seen.has(id)) continue;
      seen.add(id);
      const rawCardNo = Number(match.cardNo);
      const cardNo = Number.isInteger(rawCardNo) && rawCardNo > 0 ? rawCardNo : null;
      matches.push({
        id,
        stageId,
        groupId,
        a,
        b,
        date: cleanDateTime(match.date),
        sa: hasResult && sa !== sb ? sa : null,
        sb: hasResult && sa !== sb ? sb : null,
        score: hasResult ? cleanText(match.score, 80) : "",
        slot,
        cardNo
      });
    }
  }

  const injured = [];
  if (Array.isArray(raw.injured)) {
    const seen = new Set();
    for (const value of raw.injured) {
      if (typeof value !== "string" || !participantSet.has(value) || seen.has(value)) continue;
      seen.add(value);
      injured.push(value);
    }
  }

  const date = cleanDate(raw.date);
  let end = cleanDate(raw.end);
  if (date && end && end < date) end = date;

  // Parse groupAssignments: { [playerId]: groupId }
  const groupAssignments = {};
  if (raw.groupAssignments && typeof raw.groupAssignments === "object") {
    for (const [playerId, groupId] of Object.entries(raw.groupAssignments)) {
      if (typeof playerId === "string" && typeof groupId === "string" &&
          participantSet.has(playerId) && groupIds.has(groupId)) {
        groupAssignments[playerId] = groupId;
      }
    }
  }

  // Ensure every match has a unique card number.
  const usedCardNos = new Set(matches.map(match => match.cardNo).filter(Number.isInteger));
  let nextCardNo = 1;
  for (const match of matches) {
    if (Number.isInteger(match.cardNo)) continue;
    while (usedCardNos.has(nextCardNo)) nextCardNo += 1;
    match.cardNo = nextCardNo;
    usedCardNos.add(nextCardNo);
    nextCardNo += 1;
  }

  // Las tarjetas del cuadro se muestran por "slot". Si un partido llega sin
  // cupo (o con un cupo repetido), se le asigna el primer hueco libre de su
  // etapa para que aparezca en el MAIN DRAW y se pueda editar desde ahí.
  const bracketStageIds = new Set(stages.filter(stage => stage.kind === "bracket").map(stage => stage.id));
  bracketStageIds.forEach(stageId => {
    const usedSlots = new Set();
    const pending = [];
    matches.filter(match => match.stageId === stageId).forEach(match => {
      if (Number.isInteger(match.slot) && !usedSlots.has(match.slot)) usedSlots.add(match.slot);
      else pending.push(match);
    });
    pending.forEach(match => {
      let slot = 0;
      while (usedSlots.has(slot)) slot += 1;
      match.slot = slot;
      usedSlots.add(slot);
    });
  });

  // Parse connections between cards.
  const matchIds = new Set(matches.map(match => match.id));
  const connections = [];
  const seenConnections = new Set();
  if (Array.isArray(raw.connections)) {
    for (const connection of raw.connections.slice(0, MAX_MATCHES * 2)) {
      if (!connection || typeof connection !== "object") continue;
      const from = typeof connection.from === "string" ? connection.from : "";
      const to = typeof connection.to === "string" ? connection.to : "";
      if (!matchIds.has(from) || !matchIds.has(to) || from === to) continue;
      const key = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (seenConnections.has(key)) continue;
      seenConnections.add(key);
      connections.push({ from, to });
    }
  }

  return {
    id: cleanId(raw.id, "tournament"),
    name,
    mode,
    capacity,
    date,
    end,
    venue: cleanText(raw.venue, 120),
    category: cleanText(raw.category, 80),
    description: cleanText(raw.description, 600),
    status,
    stages,
    groups,
    participants,
    requests,
    matches,
    groupAssignments,
    connections,
    injured
  };
}

async function currentUser(request, env) {
  try {
    const userId = await requireAuth(request, env);
    if (!userId) return { userId: null, user: null };
    const users = await gRead(env, "users");
    return { userId, user: users.find(item => item.id === userId) || null };
  } catch {
    return { userId: null, user: null };
  }
}

export async function onRequestGet({ request, env }) {
  const [tournaments, users] = await Promise.all([
    gRead(env, "tournamentsReference"),
    gRead(env, "users")
  ]);
  const { userId, user } = await currentUser(request, env);
  return jsonResponse({
    tournaments: Array.isArray(tournaments) ? tournaments : [],
    users: (Array.isArray(users) ? users : []).map(item => ({
      id: item.id,
      name: String(item.name || "Jugador"),
      role: "miembro"
    })),
    currentUserId: userId,
    isAdmin: user?.role === "admin"
  });
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "save";

  if (action === "save") {
    const { user } = await requireAdmin(request, env);
    if (!user) return jsonResponse({ error: "Not authorized" }, 403);

    const [tournaments, users] = await Promise.all([
      gRead(env, "tournamentsReference"),
      gRead(env, "users")
    ]);
    const list = Array.isArray(tournaments) ? tournaments : [];
    if (list.length >= MAX_TOURNAMENTS) {
      return jsonResponse({ error: "The limit for saved tournaments has been reached." }, 409);
    }
    const userById = new Map((Array.isArray(users) ? users : []).map(item => [item.id, item]));
    let tournament;
    try {
      tournament = normalizeTournament(body.tournament, userById);
    } catch (error) {
      return jsonResponse({ error: error.message }, 400);
    }
    const index = list.findIndex(item => item.id === tournament.id);
    if (index >= 0) list[index] = tournament;
    else list.unshift(tournament);
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament });
  }

  if (!["enroll", "withdraw", "cancel-request", "approve", "reject"].includes(action)) {
    return jsonResponse({ error: "Invalid action" }, 400);
  }

  const userId = await requireAuth(request, env).catch(() => null);
  if (!userId) return jsonResponse({ error: "Sign in to continue" }, 401);
  const users = await gRead(env, "users");
  const user = (Array.isArray(users) ? users : []).find(item => item.id === userId);
  const isAdmin = user?.role === "admin";

  const tournaments = await gRead(env, "tournamentsReference");
  const list = Array.isArray(tournaments) ? tournaments : [];
  const tournamentId = body.tournamentId;
  const tournament = list.find(item => item.id === tournamentId);
  if (!tournament) return jsonResponse({ error: "Tournament not found." }, 404);
  const participants = Array.isArray(tournament.participants) ? tournament.participants : [];
  const requests = Array.isArray(tournament.requests) ? tournament.requests : [];

  if (action === "approve") {
    if (!isAdmin) {
      return jsonResponse({ error: "Not authorized. Only administrators can approve." }, 403);
    }
    if (!requests.includes(userId)) {
      return jsonResponse({ tournament, message: "The request does not exist." });
    }
    if (participants.includes(userId)) {
      return jsonResponse({ tournament, message: "Already registered for this tournament." });
    }
    if (participants.length >= Number(tournament.capacity || 0)) {
      return jsonResponse({ error: "No spots are available." }, 409);
    }
    participants.push(userId);
    tournament.participants = participants;
    tournament.requests = requests.filter(id => id !== userId);
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament, message: "Registration approved." });
  }

  if (action === "reject") {
    if (!isAdmin) {
      return jsonResponse({ error: "Not authorized. Only administrators can reject." }, 403);
    }
    tournament.requests = requests.filter(id => id !== userId);
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament, message: "Request rejected." });
  }

  if (action === "enroll") {
    if (tournament.status !== "abierto") {
      return jsonResponse({ error: "Registration is not open." }, 409);
    }
    if (participants.includes(userId)) {
      return jsonResponse({ tournament, message: "You are already registered for this tournament." });
    }
    if (participants.length >= Number(tournament.capacity || 0)) {
      return jsonResponse({ error: "No spots are available." }, 409);
    }
    if (!requests.includes(userId)) requests.push(userId);
    tournament.requests = requests;
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament, message: "Request sent; pending approval." });
  }

  if (action === "cancel-request") {
    tournament.requests = requests.filter(id => id !== userId);
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament, message: "Request withdrawn." });
  }

  if (action === "withdraw") {
    tournament.participants = participants.filter(id => id !== userId);
    tournament.requests = requests.filter(id => id !== userId);
    if (Array.isArray(tournament.matches)) {
      tournament.matches = tournament.matches.filter(match => match.a !== userId && match.b !== userId);
    }
    await gWrite(env, "tournamentsReference", list);
    return jsonResponse({ tournament, message: "Registration withdrawn." });
  }
}
