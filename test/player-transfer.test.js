import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequestPost as transfer } from "../functions/api/admin/players/transfer.js";
import { onRequestPost as register } from "../functions/api/auth/register.js";

function createGitHubMock() {
  const files = new Map();
  return {
    files,
    fetch: async (input, options = {}) => {
      const url = new URL(input);
      const contentPath = url.pathname.match(/\/contents\/data\/([^/]+)$/);
      if (options.method === "PUT" && contentPath) {
        const body = JSON.parse(options.body);
        files.set(contentPath[1], Buffer.from(body.content, "base64").toString("utf8"));
        return Response.json({ ok: true }, { status: 201 });
      }
      if (contentPath) {
        const file = files.get(contentPath[1]);
        if (!file) return Response.json({ message: "Not Found" }, { status: 404 });
        return Response.json({
          sha: `sha-${contentPath[1]}`,
          content: Buffer.from(file, "utf8").toString("base64")
        });
      }
      if (/\/branches\//.test(url.pathname)) return Response.json({ name: "master" });
      if (/\/repos\/test-owner\/test-repo$/.test(url.pathname)) return Response.json({ name: "test-repo" });
      return Response.json({ message: "Unexpected test request" }, { status: 500 });
    }
  };
}

const SOURCE_USER = "user-src-0001";
const TARGET_USER = "user-dst-0002";
const SOURCE_PLAYER = "player-src-0001";
const TARGET_PLAYER = "player-dst-0002";

function seed(github, overrides = {}) {
  const users = JSON.parse(github.files.get("users.json"));
  users.push({
    id: SOURCE_USER, name: "Cuenta Vieja", email: "vieja@example.com", role: "member",
    level: "3.5", zone: "Aventura / Sunny Isles", photo: "/api/uploads/vieja.jpg",
    phone: "+1 305 000 1111", nationality: "Argentina", membershipActive: true
  });
  users.push({
    id: TARGET_USER, name: "Cuenta Nueva", email: "nueva@example.com", role: "user",
    level: "", zone: "", photo: "", membershipActive: false
  });
  github.files.set("users.json", JSON.stringify(users));

  github.files.set("players.json", JSON.stringify([
    { id: SOURCE_PLAYER, userId: SOURCE_USER, name: "Cuenta Vieja", level: "3.5", zone: "Aventura / Sunny Isles", matches: 3, points: 10, manualPoints: 5, category: "singles", gender: "hombres" },
    { id: TARGET_PLAYER, userId: TARGET_USER, name: "Cuenta Nueva", level: "3.0", zone: "Kendall / Doral", matches: 1, points: 4, manualPoints: 2, category: "singles", gender: "hombres" },
    { id: "player-other-0003", userId: "user-other-0003", name: "Otro Jugador", level: "4.0", zone: "Kendall / Doral", matches: 2, points: 6, category: "singles", gender: "hombres" }
  ]));

  github.files.set("results.json", JSON.stringify([
    { id: "result-1", winnerId: SOURCE_PLAYER, loserId: "player-other-0003", score: "6-4, 6-2", status: "confirmed", reportedBy: "user-admin" },
    { id: "result-2", winnerId: "player-other-0003", loserId: SOURCE_PLAYER, score: "3-6, 6-7", status: "confirmed", reportedBy: "user-admin" }
  ]));

  github.files.set("challenges.json", JSON.stringify([
    { id: "challenge-1", playerId: SOURCE_PLAYER, creatorUserId: SOURCE_USER, availability: "Tarde", status: "accepted", acceptedBy: SOURCE_USER, acceptedPlayerId: SOURCE_PLAYER }
  ]));

  github.files.set("tournaments-reference.json", JSON.stringify([
    {
      id: "t-ref", name: "Copa", stages: [{ id: "st1", name: "Final", kind: "bracket" }],
      participants: [SOURCE_USER, TARGET_USER, "user-other-0003"],
      requests: [SOURCE_USER],
      groupAssignments: { [SOURCE_USER]: "group-1" },
      matches: [{ id: "m1", stageId: "st1", a: SOURCE_USER, b: "user-other-0003", slot: 0 }]
    }
  ]));

  github.files.set("tournaments.json", JSON.stringify([
    { id: "t-legacy", name: "Liga vieja", participants: [SOURCE_USER], matches: [{ id: "lm1", playerAId: SOURCE_USER, playerBId: "user-other-0003" }] }
  ]));

  github.files.set("orders.json", JSON.stringify([
    { id: "order-1", userId: SOURCE_USER, userName: "Cuenta Vieja", amount: 2500, status: "paid" }
  ]));

  for (const [key, value] of Object.entries(overrides)) {
    github.files.set(key, JSON.stringify(value));
  }
}

async function setup(env) {
  const originalFetch = globalThis.fetch;
  const github = createGitHubMock();
  globalThis.fetch = github.fetch;
  const registration = await register({
    request: new Request("https://league.example/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Admin Traspasos",
        email: env.ADMIN_EMAIL,
        password: "a-secure-password",
        level: "3.5",
        zone: "Aventura / Sunny Isles"
      })
    }),
    env
  });
  assert.equal(registration.status, 200);
  const cookie = registration.headers.get("Set-Cookie").split(";")[0];
  seed(github);
  return { originalFetch, github, cookie };
}

