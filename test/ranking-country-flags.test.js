import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("Rusia y Ucrania están disponibles como nacionalidad", () => {
  assert.match(main, /name: "Rusia", flag: "🇷🇺"/);
  assert.match(main, /name: "Ucrania", flag: "🇺🇦"/);
});

test("el ranking muestra la bandera del país en lugar de las iniciales", () => {
  assert.match(main, /function countryFlag\(/, "falta el helper que traduce país a bandera");
  assert.match(main, /class="avatar avatar-flag"/, "la fila del ranking debe pintar la bandera");
  const filterPlayersBody = main.match(/function filterPlayers\(\)[\s\S]*?\nfunction /)?.[0] || "";
  assert.doesNotMatch(
    filterPlayersBody,
    /const initials/,
    "la fila del ranking ya no debe calcular iniciales"
  );
});
