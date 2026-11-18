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
