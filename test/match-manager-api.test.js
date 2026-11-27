import test from "node:test";
import assert from "node:assert/strict";
import { setSessionResp } from "../functions/_helpers.js";

const env = {
  GITHUB_TOKEN: "test-token",
  GITHUB_OWNER: "test-owner",
  GITHUB_REPO: "test-repo",
  GITHUB_BRANCH: "master",
  SESSION_SECRET: "test-session-secret-with-more-than-32-characters"
};

function encode(value) {
  return btoa(JSON.stringify(value));
}

function createStore() {
  const files = new Map([
    ["users.json", encode([
      { id: "u1", name: "Ana", role: "user" },
      { id: "u2", name: "Bruno", role: "user" },
      { id: "u4", name: "Dana", role: "user" }
    ])],
    ["players.json", encode([
      { id: "p1", userId: "u1", name: "Ana", level: "4.0", zone: "Aventura / Sunny Isles", photo: null, points: 4, matches: 6 },
      { id: "p2", userId: "u2", name: "Bruno", level: "3.5", zone: "Kendall / Doral", photo: null, points: 2, matches: 5 },
      { id: "p3", userId: null, name: "Carla", level: "3.5", zone: "Kendall / Doral", photo: null, points: 1, matches: 3 },
      { id: "p4", userId: "u4", name: "Dana", level: "4.0", zone: "Kendall / Doral", photo: null, points: 0, matches: 0 }
    ])]
  ]);
  const githubFetch = async (input, options = {}) => {
    const url = new URL(input);
    const contentPath = url.pathname.match(/\/contents\/data\/(.+)$/);
    if (options.method === "PUT" && contentPath) {
      files.set(contentPath[1], JSON.parse(options.body).content);
      return Response.json({ ok: true }, { status: 201 });
    }
    if (contentPath) {
      const content = files.get(contentPath[1]);
      if (!content) return Response.json({ message: "Not Found" }, { status: 404 });
      return Response.json({ sha: `sha-${contentPath[1]}`, content });
    }
    if (/\/branches\/master$/.test(url.pathname)) return Response.json({ name: "master" });
    if (/\/repos\/test-owner\/test-repo$/.test(url.pathname)) return Response.json({ name: "test-repo" });
    return Response.json({ message: "Unexpected request" }, { status: 500 });
  };
  return { files, githubFetch };
}

async function cookieFor(userId) {
  const request = new Request("https://league.example/api/test");
  const response = await setSessionResp({ userId }, env, request);
  return response.headers.get("Set-Cookie").split(";")[0];
}

function request(url, method, cookie, body) {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

async function withFetch(handler, fn) {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = handler;
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

async function seedMatch(files, match) {
  const matches = files.has("matches.json") ? JSON.parse(atob(files.get("matches.json"))) : [];
  matches.push(match);
  files.set("matches.json", encode(matches));
}

test("crear partido exige sesión", async () => {
  const { githubFetch } = createStore();
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", null, { format: "singles" }),
      env
    });
    assert.equal(response.status, 401);
  });
});

test("crear partido con horario, configuración y desafío directo persiste en matches.json", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookie, {
        sport: "tennis",
        format: "singles",
        date: "2026-11-20",
        startTime: "18:00",
        endTime: "20:00",
        court: "Cancha 1",
        zone: "Aventura / Sunny Isles",
        level: "4.0",
        bestOf: 3,
        cardColor: "#d8f3dc",
        opponentPlayerId: "p2"
      }),
      env
    });
    assert.equal(response.status, 200);
    const match = await response.json();
    assert.equal(match.creatorUserId, "u1");
    assert.equal(match.date, "2026-11-20");
    assert.equal(match.startTime, "18:00");
    assert.equal(match.cardColor, "#d8f3dc");
    assert.deepEqual(match.slots.A, ["p1"]);
    assert.deepEqual(match.slots.B, ["p2"]);
    assert.deepEqual(match.pendingRequests, ["p2"]);
    const stored = JSON.parse(atob(files.get("matches.json")));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, match.id);
  });
});

test("crear dobles con compañero y dos rivales llena ambos equipos", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookie, {
        format: "doubles",
        date: "2026-11-22",
        startTime: "10:00",
        teammatePlayerId: "p3",
        opponentPlayerId: "p2"
      }),
      env
    });
    assert.equal(response.status, 200);
    const match = await response.json();
    assert.equal(match.format, "doubles");
    assert.deepEqual(match.slots.A, ["p1", "p3"]);
    assert.deepEqual(match.slots.B, ["p2"]);
  });
});

