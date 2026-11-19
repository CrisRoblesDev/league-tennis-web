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

test("el botón de escritorio no flota sobre los campos del formulario", () => {
  const css = read("styles.css");
  const manager = css.slice(css.indexOf("/* ===== MATCH MANAGER ===== */"));
  const desktop = manager.slice(0, manager.indexOf("@media (max-width: 1080px)"));
  const mobile = manager.slice(manager.indexOf("@media (max-width: 700px)"));
  assert.doesNotMatch(desktop, /\.match-create-form\s*>\s*\.btn\s*\{[^}]*position:\s*sticky/);
  assert.match(mobile, /\.match-create-form\s+\.match-create-submit\s*\{[^}]*position:\s*sticky/);
});
