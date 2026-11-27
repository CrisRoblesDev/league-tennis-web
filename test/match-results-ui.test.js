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
    style: { cssText: "" },
    className: "",
    dataset: {},
    listeners: {},
    addEventListener(type, handler) {
      (this.listeners[type] ||= []).push(handler);
    },
    contains() { return true; },
    classList: {
      toggles: [],
      toggle(name, on) { this.toggles.push([name, on]); },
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

  globalThis.currentUser = { id: "u1", role: "admin" };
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
    closeModal() {},
    confirm: () => true,
    TennisScore: {
      createEditor: () => ({
        setNames() {},
        setSets() {},
        score: () => "6-4, 6-2",
        validate: () => ({ ok: true, winnerIndex: 0 })
      })
    },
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

test("el creador elimina su desafío con confirmación", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{ id: "m1", creatorUserId: "u1", status: "scheduled", slots: { A: ["p1"], B: ["p2"] } }];
  const { get, calls } = setup({ players, matches });
  await flush();
  window.MatchManager.openDetail("m1");
  const detailView = get("matchDetailView");
  assert.match(detailView.innerHTML, /data-match-action="delete"/);

  detailView.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "delete" } }) }
  }));
  await flush();

  const call = calls.find(item => item.method === "DELETE");
  assert.ok(call, "Debe enviar DELETE /api/matches/:id");
  assert.equal(call.endpoint, "/api/matches/m1");
});

test("Registrar resultado abre el formulario de desafíos y envía el marcador al partido", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{ id: "m1", creatorUserId: "u1", status: "scheduled", slots: { A: ["p1"], B: ["p2"] } }];
  const { get, calls } = setup({ players, matches });
  await flush();

  window.MatchManager.openResultForm();
  const form = get("challengeResultForm");
  assert.match(form.innerHTML, /Yo/);
  assert.match(form.innerHTML, /Ana/);
  assert.match(form.innerHTML, /challengeResultScoreEditor/);

  form.elements = { namedItem: name => ({ value: name === "matchId" ? "m1" : "" }) };
  form.listeners.submit.forEach(handler => handler({ preventDefault() {}, target: form }));
  await flush();

  const call = calls.find(item => item.method === "PATCH" && item.body?.action === "reportResult");
  assert.ok(call, "Debe enviar reportResult al partido elegido");
  assert.equal(call.endpoint, "/api/matches/m1");
  assert.equal(call.body.score, "6-4, 6-2");
});

