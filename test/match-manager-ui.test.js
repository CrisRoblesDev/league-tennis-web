import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = file => fs.readFileSync(path.join(process.cwd(), "public", file), "utf8");

test("la vista de partido es una hoja modal en móvil con desplazamiento moderno", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.match(manager, /\.match-detail\s*\{[^}]*position:\s*fixed/);
  assert.match(manager, /\.match-detail\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(mobile, /\.match-detail\s*\{[^}]*position:\s*fixed/);
  assert.match(mobile, /\.match-detail\s*\{[^}]*height:\s*min\(/);
  assert.match(mobile, /\.match-card-grid\s*\{[^}]*scroll-snap-type/);
  assert.match(manager, /scrollbar-width:\s*thin/);
});

test("la hoja modal no queda atrapada en el panel animado", () => {
  const html = read("index.html");
  const panel = html.slice(html.indexOf('id="desafios"'), html.indexOf('data-hub-panel="store"'));
  assert.doesNotMatch(panel, /id="matchDetailView"/);
});

test("cada servicio del gestor muestra su propia vista", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  assert.match(manager, /#desafios\[data-service="desafio"\] \[data-match-tab="players"\] \{ display: none; \}/);
  assert.match(manager, /#desafios\[data-service="partner"\] \[data-match-tab="mine"\]/);

  const js = read("matches.js");
  assert.match(js, /function setTab\(tab\) \{/);
  assert.match(js, /getTab: \(\) => state\.tab/);
  assert.match(js, /if \(activeHubTab === "partner"\) state\.tab = "players"/);
});

test("el modal de creación explica cada bloque del formulario", () => {
  const html = read("index.html");
  const modal = html.slice(html.indexOf('id="matchCreateModal"'), html.indexOf('id="profileEditModal"'));
  assert.match(modal, /match-modal-intro/);
  assert.match(modal, /match-form-section/);
  assert.match(modal, /match-form-hint/);
});

test("el desafío móvil usa un asistente con progreso y navegación", () => {
  const html = read("index.html");
  const modal = html.slice(html.indexOf('id="matchCreateModal"'), html.indexOf('id="profileEditModal"'));
  assert.match(modal, /match-create-steps/);
  assert.match(modal, /data-create-step="0"/);
  assert.match(modal, /id="matchCreateProgress"/);
  assert.match(modal, /id="matchCreateBack"/);
  assert.match(modal, /id="matchCreateNext"/);
  assert.match(modal, /match-create-submit/);
});

test("el asistente móvil muestra una sección y fija la navegación", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.match(mobile, /\.match-create-form\s+\.match-form-section:not\(\.is-active\)\s*\{\s*display:\s*none/);
  assert.match(mobile, /\.match-create-nav\s*\{[^}]*position:\s*sticky/);
  assert.match(mobile, /\[data-step="2"\]\s+\.match-create-submit\s*\{[^}]*display:\s*block/);
});

test("el gestor móvil es una app con salida y navegación inferior", () => {
  const html = read("index.html");
  const panel = html.slice(html.indexOf('id="desafios"'), html.indexOf('data-hub-panel="store"'));
  assert.match(panel, /class="match-app-bar"/);
  assert.match(panel, /MatchManager\.closeApp\(\)/);
  assert.match(panel, /class="match-app-scroll"/);
  assert.match(panel, /class="match-tabs match-app-nav"/);
  assert.equal([...panel.matchAll(/data-match-tab="/g)].length, 3);
  assert.match(panel, /<svg/);
});

test("la app móvil ocupa la pantalla y fija la barra inferior", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.match(mobile, /body\.match-app-open\s+#desafios\s*\{[^}]*position:\s*fixed/);
  assert.match(mobile, /body\.match-app-open\s+#desafios\s*\{[^}]*height:\s*100dvh/);
  assert.match(mobile, /\.match-app-scroll\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(mobile, /\.match-app-nav\s*\{[^}]*position:\s*sticky/);
  assert.match(mobile, /\.match-app-nav\s*\{[^}]*env\(safe-area-inset-bottom/);
});

test("los filtros viven en un solo modal y ya no existe el de deporte", () => {
  const html = read("index.html");
  const modal = html.slice(html.indexOf('id="matchFilterModal"'), html.indexOf('id="matchCreateModal"'));
  const panel = html.slice(html.indexOf('id="desafios"'), html.indexOf('data-hub-panel="store"'));
  assert.match(panel, /MatchManager\.openFilters\(\)/);
  assert.match(panel, /id="matchFilterSummary"/);
  assert.doesNotMatch(panel, /matchSportFilter/);
  assert.match(modal, /class="match-filters"/);
  assert.match(modal, /id="matchLevelFilter"/);
  assert.match(modal, /id="matchZoneFilter"[^>]*list="matchZoneList"/);
  assert.match(modal, /id="matchDateFilter"/);
  assert.match(modal, /id="matchOrderFilter"/);
  assert.match(modal, /MatchManager\.resetFilters\(\)/);
  assert.doesNotMatch(html, /matchSportFilter/);
});

test("el modal de filtros se presenta como hoja inferior en móvil", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.match(manager, /\.match-filter-toggle\s*\{/);
  assert.match(manager, /\.match-filter-box\s*\{/);
  assert.match(manager, /\.match-filter-actions\s*\{/);
  assert.match(mobile, /\.modal:has\(\.match-filter-box\)\s*\{[^}]*align-items:\s*flex-end/);
  assert.match(mobile, /\.match-filter-box\s*\{[^}]*border-radius:\s*22px 22px 0 0/);
});

test("crear partido permite jugar sin compañero y con zona escrita a mano", () => {
  const html = read("index.html");
  const modal = html.slice(html.indexOf('id="matchCreateModal"'), html.indexOf('id="profileEditModal"'));
  assert.equal([...modal.matchAll(/value="">Abierto a cualquier jugador/g)].length, 3);
  assert.match(modal, /id="matchCreateTeammate"/);
  assert.match(modal, /name="zone"[^>]*list="matchZoneList"/);
  assert.match(html, /<datalist id="matchZoneList">/);
  assert.match(modal, /name="startTime"/);
  assert.match(modal, /name="endTime"/);
  assert.match(modal, /name="notes"/);
});

test("las pestañas del gestor también se ven en escritorio", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const desktop = manager.slice(0, manager.indexOf("@media (max-width: 1080px)"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.doesNotMatch(desktop, /\.match-tabs\.match-app-nav\s*\{\s*display:\s*none/);
  assert.match(desktop, /\.match-tabs\s*\{[^}]*display:\s*flex/);
  assert.match(mobile, /\.match-app-nav\s*\{[^}]*display:\s*flex/);
});

test("el botón de escritorio no flota sobre los campos del formulario", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const desktop = manager.slice(0, manager.indexOf("@media (max-width: 1080px)"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.doesNotMatch(desktop, /\.match-create-form\s*>\s*\.btn\s*\{[^}]*position:\s*sticky/);
  assert.match(mobile, /\.match-create-form\s+\.match-create-submit\s*\{[^}]*position:\s*sticky/);
});
