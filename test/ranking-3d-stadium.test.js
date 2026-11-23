import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../public/ranking3d.js", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

test("el ranking 3D ya no usa barras cilíndricas ni bloques simples", () => {
  assert.doesNotMatch(source, /CylinderGeometry/);
  assert.doesNotMatch(source, /PolarGridHelper/);
  assert.doesNotMatch(source, /BoxGeometry\(2\.05, height, 1\.7\)/);
  assert.match(source, /function pedestalGeometry\(THREE, width, depth, height\)/);
  assert.match(source, /new THREE\.ExtrudeGeometry\(shape, \{/);
  assert.match(source, /bevelEnabled: true, bevelThickness: 0\.06/);
});

test("podios, trofeo y confeti forman una ceremonia trabajada", () => {
  assert.match(source, /const layout = \[/);
  assert.match(source, /height: 3\.1, width: 2\.6, depth: 2\.3/);
  assert.match(source, /function makeTrophy\(THREE\)/);
  assert.match(source, /MeshPhysicalMaterial\(\{[\s\S]*?clearcoat: 1/);
  assert.match(source, /function makeConfetti\(THREE\)/);
  assert.match(source, /makeGlowSprite\(THREE, "rgba\(245,197,66/);
});

test("el escenario es un estadio de tenis con personas e iluminación", () => {
  assert.match(source, /function makeStadium\(THREE, scene, top, genderLabel\)/);
  assert.match(source, /PlaneGeometry\(11\.4, 21\.8\)/);
  assert.match(source, /function makeNet\(THREE\)/);
  assert.match(source, /function makeCrowd\(THREE, scene\)/);
  assert.match(source, /new THREE\.InstancedMesh\(bodyGeometry, material, seats\.length\)/);
  assert.match(source, /function makePerson\(THREE, shirt, skin\)/);
  assert.match(source, /Floodlights with glow and translucent beams/);
  assert.match(source, /new THREE\.SpotLight\(/);
  assert.match(source, /Umpire chair/);
  assert.match(source, /Advertising boards around the court/);
  assert.match(source, /Centre scoreboard with live top three/);
});

test("las tarjetas, banderas y marcador muestran los datos del jugador", () => {
  assert.match(source, /function flagFor\(name\)/);
  assert.match(source, /window\.LeagueCountryUtils\?\.flag/);
  assert.match(source, /context\.fillText\(flag, nameX, 76\)/);
  assert.match(source, /VER TARJETA →/);
  assert.match(source, /function showPlayerCard\(player, rank\)/);
  assert.match(source, /ranking3d-player-card/);
  assert.match(source, /function makeFlag\(THREE, country\)/);
  assert.match(source, /genderLabel\.toUpperCase\(\)/);
  assert.match(source, /top\.slice\(0, 3\)\.forEach/);
});

test("la vista 3D se actualiza con la modalidad y permite hacer zoom", () => {
  assert.match(source, /export async function initRanking3d\(container, players, gender = "hombres"\)/);
  assert.match(source, /export function updateRanking3d\(players, gender = "hombres"\)/);
  assert.match(main, /import\("\.\/ranking3d\.js\?v=4"\)/);
  assert.match(main, /module\.updateRanking3d\(players, gender\)/);
  assert.match(main, /initRanking3d\(container, players, rankingGender\)/);
  assert.match(main, /__ranking3dUpdate\?\.\(filtered, rankingGender\)/);
  assert.match(source, /data-zoom="in"/);
  assert.match(source, /data-zoom="reset"/);
  assert.match(source, /renderer\.domElement\.addEventListener\("wheel", onWheel/);
  assert.match(css, /\.ranking3d-controls \{[^}]*position: absolute/);
  assert.match(css, /\.ranking3d \{[^}]*height: 560px/);
});
