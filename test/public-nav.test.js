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
  assert.match(html, /class="hub-panel ranking-section" id="ranking"/);
  assert.doesNotMatch(html, /<h2>MAIN DRAW<\/h2>/);
  assert.match(html, /<h2>Ranking<\/h2>/);
});

test("el menú despliega Main Draw y Ranking dentro de Campeonatos", () => {
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.match(nav, /class="nav-sub"/, "falta el submenú de Campeonatos");
  assert.match(nav, /href="#main-draw"[^>]*><span>Main Draw<\/span>/, "el submenú debe enlazar al Main Draw");
  assert.match(nav, /href="#ranking"[^>]*><span>Ranking<\/span>/, "el submenú debe enlazar al Ranking");
});

test("el menú muestra Accesorios y ya no Ropa", () => {
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.doesNotMatch(nav, /<span>ROPA<\/span>/, "el ítem Ropa debe salir del menú");
  assert.match(nav, /<span>ACCESORIOS<\/span>/, "el menú debe ofrecer Accesorios");
});

test("el hero enlaza sutilmente al Instagram de la liga", () => {
  const hero = html.slice(html.indexOf('<section class="hero">'), html.indexOf("</section>"));
  assert.match(hero, /class="hero-social"/);
  assert.match(hero, /href="https:\/\/www\.instagram\.com\/league_aventura\?bqrl=MWd6OG16OW1xd200Mg=="/);
  assert.match(hero, /@league_aventura/);
  assert.match(hero, /rel="noopener noreferrer"/);
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.hero-social \{[^}]*color: rgba\(216,224,231,\.72\)/);
});

test("Desafíos y Encuentra tu partner son servicios separados en nav y pestañas", () => {
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.match(nav, /href="#desafios"[^>]*>[\s\S]*?<span>DESAFÍOS<\/span>/);
  assert.match(nav, /href="#partner"[^>]*>[\s\S]*?<span>ENCUENTRA TU PARTNER<\/span>/);

  const hub = html.match(/<nav class="hub-nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.match(hub, /data-hub-tab="desafio"[\s\S]*?<span>DESAFÍOS<\/span>/);
  assert.match(hub, /data-hub-tab="partner"[\s\S]*?<span>ENCUENTRA TU PARTNER<\/span>/);
  assert.match(html, /id="partner" class="hub-anchor"/);
  assert.match(html, /id="desafios" data-hub-panel="desafio partner"/);
});

test("el enlace Tienda del pie apunta a la tienda, no a un ancla inexistente", () => {
  assert.doesNotMatch(html, /href="#tienda"/);
  assert.match(html, /<a href="\/tienda">Tienda<\/a>/);
});

