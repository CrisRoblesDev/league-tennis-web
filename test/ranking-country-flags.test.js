import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
const matches = readFileSync(new URL("../public/matches.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

test("Rusia, Ucrania e Israel están disponibles como nacionalidad", () => {
  assert.match(main, /name: "Rusia", flag: "🇷🇺"/);
  assert.match(main, /name: "Ucrania", flag: "🇺🇦"/);
  assert.match(main, /name: "Israel", flag: "🇮🇱"/);
});

test("todas las vistas usan la misma resolución de banderas", () => {
  assert.match(main, /function normalizeCountryName\(/);
  assert.match(main, /function findCountry\(/);
  assert.match(main, /window\.LeagueCountryUtils = \{/);
  assert.match(main, /window\.LeagueCountries = COUNTRIES/);
  assert.match(main, /countryFlag\(c\.name\)/, "el selector de banderas usa el helper compartido");
  assert.match(main, /countryOptions\(/, "el select de país usa las opciones compartidas");
  assert.match(matches, /window\.LeagueCountryUtils\?\.flag/, "el editor de estilo delega en el helper compartido");

  const start = main.indexOf("const COUNTRIES");
  const end = main.indexOf("let currentUser", start);
  const api = new Function("window", `${main.slice(start, end)}; return { countryFlag, countryLabel };`)({});
  assert.equal(api.countryFlag("  rusia "), "🇷🇺");
  assert.equal(api.countryFlag("Russia"), "🇷🇺");
  assert.equal(api.countryFlag("México"), "🇲🇽");
  assert.equal(api.countryFlag(""), "");
  assert.equal(api.countryLabel("usa"), "Estados Unidos");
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

test("las tarjetas de Jugadores muestran la bandera cuando no hay foto", () => {
  const avatarBody = matches.match(/function avatar\(player\) \{[\s\S]*?\n  \}/)?.[0] || "";
  assert.match(avatarBody, /countryFlag\(player\.country\)/, "el avatar debe usar la bandera compartida");
  assert.match(avatarBody, /match-avatar is-flag/, "la bandera necesita su propia variante visual");
  assert.match(styles, /\.match-avatar\.is-flag/, "falta el estilo de la bandera en las tarjetas");
});
