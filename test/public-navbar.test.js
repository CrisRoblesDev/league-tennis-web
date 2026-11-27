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

test("el resaltado del navbar sigue la sección visible, incluido Main Draw", () => {
  const start = main.indexOf("function initNavScrollSpy(");
  const end = main.indexOf("function closeNavMenu(", start);
  const makeSection = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, height: bottom - top }) });
  const torneo = makeSection(-144, 188);
  const ranking = makeSection(350, 1000);
  const reglamento = makeSection(2000, 3000);
  const makeLink = href => {
    let active = false;
    return {
      getAttribute: () => href,
      classList: { toggle: (name, on) => { active = on; } },
      get isActive() { return active; }
    };
  };
  const links = [makeLink("#torneo"), makeLink("#main-draw"), makeLink("#ranking"), makeLink("#reglamento")];
  const listeners = {};
  const location = { hash: "" };
  const window = { innerHeight: 720, addEventListener: (name, callback) => { listeners[name] = callback; } };
  const document = {
    querySelectorAll: () => links,
    getElementById: id => ({ torneo, ranking, reglamento })[id] || null
  };
  new Function("document", "window", "location", "requestAnimationFrame", `${main.slice(start, end)} return initNavScrollSpy;`)(document, window, location, callback => callback())();

  assert.equal(typeof listeners.scroll, "function");
  assert.deepEqual(links.map(link => link.isActive), [true, false, false, false]);

  torneo.getBoundingClientRect = () => ({ top: -350, bottom: -50, height: 300 });
  ranking.getBoundingClientRect = () => ({ top: 186, bottom: 1000, height: 814 });
  listeners.scroll();
  assert.deepEqual(links.map(link => link.isActive), [false, false, true, false]);

  location.hash = "#main-draw";
  listeners.hashchange();
  assert.deepEqual(links.map(link => link.isActive), [true, false, false, false]);
  location.hash = "#faq";
  listeners.hashchange();
  assert.deepEqual(links.map(link => link.isActive), [false, false, false, true]);
});

test("el resaltado del nav distingue Desafíos de Encuentra tu partner", () => {
  assert.match(main, /const sectionId = href === "#partner" \? "desafios" : href\.slice\(1\)/);
  assert.match(main, /activeHref = hubTab === "partner" \? "#partner" : "#desafios"/);
  assert.match(main, /if \(hash === "#desafios"\) return \{ tab: "desafio" \}/);
  assert.match(main, /if \(hash === "#partner"\) return \{ tab: "partner" \}/);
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

