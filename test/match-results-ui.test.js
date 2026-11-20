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
    value: "",
    scrollLeft: 0,
    clientWidth: 300,
    dataset: {},
    listeners: {},
    addEventListener(type, handler) {
      (this.listeners[type] ||= []).push(handler);
    },
    contains() { return true; },
    classList: {
      toggle() {},
      add() {},
      remove() {}
    },
    querySelectorAll: () => [],
    setAttribute() {},
    scrollIntoView() {},
    focus() {},
    checkValidity: () => true
  };
}

function setup({ players = [], matches = [], results = [], profile = null } = {}) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const playersTab = fakeElement();
  playersTab.dataset.matchTab = "players";
  const calls = [];

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async (endpoint, options = {}) => {
      calls.push({ endpoint, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null });
      if (endpoint === "/api/matches") return matches;
      if (endpoint === "/api/players") return players;
      if (endpoint.startsWith("/api/players/")) return profile || {};
      if (endpoint === "/api/results") return results;
      if (endpoint === "/api/follows") return [];
      if (endpoint.startsWith("/api/matches/")) return matches[0] || {};
      return {};
    },
    leagueI18n: { translate: value => value, locale: "es" },
    showToast() {},
    openModal() {},
    matchMedia: () => ({ matches: false })
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: selector => selector.includes("data-match-tab") ? [playersTab] : [],
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  return { elements, get, playersTab, calls };
}

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};

test("Jugadores busca por nombre y filtra la lista", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo", category: "singles" },
    { id: "p2", userId: "u2", name: "Ana", category: "singles" },
    { id: "p3", userId: "u3", name: "Beto", category: "singles" }
  ];
  const { get, playersTab } = setup({ players });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());
  const listView = get("matchListView");
  assert.match(listView.innerHTML, /Ana/);
  assert.match(listView.innerHTML, /Beto/);

  const search = get("matchPlayerSearch");
  assert.equal(search.hidden, false);
  assert.equal(get("matchFilterBar").hidden, false, "La barra del buscador debe estar visible");
  search.value = "ana";
  search.listeners.input.forEach(handler => handler());

  assert.match(listView.innerHTML, /Ana/);
  assert.doesNotMatch(listView.innerHTML, /Beto/);
});

test("el creador mueve un jugador entre equipos al tocar el destino", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "scheduled",
    slots: { A: ["p1"], B: ["p2"] }
  }];
  const { get, calls } = setup({ players, matches });
  await flush();
  window.MatchManager.openDetail("m1");
  const detailView = get("matchDetailView");

  detailView.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "pickPlayer", player: "p2", slot: "B", index: "0" } }) }
  }));
  assert.match(detailView.innerHTML, /is-picked/);

  detailView.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "dropPlayer", slot: "A" } }) }
  }));

  const move = calls.find(call => call.body?.action === "movePlayer");
  assert.ok(move, "Debe enviar la acción movePlayer");
  assert.equal(move.body.playerId, "p2");
  assert.equal(move.body.slot, "A");
});

test("el creador mueve un jugador al tocar una fila del equipo destino", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "scheduled",
    slots: { A: ["p1"], B: ["p2"] }
  }];
  const { get, calls } = setup({ players, matches });
  await flush();
  window.MatchManager.openDetail("m1");
  const detailView = get("matchDetailView");
  const click = dataset => detailView.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset }) }
  }));

  click({ matchAction: "pickPlayer", player: "p2", slot: "B", index: "0" });
  click({ matchAction: "pickPlayer", player: "p1", slot: "A", index: "0", dropSlot: "A", dropIndex: "0" });

  const move = calls.find(call => call.body?.action === "movePlayer");
  assert.ok(move, "Debe enviar la acción movePlayer al tocar la fila destino");
  assert.equal(move.body.playerId, "p2");
  assert.equal(move.body.slot, "A");
});

test("el perfil de jugador muestra el Historial de desafíos con control deslizante", async () => {
  const profile = {
    id: "p2", userId: "u2", name: "Ana", category: "singles", level: "4.0"
  };
  const results = [{
    id: "r1", source: "desafio", type: "Partido desafío", score: "6-4, 6-2",
    winnerUserIds: ["u2"], loserUserIds: ["u1"],
    winnerNames: ["Ana"], loserNames: ["Luis"], created: "2026-11-18T10:00:00.000Z"
  }];
  const { get } = setup({ players: [profile], results, profile });
  await flush();
  get("matchListView").listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "profile", id: "p2" } }) }
  }));
  await flush();

  const detailView = get("matchDetailView");
  assert.match(detailView.innerHTML, /Historial/);
  assert.match(detailView.innerHTML, /Partido desafío/);
  assert.match(detailView.innerHTML, /matchHistoryTrack/);
  assert.match(detailView.innerHTML, /data-match-action="historyNext"/);

  const track = get("matchHistoryTrack");
  detailView.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "historyNext" } }) }
  }));
  assert.ok(track.scrollLeft > 0);
});
