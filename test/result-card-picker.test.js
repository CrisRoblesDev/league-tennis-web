import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function loadResultHelpers() {
  const source = read("../public/main.js");
  const start = source.indexOf("// result-card-helpers:start");
  const end = source.indexOf("// result-card-helpers:end", start);
  assert.notEqual(start, -1, "No se encontró el bloque de ayudantes de tarjetas en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final del bloque de ayudantes en public/main.js");
  return new Function(
    "resultUsers", "players", "window",
    `${source.slice(start, end)}\n return { drawCardEntries, resolveDrawSides, resultLabelForCard, editorSetsForCard, formDate };`
  );
}

function loadCascadeHarness() {
  const source = read("../public/main.js");
  const start = source.indexOf("function setupResultCascade(config) {");
  const end = source.indexOf("function mountResultEditor(", start);
  assert.notEqual(start, -1, "No se encontró setupResultCascade en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de setupResultCascade en public/main.js");
  return new Function(
    "resultUsers", "players", "window", "drawCardEntries", "resolveDrawSides",
    "resultLabelForCard", "editorSetsForCard", "formDate", "escapeHtml", "tournamentLabel", "translate",
    `${source.slice(start, end)}\n return setupResultCascade;`
  );
}

function loadSubmitResult() {
  const source = read("../public/main.js");
  const start = source.indexOf("async function submitResult(event) {");
  const end = source.indexOf("async function loadChallenges()", start);
  assert.notEqual(start, -1, "No se encontró submitResult en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de submitResult en public/main.js");
  return new Function(
    "showNotice", "showToast", "api", "closeModal", "document",
    "loadResults", "loadTournaments",
    "principalResultCascade", "principalResultPlayers", "principalResultEditor",
    `${source.slice(start, end)}\n return submitResult;`
  );
}

test("selector de tarjetas del main draw con jugadores y resultado reales", () => {
  const resultUsers = [{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }];
  const players = [];
  const windowStub = {
    TennisScore: {
      parseScoreString: value => String(value || "").split(",").map(part => {
        const found = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})\*?$/);
        return found ? [Number(found[1]), Number(found[2])] : null;
      }).filter(Boolean)
    }
  };
  const { drawCardEntries, resolveDrawSides, resultLabelForCard, editorSetsForCard, formDate } =
    loadResultHelpers()(resultUsers, players, windowStub);

  const card = {
    id: "g1", stageId: "group-stage", groupId: "g1", a: "u1", b: "u2", cardNo: 1,
    date: "2026-10-10T16:20", sa: 0, sb: 2, score: "6-4, 6-2"
  };
  const tournament = {
    stages: [
      { id: "group-stage", name: "Grupos", kind: "groups" },
      { id: "final", name: "Final", kind: "bracket" }
    ],
    groups: [{ id: "g1", name: "Grupo A" }],
    matches: [
      card,
      { id: "b1", stageId: "final", slot: 0, a: "u1", b: "u2", cardNo: 2, date: "", sa: null, sb: null, score: "" },
      { id: "quick", stageId: "final", slot: null, a: "u1", b: "u2" },
      { id: "incomplete", stageId: "group-stage", groupId: "g1", a: "u1", b: null }
    ]
  };

  const entries = drawCardEntries(tournament);
  assert.deepEqual(entries.map(entry => entry.match.id), ["g1", "b1"]);
  assert.equal(entries[0].stage.name, "Grupos");
  assert.equal(entries[0].group.name, "Grupo A");

  const sides = resolveDrawSides(card, resultUsers, players);
  assert.equal(sides.aId, "u1");
  assert.equal(sides.bId, "u2");
  assert.equal(sides.aName, "Ana");
  assert.equal(sides.bName, "Beto");

  const label = resultLabelForCard(card);
  assert.doesNotMatch(label, /Jugador [AB]/);
  assert.match(label, /#1/);
  assert.match(label, /Ana vs Beto/);
  assert.match(label, /6-4, 6-2/);

  assert.deepEqual(editorSetsForCard(card), [[4, 6], [2, 6]]);
  assert.deepEqual(editorSetsForCard({ ...card, sa: 2, sb: 0 }), [[6, 4], [6, 2]]);
  assert.deepEqual(editorSetsForCard({ ...card, score: "" }), []);
  assert.equal(formDate("2026-10-10T16:20"), "2026-10-10");
  assert.equal(formDate("2026-10-10"), "2026-10-10");
});

