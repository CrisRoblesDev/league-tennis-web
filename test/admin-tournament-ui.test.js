import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("los menús público y de administración usan ENCUENTRA TU PARTNER", () => {
  const index = read("../public/index.html");
  assert.match(index, /<span>ENCUENTRA TU PARTNER<\/span>/);
  assert.match(index, /<h2>ENCUENTRA TU PARTNER<\/h2>/);
  assert.doesNotMatch(index, /<span>DESAFÍOS<\/span>/);

  const main = read("../public/main.js");
  assert.match(main, /<option value="challenges">ENCUENTRA TU PARTNER<\/option>/);
  const challengeButton = main.split("\n").find(line => line.includes('data-module-btn="challenges"'));
  assert.ok(challengeButton?.includes("ENCUENTRA TU PARTNER"));

  const i18n = read("../public/i18n.js");
  assert.match(i18n, /"ENCUENTRA TU PARTNER":/);
  assert.doesNotMatch(i18n, /"Encuentra tu partner":/);
});

test("las traducciones MAYÚSCULAS están en su diccionario de idioma", () => {
  const source = read("../public/i18n.js");
  const start = source.indexOf("const translations = {");
  const end = source.indexOf("const localeKey", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const translations = new Function(`${source.slice(start, end)} return translations;`)();
  const label = "ENCUENTRA TU PARTNER";
  const step = "Inscríbete al campeonato mensual y sigue jugando en ENCUENTRA TU PARTNER.";

  assert.equal(translations.en[label], "FIND YOUR PARTNER");
  assert.match(translations.ru[label], /ПАРТНЁРА/);
  assert.match(translations.he[label], /שותף/);
  for (const locale of ["en", "ru", "he"]) {
    assert.ok(translations[locale][step], `Falta la frase del paso 03 en ${locale}`);
    assert.equal(translations[`${locale}Extra`]?.[label], undefined);
    assert.equal(translations[`${locale}Extra`]?.[step], undefined);
  }
});

test("el botón de borrar torneo pide Aceptar o Cancelar", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /btn\("Eliminar torneo", "delete-tournament", tournament\.id, "danger"\)/);
  assert.match(source, /"Aceptar"/);
  assert.match(source, /Cancelar<\/button>/);
});

function loadDeleteHarness() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("async function deleteTournament(");
  const end = source.indexOf("\n    function modal(", start);
  assert.notEqual(start, -1, "No se encontró deleteTournament en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de deleteTournament en public/tournament.js");
  return new Function(
    "fetch",
    "tournaments",
    "activeId",
    "page",
    "render",
    "notify",
    `${source.slice(start, end)}
     return { deleteTournament, state: () => ({ tournaments, activeId, page }) };`
  );
}

test("borrar torneo llama DELETE y actualiza la lista local", async () => {
  const requested = [];
  const fetchStub = async (url, options) => {
    requested.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  let renders = 0;
  const notices = [];
  const harness = loadDeleteHarness()(
    fetchStub,
    [{ id: "tour-1", name: "Copa" }, { id: "tour-2", name: "Liga" }],
    "tour-1",
    "detail",
    () => { renders += 1; },
    message => notices.push(message)
  );

  await harness.deleteTournament("tour-1");

  assert.equal(requested.length, 1);
  assert.equal(requested[0].url, "/api/admin/tournaments/tour-1");
  assert.equal(requested[0].options.method, "DELETE");
  assert.deepEqual(harness.state(), {
    tournaments: [{ id: "tour-2", name: "Liga" }],
    activeId: null,
    page: "home"
  });
  assert.equal(renders, 1);
  assert.deepEqual(notices, ["Torneo eliminado"]);
});

function loadDrawMarkupHarness() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("function drawMarkup(tournament, admin) {");
  const end = source.indexOf("\n    function applyDrawZoom()", start);
  assert.notEqual(start, -1, "No se encontró drawMarkup en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de drawMarkup en public/tournament.js");
  return new Function(
    "rounds",
    "groupPlayers",
    "groupMatches",
    "winner",
    "name",
    "esc",
    "btn",
    `${source.slice(start, end)}
     return { drawMarkup };`
  );
}

test("el main draw admin muestra una x sutil en cada partido creado", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /class="match-delete" data-action="delete-match"/);
  assert.match(source, /if \(event\.target\.closest\("button"\)\) return;/);
  assert.match(source, /event\.target\.closest\("button,input,select,textarea,a"\)/);

  const css = read("../public/tournament.css");
  assert.match(css, /\.tournament-app \.match-delete \{/);
  assert.match(css, /background: transparent;/);

  const harness = loadDrawMarkupHarness();
  const tournament = {
    stages: [
      { id: "group-stage", name: "Grupo", kind: "groups" },
      { id: "stage-1", name: "Final", kind: "bracket" }
    ],
    groups: [{ id: "group-1", name: "Grupo A" }],
    matches: [
      { id: "group-match-1", a: "p1", b: "p2", cardNo: "1", stageId: "group-stage", groupId: "group-1" },
      { id: "bracket-match-1", a: "p1", b: "p2", slot: 0, cardNo: "2", stageId: "stage-1" }
    ]
  };
  const dependencies = [
    () => [{ stage: { id: "stage-1", name: "Final" } }],
    () => ["p1", "p2"],
    () => [tournament.matches[0]],
    () => null,
    id => id,
    value => String(value ?? ""),
    (text, action, id = "") => `<button data-action="${action}" data-id="${id}">${text}</button>`
  ];
  const render = admin => harness(...dependencies).drawMarkup(tournament, admin);

  const adminHtml = render(true);
  assert.equal(adminHtml.match(/class="match-delete"/g)?.length, 2);
  assert.match(adminHtml, /data-action="delete-match" data-id="group-match-1"/);
  assert.match(adminHtml, /data-action="delete-match" data-id="bracket-match-1"/);

  assert.doesNotMatch(render(false), /class="match-delete"/);
});
