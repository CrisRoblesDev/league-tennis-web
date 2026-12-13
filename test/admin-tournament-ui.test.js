import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("los menús público y de administración ofrecen DESAFÍOS y ENCUENTRA TU PARTNER", () => {
  const index = read("../public/index.html");
  const nav = index.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.match(nav, /<span>DESAFÍOS<\/span>/);
  assert.match(nav, /<span>ENCUENTRA TU PARTNER<\/span>/);
  assert.match(index, /data-hub-tab="desafio"/);
  assert.match(index, /data-hub-tab="partner"/);
  assert.match(index, /<h2 data-hub-service-title>DESAFÍOS<\/h2>/);

  const admin = read("../public/admin.html");
  const adminNav = admin.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.match(adminNav, /<span>DESAFÍOS<\/span>/);
  assert.match(adminNav, /<span>ENCUENTRA TU PARTNER<\/span>/);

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

  const expected = {
    en: ["not set", "Result", "Date", "Result pending", "Select a MAIN DRAW card"],
    ru: ["не определена", "Результат", "Дата", "Результат ожидается", "Выберите карточку MAIN DRAW"],
    he: ["לא הוגדר", "תוצאה", "תאריך", "תוצאה ממתינה", "בחר כרטיס MAIN DRAW"]
  };
  const keys = ["no definida", "Resultado", "Fecha", "Resultado pendiente", "Seleccionar tarjeta del main draw"];
  for (const locale of ["en", "ru", "he"]) {
    keys.forEach((key, index) => {
      assert.equal(translations[locale][key], expected[locale][index], `Falta la traducción de "${key}" en ${locale}`);
      assert.equal(translations[`${locale}Extra`]?.[key], undefined);
    });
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
  // El draw usa los helpers de cupos (stageMatchList, nextFreeSlot,
  // ensureBracketSlots) para que ninguna tarjeta quede oculta.
  const helpersStart = source.indexOf("function stageMatchList(");
  const helpersEnd = source.indexOf("function reconcile(", helpersStart);
  assert.notEqual(helpersStart, -1, "No se encontraron los helpers de cupos");
  assert.notEqual(helpersEnd, -1, "No se encontró el final de los helpers de cupos");
  return new Function(
    "rounds",
    "groupPlayers",
    "groupMatches",
    "winner",
    "name",
    "esc",
    "btn",
    "injuryBubble",
    `const drawOrientation = "horizontal";
     ${source.slice(helpersStart, helpersEnd)}
     ${source.slice(start, end)}
     return { drawMarkup };`
  );
}

function drawFixture() {
  return {
    stages: [
      { id: "group-stage", name: "Grupo", kind: "groups" },
      { id: "stage-1", name: "Final", kind: "bracket" }
    ],
    groups: [{ id: "group-1", name: "Grupo A" }],
    matches: [
      {
        id: "group-match-1", a: "p1", b: "p2", cardNo: "1", stageId: "group-stage", groupId: "group-1",
        date: "", sa: 2, sb: 0, score: "6-4, 6-2"
      },
      {
        id: "bracket-match-1", a: "p1", b: "p2", slot: 0, cardNo: "2", stageId: "stage-1",
        date: "2026-10-10T16:20", sa: null, sb: null, score: ""
      }
    ]
  };
}

function drawDependencies(tournament) {
  return [
    () => [{ stage: { id: "stage-1", name: "Final" } }],
    () => ["p1", "p2"],
    () => [tournament.matches[0]],
    () => null,
    id => id,
    value => String(value ?? ""),
    (text, action, id = "") => `<button data-action="${action}" data-id="${id}">${text}</button>`,
    () => ""
  ];
}

test("el main draw admin muestra una x sutil en cada partido creado", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /class="match-delete" data-action="delete-match"/);
  assert.match(source, /if \(event\.target\.closest\("button"\)\) return;/);
  assert.match(source, /event\.target\.closest\("button,input,select,textarea,a"\)/);

  const css = read("../public/tournament.css");
  assert.match(css, /\.tournament-app \.match-delete \{/);
  assert.match(css, /background: transparent;/);

  const tournament = drawFixture();
  const render = admin => loadDrawMarkupHarness()(...drawDependencies(tournament)).drawMarkup(tournament, admin);

  const adminHtml = render(true);
  assert.equal(adminHtml.match(/class="match-delete"/g)?.length, 2);
  assert.match(adminHtml, /data-action="delete-match" data-id="group-match-1"/);
  assert.match(adminHtml, /data-action="delete-match" data-id="bracket-match-1"/);

  assert.doesNotMatch(render(false), /class="match-delete"/);
});

test("cada tarjeta del draw muestra fecha y resultado reales", () => {
  const tournament = drawFixture();
  const render = admin => loadDrawMarkupHarness()(...drawDependencies(tournament)).drawMarkup(tournament, admin);

  for (const html of [render(true), render(false)]) {
    assert.match(html, /Fecha: <span>no definida<\/span>/);
    assert.match(html, /Fecha: <span>10-10-2026<\/span>/);
    assert.match(html, /Resultado: <span>6-4, 6-2<\/span>/);
    assert.equal((html.match(/Resultado:/g) || []).length, 2);
  }
});

function runEditMatch(match, editorBehavior = {}) {
  const source = read("../public/tournament.js");
  const start = source.indexOf("function editMatch(");
  const end = source.indexOf("\n    function wizardSave()", start);
  assert.notEqual(start, -1, "No se encontró editMatch en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de editMatch en public/tournament.js");
  const harness = new Function(
    "tNow", "rounds", "modal", "uid", "nextCardNo", "esc", "field", "btn", "name",
    "notify", "refresh", "document", "window", "setTimeout",
    `${source.slice(start, end)}\n return { editMatch };`
  );

  const tournament = {
    stages: [{ id: "stage-1", name: "Final", kind: "bracket" }],
    groups: [],
    participants: ["p1", "p2"],
    matches: [match]
  };
  const captured = {};
  const editor = {
    isEmpty: () => editorBehavior.empty !== false,
    validate: () => ({ ok: true, setsWon: editorBehavior.setsWon || [0, 2] }),
    setNames: () => {},
    score: () => editorBehavior.score || "4-6, 2-6"
  };
  const windowStub = {
    TennisScore: {
      createEditor: (host, options) => {
        captured.options = options;
        return editor;
      },
      parseScoreString: value => String(value || "").split(",").map(part => {
        const found = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})\*?$/);
        return found ? [Number(found[1]), Number(found[2])] : null;
      }).filter(Boolean)
    }
  };
  const elements = {
    "modal-stage": { value: "stage-1", addEventListener: () => {} },
    "modal-group-container": { innerHTML: "", addEventListener: () => {} },
    "modal-a": { value: match.a, addEventListener: () => {} },
    "modal-b": { value: match.b, addEventListener: () => {} },
    "match-modal-hint": { textContent: "" },
    "modal-score-editor": {}
  };
  let onSubmit = null;
  const api = harness(
    () => tournament,
    () => [{ stage: tournament.stages[0] }],
    (title, html, callback) => { onSubmit = callback; },
    () => "new-id",
    () => 3,
    value => String(value ?? ""),
    () => "",
    () => "",
    id => ({ p1: "Ana", p2: "Beto" })[id] || id,
    () => {},
    () => {},
    { getElementById: id => elements[id] || { addEventListener: () => {} } },
    windowStub,
    callback => callback()
  );
  api.editMatch(match.id);
  return { captured, onSubmit, match };
}

