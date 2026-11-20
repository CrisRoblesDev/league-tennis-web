import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function loadProfileMatchesFunction() {
  const source = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
  const start = source.indexOf("async function loadProfileMatches()");
  const end = source.indexOf("\nasync function loadProfilePendingResults()", start);
  assert.notEqual(start, -1, "No se encontró loadProfileMatches en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de loadProfileMatches en public/main.js");
  return new Function(
    "api",
    "players",
    "currentUser",
    "document",
    "escapeHtml",
    `${source.slice(start, end)}\nreturn loadProfileMatches;`
  );
}

test("el perfil muestra partidos de torneos de referencia y del torneo legacy", async () => {
  const currentUser = { id: "user-ana" };
  const players = [{ id: "player-ana", userId: "user-ana" }];
  const requested = [];
  const api = async endpoint => {
    requested.push(endpoint);
    if (endpoint === "/api/tournament") {
      return {
        tournaments: [{
          title: "Torneo Mensual",
          month: "2026-11",
          status: "programado",
          round: "Cuartos de final",
          matches: [{
            playerAId: "player-ana",
            playerBId: "player-carlos",
            playerAName: "Ana",
            playerBName: "Carlos",
            score: "6-2"
          }]
        }]
      };
    }
    if (endpoint === "/api/tournaments") {
      return {
        currentUserId: "user-ana",
        users: [
          { id: "user-ana", name: "Ana" },
          { id: "user-beto", name: "Beto" }
        ],
        tournaments: [{
          id: "tournament-1",
          name: "Torneo Primavera",
          status: "en proceso",
          participants: ["user-ana", "user-beto"],
          requests: [],
          stages: [{ id: "stage-1", name: "Semifinal" }],
          matches: [{
            id: "match-1",
            stageId: "stage-1",
            a: "user-ana",
            b: "user-beto",
            sa: 1,
            sb: 2,
            score: "3-6, 6-2, 10-5",
            cardNo: 1
          }]
        }]
      };
    }
    throw new Error(`Endpoint inesperado: ${endpoint}`);
  };
  const container = { innerHTML: "" };
  const document = {
    getElementById: id => id === "profileMatchesList" ? container : null
  };
  const escapeHtml = value => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

  const loadProfileMatches = loadProfileMatchesFunction()(
    api,
    players,
    currentUser,
    document,
    escapeHtml
  );
  await loadProfileMatches();

  assert.ok(requested.includes("/api/tournaments"), "Debe consultar los torneos de referencia");
  assert.match(container.innerHTML, /Torneo Mensual/);
  assert.match(container.innerHTML, /Carlos/);
  assert.match(container.innerHTML, /Torneo Primavera/);
  assert.match(container.innerHTML, /Beto/);
  assert.match(container.innerHTML, /3-6, 6-2, 10-5/);
  assert.doesNotMatch(container.innerHTML, /No tienes partidos asignados/);
});

test("muestra partidos de referencia si falla el torneo legacy y no hay perfil de jugador", async () => {
  const api = async endpoint => {
    if (endpoint === "/api/tournament") throw new Error("Legacy caído");
    if (endpoint === "/api/tournaments") {
      return {
        users: [{ id: "user-ana", name: "Ana" }, { id: "user-beto", name: "Beto" }],
        tournaments: [{
          name: "Torneo Primavera",
          status: "en proceso",
          participants: ["user-ana", "user-beto"],
          stages: [{ id: "stage-1", name: "Semifinal" }],
          matches: [{ stageId: "stage-1", a: "user-ana", b: "user-beto", sa: 6, sb: 4 }]
        }]
      };
    }
    throw new Error(`Endpoint inesperado: ${endpoint}`);
  };
  const container = { innerHTML: "" };
  const document = { getElementById: id => id === "profileMatchesList" ? container : null };
  const escapeHtml = value => String(value ?? "");
  const loadProfileMatches = loadProfileMatchesFunction()(
    api,
    [],
    { id: "user-ana" },
    document,
    escapeHtml
  );

  await loadProfileMatches();

  assert.match(container.innerHTML, /Torneo Primavera/);
  assert.match(container.innerHTML, /Beto/);
  assert.doesNotMatch(container.innerHTML, /No se pudieron cargar/);
});

test("muestra error solo si fallan ambas fuentes", async () => {
  const api = async () => { throw new Error("Sin conexión"); };
  const container = { innerHTML: "" };
  const document = { getElementById: id => id === "profileMatchesList" ? container : null };
  const loadProfileMatches = loadProfileMatchesFunction()(
    api,
    [],
    { id: "user-ana" },
    document,
    value => String(value ?? "")
  );

  await loadProfileMatches();

  assert.match(container.innerHTML, /No se pudieron cargar los partidos: Sin conexión/);
});

test("Mis partidos incluye los desafíos registrados como Partido desafío", async () => {
  const currentUser = { id: "user-ana" };
  const players = [{ id: "player-ana", userId: "user-ana" }];
  const api = async endpoint => {
    if (endpoint === "/api/tournament") return { tournaments: [] };
    if (endpoint === "/api/tournaments") return { users: [], tournaments: [] };
    if (endpoint === "/api/results") return [{
      id: "result-1",
      source: "desafio",
      type: "Partido desafío",
      status: "confirmed",
      score: "6-4, 6-2",
      playedAt: "2026-11-18T10:00:00.000Z",
      winnerUserIds: ["user-ana"],
      loserUserIds: ["user-beto"],
      winnerNames: ["Ana"],
      loserNames: ["Beto"]
    }];
    throw new Error(`Endpoint inesperado: ${endpoint}`);
  };
  const container = { innerHTML: "" };
  const document = { getElementById: id => id === "profileMatchesList" ? container : null };
  const loadProfileMatches = loadProfileMatchesFunction()(
    api,
    players,
    currentUser,
    document,
    value => String(value ?? "")
  );

  await loadProfileMatches();

  assert.match(container.innerHTML, /Partido desafío/);
  assert.match(container.innerHTML, /Beto/);
  assert.match(container.innerHTML, /6-4, 6-2/);
  assert.doesNotMatch(container.innerHTML, /No tienes partidos asignados/);
});
