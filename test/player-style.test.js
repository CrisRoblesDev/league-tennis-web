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
      { id: "u2", name: "Bruno", role: "user" }
    ])],
    ["players.json", encode([
      { id: "p1", userId: "u1", name: "Ana" },
      { id: "p2", userId: "u2", name: "Bruno" }
    ])],
    ["challenges.json", encode([])],
    ["tournaments.json", encode([])]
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
  const response = await setSessionResp({ userId }, env, new Request("https://league.example/api/test"));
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

test("el jugador guarda colores, borde, bio, canchas y país con bandera", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  const body = {
    cardColor: "#123456",
    avatarBorder: "#ff0000",
    nameColor: "#00ff00",
    bio: "Juego al fondo",
    courts: "Cancha 1, Cancha 2",
    country: "Argentina"
  };
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, body),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 200);
    const updated = await response.json();
    assert.equal(updated.cardColor, "#123456");
    assert.equal(updated.avatarBorder, "#ff0000");
    assert.equal(updated.nameColor, "#00ff00");
    assert.equal(updated.bio, "Juego al fondo");
    assert.deepEqual(updated.courts, ["Cancha 1", "Cancha 2"]);
    assert.equal(updated.country, "Argentina");
    const stored = JSON.parse(atob(files.get("players.json")));
    assert.equal(stored[0].avatarBorder, "#ff0000");
  });
});

test("rechaza colores inválidos y no permite editar el perfil de otro jugador", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const invalid = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { cardColor: "rojo" }),
      env,
      params: { id: "p1" }
    });
    assert.equal(invalid.status, 400);

    const denied = await onRequestPatch({
      request: request("https://league.example/api/players/p2", "PATCH", cookie, { cardColor: "#123456" }),
      env,
      params: { id: "p2" }
    });
    assert.equal(denied.status, 403);
  });
});

test("el administrador puede editar cualquier jugador, bandera, partidos y puntos incluidos", async () => {
  const { files, githubFetch } = createStore();
  files.set("users.json", encode([
    { id: "u1", name: "Ana", role: "admin" },
    { id: "u2", name: "Bruno", role: "user" }
  ]));
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p2", "PATCH", cookie, {
        name: "Bruno Actualizado", country: "Argentina", matches: 12, manualPoints: 27,
        cardColor: "#abcdef", bio: "Perfil editado por el admin"
      }),
      env,
      params: { id: "p2" }
    });
    assert.equal(response.status, 200);
    const player = await response.json();
    assert.equal(player.name, "Bruno Actualizado");
    assert.equal(player.country, "Argentina");
    assert.equal(player.matches, 12);
    assert.equal(player.manualPoints, 27);

    const rejected = await onRequestPatch({
      request: request("https://league.example/api/players/p2", "PATCH", cookie, { manualPoints: -5 }),
      env,
      params: { id: "p2" }
    });
    assert.equal(rejected.status, 400);
  });
});

test("guarda la textura y la frase identificatoria", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, {
        cardTexture: "lines",
        tagline: "  Sirve con clase.  "
      }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 200);
    const updated = await response.json();
    assert.equal(updated.cardTexture, "lines");
    assert.equal(updated.tagline, "Sirve con clase.");
    const stored = JSON.parse(atob(files.get("players.json")));
    assert.equal(stored[0].cardTexture, "lines");
    assert.equal(stored[0].tagline, "Sirve con clase.");
  });
});

test("rechaza una textura desconocida", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { cardTexture: "rayos" }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});

test("recorta la frase a 60 caracteres", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "A".repeat(75) }),
      env,
      params: { id: "p1" }
    });
    assert.equal((await response.json()).tagline.length, 60);
  });
});

test("guarda una frase vacía como null", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "   " }),
      env,
      params: { id: "p1" }
    });
    assert.equal((await response.json()).tagline, null);
  });
});

test("rechaza una frase con dos oraciones", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "Sirve con clase. Siempre gana." }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});

test("rechaza una frase con salto de línea", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "Sirve con clase.\nSiempre gana" }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});