test("el registro de resultados solo admite tarjetas del main draw", () => {
  const main = read("../public/main.js");
  const index = read("../public/index.html");

  for (const source of [main, index]) {
    assert.doesNotMatch(source, /name="winnerA"/);
    assert.doesNotMatch(source, /name="loserB"/);
    assert.doesNotMatch(source, /syncManual|syncAdminManual/);
  }
  assert.doesNotMatch(main, /setNames\("Jugador [AB]"/);
  assert.doesNotMatch(main, /tournamentId: [^\n]*\|\| null/);
  assert.doesNotMatch(main, /matchId: [^\n]*\|\| null/);
  assert.equal((main.match(/if \(!selectedTournamentId \|\| !selectedMatchId\)/g) || []).length, 3);
  assert.equal((index.match(/name="matchId"[^>]*required/g) || []).length, 2);
  assert.match(main, /onclick="openAdminResultForm\(\)">Registrar resultado/);
  assert.match(main, /Seleccionar tarjeta del main draw/);
});

test("applyMatch entrega los jugadores reales a la cascada y a los campos ocultos", () => {
  const users = [{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }];
  const windowStub = {
    TennisScore: {
      parseScoreString: value => String(value || "").split(",").map(part => {
        const found = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
        return found ? [Number(found[1]), Number(found[2])] : null;
      }).filter(Boolean)
    }
  };
  const helpers = loadResultHelpers()(users, [], windowStub);
  const setupResultCascade = loadCascadeHarness()(
    users, [], windowStub,
    helpers.drawCardEntries, helpers.resolveDrawSides,
    helpers.resultLabelForCard, helpers.editorSetsForCard, helpers.formDate,
    value => String(value), tournament => tournament.name, value => value
  );
  const element = () => ({ value: "", innerHTML: "", disabled: false, textContent: "", onchange: null });
  const config = {
    tournamentSelect: element(),
    matchSelect: element(),
    nameA: element(),
    nameB: element(),
    dateInput: element(),
    hiddenWinner: element(),
    hiddenLoser: element(),
    onPlayers(payload) { config.players = payload; }
  };
  const tournament = {
    id: "ref-t1",
    name: "Torneo",
    stages: [{ id: "groups", name: "Grupos" }],
    groups: [{ id: "g1", name: "Grupo A" }],
    matches: [{
      id: "m1", stageId: "groups", groupId: "g1", a: "u1", b: "u2", cardNo: 1,
      date: "2026-10-10T16:20", sa: 0, sb: 2, score: "6-4, 6-2"
    }]
  };

  const cascade = setupResultCascade(config);
  cascade.setTournaments({ tournaments: [tournament], users });
  cascade.selectTournament("ref-t1");
  cascade.applyMatch("m1");

  assert.equal(config.players?.aId, "u1");
  assert.equal(config.players?.bId, "u2");
  assert.equal(config.players?.aName, "Ana");
  assert.equal(config.players?.bName, "Beto");
  assert.equal(config.hiddenWinner.value, "u1");
  assert.equal(config.hiddenLoser.value, "u2");
  assert.equal(config.nameA.textContent, "Ana");
  assert.equal(config.nameB.textContent, "Beto");
  assert.equal(config.dateInput.value, "2026-10-10");
  assert.deepEqual(config.players?.sets, [[4, 6], [2, 6]]);
});

test("los torneos sin tarjetas del main draw no se ofrecen para registrar resultados", () => {
  const users = [{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }];
  const windowStub = {
    TennisScore: {
      parseScoreString: value => String(value || "").split(",").map(part => {
        const found = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
        return found ? [Number(found[1]), Number(found[2])] : null;
      }).filter(Boolean)
    }
  };
  const helpers = loadResultHelpers()(users, [], windowStub);
  const setupResultCascade = loadCascadeHarness()(
    users, [], windowStub,
    helpers.drawCardEntries, helpers.resolveDrawSides,
    helpers.resultLabelForCard, helpers.editorSetsForCard, helpers.formDate,
    value => String(value), tournament => tournament.name, value => value
  );
  const element = () => ({ value: "", innerHTML: "", disabled: false, textContent: "", onchange: null });
  const tournamentSelect = element();
  const matchSelect = element();
  const cascade = setupResultCascade({
    tournamentSelect,
    matchSelect,
    nameA: element(),
    nameB: element(),
    dateInput: element(),
    hiddenWinner: element(),
    hiddenLoser: element(),
    onPlayers() {}
  });

  const withCards = {
    id: "con-tarjetas",
    name: "Torneo con tarjetas",
    stages: [{ id: "groups", name: "Grupos" }],
    groups: [{ id: "g1", name: "Grupo A" }],
    matches: [{ id: "m1", stageId: "groups", groupId: "g1", a: "u1", b: "u2", cardNo: 1, date: "2026-10-10", sa: 0, sb: 2, score: "" }]
  };
  const withoutCards = { id: "sin-tarjetas", name: "Torneo sin tarjetas", matches: [] };

  cascade.setTournaments({ tournaments: [withoutCards, withCards], users });
  assert.match(tournamentSelect.innerHTML, /Torneo con tarjetas/);
  assert.doesNotMatch(tournamentSelect.innerHTML, /Torneo sin tarjetas/);
  assert.equal(tournamentSelect.disabled, false);
  assert.equal(matchSelect.disabled, true);

  cascade.setTournaments({ tournaments: [withoutCards], users });
  assert.equal(tournamentSelect.disabled, true);
  assert.equal(matchSelect.disabled, true);
  assert.match(matchSelect.innerHTML, /No hay torneos con tarjetas del main draw/);
});

test("el envío no reaplica la tarjeta ni sobrescribe el marcador editado", async () => {
  const main = read("../public/main.js");
  assert.doesNotMatch(main, /\.applyMatch\(selectedMatchId, selectedTournamentId\)/);

  const notices = [];
  let posted = null;
  let applyMatchCalls = 0;
  const editor = {
    currentScore: "",
    setSets(sets) { this.currentScore = sets.length ? "6-4, 6-2" : ""; },
    setNames() {},
    validate() {
      return this.currentScore
        ? { ok: true, winnerIndex: 0 }
        : { ok: false, error: "Completa los juegos de cada set con números válidos." };
    },
    score() { return this.currentScore; }
  };
  editor.setSets([[6, 4], [6, 2]]);
  const cascade = {
    applyMatch() { applyMatchCalls++; editor.setSets([]); }
  };
  const submitResult = loadSubmitResult()(
    (id, message) => notices.push(message),
    () => {},
    async (path, options) => { posted = { path, body: JSON.parse(options.body) }; return {}; },
    () => {},
    { getElementById: () => ({ value: "", textContent: "" }) },
    async () => {},
    async () => {},
    cascade,
    { aId: "u1", bId: "u2" },
    editor
  );
  const values = { matchId: "m1", tournamentId: "ref-t1", category: "singles" };
  const form = {
    elements: { namedItem: name => ({ value: values[name] }) },
    date: { value: "2026-11-18" },
    reset() {}
  };

  await submitResult({ target: form, preventDefault() {} });

  assert.equal(applyMatchCalls, 0);
  assert.equal(notices.length, 0);
  assert.equal(posted?.path, "/api/results");
  assert.equal(posted?.body.score, "6-4, 6-2");
});

test("las etiquetas de tarjetas usan las traducciones del sitio", () => {
  const users = [{ id: "u1", name: "Ana" }, { id: "u2", name: "Beto" }];
  const translations = { "no definida": "not set", "Resultado pendiente": "Result pending" };
  const localizedWindow = {
    TennisScore: { parseScoreString: () => [] },
    leagueI18n: { translate: key => translations[key] || key }
  };
  const { resultLabelForCard } = loadResultHelpers()(users, [], localizedWindow);
  const label = resultLabelForCard({ id: "m1", a: "u1", b: "u2", cardNo: 1, score: "", date: "", sa: null, sb: null });

  assert.match(label, /not set/);
  assert.match(label, /Result pending/);
  assert.doesNotMatch(label, /no definida|Resultado pendiente/);
});