test("Jugadores usa su propio carrusel y muestra el estilo guardado del perfil", async () => {
  const players = [{
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardColor: "#123456", avatarBorder: "#ff0000", nameColor: "#00ff00",
    bio: "Juego al fondo", courts: ["Cancha 1"]
  }];
  const { get, playersTab } = setup({ players });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());

  const listView = get("matchListView");
  assert.ok(listView.classList.toggles.some(([name, on]) => name === "is-players" && on));
  assert.match(listView.innerHTML, /--profile-card-color:#123456/);
  assert.match(listView.innerHTML, /--profile-avatar-border:#ff0000/);
  assert.match(listView.innerHTML, /--profile-name-color:#00ff00/);
  assert.match(listView.innerHTML, /Juego al fondo/);
  assert.match(listView.innerHTML, /Cancha 1/);
});

test("el editor de estilo está junto a Filtros y guarda la personalización del jugador", async () => {
  const own = {
    id: "p1", userId: "u1", name: "Yo",
    cardColor: "#111111", avatarBorder: "#222222", nameColor: "#333333",
    bio: "Mi bio", courts: ["Cancha 1"], country: "Argentina"
  };
  const { get, calls } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();
  await flush();

  const form = get("playerStyleForm");
  ["cardColor", "avatarBorder", "nameColor", "bio", "courts", "country"].forEach(name => {
    assert.match(form.innerHTML, new RegExp(`name="${name}"`));
  });
  assert.match(form.innerHTML, /list="styleCountryList"/);

  const values = {
    cardColor: "#123456", avatarBorder: "#ff0000", nameColor: "#00ff00",
    cardTexture: "lines", tagline: "Sirve con clase.",
    bio: "Juego al fondo", courts: "Cancha 1, Cancha 2", country: "Argentina"
  };
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.submit.forEach(handler => handler({ preventDefault() {}, target: form }));
  await flush();

  const call = calls.find(item => item.method === "PATCH" && item.endpoint === "/api/players/p1");
  assert.ok(call, "Debe guardar el estilo en el perfil del jugador");
  assert.equal(call.body.cardColor, "#123456");
  assert.equal(call.body.avatarBorder, "#ff0000");
  assert.equal(call.body.nameColor, "#00ff00");
  assert.equal(call.body.cardTexture, "lines");
  assert.equal(call.body.tagline, "Sirve con clase.");
  assert.equal(call.body.bio, "Juego al fondo");
  assert.equal(call.body.courts, "Cancha 1, Cancha 2");
  assert.equal(call.body.country, "Argentina");

  const html = fs.readFileSync(path.join(process.cwd(), "public/index.html"), "utf8");
  assert.match(html, /id="matchFilterBar"[\s\S]{0,1200}MatchManager\.openMyProfile\(\)/);
});

test("el editor de estilo ofrece paletas, texturas, frase y vista previa", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo", cardColor: "#111111" };
  const { get } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();

  const form = get("playerStyleForm");
  assert.equal((form.innerHTML.match(/data-style-palette="/g) || []).length, 4);
  ["none", "gradient", "lines", "dots", "mesh"].forEach(value => {
    assert.match(form.innerHTML, new RegExp(`name="cardTexture"[\\s\\S]{0,200}value="${value}"`));
  });
  assert.match(form.innerHTML, /name="tagline" maxlength="60"/);
  ["stylePreview", "stylePreviewCard", "stylePreviewName", "stylePreviewTagline"].forEach(id => {
    assert.match(form.innerHTML, new RegExp(`id="${id}"`), `Falta el ID ${id} en el marcado`);
  });
  assert.match(form.innerHTML, /name="tagline"[\s\S]{0,300}Una sola frase/i);

  const values = {
    cardColor: "#123456", avatarBorder: "#ff0000", nameColor: "#00ff00",
    cardTexture: "lines", tagline: "Sirve con clase."
  };
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.input.forEach(handler => handler());

  assert.match(get("stylePreview").style.cssText, /--profile-card-color:#123456/);
  assert.match(get("stylePreviewCard").className, /profile-texture--lines/);
  assert.equal(get("stylePreviewTagline").textContent, "“Sirve con clase.”");
});

test("una frase en blanco no se previsualiza ni se envía al guardar", async () => {
  const own = {
    id: "p1", userId: "u1", name: "Yo",
    cardColor: "#111111", avatarBorder: "#222222", nameColor: "#333333", tagline: "   "
  };
  const { get, calls } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();

  const form = get("playerStyleForm");
  const values = {
    cardColor: "#111111", avatarBorder: "#222222", nameColor: "#333333", tagline: "   "
  };
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.input.forEach(handler => handler());
  assert.equal(get("stylePreviewTagline").textContent, "");

  form.listeners.submit.forEach(handler => handler({ preventDefault() {}, target: form }));
  await flush();
  const call = calls.find(item => item.method === "PATCH" && item.endpoint === "/api/players/p1");
  assert.ok(call, "Debe guardar el estilo en el perfil del jugador");
  assert.equal(call.body.tagline, "");
});

test("el estilo se edita desde el perfil y la bandera vive en Información", async () => {
  const own = {
    id: "p1", userId: "u1", name: "Yo", country: "Argentina",
    bio: "Juego al fondo", courts: ["Cancha 1"]
  };
  const { get } = setup({ players: [own], profile: own });
  await flush();

  window.MatchManager.openMyProfile();
  await flush();
  const detail = get("matchDetailView").innerHTML;
  assert.match(detail, /data-match-action="editStyle"/);
  assert.match(detail, /Editar estilo/);

  window.MatchManager.openStyleForm();
  const form = get("playerStyleForm").innerHTML;
  assert.match(form, /data-style-tab="style"/);
  assert.match(form, /data-style-tab="info"/);
  assert.match(form, /data-style-panel="info" hidden/);
  ["stylePreviewFlag", "stylePreviewCountry", "stylePreviewBio", "stylePreviewCourts"].forEach(id => {
    assert.match(form, new RegExp(`id="${id}"`), `Falta ${id} en la vista previa`);
  });
  assert.ok(form.indexOf('name="country"') > form.indexOf('data-style-panel="info"'),
    "La bandera debe estar en la sección de información");
});

test("la vista previa del estilo refleja bandera, frase, biografía y canchas", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo", cardColor: "#111111" };
  const { get } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();

  const values = {
    cardColor: "#123456", avatarBorder: "#ffffff", nameColor: "#1f2933",
    cardTexture: "dots", tagline: "Sirve con clase.", bio: "Juego al fondo",
    courts: "Cancha 1, Cancha 2", country: "Argentina"
  };
  const form = get("playerStyleForm");
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.input.forEach(handler => handler());

  assert.equal(get("stylePreviewCountry").textContent, "Argentina");
  assert.equal(get("stylePreviewBio").textContent, "Juego al fondo");
  assert.equal(get("stylePreviewCourts").textContent, "Cancha 1, Cancha 2");
  assert.equal(get("stylePreviewBio").hidden, false);
  assert.equal(get("stylePreviewCourts").hidden, false);

  const js = fs.readFileSync(path.join(process.cwd(), "public/matches.js"), "utf8");
  assert.match(js, /function setStyleTab\(tab\) \{/);
  assert.match(js, /setStyleTab,/);
  assert.match(js, /openMyProfile,/);
});

test("Editar estilo cierra el perfil y lo reabre al guardar", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo", cardColor: "#111111" };
  const { get } = setup({ players: [own], profile: own });
  await flush();

  window.MatchManager.openMyProfile();
  await flush();
  const detail = get("matchDetailView");
  assert.equal(detail.hidden, false);

  detail.listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "editStyle" } }) }
  }));
  await flush();

  assert.equal(detail.hidden, true, "El perfil debe cerrarse para ver el editor");
  const form = get("playerStyleForm");
  assert.equal(form.dataset.returnProfile, "p1");

  const values = {
    cardColor: "#123456", avatarBorder: "#ffffff", nameColor: "#1f2933",
    cardTexture: "mesh", tagline: "", bio: "", courts: "", country: ""
  };
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.submit.forEach(handler => handler({ preventDefault() {}, target: form }));
  await flush();

  assert.equal(detail.hidden, false, "El perfil debe reaparecer con los cambios guardados");
});

