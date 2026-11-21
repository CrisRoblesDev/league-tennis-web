import { gRead, gWrite, requireAdmin, validateMatchScore, jsonResponse, MATCH_CATEGORIES } from "../../../_helpers.js";
import { validateTennisMatch, tennisScoreString, computeStandings } from "../tennis-scoring.js";

const LEVELS = ["2.5", "3.0", "3.5", "4.0", "4.5", "5.0"];
const STATUSES = ["registration", "scheduled", "in_progress", "completed", "cancelled"];
const MATCH_STATUSES = ["scheduled", "completed", "cancelled"];
const TOURNAMENT_GENDERS = ["hombres", "mujeres", "mixto"];
const FORMAT_TYPES = ["knockout", "league", "round_robin", "groups_knockout"];

function roundName(totalRounds, roundIndex) {
  const remaining = totalRounds - roundIndex;
  if (remaining === 1) return "Final";
  if (remaining === 2) return "Semifinales";
  if (remaining === 3) return "Cuartos de final";
  if (remaining === 4) return "Octavos de final";
  return `Ronda ${roundIndex + 1}`;
}

function computeBracketSize(n_players, preferredSize) {
  if (preferredSize && Number.isInteger(preferredSize) && preferredSize >= 2 && (preferredSize & (preferredSize - 1)) === 0) {
    let size = preferredSize;
    while (size < n_players) size *= 2;
    return size;
  }
  if (n_players < 2) return 0;
  let size = 1;
  while (size < n_players) size *= 2;
  return size;
}

function distributeByes(players, bracketSize) {
  const nByes = bracketSize - players.length;
  if (nByes > players.length) {
    const slots = Array(bracketSize).fill(null);
    players.forEach((playerId, index) => { slots[index] = playerId; });
    return slots;
  }
  const seeding = [];
  for (let i = 0; i < nByes; i++) {
    seeding.push(players[i], null);
  }
  for (let i = nByes; i < players.length; i++) {
    seeding.push(players[i]);
  }
  return seeding;
}

// League schedule within custom groups (stage wizard).
function buildGroupMatches(groups) {
  const matches = [];
  groups.forEach(group => {
    let groupPlayers = [...group.entryPlayerIds];
    if (groupPlayers.length % 2 === 1) groupPlayers.push(null);
    const totalRounds = groupPlayers.length - 1;
    const rotation = [...groupPlayers];
    for (let roundIndex = 0; roundIndex < totalRounds; roundIndex++) {
      for (let index = 0; index < groupPlayers.length / 2; index++) {
        const playerA = rotation[index];
        const playerB = rotation[rotation.length - 1 - index];
        if (playerA === null || playerB === null) continue;
        matches.push({
          id: `match-${crypto.randomUUID()}`,
          stageId: "groups",
          round: `${group.name} · Jornada ${roundIndex + 1}`,
          playerAId: playerA,
          playerBId: playerB,
          date: "",
          court: "",
          status: "scheduled",
          score: "",
          winnerId: null,
          auto: true
        });
      }
      const fixed = rotation[0];
      const rest = rotation.slice(1);
      rest.unshift(rest.pop());
      rotation.splice(0, rotation.length, fixed, ...rest);
    }
  });
  return matches;
}

function buildKnockoutDraw(playerIds, options = {}) {
  const size = computeBracketSize(playerIds.length, options.bracketSize);
  const shuffled = options.doShuffle === false
    ? [...playerIds]
    : [...playerIds].sort(() => Math.random() - 0.5);
  const seeding = distributeByes(shuffled, size);
  const totalRounds = Math.log2(size);
  const matches = [];
  let previousRound = null;
  for (let roundIndex = 0; roundIndex < totalRounds; roundIndex++) {
    const count = size / (2 ** (roundIndex + 1));
    const currentRound = [];
    for (let index = 0; index < count; index++) {
      const match = {
        id: `match-${crypto.randomUUID()}`,
        ...(options.stageId ? { stageId: options.stageId } : {}),
        round: options.roundNames?.[roundIndex]?.trim() || roundName(totalRounds, roundIndex),
        playerAId: null,
        playerBId: null,
        date: "",
        court: "",
        status: "scheduled",
        score: "",
        winnerId: null,
        auto: true
      };
      if (roundIndex === 0) {
        match.playerAId = seeding[index * 2];
        match.playerBId = seeding[index * 2 + 1];
      }
      currentRound.push(match);
      matches.push(match);
    }
    if (previousRound) {
      previousRound.forEach((match, index) => {
        match.nextMatchId = currentRound[Math.floor(index / 2)].id;
        match.nextSlot = index % 2 === 0 ? "A" : "B";
      });
    }
    previousRound = currentRound;
  }
  return matches;
}