test("un dobles admite cuatro jugadores con aceptaciones en distintos horarios", async () => {
  const { githubFetch } = createStore();
  const cookies = { u1: await cookieFor("u1"), u2: await cookieFor("u2"), u4: await cookieFor("u4") };
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const created = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookies.u1, {
        format: "doubles", date: "2026-11-22", startTime: "10:00",
        teammatePlayerId: "p3", opponentPlayerId: "p2"
      }),
      env
    });
    const match = await created.json();
    assert.deepEqual(match.slots.A, ["p1", "p3"]);
    assert.deepEqual(match.slots.B, ["p2"]);
    assert.equal(match.status, "open");

    const first = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u2, { action: "acceptJoin" }),
      env, params: { id: match.id }
    });
    const afterFirst = await first.json();
    assert.equal(afterFirst.status, "open");
    assert.deepEqual(afterFirst.pendingRequests, []);

    const join = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u4, { action: "join" }),
      env, params: { id: match.id }
    });
    assert.equal(join.status, 200);

    const second = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u4, { action: "acceptJoin" }),
      env, params: { id: match.id }
    });
    const afterSecond = await second.json();
    assert.equal(afterSecond.status, "scheduled");
    assert.deepEqual(afterSecond.slots.A, ["p1", "p3"]);
    assert.deepEqual(afterSecond.slots.B, ["p2", "p4"]);
  });
});

test("reprogramar y quitar jugadores actualiza el partido persistido", async () => {
  const { files, githubFetch } = createStore();
  const cookieU1 = await cookieFor("u1");
  const cookieU2 = await cookieFor("u2");
  const match = {
    id: "m1",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    sport: "tennis",
    format: "singles",
    date: "2026-11-20",
    startTime: "18:00",
    endTime: "20:00",
    court: "Cancha 1",
    zone: "Aventura / Sunny Isles",
    level: "4.0",
    bestOf: 3,
    cardColor: "#d8f3dc",
    slots: { A: ["p1"], B: ["p2"] },
    status: "open",
    pendingRequests: ["p2"],
    dateProposals: [],
    created: new Date().toISOString()
  };
  await seedMatch(files, match);
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const accept = await onRequestPatch({
      request: request("https://league.example/api/matches/m1", "PATCH", cookieU2, { action: "acceptJoin" }),
      env,
      params: { id: "m1" }
    });
    assert.equal(accept.status, 200);
    assert.equal((await accept.json()).status, "scheduled");

    const proposal = await onRequestPatch({
      request: request("https://league.example/api/matches/m1", "PATCH", cookieU2, {
        action: "proposeDate",
        date: "2026-11-21",
        startTime: "19:00"
      }),
      env,
      params: { id: "m1" }
    });
    assert.equal(proposal.status, 200);
    const withProposal = await proposal.json();
    assert.equal(withProposal.dateProposals.length, 1);
    assert.equal(withProposal.date, "2026-11-20");

    const acceptDate = await onRequestPatch({
      request: request("https://league.example/api/matches/m1", "PATCH", cookieU1, {
        action: "acceptDate",
        proposalId: withProposal.dateProposals[0].id
      }),
      env,
      params: { id: "m1" }
    });
    assert.equal(acceptDate.status, 200);
    const rescheduled = await acceptDate.json();
    assert.equal(rescheduled.date, "2026-11-21");
    assert.equal(rescheduled.startTime, "19:00");

    const removed = await onRequestPatch({
      request: request("https://league.example/api/matches/m1", "PATCH", cookieU1, {
        action: "removePlayer",
        playerId: "p2"
      }),
      env,
      params: { id: "m1" }
    });
    assert.equal(removed.status, 200);
    const afterRemove = await removed.json();
    assert.deepEqual(afterRemove.slots.B, []);
    assert.equal(afterRemove.status, "open");

    const stored = JSON.parse(atob(files.get("matches.json")));
    assert.equal(stored[0].date, "2026-11-21");
    assert.deepEqual(stored[0].slots.B, []);
  });
});

