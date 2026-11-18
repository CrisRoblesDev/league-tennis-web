import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("el navbar usa enlaces planos con estado activo", () => {
  assert.match(css, /\.nav a\.is-active \{/, "falta el estado activo del navbar");
  assert.match(css, /\.nav a::after \{/, "falta el indicador de sección activa");
  assert.doesNotMatch(
    css,
    /\.nav a \{[^}]*background: rgba\(255,255,255,\.07\)/,
    "los enlaces no deben seguir siendo píldoras con fondo"
  );
});

test("la sección visible marca su enlace en el navbar", () => {
  assert.match(main, /function initNavScrollSpy\(/);
  assert.match(main, /initNavScrollSpy\(\);/);
});

test("las etiquetas del navbar se ven en pantallas de portátil", () => {
  assert.doesNotMatch(
    css,
    /@media \(max-width: 1680px\) \{[\s\S]*?\.nav a span \{ display: none; \}/,
    "no se deben ocultar todas las etiquetas del navbar en portátiles"
  );
  assert.match(
    css,
    /@media \(max-width: 1279px\) and \(min-width: 641px\) \{\s*\.nav a \{[^}]*\}\s*\.nav a span \{ display: none; \}/,
    "las etiquetas solo pueden ocultarse en la franja estrecha, con iconos visibles"
  );
});

test("las acciones de cuenta viven en un menú desplegable", () => {
  assert.match(main, /class="account-wrap"/);
  assert.match(main, /class="account-menu" id="accountMenu" role="menu" hidden/);
  assert.match(main, /function toggleAccountMenu\(event\)/);
  assert.match(main, /function closeAccountMenu\(\)/);
  assert.match(css, /\.account-menu \{/);
  assert.match(css, /\.account-trigger \{/);
});