function callTransfer(env, cookie, body) {
  return transfer({
    request: new Request("https://league.example/api/admin/players/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body)
    }),
    env
  });
}

function makeEnv() {
  return {
    GITHUB_TOKEN: "test-token",
    GITHUB_OWNER: "test-owner",
    GITHUB_REPO: "test-repo",
    GITHUB_BRANCH: "master",
    SESSION_SECRET: "test-session-secret-with-more-than-32-characters",
    ADMIN_EMAIL: "admin@example.com"
  };
}

test("traspasa perfil, historial, main draw, desafíos y compras al jugador destino", async () => {
  const env = makeEnv();
  const { originalFetch, github, cookie } = await setup(env);
  try {
    const response = await callTransfer(env, cookie, {
      sourcePlayerId: SOURCE_PLAYER,
      targetPlayerId: TARGET_PLAYER
    });
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    assert.equal(payload.moved.points, 10);
    assert.equal(payload.moved.matches, 3);
    assert.equal(payload.moved.results, 2);

    const players = JSON.parse(github.files.get("players.json"));
    assert.equal(players.some(player => player.id === SOURCE_PLAYER), false, "el perfil de origen debe eliminarse");
    const target = players.find(player => player.id === TARGET_PLAYER);
    assert.equal(target.points, 14);
    assert.equal(target.matches, 4);
    assert.equal(target.manualPoints, 7);

    const results = JSON.parse(github.files.get("results.json"));
    assert.equal(results[0].winnerId, TARGET_PLAYER);
    assert.equal(results[1].loserId, TARGET_PLAYER);
    assert.equal(results[0].reportedBy, "user-admin", "la auditoría del admin no se toca");

    const challenges = JSON.parse(github.files.get("challenges.json"));
    assert.equal(challenges[0].playerId, TARGET_PLAYER);
    assert.equal(challenges[0].acceptedPlayerId, TARGET_PLAYER);
    assert.equal(challenges[0].creatorUserId, TARGET_USER);
    assert.equal(challenges[0].acceptedBy, TARGET_USER);

    const orders = JSON.parse(github.files.get("orders.json"));
    assert.equal(orders[0].userId, TARGET_USER);

    const users = JSON.parse(github.files.get("users.json"));
    assert.equal(users.some(user => user.id === SOURCE_USER), false, "la cuenta de origen debe eliminarse");
    const targetUser = users.find(user => user.id === TARGET_USER);
    assert.equal(targetUser.photo, "/api/uploads/vieja.jpg");
    assert.equal(targetUser.phone, "+1 305 000 1111");
    assert.equal(targetUser.nationality, "Argentina");
    assert.equal(targetUser.membershipActive, true);
    assert.equal(targetUser.role, "member");
    assert.equal(targetUser.name, "Cuenta Nueva", "el nombre del destino no se sobrescribe");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("el main draw queda sin duplicados y conserva la asignación de grupo", async () => {
  const env = makeEnv();
  const { originalFetch, github, cookie } = await setup(env);
  try {
    const response = await callTransfer(env, cookie, {
      sourcePlayerId: SOURCE_PLAYER,
      targetPlayerId: TARGET_PLAYER
    });
    assert.equal(response.status, 200);

    const [reference] = JSON.parse(github.files.get("tournaments-reference.json"));
    assert.deepEqual(reference.participants, [TARGET_USER, "user-other-0003"]);
    assert.deepEqual(reference.requests, [TARGET_USER]);
    assert.equal(reference.matches[0].a, TARGET_USER);
    assert.equal(reference.groupAssignments[TARGET_USER], "group-1");
    assert.equal(SOURCE_USER in reference.groupAssignments, false);

    const [legacy] = JSON.parse(github.files.get("tournaments.json"));
    assert.deepEqual(legacy.participants, [TARGET_USER]);
    assert.equal(legacy.matches[0].playerAId, TARGET_USER);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rechaza traspasos inválidos sin tocar los datos", async () => {
  const env = makeEnv();
  const { originalFetch, github, cookie } = await setup(env);
  try {
    const same = await callTransfer(env, cookie, { sourcePlayerId: SOURCE_PLAYER, targetPlayerId: SOURCE_PLAYER });
    assert.equal(same.status, 400);

    const missing = await callTransfer(env, cookie, { sourcePlayerId: SOURCE_PLAYER, targetPlayerId: "player-inexistente" });
    assert.equal(missing.status, 404);

    const users = JSON.parse(github.files.get("users.json"));
    users.find(user => user.id === SOURCE_USER).role = "admin";
    github.files.set("users.json", JSON.stringify(users));
    const adminSource = await callTransfer(env, cookie, { sourcePlayerId: SOURCE_PLAYER, targetPlayerId: TARGET_PLAYER });
    assert.equal(adminSource.status, 409);

    users.find(user => user.id === SOURCE_USER).role = "member";
    github.files.set("users.json", JSON.stringify(users));
    github.files.set("results.json", JSON.stringify([
      { id: "result-3", winnerId: SOURCE_PLAYER, loserId: TARGET_PLAYER, score: "6-1, 6-0", status: "confirmed" }
    ]));
    const headToHead = await callTransfer(env, cookie, { sourcePlayerId: SOURCE_PLAYER, targetPlayerId: TARGET_PLAYER });
    assert.equal(headToHead.status, 409);

    const players = JSON.parse(github.files.get("players.json"));
    assert.equal(players.some(player => player.id === SOURCE_PLAYER), true, "un traspaso rechazado no borra el perfil");
    assert.equal(players.find(player => player.id === TARGET_PLAYER).points, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("traspasa un perfil huérfano que ya no tiene cuenta de usuario", async () => {
  const env = makeEnv();
  const { originalFetch, github, cookie } = await setup(env);
  try {
    const users = JSON.parse(github.files.get("users.json"));
    github.files.set("users.json", JSON.stringify(users.filter(user => user.id !== SOURCE_USER)));

    const response = await callTransfer(env, cookie, {
      sourcePlayerId: SOURCE_PLAYER,
      targetPlayerId: TARGET_PLAYER
    });
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    assert.equal(payload.moved.points, 10);
    assert.equal(payload.deletedUserId, null, "sin cuenta no hay usuario que borrar");

    const players = JSON.parse(github.files.get("players.json"));
    assert.equal(players.some(player => player.id === SOURCE_PLAYER), false);
    assert.equal(players.find(player => player.id === TARGET_PLAYER).points, 14);

    const remaining = JSON.parse(github.files.get("users.json"));
    assert.equal(remaining.length, users.length - 1, "no se borra ninguna cuenta más");
  } finally {
    originalFetch && (globalThis.fetch = originalFetch);
  }
});

test("si el destino no tiene cuenta, el perfil destino adopta la cuenta de origen", async () => {
  const env = makeEnv();
  const { originalFetch, github, cookie } = await setup(env);
  try {
    const users = JSON.parse(github.files.get("users.json"));
    github.files.set("users.json", JSON.stringify(users.filter(user => user.id !== TARGET_USER)));

    const response = await callTransfer(env, cookie, {
      sourcePlayerId: SOURCE_PLAYER,
      targetPlayerId: TARGET_PLAYER
    });
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    assert.equal(payload.deletedUserId, null, "la cuenta de origen no se borra: la adopta el destino");

    const players = JSON.parse(github.files.get("players.json"));
    assert.equal(players.some(player => player.id === SOURCE_PLAYER), false);
    const target = players.find(player => player.id === TARGET_PLAYER);
    assert.equal(target.userId, SOURCE_USER);
    assert.equal(target.points, 14);

    const remaining = JSON.parse(github.files.get("users.json"));
    assert.equal(remaining.some(user => user.id === SOURCE_USER), true, "la cuenta sigue existiendo");

    const [reference] = JSON.parse(github.files.get("tournaments-reference.json"));
    assert.deepEqual(reference.participants, [SOURCE_USER, TARGET_USER, "user-other-0003"].filter(id => id !== TARGET_USER));
    assert.equal(reference.matches[0].a, SOURCE_USER);
  } finally {
    originalFetch && (globalThis.fetch = originalFetch);
  }
});

test("el módulo Jugadores ofrece el fix para traspasar datos", () => {
  const source = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
  assert.match(source, />Fix Traspasar datos</);
  assert.match(source, /id="adminPlayerTransferForm"/);
  assert.match(source, /<select name="sourcePlayerId"/);
  assert.match(source, /<select name="targetPlayerId"/);
  assert.match(source, /adminPlayerTransferForm"\)\?\.addEventListener\("submit", saveAdminPlayerTransfer\)/);
  assert.match(source, /api\("\/api\/admin\/players\/transfer"/);
  assert.match(source, /window\.confirm\(`¿Traspasar todos los datos de \$\{source\.name\} a \$\{target\.name\}/);
  assert.match(source, /function updatePlayerTransferPreview\(\)/);
  assert.match(source, /function playerTransferAccountNote\(/);
  assert.match(source, /no tiene cuenta de usuario: solo se moverá su historial/);
});
