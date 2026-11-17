import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function loadRankingHarness() {
  const source = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
  const start = source.indexOf("async function loadRanking(");
  const end = source.indexOf("\nfunction updateRankingScopeOptions()", start);
  assert.notEqual(start, -1, "No se encontró loadRanking en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de loadRanking en public/main.js");
  return new Function(
    "api",
    "players",
    "document",
    "escapeHtml",
    "updateRankingScopeOptions",
    "filterPlayers",
    `let rankingScope = "all";
     let rankingData = [];
     ${source.slice(start, end)}
     return { loadRanking, getRankingData: () => rankingData };`
  );
}

test("el ranking general toma los puntos actualizados del servidor", async () => {
  const requested = [];
  const api = async endpoint => {
    requested.push(endpoint);
    return [{ id: "player-1", name: "Ana", points: 17 }];
  };
  const stalePlayers = [{ id: "player-1", name: "Ana", points: 5 }];
  const documentStub = { getElementById: () => ({ innerHTML: "" }) };
  const harness = loadRankingHarness()(
    api,
    stalePlayers,
    documentStub,
    value => String(value ?? ""),
    () => {},
    () => {}
  );

  await harness.loadRanking("all");

  assert.deepEqual(requested, ["/api/players"]);
  assert.equal(harness.getRankingData()[0].points, 17);
});