test("precarga del resultado real en el editor del partido", () => {
  const withScore = {
    id: "m1", stageId: "stage-1", slot: 0, a: "p1", b: "p2",
    date: "2026-10-10T16:20", sa: 0, sb: 2, score: "6-4, 6-2"
  };
  const first = runEditMatch(withScore);
  assert.deepEqual(first.captured.options.initialSets, [[4, 6], [2, 6]]);
  assert.equal(first.captured.options.playerAName, "Ana");
  assert.equal(first.captured.options.playerBName, "Beto");

  const countsOnly = { ...withScore, id: "m2", sa: 2, sb: 0, score: "" };
  const second = runEditMatch(countsOnly, { setsWon: [2, 0], score: "6-4, 6-2" });
  assert.deepEqual(second.captured.options.initialSets, []);

  const form = new FormData();
  form.set("stage", "stage-1");
  form.set("a", "p1");
  form.set("b", "p2");
  form.set("date", "2026-10-10T16:20");
  assert.notEqual(second.onSubmit(form), false);
  assert.equal(second.match.sa, 2);
  assert.equal(second.match.sb, 0);

  const source = read("../public/tournament.js");
  assert.doesNotMatch(source, /sa: sa === "" \? null : \+sa/);
});

function loadDrawSvgHarness() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("function svgClip(");
  const end = source.indexOf("\n    function openDrawExportModal()", start);
  assert.notEqual(start, -1, "No se encontró svgClip en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de buildDrawSvg en public/tournament.js");
  const designsStart = source.indexOf("const DRAW_EXPORT_DESIGNS = {");
  const designsEnd = source.indexOf("\n  const FORMATS", designsStart);
  assert.notEqual(designsStart, -1, "No se encontraron los diseños de exportación");
  return new Function(
    "drawZoom", "esc", "date", "FORMATS",
    `${source.slice(designsStart, designsEnd)}\n${source.slice(start, end)}\n return { buildDrawSvg };`
  );
}