test("un jugador puede salir del partido aceptado, pero no el creador", async () => {
  const { files, githubFetch } = createStore();
  const cookieU1 = await cookieFor("u1");
  const cookieU2 = await cookieFor("u2");
  await seedMatch(files, {
    id: "m2",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    sport: "tennis",
    format: "singles",
    date: "2026-11-20",
    startTime: "18:00",
    court: "Cancha 1",
    zone: "Aventura / Sunny Isles",
    level: "4.0",
    bestOf: 3,
    slots: { A: ["p1"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: [],
    created: new Date().toISOString()
  });
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const creatorLeaves = await onRequestPatch({
      request: request("https://league.example/api/matches/m2", "PATCH", cookieU1, { action: "leave" }),
      env,
      params: { id: "m2" }
    });
    assert.equal(creatorLeaves.status, 403);

    const playerLeaves = await onRequestPatch({
      request: request("https://league.example/api/matches/m2", "PATCH", cookieU2, { action: "leave" }),
      env,
      params: { id: "m2" }
    });
    assert.equal(playerLeaves.status, 200);
    const left = await playerLeaves.json();
    assert.deepEqual(left.slots.B, []);
    assert.equal(left.status, "open");
  });
});

test("el chat expira cuatro días después del día siguiente al partido", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  await seedMatch(files, {
    id: "m-old",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    slots: { A: ["p1"], B: ["p2"] },
    date: "2026-10-01",
    status: "completed"
  });
  const { onRequestGet, onRequestPost } = await import("../functions/api/matches/[id]/messages.js");
  await withFetch(githubFetch, async () => {
    const read = await onRequestGet({
      request: request("https://league.example/api/matches/m-old/messages", "GET", cookie),
      env,
      params: { id: "m-old" }
    });
    assert.equal(read.status, 410);
    const write = await onRequestPost({
      request: request("https://league.example/api/matches/m-old/messages", "POST", cookie, { text: "Hola" }),
      env,
      params: { id: "m-old" }
    });
    assert.equal(write.status, 410);
  });
});

test("el chat sigue abierto mientras el partido no haya finalizado", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  await seedMatch(files, {
    id: "m-open",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    slots: { A: ["p1"], B: ["p2"] },
    date: "2026-10-01",
    status: "open"
  });
  const { onRequestGet, onRequestPost } = await import("../functions/api/matches/[id]/messages.js");
  await withFetch(githubFetch, async () => {
    const read = await onRequestGet({
      request: request("https://league.example/api/matches/m-open/messages", "GET", cookie),
      env,
      params: { id: "m-open" }
    });
    assert.equal(read.status, 200);
    assert.equal((await read.json()).expiresAt, null);

    const write = await onRequestPost({
      request: request("https://league.example/api/matches/m-open/messages", "POST", cookie, { text: "Hola" }),
      env,
      params: { id: "m-open" }
    });
    assert.equal(write.status, 200);
    assert.equal((await write.json()).text, "Hola");
  });
});

test("crear partido rechaza una hora de fin anterior al inicio", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookie, {
        format: "singles",
        date: "2026-11-20",
        startTime: "18:00",
        endTime: "17:00"
      }),
      env
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "The end time must be after the start time");
  });
});

test("crear partido acepta solo la hora de inicio", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookie, {
        format: "singles",
        date: "2026-11-20",
        startTime: "18:00"
      }),
      env
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).endTime, "");
  });
});

test("el perfil devuelve la posición del ranking y los seguidores", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  files.set("follows.json", encode([{ followerUserId: "u1", targetPlayerId: "p2" }]));
  const { onRequestGet } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestGet({
      request: request("https://league.example/api/players/p2", "GET", cookie),
      env,
      params: { id: "p2" }
    });
    const profile = await response.json();
    assert.equal(profile.ranking, 2);
    assert.equal(profile.points, 2);
    assert.equal(profile.followers, 1);
    assert.equal(profile.following, true);
  });
});

test("el perfil de una jugadora usa su ranking de mujeres, no el puesto global", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  files.set("players.json", encode([
    { id: "m1", userId: "u10", name: "Hombre 1", points: 10, matches: 10 },
    { id: "m2", userId: "u11", name: "Hombre 2", points: 9, matches: 9 },
    { id: "w1", userId: "u20", name: "Mujer 1", points: 8, matches: 8, gender: "mujeres" },
    { id: "w2", userId: "u21", name: "Mujer 2", points: 7, matches: 7, gender: "mujeres" }
  ]));
  const { onRequestGet } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestGet({
      request: request("https://league.example/api/players/w2", "GET", cookie),
      env,
      params: { id: "w2" }
    });
    const profile = await response.json();
    assert.equal(profile.ranking, 2, "segunda dentro del ranking de mujeres");
    assert.equal(profile.rankingGeneral, 4, "cuarta en el ranking global");
    assert.equal(profile.points, 7);
  });
});