function buildLeagueSchedule(playerIds) {
  const ids = [...playerIds];
  if (ids.length % 2 === 1) ids.push(null);
  const rounds = ids.length - 1;
  const matches = [];
  let rotation = [...ids];
  for (let roundIndex = 0; roundIndex < rounds; roundIndex++) {
    for (let index = 0; index < ids.length / 2; index++) {
      const playerA = rotation[index];
      const playerB = rotation[rotation.length - 1 - index];
      if (playerA === null || playerB === null) continue;
      matches.push({
        id: `match-${crypto.randomUUID()}`,
        stageId: "groups",
        round: `Jornada ${roundIndex + 1}`,
        playerAId: roundIndex % 2 === 0 ? playerA : playerB,
        playerBId: roundIndex % 2 === 0 ? playerB : playerA,
        date: "",
        court: "",
        status: "scheduled",
        score: "",
        winnerId: null,
        auto: true
      });
    }
    const fixed = rotation[0];
    const rest = rotation.slice(1);
    rest.unshift(rest.pop());
    rotation = [fixed, ...rest];
  }
  return matches;
}

function advanceWinner(tournament, completedMatch) {
  const isPlayoff = tournament.formatType === "knockout" ||
    (completedMatch.stageId === "playoff" && Array.isArray(tournament.groups) && tournament.groups.length > 0);
  if (!isPlayoff || !completedMatch.nextMatchId || !completedMatch.winnerId) return;
  const next = (tournament.matches || []).find(match => match.id === completedMatch.nextMatchId);
  if (!next) return;
  if (completedMatch.nextSlot === "B") next.playerBId = completedMatch.winnerId;
  else next.playerAId = completedMatch.winnerId;
  next.updated = new Date().toISOString();
}

function clearAdvancedWinner(tournament, sourceMatch, previousWinner) {
  let source = sourceMatch;
  let winner = previousWinner;
  const visited = new Set();
  while (source?.nextMatchId && !visited.has(source.nextMatchId)) {
    visited.add(source.nextMatchId);
    const next = (tournament.matches || []).find(match => match.id === source.nextMatchId);
    if (!next) return;
    const field = source.nextSlot === "B" ? "playerBId" : "playerAId";
    if (next[field] === winner) next[field] = null;
    const downstreamWinner = next.winnerId;
    next.winnerId = null;
    next.score = "";
    next.sets = null;
    next.status = "scheduled";
    next.updated = new Date().toISOString();
    source = next;
    winner = downstreamWinner;
    if (!winner) return;
  }
}

// Reconnects the staged bracket: groups matches by round, pairs each
// stage with the next when the number of matches halves, and
// re-propagates completed winners. This way matches created manually by
// stage are connected like a generated Main Draw.
function relinkBracket(tournament) {
  const isMultiStage = Array.isArray(tournament.groups) && tournament.groups.length > 0;
  if ((tournament.formatType || "knockout") !== "knockout" && !isMultiStage) return;
  const allMatches = tournament.matches || [];
  const matches = isMultiStage
    ? allMatches.filter(match => match.stageId !== "groups" && !String(match.round || "").startsWith("Grupo "))
    : allMatches;
  if (!matches.length) return;
  const matchIds = new Set(matches.map(match => match.id));
  // Removes dangling links (deleted matches).
  matches.forEach(match => {
    if (match.nextMatchId && !matchIds.has(match.nextMatchId)) {
      delete match.nextMatchId;
      delete match.nextSlot;
    }
  });
  // Groups by stage while preserving the existing order (generation already sorts
  // from early rounds to the final).
  const stageMap = new Map();
  matches.forEach(match => {
    const stage = String(match.round || "Ronda").trim();
    if (!stageMap.has(stage)) stageMap.set(stage, []);
    stageMap.get(stage).push(match);
  });
  const storedStages = (tournament.stages || []).map(stage =>
    typeof stage === "string" ? stage.trim() : String(stage?.name || "").trim()
  ).filter(Boolean);
  const present = [...stageMap.keys()];
  const ordered = [
    ...storedStages.filter(stage => stageMap.has(stage)),
    ...present.filter(stage => !storedStages.includes(stage))
  ];
  for (let index = 0; index < ordered.length - 1; index++) {
    const current = stageMap.get(ordered[index]);
    const next = stageMap.get(ordered[index + 1]);
    if (!current || !next) continue;
    // Only connect when the next stage has exactly half as many matches.
    if (next.length !== Math.floor(current.length / 2)) continue;
    current.forEach((match, matchIndex) => {
      // Never move existing links when adding a match: that changes
      // which participants advance. Only connect matches that have no destination yet.
      if (match.nextMatchId || matchIndex >= next.length * 2) return;
      match.nextMatchId = next[Math.floor(matchIndex / 2)].id;
      match.nextSlot = matchIndex % 2 === 0 ? "A" : "B";
    });
  }
  // Re-propagates winners into the next match's slots.
  matches.forEach(match => {
    if (match.status === "completed" && match.winnerId) advanceWinner(tournament, match);
  });
}

