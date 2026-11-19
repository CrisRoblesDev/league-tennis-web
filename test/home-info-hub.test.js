import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

test("Reglamento y FAQ son pestañas separadas dentro de un segundo hub", () => {
  assert.match(html, /class="hub-nav info-nav"[^>]*aria-label="Reglamento y preguntas frecuentes"/);
  assert.match(html, /data-info-tab="rules"[^>]*>[\s\S]*?Reglamento/);
  assert.match(html, /data-info-tab="faq"[^>]*>[\s\S]*?FAQ/);
  assert.match(html, /data-info-panel="rules"/);
  assert.match(html, /data-info-panel="faq"[^>]*hidden/);
  assert.match(html, /class="hub-nav-glider info-nav-glider"/);
});

test("setInfoTab activa una sola pestaña y muestra solo su panel", () => {
  const start = js.indexOf("function moveInfoGlider()");
  const end = js.indexOf("function infoTabFromHash(", start);
  assert.notEqual(start, -1, "falta moveInfoGlider en main.js");
  assert.notEqual(end, -1, "falta infoTabFromHash en main.js");

  const makeElement = dataset => {
    const element = {
      dataset,
      hidden: false,
      style: {},
      classes: new Set(),
      setAttribute() {}
    };
    element.classList = {
      toggle(name, on) { on ? element.classes.add(name) : element.classes.delete(name); },
      contains(name) { return element.classes.has(name); }
    };
    return element;
  };
  const rulesTab = makeElement({ infoTab: "rules" });
  const faqTab = makeElement({ infoTab: "faq" });
  const rulesPanel = makeElement({ infoPanel: "rules" });
  const faqPanel = makeElement({ infoPanel: "faq" });
  const tabs = [rulesTab, faqTab];
  const panels = [rulesPanel, faqPanel];
  const document = {
    querySelectorAll(selector) {
      if (selector === "[data-info-tab]") return tabs;
      if (selector === "[data-info-panel]") return panels;
      return [];
    },
    querySelector(selector) {
      if (selector === ".info-nav-glider") return { style: {} };
      if (selector === "[data-info-tab].is-active") return tabs.find(tab => tab.classList.contains("is-active"));
      return null;
    }
  };
  const fn = new Function("document", "requestAnimationFrame", `${js.slice(start, end)} return setInfoTab;`);
  const setInfoTab = fn(document, callback => callback());

  setInfoTab("faq");
  assert.equal(faqTab.classList.contains("is-active"), true);
  assert.equal(rulesTab.classList.contains("is-active"), false);
  assert.equal(faqPanel.hidden, false);
  assert.equal(rulesPanel.hidden, true);

  setInfoTab("desconocido");
  assert.equal(rulesTab.classList.contains("is-active"), true);
  assert.equal(faqTab.classList.contains("is-active"), false);
  assert.equal(rulesPanel.hidden, false);
  assert.equal(faqPanel.hidden, true);
});

test("#faq abre la pestaña FAQ y #reglamento abre Reglamento", () => {
  const start = js.indexOf("function infoTabFromHash(");
  const end = js.indexOf("function initInfoHub(", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const infoTabFromHash = new Function(`${js.slice(start, end)} return infoTabFromHash;`)();
  assert.equal(infoTabFromHash("#faq"), "faq");
  assert.equal(infoTabFromHash("#reglamento"), "rules");
  assert.equal(infoTabFromHash(""), "rules");
});

test("el segundo hub se inicializa al cargar la home", () => {
  assert.match(js, /initInfoHub\(\);/);
  assert.match(css, /\.info-nav[\s\S]{0,400}\.info-nav-glider/);
});

test("#reglamento muestra el encabezado de la sección, no solo el panel", () => {
  const start = js.indexOf("function initInfoHub(");
  const end = js.indexOf("function initScrollReveal(", start);
  const body = js.slice(start, end);
  assert.match(body, /getElementById\("reglamento"\)/);
  assert.match(css, /\.info-section \{ scroll-margin-top:/);
});

test("initInfoHub no secuestra los hashes de otras secciones", () => {
  const start = js.indexOf("function moveInfoGlider()");
  const end = js.indexOf("function initScrollReveal(", start);
  const scrolled = [];
  const target = { scrollIntoView: () => scrolled.push("scroll") };
  const document = {
    readyState: "complete",
    querySelector(selector) {
      if (selector === "[data-info-tab]") return {};
      if (selector.startsWith("[data-info-panel")) return target;
      return null;
    },
    getElementById(id) { return id === "reglamento" ? target : null; },
    querySelectorAll() { return []; }
  };
  const listeners = {};
  const window = { addEventListener: (name, callback) => { listeners[name] = callback; } };
  const location = { hash: "#torneo" };
  const initInfoHub = new Function("document", "window", "location", "requestAnimationFrame", `${js.slice(start, end)} return initInfoHub;`)(document, window, location, callback => callback());

  initInfoHub();
  assert.deepEqual(scrolled, [], "un hash de otra sección no debe desplazar a Reglamento");

  location.hash = "#reglamento";
  listeners.hashchange();
  assert.deepEqual(scrolled, ["scroll"], "#reglamento sí debe desplazar a la sección");
});
