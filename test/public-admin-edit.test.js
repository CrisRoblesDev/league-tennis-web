import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const matches = readFileSync(new URL("../public/matches.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
const api = readFileSync(new URL("../functions/api/players/[id].js", import.meta.url), "utf8");

test("solo el admin ve la columna de edición del ranking", () => {
  assert.match(html, /<th class="ranking-edit-col">Editar<\/th>/);
  assert.match(main, /class="ranking-edit-col"><button[^>]*openAdminPlayerEditor/);
  assert.match(main, /function isAdminUser\(\)/);
  assert.match(main, /document\.body\.classList\.toggle\("is-admin-user", isAdminUser\(\)\)/);
  assert.match(css, /\.ranking-edit-col \{ display: none; \}/);
  assert.match(css, /\.is-admin-user \.ranking-edit-col \{ display: table-cell; \}/);
});

test("el modal de administración edita todos los atributos del jugador", () => {
  const modal = html.slice(html.indexOf('id="adminPlayerEditModal"'), html.indexOf("<!-- PROFILE EDIT MODAL"));
  ["playerId", "name", "level", "category", "gender", "zone", "country", "matches", "manualPoints", "bio"].forEach(name => {
    assert.match(modal, new RegExp(`name="${name}"`), `Falta ${name} en el modal`);
  });
  assert.match(modal, /id="adminCountryList"/);
  assert.match(main, /async function openAdminPlayerEditor\(playerId\)/);
  assert.match(main, /async function saveAdminPlayerEditor\(event\)/);
  assert.match(main, /manualPoints: Number\(value\("manualPoints"\)\) \|\| 0/);
  assert.match(main, /matches: Number\(value\("matches"\)\) \|\| 0/);
  assert.match(main, /adminPlayerEditForm"\)\?\.addEventListener\("submit", saveAdminPlayerEditor\)/);
});

test("la API permite al admin editar otros perfiles y sus puntos base", () => {
  assert.match(api, /const isAdmin = users\.some\(item => item && item\.id === userId && item\.role === "admin"\)/);
  assert.match(api, /players\[idx\]\.userId !== userId && !isAdmin/);
  assert.match(api, /if \(isAdmin\) \{[\s\S]*?player\.matches = b\.matches/);
  assert.match(api, /player\.manualPoints = Math\.floor\(points\)/);
});

test("el editor de estilo respeta al jugador elegido por el admin", () => {
  assert.match(matches, /user\(\)\?\.role === "admin"/);
  assert.match(matches, /state\.players\.find\(item => item\.id === options\.playerId\)/);
  assert.match(matches, /form\.dataset\.returnProfile = options\.returnProfileId/);
  assert.match(matches, /form\.dataset\.playerId = player\.id/);
  assert.match(matches, /const playerId = form\.dataset\.playerId \|\| myPlayer\(\)\?\.id/);
  assert.match(matches, /data-match-action="editPlayer"/);
});
