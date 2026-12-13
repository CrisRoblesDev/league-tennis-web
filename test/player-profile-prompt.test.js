import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("los usuarios sin perfil de jugador reciben un modal que pueden cerrar", () => {
  assert.match(main, /function ensurePlayerProfileRequiredModal\(\)/);
  assert.match(main, /modal\.id = "playerProfileRequiredModal"/);
  assert.match(main, /onclick="closeModal\('playerProfileRequiredModal'\)"/);
  assert.match(main, /Ahora no/);
  assert.match(main, /function promptPlayerProfileIfNeeded\(\)/);
  assert.match(main, /openModal\("playerProfileRequiredModal"\)/);
});

test("el aviso se omite si el admin ya creó el perfil o si el usuario es admin", () => {
  assert.match(main, /if \(isAdminPage \|\| !currentUser \|\| isAdminUser\(\)\) return;/);
  assert.match(main, /if \(players\.some\(player => player && player\.userId === currentUser\.id\)\) return;/);
  assert.match(main, /await loadPlayers\(\);\s*promptPlayerProfileIfNeeded\(\);/);
});

test("el modal crea el perfil con la API y refresca el gestor", () => {
  assert.match(main, /async function saveRequiredPlayerProfile\(event\)/);
  assert.match(main, /api\("\/api\/players", \{ method: "POST", body: JSON\.stringify\(body\) \}\)/);
  assert.match(main, /closeModal\("playerProfileRequiredModal"\);[\s\S]{0,120}await loadPlayers\(\);/);
  assert.match(main, /window\.MatchManager\?\.refresh/);
  assert.match(main, /promptPhoneIfNeeded\(\);\s*if \(!isClubPage\) promptPlayerProfileIfNeeded\(\);/);
});
