import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function fakeElement() {
  return {
    hidden: false,
    innerHTML: "",
    textContent: "",
    dataset: {},
    attributes: {},
    listeners: {},
    addEventListener(type, handler) {
      (this.listeners[type] ||= []).push(handler);
    },
    contains() { return true; },
    classList: { toggle() {}, add() {}, remove() {} },
    querySelectorAll: () => [],
    setAttribute(name, value) { this.attributes[name] = value; },
    scrollIntoView() {},
    focus() {},
    checkValidity: () => true
  };
}

test("el historial del perfil en Desafíos / Partner incluye los torneos confirmados", async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const profile = {
    id: "p1", userId: "u1", name: "Ana Torres", category: "singles",
    level: "4.0", zone: "Aventura", points: 12, matches: 3
  };
  const results = [
    {
      id: "r-torneo", status: "confirmed", tournamentId: "t1", matchId: "m1",
      score: "6-4, 6-2", playedAt: "2026-12-04",
      winnerId: "player-rival", loserId: "p1",
      winnerIds: ["player-rival"], loserIds: ["p1"],
      winnerUserIds: ["u2"], loserUserIds: ["u1"],
      winnerNames: ["Rival Uno"], loserNames: ["Ana Torres"]
    },
    {
      id: "r-desafio", status: "confirmed", source: "desafio", type: "Partido desafío",
      score: "7-5, 6-3", playedAt: "2026-12-01",
      winnerUserIds: ["u1"], loserUserIds: ["u3"],
      winnerNames: ["Ana Torres"], loserNames: ["Beto Ruiz"]
    },
    {
      id: "r-pendiente", status: "pending", tournamentId: "t1", matchId: "m2",
      score: "6-0, 6-0", playedAt: "2026-12-05",
      winnerUserIds: ["u1"], loserUserIds: ["u4"],
      winnerNames: ["Ana Torres"], loserNames: ["Pendiente Pending"]
    }
  ];
  const reference = {
    users: [
      { id: "u1", name: "Ana Torres" },
      { id: "u2", name: "Rival Uno" },
      { id: "u5", name: "Carla Mendez" }
    ],
    tournaments: [{
      id: "t1", name: "Round Robin", date: "2026-12-02",
      matches: [
        // Misma tarjeta que el resultado guardado: no se duplica.
        { id: "m1", a: "u1", b: "u2", sa: 0, sb: 2, score: "4-6, 3-6" },
        // Partido jugado sin resultado guardado en /api/results.
        { id: "m3", a: "u1", b: "u5", sa: 2, sb: 0, score: "6-3, 6-1" }
      ]
    }]
  };
  const calls = [];

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async endpoint => {
      calls.push(endpoint);
      if (endpoint === "/api/players/p1") return profile;
      if (endpoint === "/api/results") return results;
      if (endpoint === "/api/tournaments") return reference;
      if (endpoint === "/api/matches") return [];
      return [];
    },
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal() {}
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: () => [],
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  const detailView = get("matchDetailView");
  get("matchListView").listeners.click.forEach(handler =>
    handler({ target: { closest: () => ({ dataset: { matchAction: "profile", id: "p1" } }) } }));
  for (let i = 0; i < 8; i += 1) await Promise.resolve();

  assert.ok(calls.includes("/api/results"), "consulta los resultados");
  assert.match(detailView.innerHTML, /Historial/);
  // Torneo confirmado: aparece con su etiqueta, rival y marcador.
  assert.match(detailView.innerHTML, /Torneo/);
  assert.match(detailView.innerHTML, /Rival Uno/);
  assert.match(detailView.innerHTML, /6-4, 6-2/);
  // Desafío confirmado: sigue apareciendo.
  assert.match(detailView.innerHTML, /Partido desafío/);
  assert.match(detailView.innerHTML, /Beto Ruiz/);
  // Los pendientes no cuentan como historial.
  assert.doesNotMatch(detailView.innerHTML, /Pendiente Pending/);
  assert.doesNotMatch(detailView.innerHTML, /No hay resultados registrados/);
  // Tarjeta de torneo jugada sin resultado guardado: aparece en el historial.
  assert.match(detailView.innerHTML, /Carla Mendez/);
  assert.match(detailView.innerHTML, /6-3, 6-1/);
  // La tarjeta que ya existía como resultado no se duplica.
  assert.equal((detailView.innerHTML.match(/Rival Uno/g) || []).length, 1);
  assert.doesNotMatch(detailView.innerHTML, /4-6, 3-6/);
});

test("el historial usa el nombre cuando el perfil no tiene cuenta vinculada", async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const profile = { id: "p9", name: "Sin Cuenta", category: "singles", level: "3.5" };
  const results = [{
    id: "r1", status: "confirmed", tournamentId: "t2",
    score: "6-1, 6-1", playedAt: "2026-12-02",
    winnerUserIds: [], loserUserIds: [],
    winnerNames: ["Sin Cuenta"], loserNames: ["Otro Jugador"]
  }];

  globalThis.currentUser = null;
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async endpoint => {
      if (endpoint === "/api/players/p9") return profile;
      if (endpoint === "/api/results") return results;
      if (endpoint === "/api/tournaments") return { tournaments: [], users: [] };
      return [];
    },
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal() {}
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: () => [],
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  const detailView = get("matchDetailView");
  get("matchListView").listeners.click.forEach(handler =>
    handler({ target: { closest: () => ({ dataset: { matchAction: "profile", id: "p9" } }) } }));
  for (let i = 0; i < 8; i += 1) await Promise.resolve();

  assert.match(detailView.innerHTML, /Otro Jugador/);
  assert.match(detailView.innerHTML, /6-1, 6-1/);
});
