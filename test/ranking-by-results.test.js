import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankPlayers, buildRanking } from "../functions/_helpers.js";

const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

const players = [
  { id: "p1", name: "Ana", category: "singles", gender: "hombres" },
  { id: "p2", name: "Beto", category: "singles", gender: "hombres" },
  { id: "p3", name: "Carla", category: "singles", gender: "mujeres" }
];

const results = [
  {
    status: "confirmed",
    category: "dobles",
    winnerIds: ["p1", "p2"],
    loserIds: ["p3"]
  },
  {
    status: "confirmed",
    category: "dobles_mixtos",
    winnerIds: ["p3"],
    loserIds: ["p1"]
  },
  {
    status: "pending",
    category: "dobles",
    winnerIds: ["p2"],
    loserIds: ["p3"]
  }
];

function byId(list) {
  return new Map(list.map(player => [player.id, player]));
}

test("rankPlayers derives doubles and mixed stats from results, not player.category", () => {
  const ranked = byId(rankPlayers(players, results));
  assert.equal(ranked.get("p1").categoryPoints.dobles, 1);
  assert.equal(ranked.get("p1").categoryMatches.dobles, 1);
  assert.equal(ranked.get("p1").categoryMatches.dobles_mixtos, 1);
  assert.equal(ranked.get("p3").categoryPoints.dobles_mixtos, 1);
  assert.equal(ranked.get("p3").categoryPoints.dobles, 0);
  assert.equal(ranked.get("p2").categoryPoints.dobles, 1);
  assert.equal(ranked.get("p2").categoryMatches.dobles_mixtos, 0);
});

test("buildRanking exposes category stats for mixed doubles results", () => {
  const ranked = byId(buildRanking(players, results, []));
  assert.equal(ranked.get("p3").categoryPoints.dobles_mixtos, 1);
  assert.equal(ranked.get("p1").categoryMatches.dobles_mixtos, 1);
  assert.equal(ranked.get("p2").categoryPoints.singles, 0);
});

test("public and admin tables use the same category-based ranking view", () => {
  assert.match(main, /function rankingViewForCategory\(list, category\)/);
  assert.match(main, /categoryMatches\?\.\[category\]/);
  assert.match(main, /categoryPoints\?\.\[category\]/);
  assert.match(main, /const filtered = sortByRanking\(rankingViewForCategory\(/);
  assert.match(main, /rankingViewForCategory\(adminRanking, categoryFilter\)/);
});
