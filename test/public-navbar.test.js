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

test("el navbar de escritorio muestra solo los iconos y despliega la etiqueta al pasar el cursor", () => {
  assert.doesNotMatch(
    css,
    /@media \(max-width: 1680px\) \{[\s\S]*?\.nav a span \{ display: none; \}/,
    "no se deben ocultar todas las etiquetas del navbar en portátiles"
  );
  assert.match(
    css,
    /@media \(min-width: 1081px\) \{[\s\S]*?\.nav a > span \{\s*max-width: 0;[\s\S]*?opacity: 0;/,
    "las etiquetas deben empezar plegadas en escritorio, dejando solo los iconos"
  );
  assert.match(
    css,
    /\.nav-group:focus-within > a > span \{ max-width: 13em; opacity: 1; \}/,
    "la etiqueta debe desplegarse al pasar el cursor o al enfocar el enlace"
  );
  assert.doesNotMatch(
    css,
    /@media \(max-width: 1279px\) and \(min-width: 641px\)/,
    "ya no debe existir la franja que ocultaba etiquetas y desactivaba el submenú"
  );
});

test("el submenú de Campeonatos se abre pegado al enlace en escritorio", () => {
  assert.match(
    css,
    /\.nav-sub \{ position: absolute; top: 100%; left: 0;/,
    "el submenú debe tocar el enlace para que el cursor no pierda el hover"
  );
  assert.match(
    css,
    /\.nav-group:hover \.nav-sub,\s*\n\s*\.nav-group:focus-within \.nav-sub \{ display: block; \}/,
    "el submenú debe abrirse con hover y con foco de teclado"
  );
  assert.doesNotMatch(
    css,
    /\.nav \{ display: flex;[^}]*overflow-x: auto;/,
    "el navbar no debe recortar sus desplegables"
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

