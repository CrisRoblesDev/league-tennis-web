import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("el header del admin tiene el mismo menú que la página pública", () => {
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)?.[0] || "";
  assert.ok(nav, "falta el nav en el header del admin");
  assert.match(nav, /class="nav-group"/, "Campeonatos debe agrupar su submenú");
  assert.match(nav, /href="\/#main-draw"[^>]*><span>Main Draw<\/span>/, "el submenú debe llevar al Main Draw público");
  assert.match(nav, /href="\/#ranking"[^>]*><span>Ranking<\/span>/, "el submenú debe llevar al Ranking público");
  assert.match(html, /<button class="hamburger" id="hamburger"[^>]*onclick="toggleMenu\(\)"/, "el admin necesita el botón de menú móvil");
});

test("las acciones del admin se pueden mover al menú móvil", () => {
  assert.match(
    html,
    /class="header-actions admin-header-actions"/,
    "el contenedor del admin debe incluir la clase que syncHeaderLayout mueve al nav"
  );
});

test("Mi perfil funciona también desde el panel admin", () => {
  assert.match(
    main,
    /const form = document\.getElementById\("profileEditForm"\);\s*if \(!form\) \{\s*window\.location\.href = "\/\?perfil=1";/,
    "sin formulario de perfil en la página, Mi perfil debe abrir el editor público"
  );
  assert.match(
    main,
    /get\("perfil"\) === "1" && currentUser\) \{\s*openProfileEditModal\(\);/,
    "la página pública debe abrir el editor cuando llega con ?perfil=1"
  );
});