test("los diseños se muestran en las opciones y en la vista previa", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo", cardColor: "#111111" };
  const { get } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();

  const form = get("playerStyleForm").innerHTML;
  ["none", "gradient", "lines", "dots", "mesh"].forEach(value => {
    assert.match(form, new RegExp(`class="style-texture-swatch profile-texture--${value}"`));
  });
  assert.match(form, /id="stylePreviewTexture"/);

  const values = {
    cardColor: "#123456", avatarBorder: "#ffffff", nameColor: "#1f2933",
    cardTexture: "dots", tagline: "", bio: "", courts: "", country: ""
  };
  const editor = get("playerStyleForm");
  editor.elements = { namedItem: name => ({ value: values[name] || "" }) };
  editor.listeners.input.forEach(handler => handler());
  assert.equal(get("stylePreviewTexture").textContent, "Puntos");
  assert.match(get("stylePreviewCard").className, /profile-texture--dots/);

  const css = fs.readFileSync(path.join(process.cwd(), "public/styles.css"), "utf8");
  assert.match(css, /\.style-texture-grid \{ display: flex;[^\n]*overflow-x: auto/);
  assert.match(css, /\.style-texture-swatch\.profile-texture--dots/);
});

test("sin ser administrador no aparecen controles de edición en el perfil", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo" };
  const { get } = setup({ players: [own], profile: own });
  globalThis.currentUser = { id: "u1" };
  await flush();

  window.MatchManager.openMyProfile();
  await flush();
  const detail = get("matchDetailView").innerHTML;
  assert.doesNotMatch(detail, /data-match-action="editStyle"/);
  assert.doesNotMatch(detail, /data-match-action="editPlayer"/);
});

test("el encabezado del perfil usa el color de la tarjeta como fondo", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "public/styles.css"), "utf8");
  const rule = css.split("\n").find(line => line.startsWith(".match-detail-head {"));
  assert.ok(rule, "Debe existir la regla .match-detail-head");
  assert.match(rule, /background-color:\s*var\(--profile-card-color,\s*#[0-9a-f]{6}\)/i);
});

