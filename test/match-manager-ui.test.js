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
