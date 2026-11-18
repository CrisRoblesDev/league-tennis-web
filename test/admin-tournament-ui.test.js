import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("los menús público y de administración usan Encuentra tu partner", () => {
  const index = read("../public/index.html");
  assert.match(index, /<span>Encuentra tu partner<\/span>/);
  assert.doesNotMatch(index, /<span>DESAFÍOS<\/span>/);

  const main = read("../public/main.js");
  assert.match(main, /<option value="challenges">Encuentra tu partner<\/option>/);
  const challengeButton = main.split("\n").find(line => line.includes('data-module-btn="challenges"'));
  assert.ok(challengeButton?.includes("Encuentra tu partner"));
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