function validDate(value) {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export async function onRequestPut({ request, env, params }) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!user) return jsonResponse({ error: "Not authorized" }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid update" }, 400);
  }

  const tournaments = await gRead(env, "tournaments");
  const tournament = tournaments.find(item => item.id === params.id);
  if (!tournament) return jsonResponse({ error: "Tournament not found" }, 404);

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 120) {
      return jsonResponse({ error: "Invalid tournament name" }, 400);
    }
    tournament.title = body.title.trim();
  }
  if (body.month !== undefined) {
    if (typeof body.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(body.month)) {
      return jsonResponse({ error: "Invalid month" }, 400);
    }
    tournament.month = body.month;
  }
  if (body.levels !== undefined) {
    if (!Array.isArray(body.levels) || !body.levels.length || body.levels.some(level => !LEVELS.includes(level))) {
      return jsonResponse({ error: "Invalid levels" }, 400);
    }
    tournament.levels = [...new Set(body.levels)];
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return jsonResponse({ error: "Invalid status" }, 400);
    tournament.status = body.status;
  }
  for (const field of ["startDate", "endDate"]) {
    if (body[field] !== undefined) {
      if (!validDate(body[field])) return jsonResponse({ error: "Invalid date" }, 400);
      tournament[field] = body[field];
    }
  }
  for (const field of ["description", "venue", "format"]) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== "string" || body[field].length > 500) {
        return jsonResponse({ error: `Field ${field} is invalid` }, 400);
      }
      tournament[field] = body[field].trim();
    }
  }
  if (body.category !== undefined) {
    if (!MATCH_CATEGORIES.includes(body.category)) return jsonResponse({ error: "Invalid category" }, 400);
    tournament.category = body.category;
  }
  if (body.gender !== undefined) {
    if (!TOURNAMENT_GENDERS.includes(body.gender)) return jsonResponse({ error: "Invalid modality" }, 400);
    tournament.gender = body.gender;
  }
  if (body.formatType !== undefined) {
    if (!FORMAT_TYPES.includes(body.formatType)) return jsonResponse({ error: "Invalid competition type" }, 400);
    tournament.formatType = body.formatType;
  }
  if (body.stageNames !== undefined) {
    if (!body.stageNames || typeof body.stageNames !== "object" || Array.isArray(body.stageNames) ||
        ["groups", "playoff"].some(key => body.stageNames[key] !== undefined &&
          (typeof body.stageNames[key] !== "string" || body.stageNames[key].trim().length > 80)) ||
        (body.stageNames.rounds !== undefined && (!Array.isArray(body.stageNames.rounds) || body.stageNames.rounds.length > 8 ||
          body.stageNames.rounds.some(name => typeof name !== "string" || !name.trim() || name.trim().length > 60)))) {
      return jsonResponse({ error: "The stage names are invalid." }, 400);
    }
    tournament.stageNames = {
      groups: body.stageNames.groups?.trim() || "Fase de grupos",
      playoff: body.stageNames.playoff?.trim() || "Eliminatorias",
      rounds: Array.isArray(body.stageNames.rounds) ? body.stageNames.rounds.map(name => name.trim()) : (tournament.stageNames?.rounds || [])
    };
  }
  if (body.maxParticipants !== undefined) {
    if (body.maxParticipants === null || body.maxParticipants === "") {
      tournament.maxParticipants = null;
    } else {
      const value = Number(body.maxParticipants);
      if (!Number.isInteger(value) || value < 2 || value > 256) {
        return jsonResponse({ error: "Invalid number of participants" }, 400);
      }
      tournament.maxParticipants = value;
    }
  }
  if (body.bracketSize !== undefined) {
    if (body.bracketSize === null || body.bracketSize === "") {
      tournament.bracketSize = null;
    } else {
      const value = Number(body.bracketSize);
      if (!Number.isInteger(value) || value < 4 || value > 64 || (value & (value - 1)) !== 0) {
        return jsonResponse({ error: "The bracket size must be 4, 8, 16, 32, or 64." }, 400);
      }
      tournament.bracketSize = value;
    }
  }
  if (Array.isArray(body.saveSeed) && body.saveSeed.length >= 2) {
    const seedPlayerIds = body.saveSeed.filter(id => typeof id === "string");
    if (seedPlayerIds.length < 2) {
      return jsonResponse({ error: "The seeding needs at least 2 players." }, 400);
    }
    const validPlayerIds = new Set((tournament.entries || []).map(entry => entry.playerId));
    if (!seedPlayerIds.every(id => validPlayerIds.has(id))) {
      return jsonResponse({ error: "The seeding contains incomplete players." }, 400);
    }
    tournament.matches = buildKnockoutDraw(seedPlayerIds, { doShuffle: false, bracketSize: body.bracketSize || tournament.bracketSize });
  }
  if (body.generateDraw === true) {
    const entries = (tournament.entries || []).map(entry => entry.playerId);
    if (entries.length < 2) {
      return jsonResponse({ error: "At least 2 registered players are needed to generate the bracket." }, 409);
    }
    tournament.formatType ||= "knockout";
    if (tournament.formatType === "groups_knockout" && tournament.groups?.length) {
      tournament.matches = buildGroupMatches(tournament.groups);
      tournament.formatType = "groups_knockout";
    } else {
      tournament.matches = ["league", "round_robin"].includes(tournament.formatType)
      ? buildLeagueSchedule(entries)
      : buildKnockoutDraw(entries, { bracketSize: tournament.bracketSize, roundNames: tournament.stageNames?.rounds });
    }
    tournament.groups = null;
    tournament.groupCount = null;
    delete tournament.stages;
  }
  if (body.generateGroups === true) {
    const entries = (tournament.entries || []).map(entry => entry.playerId);
    const groupCount = Math.max(1, Math.floor(Number(body.groupCount) || 2));
    if (groupCount < 2 || groupCount > 16) {
      return jsonResponse({ error: "The number of groups must be between 2 and 16." }, 400);
    }
    if (entries.length < groupCount * 2) {
      return jsonResponse({ error: "There are not enough participants to create the groups." }, 409);
    }
    const shuffled = [...entries].sort(() => Math.random() - 0.5);
    const groups = Array.from({ length: groupCount }, () => []);
    shuffled.forEach((playerId, index) => groups[index % groupCount].push(playerId));
    if (!["groups_knockout", "round_robin"].includes(tournament.formatType)) tournament.formatType = "league";
    tournament.groupCount = groupCount;
    tournament.groups = groups.map((group, index) => ({
      name: `Grupo ${String.fromCharCode(65 + index)}`,
      entryPlayerIds: group
    }));
    tournament.matches = buildGroupMatches(tournament.groups);
    tournament.stages = [{ id: "groups", name: tournament.stageNames?.groups || "Fase de grupos", type: "groups" }];
  }
  if (body.groups !== undefined) {
    // Custom groups (staged Main Draw creator): preserves the
    // defined groups and generates a league schedule within each one.
    if (!Array.isArray(body.groups) || !body.groups.length) {
      return jsonResponse({ error: "Invalid groups." }, 400);
    }
    const entryIds = new Set((tournament.entries || []).map(entry => entry.playerId));
    const used = new Set();
    const customGroups = [];
    for (const raw of body.groups) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
          typeof raw.name !== "string" || !Array.isArray(raw.entryPlayerIds)) {
        return jsonResponse({ error: "Invalid group." }, 400);
      }
      const ids = [];
      for (const playerId of raw.entryPlayerIds) {
        if (typeof playerId !== "string" || !entryIds.has(playerId) || used.has(playerId)) continue;
        used.add(playerId);
        ids.push(playerId);
      }
      if (ids.length > 64) {
        return jsonResponse({ error: "A group cannot have more than 64 players." }, 400);
      }
      customGroups.push({ name: raw.name.trim().slice(0, 60) || "Grupo", entryPlayerIds: ids });
    }
    if (!customGroups.length) return jsonResponse({ error: "Create at least one stage/group." }, 400);
    if (!["groups_knockout", "round_robin"].includes(tournament.formatType)) tournament.formatType = "league";
    tournament.groupCount = customGroups.length;
    tournament.groups = customGroups;
    tournament.matches = buildGroupMatches(customGroups);
    tournament.stages = [{ id: "groups", name: tournament.stageNames?.groups || "Fase de grupos", type: "groups" }];
  }
  if (body.advanceGroups !== undefined) {
    const config = body.advanceGroups === true ? {} : body.advanceGroups;
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      return jsonResponse({ error: "Invalid qualification settings." }, 400);
    }
    const groups = tournament.groups || [];
    if (groups.length < 2) return jsonResponse({ error: "Create at least two groups before generating the knockout rounds." }, 409);
    const qualifiersPerGroup = Number(config.qualifiersPerGroup || 2);
    if (!Number.isInteger(qualifiersPerGroup) || qualifiersPerGroup < 1 || qualifiersPerGroup > 4) {
      return jsonResponse({ error: "Between 1 and 4 players qualify from each group." }, 400);
    }
    const players = await gRead(env, "players");
    const entries = tournament.entries || [];
    const groupResults = groups.map(group => {
      const groupMatches = (tournament.matches || []).filter(match =>
        (match.stageId === "groups" || !match.stageId) && String(match.round || "").startsWith(`${group.name} ·`)
      );
      return {
        group,
        matches: groupMatches,
        standings: computeStandings(group.entryPlayerIds.map(playerId => {
          const entry = entries.find(item => item.playerId === playerId) || {};
          const player = players.find(item => item.id === playerId) || {};
          return { id: playerId, name: player.name || entry.playerName || playerId, level: player.level || entry.level || "" };
        }), groupMatches)
      };
    });
    if (groupResults.some(result => !result.matches.length)) {
      return jsonResponse({ error: "Generate the schedule for all groups before qualifying." }, 409);
    }
    const unfinished = groupResults.flatMap(result => result.matches.filter(match => match.status !== "completed"));
    if (unfinished.length) {
      return jsonResponse({ error: `There are ${unfinished.length} unfinished group match(es).` }, 409);
    }
    if (groupResults.some(result => result.standings.length < qualifiersPerGroup)) {
      return jsonResponse({ error: "At least one group does not have enough participants for this qualification." }, 409);
    }

    // Crosses qualifiers by position and reverses groups in even positions,
    // preventing two players from the same group from meeting in the first round.
    const rankedGroups = groupResults.map(result => result.standings.slice(0, qualifiersPerGroup));
    const seedPlayerIds = [];
    for (let groupIndex = 0; groupIndex < rankedGroups.length; groupIndex++) {
      seedPlayerIds.push(rankedGroups[groupIndex][0].id);
      if (qualifiersPerGroup >= 2) {
        seedPlayerIds.push(rankedGroups[(groupIndex + 1) % rankedGroups.length][1].id);
      }
    }
    for (let place = 2; place < qualifiersPerGroup; place++) {
      const order = place % 2 === 0 ? rankedGroups : [...rankedGroups].reverse();
      order.forEach(standings => seedPlayerIds.push(standings[place].id));
    }
    const playoffMatches = buildKnockoutDraw(seedPlayerIds, {
      doShuffle: false,
      bracketSize: config.bracketSize || tournament.bracketSize,
      roundNames: config.roundNames || tournament.stageNames?.rounds,
      stageId: "playoff"
    });
    tournament.matches = [
      ...(tournament.matches || []).filter(match => match.stageId !== "playoff"),
      ...playoffMatches
    ];
    tournament.formatType = "groups_knockout";
    tournament.stages = [
      { id: "groups", name: tournament.stageNames?.groups || "Fase de grupos", type: "groups" },
      { id: "playoff", name: tournament.stageNames?.playoff || "Eliminatorias", type: "knockout" }
    ];
    tournament.qualifiedPlayerIds = seedPlayerIds;
    tournament.groupStandings = groupResults.map(result => ({
      name: result.group.name,
      standings: result.standings,
      qualifiedPlayerIds: result.standings.slice(0, qualifiersPerGroup).map(row => row.id)
    }));
    tournament.qualifiersPerGroup = qualifiersPerGroup;
  }
  if (body.bracketSlotUpdate !== undefined) {
    const update = body.bracketSlotUpdate;
    if (!update || typeof update !== "object" || Array.isArray(update) ||
        typeof update.matchId !== "string" || !["A", "B"].includes(update.slot)) {
      return jsonResponse({ error: "Invalid participant update." }, 400);
    }
    const match = (tournament.matches || []).find(item => item.id === update.matchId);
    if (!match || match.stageId === "groups") return jsonResponse({ error: "Bracket match not found." }, 404);
    const field = update.slot === "A" ? "playerAId" : "playerBId";
    const newPlayerId = update.playerId === null || update.playerId === "" ? null : update.playerId;
    if (newPlayerId && !(tournament.entries || []).some(entry => entry.playerId === newPlayerId)) {
      return jsonResponse({ error: "The player is not registered for this tournament." }, 400);
    }
    if (newPlayerId && newPlayerId === match[update.slot === "A" ? "playerBId" : "playerAId"]) {
      return jsonResponse({ error: "A player cannot occupy both sides of the match." }, 400);
    }
    const previousWinner = match.winnerId;
    const previousPlayerId = match[field];
    const stageId = match.stageId || "knockout";
    const otherSlotMatch = newPlayerId && (tournament.matches || []).find(candidate =>
      candidate.id !== match.id &&
      (candidate.stageId || "knockout") === stageId &&
      candidate.round === match.round &&
      [candidate.playerAId, candidate.playerBId].includes(newPlayerId)
    );
    if (otherSlotMatch) {
      const otherField = otherSlotMatch.playerAId === newPlayerId ? "playerAId" : "playerBId";
      const otherWinner = otherSlotMatch.winnerId;
      otherSlotMatch[otherField] = previousPlayerId || null;
      otherSlotMatch.status = "scheduled";
      otherSlotMatch.winnerId = null;
      otherSlotMatch.score = "";
      otherSlotMatch.sets = null;
      otherSlotMatch.updated = new Date().toISOString();
      if (otherWinner && otherSlotMatch.nextMatchId) clearAdvancedWinner(tournament, otherSlotMatch, otherWinner);
    }
    match[field] = newPlayerId;
    match.status = "scheduled";
    match.winnerId = null;
    match.score = "";
    match.sets = null;
    match.updated = new Date().toISOString();
    if (previousWinner && previousWinner !== newPlayerId && match.nextMatchId) {
      clearAdvancedWinner(tournament, match, previousWinner);
    }
  }
  if (body.bracketSlotSwap !== undefined) {
    const swap = body.bracketSlotSwap;
    if (!swap || typeof swap !== "object" || !swap.from || !swap.to ||
        typeof swap.from.matchId !== "string" || typeof swap.to.matchId !== "string" ||
        !["A", "B"].includes(swap.from.slot) || !["A", "B"].includes(swap.to.slot)) {
      return jsonResponse({ error: "Invalid seed swap." }, 400);
    }
    const fromMatch = (tournament.matches || []).find(match => match.id === swap.from.matchId);
    const toMatch = (tournament.matches || []).find(match => match.id === swap.to.matchId);
    if (!fromMatch || !toMatch || fromMatch.stageId === "groups" || toMatch.stageId === "groups") {
      return jsonResponse({ error: "The bracket slots could not be found." }, 404);
    }
    const fromField = swap.from.slot === "A" ? "playerAId" : "playerBId";
    const toField = swap.to.slot === "A" ? "playerAId" : "playerBId";
    const fromWinner = fromMatch.winnerId;
    const toWinner = toMatch.winnerId;
    [fromMatch[fromField], toMatch[toField]] = [toMatch[toField], fromMatch[fromField]];
    if ((fromMatch.playerAId && fromMatch.playerAId === fromMatch.playerBId) ||
        (toMatch.playerAId && toMatch.playerAId === toMatch.playerBId)) {
      [fromMatch[fromField], toMatch[toField]] = [toMatch[toField], fromMatch[fromField]];
      return jsonResponse({ error: "A player cannot occupy both sides of the same match." }, 400);
    }
    for (const [match, previousWinner] of [[fromMatch, fromWinner], [toMatch, toWinner]]) {
      match.status = "scheduled";
      match.winnerId = null;
      match.score = "";
      match.sets = null;
      match.updated = new Date().toISOString();
      if (previousWinner && match.nextMatchId) clearAdvancedWinner(tournament, match, previousWinner);
    }
  }
  if (body.matchScheduleUpdate !== undefined) {
    const update = body.matchScheduleUpdate;
    if (!update || typeof update !== "object" || Array.isArray(update) || typeof update.matchId !== "string") {
      return jsonResponse({ error: "Invalid match update." }, 400);
    }
    const match = (tournament.matches || []).find(item => item.id === update.matchId);
    if (!match) return jsonResponse({ error: "Match not found." }, 404);
    if (update.date !== undefined) {
      if (!validDate(update.date || "")) return jsonResponse({ error: "Invalid date." }, 400);
      match.date = update.date || "";
    }
    if (update.court !== undefined) {
      if (typeof update.court !== "string" || update.court.length > 120) return jsonResponse({ error: "Invalid court." }, 400);
      match.court = update.court.trim();
    }
    match.updated = new Date().toISOString();
  }
  if (tournament.startDate && tournament.endDate && tournament.startDate > tournament.endDate) {
    return jsonResponse({ error: "The end date must be the same as or later than the start date." }, 400);
  }
  if (body.deleteMatchId !== undefined) {
    if (typeof body.deleteMatchId !== "string") {
      return jsonResponse({ error: "Invalid match" }, 400);
    }
    const matches = tournament.matches || [];
    const matchIndex = matches.findIndex(match => match.id === body.deleteMatchId);
    if (matchIndex < 0) return jsonResponse({ error: "Match not found" }, 404);
    matches.splice(matchIndex, 1);
    tournament.matches = matches;
  }
  if (body.removeEntryPlayerId !== undefined) {
    if (typeof body.removeEntryPlayerId !== "string") {
      return jsonResponse({ error: "Invalid registration" }, 400);
    }
    if ((tournament.matches || []).some(match =>
      [match.playerAId, match.playerBId].includes(body.removeEntryPlayerId)
    )) {
      return jsonResponse({ error: "Cannot withdraw a player who already has matches in the bracket." }, 409);
    }
    const entries = tournament.entries || [];
    const entryIndex = entries.findIndex(entry => entry.playerId === body.removeEntryPlayerId);
    if (entryIndex < 0) return jsonResponse({ error: "Registration not found" }, 404);
    entries.splice(entryIndex, 1);
    tournament.entries = entries;
  }
  if (body.addEntryPlayerId !== undefined) {
    if (typeof body.addEntryPlayerId !== "string" || tournament.status !== "registration") {
      return jsonResponse({ error: "Players can only be added during registration." }, 409);
    }
    const players = await gRead(env, "players");
    const player = players.find(item => item.id === body.addEntryPlayerId);
    if (!player) return jsonResponse({ error: "Player not found" }, 404);
    if (!tournament.levels?.includes(player.level)) {
      return jsonResponse({ error: "The player's level is not enabled for this tournament." }, 409);
    }
    tournament.entries ||= [];
    if (Number.isInteger(tournament.maxParticipants) && tournament.entries.length >= tournament.maxParticipants) {
      return jsonResponse({ error: "The tournament has already filled all its spots." }, 409);
    }
    if (tournament.entries.some(entry => entry.playerId === player.id)) {
      return jsonResponse({ error: "The player is already registered." }, 409);
    }
    tournament.entries.push({
      playerId: player.id,
      userId: player.userId,
      created: new Date().toISOString()
    });
  }
  let savedMatchId = null;
  if (body.matchResult !== undefined) {
    const r = body.matchResult;
    if (!r || typeof r !== "object" || Array.isArray(r) || typeof r.matchId !== "string") {
      return jsonResponse({ error: "Invalid match result" }, 400);
    }
    const matchIndex = (tournament.matches || []).findIndex(m => m.id === r.matchId);
    if (matchIndex < 0) return jsonResponse({ error: "Match not found" }, 404);
    const match = tournament.matches[matchIndex];
    const entryA = (tournament.entries || []).find(e => e.playerId === match.playerAId);
    const entryB = (tournament.entries || []).find(e => e.playerId === match.playerBId);
    if (!entryA || !entryB) return jsonResponse({ error: "Match without valid players" }, 400);

    const status = r.status || "completed";
    if (!MATCH_STATUSES.includes(status)) return jsonResponse({ error: "Invalid status" }, 400);

    let parsed = null;
    let winnerId = null;
    let score = "";
    if (status === "completed") {
      const superTiebreak = Boolean(r.superTiebreak);
      parsed = validateTennisMatch(r.sets || [], superTiebreak);
      if (!parsed) return jsonResponse({ error: "Invalid tennis score (best of 3 sets, set to 6 with a 2-point difference, tie-break to 7)." }, 400);
      winnerId = match.playerAId === match.playerBId ? null : (parsed.winnerId === 0 ? match.playerAId : match.playerBId);
      score = tennisScoreString(parsed.sets);
    }

    const updated = {
      ...match,
      date: typeof r.date === "string" ? r.date.trim() : match.date,
      court: typeof r.court === "string" ? r.court.trim().slice(0, 120) : match.court,
      status,
      score,
      winnerId: status === "completed" ? winnerId : null,
      sets: parsed ? parsed.sets : null,
      superTiebreak: status === "completed" ? Boolean(r.superTiebreak) : match.superTiebreak,
      updated: new Date().toISOString()
    };
    if (!validDate(updated.date || "")) return jsonResponse({ error: "Invalid date." }, 400);
    if (match.winnerId && match.winnerId !== winnerId && match.nextMatchId) {
      clearAdvancedWinner(tournament, match, match.winnerId);
    }
    tournament.matches[matchIndex] = updated;
    if (status !== "completed" && updated.nextMatchId) {
      const nextMatch = (tournament.matches || []).find(match => match.id === updated.nextMatchId);
      if (nextMatch && nextMatch.status !== "completed") {
        if (updated.nextSlot === "B") nextMatch.playerBId = null;
        else nextMatch.playerAId = null;
      }
    }
    if (status === "completed") advanceWinner(tournament, updated);
  }

  if (body.match !== undefined) {
    const match = body.match;
    if (!match || typeof match !== "object" || Array.isArray(match)) {
      return jsonResponse({ error: "Invalid match: both players must be registered for this tournament." }, 400);
    }
    const isPlaceholder = match.playerAId === null && match.playerBId === null;
    if ((!isPlaceholder && (typeof match.playerAId !== "string" || typeof match.playerBId !== "string" ||
          match.playerAId === match.playerBId ||
          !tournament.entries?.some(entry => entry.playerId === match.playerAId) ||
          !tournament.entries?.some(entry => entry.playerId === match.playerBId))) ||
        typeof match.round !== "string" || !match.round.trim() ||
        !validDate(match.date || "") ||
        !MATCH_STATUSES.includes(match.status || "scheduled")) {
      return jsonResponse({ error: "Invalid match: both players must be registered for this tournament." }, 400);
    }
    const score = typeof match.score === "string" ? match.score.trim() : "";
    const parsedScore = match.status === "completed" ? validateMatchScore(score) : null;
    if (match.status === "completed" &&
        (!parsedScore || ![match.playerAId, match.playerBId].includes(match.winnerId) ||
          parsedScore.winnerIndex !== (match.winnerId === match.playerAId ? 0 : 1))) {
      return jsonResponse({ error: "Invalid final score or the winner does not match the score." }, 400);
    }
    tournament.matches ||= [];
    const matchIndex = match.id === undefined ? -1 : tournament.matches.findIndex(item => item.id === match.id);
    if (match.id !== undefined && matchIndex < 0) return jsonResponse({ error: "Match not found" }, 404);
    const matchRecord = {
      id: matchIndex >= 0 ? tournament.matches[matchIndex].id : `match-${crypto.randomUUID()}`,
      stageId: match.stageId || (match.round.trim().startsWith("Grupo ") || ["league", "round_robin"].includes(tournament.formatType) ? "groups" : (tournament.groups?.length ? "playoff" : "knockout")),
      round: match.round.trim().slice(0, 80),
      playerAId: isPlaceholder ? null : match.playerAId,
      playerBId: isPlaceholder ? null : match.playerBId,
      date: match.date || "",
      court: typeof match.court === "string" ? match.court.trim().slice(0, 120) : "",
      status: match.status || "scheduled",
      score,
      winnerId: match.status === "completed" ? match.winnerId : null
    };
    const existing = matchIndex >= 0 ? tournament.matches[matchIndex] : null;
    savedMatchId = matchRecord.id;
    if (existing) {
      matchRecord.stageId = existing.stageId || matchRecord.stageId;
      matchRecord.nextMatchId = existing.nextMatchId;
      matchRecord.nextSlot = existing.nextSlot;
      matchRecord.auto = existing.auto;
      const changed = existing.playerAId !== matchRecord.playerAId || existing.playerBId !== matchRecord.playerBId ||
        existing.winnerId !== matchRecord.winnerId || matchRecord.status !== "completed";
      if (changed && existing.winnerId && existing.nextMatchId) clearAdvancedWinner(tournament, existing, existing.winnerId);
    }
    if (matchIndex >= 0) tournament.matches[matchIndex] = matchRecord;
    else tournament.matches.push(matchRecord);
    if (matchRecord.status === "completed") advanceWinner(tournament, matchRecord);
  }

  if (body.stageCreate !== undefined) {
    if ((tournament.formatType || "knockout") !== "knockout") {
      return jsonResponse({ error: "Stages only apply to knockout tournaments." }, 400);
    }
    if (typeof body.stageCreate !== "string" || !body.stageCreate.trim()) {
      return jsonResponse({ error: "Invalid stage name." }, 400);
    }
    const stageName = body.stageCreate.trim().slice(0, 60);
    const stages = Array.isArray(tournament.stages) ? tournament.stages.filter(stage => stage !== stageName) : [];
    stages.push(stageName);
    tournament.stages = stages.slice(-32);
  }
  if (body.stageRemove !== undefined) {
    if ((tournament.formatType || "knockout") !== "knockout") {
      return jsonResponse({ error: "Stages only apply to knockout tournaments." }, 400);
    }
    if (typeof body.stageRemove !== "string" || !body.stageRemove.trim()) {
      return jsonResponse({ error: "Invalid stage." }, 400);
    }
    const stageName = body.stageRemove.trim().slice(0, 60);
    // Clears slots fed by the removed stage (avoids ghosts in later rounds).
    (tournament.matches || [])
      .filter(match => String(match.round || "").trim() === stageName && match.nextMatchId)
      .forEach(source => {
        const target = (tournament.matches || []).find(match => match.id === source.nextMatchId);
        if (target && target.status !== "completed") {
          if (source.nextSlot === "B") target.playerBId = null;
          else target.playerAId = null;
        }
      });
    tournament.stages = (Array.isArray(tournament.stages) ? tournament.stages : []).filter(stage => stage !== stageName);
    tournament.matches = (tournament.matches || []).filter(match => String(match.round || "").trim() !== stageName);
  }
  relinkBracket(tournament);
  tournament.updated = new Date().toISOString();
  await gWrite(env, "tournaments", tournaments);
  return jsonResponse({ tournament, ...(savedMatchId ? { matchId: savedMatchId } : {}) });
}