test("seguir y dejar de seguir a un jugador persiste en follows.json", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestGet, onRequestPost, onRequestDelete } = await import("../functions/api/follows/index.js");
  await withFetch(githubFetch, async () => {
    const follow = await onRequestPost({
      request: request("https://league.example/api/follows", "POST", cookie, { targetPlayerId: "p2" }),
      env
    });
    assert.equal(follow.status, 200);
    const list = await onRequestGet({
      request: request("https://league.example/api/follows", "GET", cookie),
      env
    });
    assert.deepEqual((await list.json()).map(item => item.targetPlayerId), ["p2"]);

    const profileResponse = await (await import("../functions/api/players/[id].js")).onRequestGet({
      request: request("https://league.example/api/players/p2", "GET", cookie),
      env,
      params: { id: "p2" }
    });
    const profile = await profileResponse.json();
    assert.equal(profile.following, true);
    assert.equal(profile.points, 2);

    const unfollow = await onRequestDelete({
      request: request("https://league.example/api/follows", "DELETE", cookie, { targetPlayerId: "p2" }),
      env
    });
    assert.equal(unfollow.status, 200);
    assert.deepEqual(JSON.parse(atob(files.get("follows.json"))), []);
  });
});

test("finalizar un desafío guarda Partido desafío y suma 1 punto al ganador", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  files.set("ranking2026.json", encode([
    { player: "Ana", points: 0 },
    { player: "Bruno", points: 0 }
  ]));
  await seedMatch(files, {
    id: "m-result",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    format: "singles",
    slots: { A: ["p1"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: [],
    created: new Date().toISOString()
  });
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/matches/m-result", "PATCH", cookie, {
        action: "reportResult",
        score: "6-4, 6-2"
      }),
      env,
      params: { id: "m-result" }
    });
    assert.equal(response.status, 200);
    const match = await response.json();
    assert.equal(match.status, "completed");
    assert.equal(match.result.type, "Partido desafío");
    assert.equal(match.result.source, "desafio");
    assert.equal(match.result.status, "confirmed");
    assert.equal(match.result.winnerId, "p1");
    assert.equal(match.result.loserId, "p2");

    const results = JSON.parse(atob(files.get("results.json")));
    assert.equal(results.length, 1);
    assert.equal(results[0].rankingPointAwarded, true);
    assert.deepEqual(results[0].winnerUserIds, ["u1"]);
    assert.deepEqual(results[0].loserUserIds, ["u2"]);

    const ranking = JSON.parse(atob(files.get("ranking2026.json")));
    assert.equal(ranking.find(entry => entry.player === "Ana").points, 1);
    assert.equal(ranking.find(entry => entry.player === "Bruno").points, 0);

    const duplicate = await onRequestPatch({
      request: request("https://league.example/api/matches/m-result", "PATCH", cookie, {
        action: "reportResult",
        score: "6-4, 6-2"
      }),
      env,
      params: { id: "m-result" }
    });
    assert.equal(duplicate.status, 409);
    assert.equal(JSON.parse(atob(files.get("ranking2026.json"))).find(entry => entry.player === "Ana").points, 1);
  });
});

test("un resultado inválido no cierra el desafío ni crea un registro", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  await seedMatch(files, {
    id: "m-bad-score",
    creatorUserId: "u1",
    slots: { A: ["p1"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: []
  });
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/matches/m-bad-score", "PATCH", cookie, {
        action: "reportResult",
        score: "6-4"
      }),
      env,
      params: { id: "m-bad-score" }
    });
    assert.equal(response.status, 400);
    assert.equal(files.has("results.json"), false);
    assert.equal(JSON.parse(atob(files.get("matches.json")))[0].status, "scheduled");
  });
});

