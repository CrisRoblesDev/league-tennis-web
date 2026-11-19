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
      add() {},
      remove() {}
    },
    querySelectorAll: () => [],
    setAttribute(name, value) { this.attributes[name] = value; },
    scrollIntoView() {},
    focus() {},
    checkValidity: () => true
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
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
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

test("la tarjeta alterna a dejar de seguir y envía DELETE", async () => {
  const elements = new Map();
  const tab = fakeElement();
  tab.dataset.matchTab = "players";
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const players = [{ id: "p2", userId: "u2", name: "Rival Uno", category: "singles", level: "4.5" }];
  const calls = [];

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async (endpoint, options = {}) => {
      calls.push(`${options.method || "GET"} ${endpoint}`);
      return endpoint === "/api/players" ? players : [];
    },
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal() {}
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: selector => selector.includes("data-match-tab") ? [tab] : [],
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  tab.listeners.click.forEach(handler => handler());
  const listView = get("matchListView");
  const clickPlayer = async action => {
    listView.listeners.click.forEach(handler =>
      handler({ target: { closest: () => ({ dataset: { matchAction: action, id: "p2" } }) } }));
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  };

  await clickPlayer("follow");
  assert.match(listView.innerHTML, /data-match-action="unfollow"/);
  await clickPlayer("unfollow");
  assert.ok(calls.includes("DELETE /api/follows"));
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
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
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

test("el desafío abre el asistente en la fecha y permite avanzar y volver", async () => {
  const elements = new Map();
  const steps = [0, 1, 2].map(index => {
    const step = fakeElement();
    step.dataset.createStep = String(index);
    return step;
  });
  const sections = [0, 1, 2].map(() => fakeElement());
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  let opened = null;

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async () => [],
    leagueI18n: { translate: value => value },
    showToast() {},
    openModal: id => { opened = id; }
  };
  globalThis.document = {
    readyState: "complete",
    getElementById: get,
    querySelectorAll: selector => {
      if (selector === "[data-create-step]") return steps;
      if (selector === ".match-form-section") return sections;
      return [];
    },
    addEventListener() {},
    visibilityState: "visible",
    body: { classList: fakeElement().classList }
  };
  globalThis.MutationObserver = class { observe() {} };

  const source = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  vm.runInThisContext(source, { filename: "matches.js" });
  await Promise.resolve();

  const opponent = get("matchCreateOpponent");
  opponent.options = [{ value: "p2" }];
  window.MatchManager.openCreate("p2");
  const form = get("matchCreateForm");
  const progress = get("matchCreateProgress");
  assert.equal(opened, "matchCreateModal");
  assert.equal(opponent.value, "p2");
  assert.equal(form.dataset.step, "1");
  assert.equal(progress.textContent, "Paso 2 de 3");
  assert.ok(sections[1].classList.toggles.some(([name, force]) => name === "is-active" && force));

  get("matchCreateNext").listeners.click.forEach(handler => handler());
  assert.equal(form.dataset.step, "2");
  get("matchCreateBack").listeners.click.forEach(handler => handler());
  assert.equal(form.dataset.step, "1");
});

test("la app móvil marca el modo abierto y al salir vuelve al ranking", async () => {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const appPanel = get("desafios");
  appPanel.hidden = false;
  const tabs = [];

  globalThis.currentUser = { id: "u1" };
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    addEventListener() {},
    api: async () => [],
    leagueI18n: { translate: value => value },
    showToast() {},
    matchMedia: () => ({ matches: true }),
    setHubTab: tab => { appPanel.hidden = true; tabs.push(tab); }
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

  assert.ok(document.body.classList.toggles.some(([name, force]) => name === "match-app-open" && force === true));
  assert.equal(appPanel.attributes.role, "dialog");
  assert.equal(appPanel.attributes["aria-modal"], "true");

  window.MatchManager.closeApp();
  assert.deepEqual(tabs, ["ranking"]);
  assert.ok(document.body.classList.toggles.some(([name, force]) => name === "match-app-open" && force === false));
});
