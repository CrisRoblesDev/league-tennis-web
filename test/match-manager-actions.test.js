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
    classList: {
      toggles: [],
      toggle(name, force) { this.toggles.push([name, force]); },
      add(name) { this.toggles.push([name, true]); },
      remove() {}
    },
    querySelectorAll: () => [],
    setAttribute(name, value) { this.attributes[name] = value; },
    scrollIntoView() {},
    focus() {},
    checkValidity: () => true
  };
}

function setup(api) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const tabs = ["mine", "open", "players"].map(name => {
    const tab = fakeElement();
    tab.dataset.matchTab = name;
    return tab;
  });
  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api,
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal() {}
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: selector => selector === "[data-match-tab]" ? tabs : [],
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };
  return { get, tab: name => tabs.find(tab => tab.dataset.matchTab === name) };
}

function load() {
  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
}

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

const openMatch = {
  id: "m1",
  creatorUserId: "u2",
  creatorPlayerId: "p2",
  format: "singles",
  date: "2026-12-01",
  startTime: "18:00",
  endTime: "20:00",
  zone: "Kendall / Doral",
  status: "open",
  slots: { A: ["p2"], B: [] },
  pendingRequests: [],
  dateProposals: [],
  notes: "Lleva pelotas nuevas"
};

test("un partido con solicitud pendiente aparece en Mis partidos", async () => {
  const requested = { ...openMatch, id: "m3", pendingRequests: ["p1"] };
  const { get } = setup(async (endpoint) => {
    if (endpoint === "/api/matches") return [requested];
    if (endpoint === "/api/players") return [
      { id: "p1", userId: "u1", name: "Yo", category: "singles", level: "4.0" },
      { id: "p2", userId: "u2", name: "Rival", category: "singles", level: "4.0" }
    ];
    return [];
  });
  load();
  await flush();

  const listView = get("matchListView");
  assert.match(listView.innerHTML, /data-match-action="detail" data-id="m3"/);
  assert.doesNotMatch(listView.innerHTML, /data-match-action="join" data-id="m3"/);
});

test("solicitar plaza desde la tarjeta envía el PATCH con el id de la tarjeta", async () => {
  const calls = [];
  const { get, tab } = setup(async (endpoint, options = {}) => {
    const method = options.method || "GET";
    calls.push({ endpoint, method, body: options.body });
    if (method === "PATCH") return { ...openMatch, pendingRequests: ["p1"] };
    if (endpoint === "/api/matches") return [openMatch];
    if (endpoint === "/api/players") return [
      { id: "p1", userId: "u1", name: "Yo", category: "singles", level: "4.0" },
      { id: "p2", userId: "u2", name: "Rival", category: "singles", level: "4.0" }
    ];
    return [];
  });
  load();
  await flush();

  tab("open").listeners.click.forEach(handler => handler());
  const listView = get("matchListView");
  assert.match(listView.innerHTML, /data-match-action="join" data-id="m1"/);
  listView.listeners.click.forEach(handler =>
    handler({ target: { closest: () => ({ dataset: { matchAction: "join", id: "m1" } }) } }));
  await flush();

  const patch = calls.find(call => call.method === "PATCH");
  assert.ok(patch, "no se envió ningún PATCH al solicitar plaza");
  assert.equal(patch.endpoint, "/api/matches/m1");
  assert.deepEqual(JSON.parse(patch.body), { action: "join" });
});

test("aceptar una solicitud en la tarjeta usa el id de esa tarjeta", async () => {
  const calls = [];
  const owned = { ...openMatch, id: "m2", creatorUserId: "u1", pendingRequests: ["p2"] };
  const { get } = setup(async (endpoint, options = {}) => {
    const method = options.method || "GET";
    calls.push({ endpoint, method, body: options.body });
    if (method === "PATCH") return { ...owned, pendingRequests: [] };
    if (endpoint === "/api/matches") return [owned];
    if (endpoint === "/api/players") return [
      { id: "p1", userId: "u1", name: "Yo", category: "singles", level: "4.0" },
      { id: "p2", userId: "u2", name: "Rival", category: "singles", level: "4.0" }
    ];
    return [];
  });
  load();
  await flush();

  const listView = get("matchListView");
  listView.listeners.click.forEach(handler =>
    handler({ target: { closest: () => ({ dataset: { matchAction: "accept", id: "m2" } }) } }));
  await flush();

  const patch = calls.find(call => call.method === "PATCH");
  assert.ok(patch, "no se envió ningún PATCH al aceptar la solicitud");
  assert.equal(patch.endpoint, "/api/matches/m2");
  assert.deepEqual(JSON.parse(patch.body), { action: "acceptJoin" });
});
