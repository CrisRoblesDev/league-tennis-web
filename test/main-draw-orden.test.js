import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function loadMoveMatchToStage() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("function moveMatchToStage(");
  const end = source.indexOf("function stepMove(", start);
  assert.notEqual(start, -1, "No se encontró moveMatchToStage en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de moveMatchToStage");
  return new Function(`${source.slice(start, end)} return { moveMatchToStage };`)();
}

function fixture() {
  return {
    stages: [
      { id: "st1", name: "Semifinal", kind: "bracket" },
      { id: "st2", name: "Final", kind: "bracket" }
    ],
    matches: [
      { id: "m1", stageId: "st1", slot: 0, a: "p1", b: "p2" },
      { id: "m2", stageId: "st1", slot: 1, a: "p3", b: "p4" },
      { id: "m3", stageId: "st2", slot: 0, a: null, b: null }
    ]
  };
}

test("soltar un partido sobre su propia etapa no lo borra del main draw", () => {
  const { moveMatchToStage } = loadMoveMatchToStage();
  const tournament = fixture();

  assert.equal(moveMatchToStage(tournament, "m1", "st1"), false);
  assert.equal(tournament.matches[0].slot, 0);
  assert.equal(tournament.matches[0].stageId, "st1");
  assert.ok(tournament.matches.every(match => match.slot !== null));
});

test("mover un partido a otra etapa le asigna un cupo visible", () => {
  const { moveMatchToStage } = loadMoveMatchToStage();
  const tournament = fixture();

  assert.equal(moveMatchToStage(tournament, "m1", "st2"), true);
  const moved = tournament.matches[0];
  assert.equal(moved.stageId, "st2");
  assert.equal(moved.groupId, null);
  assert.ok(Number.isInteger(moved.slot), "el partido debe conservar un cupo numérico para seguir visible");
  assert.equal(moved.slot, 1);
  assert.equal(moveMatchToStage(tournament, "inexistente", "st2"), false);
});

test("el handler de drop usa moveMatchToStage y no anula el cupo del partido", () => {
  const source = read("../public/tournament.js");
  const dropStart = source.indexOf('app.addEventListener("drop"');
  assert.notEqual(dropStart, -1);
  const drop = source.slice(dropStart, source.indexOf('app.addEventListener("dragend"', dropStart));
  const branchStart = drop.indexOf('drag.kind === "match" && target.dataset.drop === "stage"');
  assert.notEqual(branchStart, -1);
  const branchEnd = drop.indexOf('drag.kind === "match" && target.dataset.drop === "group"', branchStart);
  const branch = drop.slice(branchStart, branchEnd);
  assert.match(branch, /moveMatchToStage\(tournament, drag\.id, stageId\)/);
  assert.doesNotMatch(branch, /slot = null/);
});

test("deshacer un cambio de etapa guarda la etapa anterior, no la ya movida", () => {
  const source = read("../public/tournament.js");
  const dropStart = source.indexOf('app.addEventListener("drop"');
  const drop = source.slice(dropStart, source.indexOf('app.addEventListener("dragend"', dropStart));
  const branchStart = drop.indexOf('drag.kind === "match" && target.dataset.drop === "stage"');
  const branchEnd = drop.indexOf('drag.kind === "match" && target.dataset.drop === "group"', branchStart);
  const branch = drop.slice(branchStart, branchEnd);

  const snapshotAt = branch.indexOf("snapshotTournament()");
  const mutateAt = branch.indexOf("moveMatchToStage(");
  assert.notEqual(snapshotAt, -1, "la rama debe tomar un snapshot para deshacer");
  assert.ok(snapshotAt < mutateAt, "el snapshot debe tomarse antes de mover el partido");
  assert.match(branch, /pushUndo\(before\)/);
});

test("el main draw admin tiene un botón para deshacer la última acción", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /btn\("↶ Deshacer", "undo", "", "secondary"\)/);
  assert.match(source, /if \(action === "undo"\)/);
  assert.match(source, /const undoStack = \[\];/);
  assert.match(source, /function pushUndo\(/);
  const drop = source.slice(source.indexOf('app.addEventListener("drop"'));
  assert.match(drop, /pushUndo\(\)/);
});
