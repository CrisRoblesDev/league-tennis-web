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
    listeners: {},
    addEventListener(type, handler) {
      (this.listeners[type] ||= []).push(handler);
    },
    contains() { return true; },
    classList: { toggle() {} },
    setAttribute() {},
    scrollIntoView() {}
  };
}

test("el perfil permanece abierto y actualiza el botón al dejar de seguir", async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const profile = {
    id: "p2", name: "Rival Uno", category: "singles", level: "4.0",
    zone: "Norte", points: 2, matches: 3, following: false
  };
  const calls = [];
  let following = false;

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async (endpoint, options = {}) => {
      const method = options.method || "GET";
      calls.push({ endpoint, method });
      if (endpoint === "/api/matches") return [];
      if (endpoint === "/api/players") return [profile];
      if (endpoint === "/api/players/p2") return { ...profile, following };
      if (endpoint === "/api/follows") {
        if (method === "POST") following = true;
        if (method === "DELETE") following = false;
        return [];
      }
      return {};
    },
    leagueI18n: { translate: value => value },
    showToast() {}
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: () => [],
    addEventListener() {},
    visibilityState: "visible"
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  const listView = get("matchListView");
  const detailView = get("matchDetailView");
  const click = async (element, dataset) => {
    element.listeners.click.forEach(handler => handler({ target: { closest: () => ({ dataset }) } }));
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  };
  await click(listView, { matchAction: "profile", id: "p2" });
  assert.equal(detailView.hidden, false);
  assert.match(detailView.innerHTML, /Rival Uno/);
  assert.match(detailView.innerHTML, /data-match-action="follow"/);

  await click(detailView, { matchAction: "follow", id: "p2" });
  assert.equal(detailView.hidden, false);
  assert.match(detailView.innerHTML, /Rival Uno/);
  assert.match(detailView.innerHTML, /data-match-action="unfollow"/);

  await click(detailView, { matchAction: "unfollow", id: "p2" });
  assert.equal(detailView.hidden, false);
  assert.match(detailView.innerHTML, /data-match-action="follow"/);
  assert.ok(calls.some(call => call.endpoint === "/api/follows" && call.method === "DELETE"));
});

test("abrir el modal de creación cierra la hoja de perfil", async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const profile = { id: "p2", name: "Rival Uno", category: "singles", level: "4.5" };
  let opened = null;

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async endpoint => endpoint === "/api/players/p2" ? profile : [],
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal: id => { opened = id; }
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: () => [],
    addEventListener() {},
    visibilityState: "visible"
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  const detailView = get("matchDetailView");
  get("matchListView").listeners.click.forEach(handler =>
    handler({ target: { closest: () => ({ dataset: { matchAction: "profile", id: "p2" } }) } }));
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.equal(detailView.hidden, false);

  window.MatchManager.openCreate();
  assert.equal(detailView.hidden, true);
  assert.equal(opened, "matchCreateModal");
});
