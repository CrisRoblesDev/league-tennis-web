import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("el ranking solo ofrece Hombres y Mujeres", () => {
  const tabs = html.match(/<div class="ranking-gender-tabs"[\s\S]*?<\/div>/)?.[0] || "";
  assert.doesNotMatch(tabs, />Todos</, "no debe quedar la pestaña Todos");
  assert.doesNotMatch(tabs, /data-ranking-gender=""/, "no debe quedar la modalidad mixta");
  assert.match(tabs, /class="active" data-ranking-gender="hombres"[^>]*>Hombres/);
  assert.match(tabs, /data-ranking-gender="mujeres"[^>]*>Mujeres/);
});

test("el ranking arranca en Hombres y no duplica el filtro de género", () => {
  assert.doesNotMatch(html, /id="genderFilter"/, "el selector de género repetía las pestañas");
  assert.match(main, /let rankingGender = "hombres";/);
  assert.match(main, /function setRankingGender\(value\) \{[\s\S]*?rankingGender = value;/);
  assert.match(main, /\(p\.gender \|\| "hombres"\) === rankingGender/);
  assert.doesNotMatch(main, /getElementById\("genderFilter"\)/);
});