test("el modal de resultado del desafío es responsive en móvil", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "public/styles.css"), "utf8");
  const html = fs.readFileSync(path.join(process.cwd(), "public/index.html"), "utf8");
  assert.match(html, /id="challengeResultModal"[\s\S]*?class="modal-box challenge-result-box"/);
  assert.match(html, /class="challenge-result-form"[^>]*id="challengeResultForm"|id="challengeResultForm"[^>]*class="challenge-result-form"/);

  const mobile = css.slice(css.indexOf("/* ===== RESULTADO DEL DESAFÍO EN MÓVIL =====\n   "));
  assert.match(mobile, /@media \(max-width: 700px\)/);
  assert.match(mobile, /\.modal:has\(\.challenge-result-box\)[\s\S]*?align-items:\s*flex-end/);
  assert.match(mobile, /\.challenge-result-box \{[\s\S]*?height:\s*auto[\s\S]*?max-height:\s*92dvh[\s\S]*?overflow-y:\s*auto/);
  assert.match(mobile, /\.challenge-result-form select \{[\s\S]*?width:\s*100%/);
  assert.match(mobile, /\.challenge-result-form > \.btn \{[\s\S]*?position:\s*sticky/);

  const editorMobile = css.slice(css.indexOf("@media (max-width: 640px)"), css.indexOf(".saved-indicator"));
  assert.match(editorMobile, /\.score-editor-rows \.se-set \{[\s\S]*?grid-template-areas:\s*"label label" "a b" "winner winner"/);
  assert.match(editorMobile, /input\.se-games \{ width:\s*100%; max-width:\s*none; min-height:\s*44px; \}/);
});

test("el perfil de jugador muestra su estilo y bandera", async () => {
  const profile = {
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardColor: "#123456", avatarBorder: "#ff0000", nameColor: "#00ff00",
    bio: "Juego al fondo", courts: ["Cancha 1"], country: "Argentina"
  };
  const { get, playersTab } = setup({ players: [profile], profile });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());
  get("matchListView").listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "profile", id: "p2" } }) }
  }));
  await flush();

  const detailView = get("matchDetailView");
  assert.match(detailView.innerHTML, /--profile-card-color:#123456/);
  assert.match(detailView.innerHTML, /--profile-avatar-border:#ff0000/);
  assert.match(detailView.innerHTML, /Juego al fondo/);
  assert.match(detailView.innerHTML, /Cancha 1/);
  assert.match(detailView.innerHTML, /Argentina/);
});

test("la tarjeta del desafío muestra su nivel", async () => {
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    level: "4.0", slots: { A: ["p1"], B: [] }
  }];
  const { get } = setup({ matches });
  await flush();
  assert.match(get("matchListView").innerHTML, /class="match-level"[^>]*>4\.0/);
});

test("un dobles muestra dos plazas por equipo y los tres cupos pendientes", async () => {
  const players = [{ id: "p1", userId: "u1", name: "Yo" }];
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    slots: { A: ["p1"], B: [] }
  }];
  const { get } = setup({ players, matches });
  await flush();
  window.MatchManager.openDetail("m1");

  const html = get("matchDetailView").innerHTML;
  assert.equal((html.match(/class="match-team-row[^"]*"/g) || []).length, 4);
  assert.equal((html.match(/Por definir/g) || []).length, 3);
});

test("la tarjeta de un dobles muestra dos plazas por equipo", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    slots: { A: ["p1"], B: ["p2"] }
  }];
  const { get } = setup({ players, matches });
  await flush();

  const html = get("matchListView").innerHTML;
  assert.equal((html.match(/class="match-team-player"/g) || []).length, 4);
  assert.equal((html.match(/Por definir/g) || []).length, 2);
});

test("un singles mantiene una sola plaza por equipo", async () => {
  const players = [
    { id: "p1", userId: "u1", name: "Yo" },
    { id: "p2", userId: "u2", name: "Ana" }
  ];
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "scheduled",
    slots: { A: ["p1"], B: ["p2"] }
  }];
  const { get } = setup({ players, matches });
  await flush();
  window.MatchManager.openDetail("m1");

  const html = get("matchDetailView").innerHTML;
  assert.equal((html.match(/class="match-team-row[^"]*"/g) || []).length, 2);
  assert.equal((html.match(/Por definir/g) || []).length, 0);
});

test("la tarjeta de Jugadores aplica la textura y muestra la frase", async () => {
  const players = [{
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardTexture: "lines", tagline: "Sirve con clase."
  }];
  const { get, playersTab } = setup({ players });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());

  const html = get("matchListView").innerHTML;
  assert.match(html, /profile-texture--lines/);
  assert.match(html, /match-player-tagline/);
  assert.match(html, /Sirve con clase\./);
});

test("el perfil aplica la textura y muestra la frase", async () => {
  const profile = {
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardTexture: "dots", tagline: "Sirve con clase."
  };
  const { get, playersTab } = setup({ players: [profile], profile });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());
  get("matchListView").listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "profile", id: "p2" } }) }
  }));
  await flush();

  const html = get("matchDetailView").innerHTML;
  assert.match(html, /profile-texture--dots/);
  assert.match(html, /match-player-tagline/);
  assert.match(html, /Sirve con clase\./);
});

test("un dobles sin jugadores muestra cuatro plazas vacías en tarjeta y detalle", async () => {
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    slots: { A: [], B: [] }
  }];
  const { get } = setup({ matches });
  await flush();

  const card = get("matchListView").innerHTML;
  assert.equal((card.match(/class="match-team-player"/g) || []).length, 4);
  assert.equal((card.match(/Por definir/g) || []).length, 4);

  window.MatchManager.openDetail("m1");
  const detail = get("matchDetailView").innerHTML;
  assert.equal((detail.match(/class="match-team-row[^"]*"/g) || []).length, 4);
  assert.equal((detail.match(/Por definir/g) || []).length, 4);
});
