import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const matches = readFileSync(new URL("../public/matches.js", import.meta.url), "utf8");

test("Mi perfil incluye el perfil de jugador de Desafíos", () => {
  const modal = html.slice(html.indexOf('id="profileEditModal"'), html.indexOf('id="matchChatSheet"'));
  assert.match(modal, /data-tab="jugador"/);
  assert.match(modal, /id="profileTab-jugador"/);
  assert.match(modal, /id="profilePlayerCard"/);
  assert.match(main, /if \(tabName === "jugador"\) renderProfilePlayerTab\(\)/);
  assert.match(main, /function renderProfilePlayerTab\(/);
  assert.match(main, /openChallengeStyleFromAccount\('\$\{escapeHtml\(player\.id\)\}'\)/);
  assert.match(main, /openAdminPlayerEditor\('\$\{escapeHtml\(player\.id\)\}'\)/);
});

test("el perfil de jugador preview usa la bandera y el estilo compartidos", () => {
  const fn = main.slice(main.indexOf("function renderProfilePlayerTab("), main.indexOf("async function openChallengeStyleFromAccount("));
  assert.match(fn, /countryFlag\(player\.country\)/);
  assert.match(fn, /countryLabel\(player\.country\)/);
  assert.match(fn, /--profile-card-color:/);
  assert.match(fn, /--profile-avatar-border:/);
  assert.match(fn, /--profile-name-color:/);
  assert.match(fn, /playerTextureClass\(player\)/);
  assert.match(fn, /Editar estilo/);
  assert.match(fn, /Editar datos/);
});

test("el estilo abierto desde Mi perfil vuelve al perfil de jugador al guardar", () => {
  const account = main.slice(main.indexOf("async function openChallengeStyleFromAccount("), main.indexOf("function toggleAccountMenu("));
  assert.match(account, /MatchManager\.refresh\(\)/);
  assert.match(account, /openStyleForm\(\{ returnToAccountProfile: true, playerId \}\)/);

  assert.match(matches, /form\.dataset\.returnAccount = options\.returnToAccountProfile \? "1" : ""/);
  assert.match(matches, /window\.openProfileEditModal\?\.\(\)/);
  assert.match(matches, /window\.showProfileTab\?\.\("jugador"\)/);
});
