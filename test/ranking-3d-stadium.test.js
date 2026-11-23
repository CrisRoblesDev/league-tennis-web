import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../public/ranking3d.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

test("el ranking 3D ya no usa barras cilíndricas", () => {
  assert.doesNotMatch(source, /CylinderGeometry/);
  assert.doesNotMatch(source, /PolarGridHelper/);
  assert.match(source, /BoxGeometry\(2\.05, height, 1\.7\)/);
});

test("el escenario es un estadio de tenis realista", () => {
  assert.match(source, /function makeStadium\(THREE, scene, genderLabel\)/);
  assert.match(source, /PlaneGeometry\(11\.4, 21\.8\)/);
  assert.match(source, /function makeNet\(THREE\)/);
  assert.match(source, /new THREE\.InstancedMesh\(seatGeometry, seatMaterial, seats\.length\)/);
  assert.match(source, /Floodlight masts/);
  assert.match(source, /Big scoreboard above the far stand/);
  assert.match(source, /RANKING 3D/);
});

test("las tarjetas muestran la bandera del país", () => {
  assert.match(source, /function flagFor\(name\)/);
  assert.match(source, /window\.LeagueCountryUtils\?\.flag/);
  assert.match(source, /context\.fillText\(flag, nameX, 82\)/);
  assert.match(source, /\$\{flag \? `\$\{flag\} ` : ""\}\$\{player\.name\}/);
});

test("la vista 3D se actualiza con la modalidad elegida", () => {
  assert.match(source, /export async function initRanking3d\(container, players, gender = "hombres"\)/);
  assert.match(source, /export function updateRanking3d\(players, gender = "hombres"\)/);
  assert.match(main, /import\("\.\/ranking3d\.js\?v=2"\)/);
  assert.match(main, /module\.updateRanking3d\(players, gender\)/);
  assert.match(main, /initRanking3d\(container, players, rankingGender\)/);
  assert.match(main, /__ranking3dUpdate\?\.\(filtered, rankingGender\)/);
  assert.match(css, /\.ranking3d \{[^}]*height: 560px/);
});