test("el resultado de un desafío en dobles suma 1 punto a cada ganador", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  files.set("ranking2026.json", encode([
    { player: "Ana", points: 0 },
    { player: "Bruno", points: 0 },
    { player: "Carla", points: 0 }
  ]));
  await seedMatch(files, {
    id: "m-doubles",
    creatorUserId: "u1",
    format: "doubles",
    slots: { A: ["p1", "p3"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: []
  });
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/matches/m-doubles", "PATCH", cookie, {
        action: "reportResult",
        score: "4-6, 6-3, 10-8"
      }),
      env,
      params: { id: "m-doubles" }
    });
    assert.equal(response.status, 200);
    const results = JSON.parse(atob(files.get("results.json")));
    assert.deepEqual(results[0].winnerIds, ["p1", "p3"]);
    assert.deepEqual(results[0].loserIds, ["p2"]);
    const ranking = JSON.parse(atob(files.get("ranking2026.json")));
    assert.equal(ranking.find(entry => entry.player === "Ana").points, 1);
    assert.equal(ranking.find(entry => entry.player === "Carla").points, 1);
    assert.equal(ranking.find(entry => entry.player === "Bruno").points, 0);
  });
});

test("el creador puede mover jugadores entre equipos", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  await seedMatch(files, {
    id: "m-order",
    creatorUserId: "u1",
    format: "doubles",
    slots: { A: ["p1"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: []
  });
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const first = await onRequestPatch({
      request: request("https://league.example/api/matches/m-order", "PATCH", cookie, {
        action: "movePlayer",
        playerId: "p2",
        slot: "A"
      }),
      env,
      params: { id: "m-order" }
    });
    assert.equal(first.status, 200);
    const moved = await first.json();
    assert.deepEqual(moved.slots.A, ["p1", "p2"]);
    assert.deepEqual(moved.slots.B, []);

    const second = await onRequestPatch({
      request: request("https://league.example/api/matches/m-order", "PATCH", cookie, {
        action: "movePlayer",
        playerId: "p1",
        slot: "B"
      }),
      env,
      params: { id: "m-order" }
    });
    assert.equal(second.status, 200);
    const swapped = await second.json();
    assert.deepEqual(swapped.slots.A, ["p2"]);
    assert.deepEqual(swapped.slots.B, ["p1"]);
  });
});

test("listar partidos devuelve un partido finalizado al participante que no es creador", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u2");
  await seedMatch(files, {
    id: "m-completed",
    creatorUserId: "u1",
    creatorPlayerId: "p1",
    slots: { A: ["p1"], B: ["p2"] },
    status: "completed",
    pendingRequests: [],
    date: "2026-11-20"
  });
  const { onRequestGet } = await import("../functions/api/matches/index.js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestGet({
      request: request("https://league.example/api/matches", "GET", cookie),
      env
    });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).map(item => item.id), ["m-completed"]);
  });
});

test("el creador puede borrar su desafío y se borran sus mensajes", async () => {
  const { files, githubFetch } = createStore();
  const cookieU1 = await cookieFor("u1");
  const cookieU2 = await cookieFor("u2");
  await seedMatch(files, {
    id: "m-delete",
    creatorUserId: "u1",
    slots: { A: ["p1"], B: ["p2"] },
    status: "scheduled",
    pendingRequests: [],
    dateProposals: []
  });
  files.set("matchMessages.json", encode([
    { id: "msg1", matchId: "m-delete", text: "hola" },
    { id: "msg2", matchId: "m-other", text: "otro" }
  ]));
  const api = await import("../functions/api/matches/[id].js");
  assert.equal(typeof api.onRequestDelete, "function", "Debe existir DELETE /api/matches/:id");

  await withFetch(githubFetch, async () => {
    const denied = await api.onRequestDelete({
      request: request("https://league.example/api/matches/m-delete", "DELETE", cookieU2),
      env,
      params: { id: "m-delete" }
    });
    assert.equal(denied.status, 403);

    const deleted = await api.onRequestDelete({
      request: request("https://league.example/api/matches/m-delete", "DELETE", cookieU1),
      env,
      params: { id: "m-delete" }
    });
    assert.equal(deleted.status, 200);

    const matches = JSON.parse(atob(files.get("matches.json")));
    assert.equal(matches.some(item => item.id === "m-delete"), false);
    const messages = JSON.parse(atob(files.get("matchMessages.json")));
    assert.deepEqual(messages.map(item => item.id), ["msg2"]);
  });
});