function fakeRect(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function fakeDrawNode({ text = "", cls = "", rect = fakeRect(0, 0, 0, 0), querySelector = () => null, querySelectorAll = () => [] }) {
  return {
    textContent: text,
    dataset: {},
    classList: { contains: name => cls.split(/\s+/).includes(name) },
    getBoundingClientRect: () => rect,
    querySelector,
    querySelectorAll
  };
}

test("admin draw exports a branded PNG-ready SVG with stage cards and connectors", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /btn\("↓ Download image", "export-draw"/);
  assert.match(source, /if \(action === "export-draw"\)/);
  assert.match(source, /canvas\.toBlob\(resolve, "image\/png"\)/);

  const css = read("../public/tournament.css");
  assert.match(css, /path\.draw-connector-halo/);
  assert.match(css, /circle\.draw-connector-dot/);

  const meta = fakeDrawNode({ text: "MATCH 1 · Date: 10-10-2026", rect: fakeRect(0, 0, 200, 12) });
  const result = fakeDrawNode({ text: "Result: 6-4, 6-2", rect: fakeRect(0, 0, 200, 12) });
  const winnerSlot = fakeDrawNode({ text: "Ana Torres", cls: "slot winner" });
  const runnerSlot = fakeDrawNode({ text: "Beto Ruiz", cls: "slot" });
  const card = fakeDrawNode({
    rect: fakeRect(0, 60, 215, 94),
    querySelector: selector => selector === ".match-meta" ? meta : selector === ".match-result" ? result : null,
    querySelectorAll: selector => selector === ".slot" ? [winnerSlot, runnerSlot] : []
  });
  const head = fakeDrawNode({ text: "Final", rect: fakeRect(0, 0, 215, 46) });
  const round = fakeDrawNode({
    rect: fakeRect(0, 0, 215, 200),
    querySelector: selector => selector === ".round-title" ? head : null,
    querySelectorAll: selector => selector === ".match-node" ? [card] : []
  });
  const bracket = {
    getBoundingClientRect: () => fakeRect(0, 0, 215, 200),
    scrollWidth: 215,
    scrollHeight: 200,
    scrollLeft: 0,
    scrollTop: 0,
    querySelectorAll: selector => selector === ".round" ? [round] : []
  };
  const connectorSvg = {
    getAttribute: name => name === "viewBox" ? "0 0 285 200" : null,
    innerHTML: '<path d="M 215 107 C 250 107, 250 107, 285 107" class="draw-connector"></path>'
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
  const buildDrawSvg = loadDrawSvgHarness()(
    1,
    esc,
    () => "10 Oct 2026",
    { knockout: { label: "Single elimination" } }
  ).buildDrawSvg;

  const svg = buildDrawSvg(bracket, connectorSvg, {
    name: "Copa", mode: "knockout", date: "2026-10-10", end: "2026-10-12"
  });

  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  const exportWidth = Number(svg.match(/<svg[^>]*width="(\d+)"/)[1]);
  assert.ok(exportWidth >= 400, `Export width ${exportWidth} should fit the header and connector overlay`);
  assert.match(svg, /MAIN DRAW/);
  assert.match(svg, /Copa — Single elimination/);
  assert.match(svg, /STAGE 01/);
  assert.match(svg, /Final/);
  assert.match(svg, /Ana Torres/);
  assert.match(svg, /Beto Ruiz/);
  assert.match(svg, /class="slot-bg winner"/);
  assert.match(svg, /class="draw-connector"/);
});

test("la imagen del draw ofrece diseños, resolución y formato vertical", () => {
  const source = read("../public/tournament.js");
  ["clasico", "claro", "oscuro", "imprimible"].forEach(design => {
    assert.match(source, new RegExp(`${design}: \\{`));
  });
  assert.match(source, /data-role="export-design"/);
  assert.match(source, /data-role="export-scale"/);
  assert.match(source, /data-role="export-orientation"/);
  assert.match(source, /const ratio = Math\.min\(4, Math\.max\(2, scaleOption\)\)/);
  assert.match(source, /-main-draw-\$\{suffix\}\.png/);
  assert.match(source, /draw-orientation-vertical/);

  const main = read("../public/main.js");
  assert.match(main, /canExport: isStoreMember\(\)/);
  assert.match(main, /if \(!isAdminPage && !isStorePage && !isClubPage\) mountPublicTournament\(\)/);

  const css = read("../public/tournament.css");
  assert.match(css, /\.tournament-app \.round-title \* \{ color: #f7f8f2; \}/);
  assert.match(css, /\.bracket\.is-vertical \{ display: block/);
});

test("la imagen exportada incluye los grupos y sus participantes", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /groupMatches\(tournament, group\.id\)\.forEach/);
  assert.match(source, /querySelectorAll\("\.group-card"\)/);
  assert.match(source, /class="group-card-svg"/);

  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
  const buildDrawSvg = loadDrawSvgHarness()(1, esc, () => "10 Oct 2026", { knockout: { label: "Single elimination" } }).buildDrawSvg;
  const groupName = fakeDrawNode({ text: "GROUP A" });
  const player = fakeDrawNode({ text: "Ana Torres" });
  const groupCard = fakeDrawNode({
    rect: fakeRect(0, 50, 215, 90),
    querySelector: selector => selector === "strong" ? groupName : null,
    querySelectorAll: selector => selector === ".group-players .slot" ? [player] : []
  });
  const head = fakeDrawNode({ text: "Grupos", rect: fakeRect(0, 0, 215, 46) });
  const round = fakeDrawNode({
    querySelector: selector => selector === ".round-title" ? head : null,
    querySelectorAll: selector => selector === ".group-card" ? [groupCard] : []
  });
  const bracket = {
    getBoundingClientRect: () => fakeRect(0, 0, 215, 200),
    scrollWidth: 215, scrollHeight: 200, scrollLeft: 0, scrollTop: 0,
    querySelectorAll: selector => selector === ".round" ? [round] : []
  };
  const svg = buildDrawSvg(bracket, null, { name: "Copa", mode: "groups", date: "2026-10-10", end: "2026-10-12" });
  assert.match(svg, /class="group-card-svg"/);
  assert.match(svg, /GROUP A/);
  assert.match(svg, /Ana Torres/);
});

test("las opciones de descarga viven en un modal y los grupos se ven en ambos modos", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /function openDrawExportModal\(\)/);
  assert.match(source, /modal\("Descargar imagen del main draw"/);
  assert.match(source, /if \(action === "export-draw"\) \{\s*openDrawExportModal\(\);/);
  assert.match(source, /name="design" data-role="export-design"/);
  assert.match(source, /name="scale" data-role="export-scale"/);
  assert.match(source, /name="orientation" data-role="export-orientation"/);
  assert.match(source, /class="round is-groups"/);
  assert.match(source, /const vertical = drawOrientation === "vertical";\s*bracket\.style\.transform = vertical \? "none"/);

  const css = read("../public/tournament.css");
  assert.match(css, /\.round\.is-groups \{ width: 300px; \}/);
  assert.match(css, /\.bracket\.is-vertical \{[^}]*transform: none !important/);
  assert.match(css, /\.bracket\.is-vertical \.round-body \{ display: flex; flex-wrap: wrap/);
});

test("el SVG del draw respeta el diseño elegido y el formato vertical", () => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
  const buildDrawSvg = loadDrawSvgHarness()(1, esc, () => "10 Oct 2026", { knockout: { label: "Single elimination" } }).buildDrawSvg;
  const bracket = {
    getBoundingClientRect: () => fakeRect(0, 0, 215, 200),
    scrollWidth: 215, scrollHeight: 200, scrollLeft: 0, scrollTop: 0,
    querySelectorAll: () => []
  };
  const tournament = { name: "Copa", mode: "knockout", date: "2026-10-10", end: "2026-10-12" };

  const dark = buildDrawSvg(bracket, null, tournament, { design: "oscuro" });
  assert.match(dark, /fill="#0f1c18"/, "el diseño oscuro cambia el fondo de la imagen");
  assert.match(dark, /\.stage-head\{fill:#1c3b30\}/);

  const vertical = buildDrawSvg(bracket, null, tournament, { design: "claro", orientation: "vertical" });
  assert.match(vertical, /fill="#ffffff"/);
  assert.doesNotMatch(vertical, /class="draw-connector"/, "el formato vertical no dibuja conectores");
});