export async function onRequestGet({ request, env, params }) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!user) return jsonResponse({ error: "Not authorized" }, 403);
  const [tournaments, players] = await Promise.all([gRead(env, "tournaments"), gRead(env, "players")]);
  const tournament = tournaments.find(item => item.id === params.id);
  if (!tournament) return jsonResponse({ error: "Tournament not found" }, 404);
  const playerById = new Map(players.map(p => [p.id, p]));
  const entriesWithNames = (tournament.entries || []).map(e => ({
    ...e,
    name: playerById.get(e.playerId)?.name || "Jugador",
    level: playerById.get(e.playerId)?.level || ""
  }));
  let standings = null;
  let groupStandings = tournament.groupStandings || [];
  if (["league", "round_robin", "groups_knockout"].includes(tournament.formatType)) {
    const groupResults = (tournament.groups || []).map(group => {
      const matches = (tournament.matches || []).filter(match =>
        String(match.round || "").startsWith(`${group.name} ·`)
      );
      return {
        name: group.name,
        standings: computeStandings(group.entryPlayerIds.map(playerId => {
          const entry = entriesWithNames.find(item => item.playerId === playerId) || {};
          return { id: playerId, name: entry.name || "Jugador", level: entry.level || "" };
        }), matches),
        qualifiedPlayerIds: (tournament.groupStandings || []).find(item => item.name === group.name)?.qualifiedPlayerIds || []
      };
    });
    groupStandings = groupResults;
    standings = tournament.groups?.length ? null : computeStandings(entriesWithNames, tournament.matches || []);
  }
  return jsonResponse({ tournament: { ...tournament, entries: entriesWithNames }, standings, groupStandings });
}

export async function onRequestDelete({ request, env, params }) {
  const { user, userId } = await requireAdmin(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!user) return jsonResponse({ error: "Not authorized" }, 403);
  const tournaments = await gRead(env, "tournaments");
  const index = tournaments.findIndex(item => item.id === params.id);
  if (index < 0) return jsonResponse({ error: "Tournament not found" }, 404);
  tournaments.splice(index, 1);
  await gWrite(env, "tournaments", tournaments);
  return jsonResponse({ ok: true });
}
