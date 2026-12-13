import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function loadProfileHistoryFunctions() {
  const source = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
  const start = source.indexOf("function resultTypeLabel(");
  const end = source.indexOf("\nasync function respondProfilePending", start);
  assert.notEqual(start, -1, "No se encontró resultTypeLabel en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de loadProfileHistory en public/main.js");
  return new Function(
    "api",
    "currentUser",
    "document",
    "escapeHtml",
    "formatLocalDate",
    `${source.slice(start, end)}\nreturn { resultTypeLabel, loadProfileHistory };`
  );
}

function setup(results, reference = { tournaments: [], users: [] }) {
  const track = { innerHTML: "" };
  const document = {
    getElementById(id) {
      if (id === "profileHistoryList") return track;
      return null;
    }
  };
  const api = async endpoint => {
    if (endpoint === "/api/results") return results;
    if (endpoint === "/api/tournaments") return reference;
    return [];
  };
  const functions = loadProfileHistoryFunctions()(
    api,
    { id: "u1" },
    document,
    value => String(value ?? ""),
    value => String(value ?? "")
  );
  return { track, ...functions };
}

test("el Historial del perfil muestra desafíos y torneos confirmados del jugador", async () => {
  const results = [
    {
      id: "r1",
      source: "desafio",
      type: "Partido desafío",
      status: "confirmed",
      score: "6-4, 6-2",
      winnerUserIds: ["u1"],
      loserUserIds: ["u2"],
      winnerNames: ["Ana"],
      loserNames: ["Beto"]
    },
    {
      id: "r2",
      source: "torneo",
      tournamentId: "t1",
      status: "confirmed",
      score: "6-1",
      winnerUserIds: ["u1"],
      loserUserIds: ["u3"],
      winnerNames: ["Ana"],
      loserNames: ["Carlos"]
    }
  ];
  const { track, loadProfileHistory } = setup(results);

  await loadProfileHistory();

  assert.match(track.innerHTML, /Partido desafío/);
  assert.match(track.innerHTML, /Beto/);
  assert.match(track.innerHTML, /6-4, 6-2/);
  // Los partidos de torneo también son parte del historial del jugador.
  assert.match(track.innerHTML, /Torneo/);
  assert.match(track.innerHTML, /Carlos/);
  assert.match(track.innerHTML, /6-1/);
});

test("el Historial suma las tarjetas de torneo jugadas sin resultado guardado", async () => {
  const reference = {
    users: [
      { id: "u1", name: "Ana" },
      { id: "u5", name: "Carla" },
      { id: "u6", name: "Dani" }
    ],
    tournaments: [{
      id: "t1", name: "Round Robin", date: "2026-12-01",
      matches: [
        { id: "m1", a: "u1", b: "u6", sa: 0, sb: 2, score: "4-6, 3-6" },
        { id: "m2", a: "u1", b: "u5", sa: 2, sb: 0, score: "6-3, 6-1" },
        { id: "m3", a: "u1", b: "u6", sa: null, sb: null, date: "" }
      ]
    }]
  };
  const { track, loadProfileHistory } = setup([], reference);
  await loadProfileHistory();

  // El partido jugado aparece como Torneo, con rival y marcador.
  assert.match(track.innerHTML, /Torneo/);
  assert.match(track.innerHTML, /Carla/);
  assert.match(track.innerHTML, /6-3, 6-1/);
  // La derrota también se muestra, con su marcador.
  assert.match(track.innerHTML, /Dani/);
  assert.match(track.innerHTML, /4-6, 3-6/);
  assert.doesNotMatch(track.innerHTML, /No hay resultados registrados/);
});

test("el Historial no duplica un partido que ya está guardado como resultado", async () => {
  const results = [{
    id: "r1", status: "confirmed", tournamentId: "t1", matchId: "m1",
    score: "6-0, 6-0", playedAt: "2026-12-04",
    winnerUserIds: ["u1"], loserUserIds: ["u2"],
    winnerNames: ["Ana"], loserNames: ["Beto"]
  }];
  const reference = {
    users: [{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }],
    tournaments: [{ id: "t1", name: "Torneo", matches: [{ id: "m1", a: "u1", b: "u2", sa: 2, sb: 0, score: "6-1, 6-1" }] }]
  };
  const { track, loadProfileHistory } = setup(results, reference);
  await loadProfileHistory();

  assert.equal((track.innerHTML.match(/Beto/g) || []).length, 1);
  assert.match(track.innerHTML, /6-0, 6-0/);
  assert.doesNotMatch(track.innerHTML, /6-1, 6-1/);
});

test("el historial se presenta en una lista vertical sin desbordamiento horizontal", () => {
  const stylesheet = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  const trackRule = stylesheet.match(/\.match-history-track,\s*\.profile-history-track\s*\{([^}]+)\}/);

  assert.ok(trackRule, "Debe existir una regla compartida para las dos listas de historial");
  assert.match(trackRule[1], /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(trackRule[1], /overflow-x:\s*(auto|scroll)/);
});

test("la etiqueta de Resultados distingue desafíos de torneos", () => {
  const { resultTypeLabel } = setup([]);

  assert.equal(resultTypeLabel({ source: "desafio" }), "Partido desafío");
  assert.equal(resultTypeLabel({ type: "Partido desafío" }), "Partido desafío");
  assert.equal(resultTypeLabel({ tournamentId: "t1" }), "Torneo");
});
