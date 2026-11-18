import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

test("el nav ya no envía MAIN DRAW al ranking", () => {
  assert.doesNotMatch(html, /<span>MAIN DRAW<\/span>/, "no debe quedar el ítem suelto MAIN DRAW en el nav");
});

test("Campeonatos agrupa Main Draw y Ranking como accesos propios", () => {
  assert.match(html, /<h2>Campeonatos<\/h2>/);
  assert.match(html, /id="main-draw"/, "el cuadro público necesita su ancla");
  assert.match(html, /href="#main-draw"[^>]*>Main Draw/, "Campeonatos debe enlazar al Main Draw");
  assert.match(html, /href="#ranking"[^>]*>Ranking/, "Campeonatos debe enlazar al Ranking");
});

test("la sección de la tabla se llama Ranking, no MAIN DRAW", () => {
  assert.match(html, /<section class="section ranking-section" id="ranking">/);
  assert.doesNotMatch(html, /<h2>MAIN DRAW<\/h2>/);
  assert.match(html, /<h2>Ranking<\/h2>/);
});
