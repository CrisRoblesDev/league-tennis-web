import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequestPost as saveTournament, onRequestGet as listTournaments } from "../functions/api/tournaments/index.js";
import { onRequestPost as register } from "../functions/api/auth/register.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function createGitHubMock() {
  const files = new Map();
  return {
    files,
    fetch: async (input, options = {}) => {
      const url = new URL(input);
      const contentPath = url.pathname.match(/\/contents\/data\/([^/]+)$/);
      if (options.method === "PUT" && contentPath) {
        const body = JSON.parse(options.body);
        files.set(contentPath[1], Buffer.from(body.content, "base64").toString("utf8"));
        return Response.json({ ok: true }, { status: 201 });
      }
      if (contentPath) {
        const file = files.get(contentPath[1]);
        if (!file) return Response.json({ message: "Not Found" }, { status: 404 });
        return Response.json({
          sha: `sha-${contentPath[1]}`,
          content: Buffer.from(file, "utf8").toString("base64")
        });
      }
      if (/\/branches\//.test(url.pathname)) return Response.json({ name: "master" });
      if (/\/repos\/test-owner\/test-repo$/.test(url.pathname)) return Response.json({ name: "test-repo" });
      return Response.json({ message: "Unexpected test request" }, { status: 500 });
    }
  };
}

test("el API guarda y devuelve la lista de lesionados filtrada a los participantes", async () => {
  const originalFetch = globalThis.fetch;
  const github = createGitHubMock();
  globalThis.fetch = github.fetch;
  const env = {
    GITHUB_TOKEN: "test-token",
    GITHUB_OWNER: "test-owner",
    GITHUB_REPO: "test-repo",
    GITHUB_BRANCH: "master",
    SESSION_SECRET: "test-session-secret-with-more-than-32-characters",
    ADMIN_EMAIL: "admin@example.com"
  };

  try {
    const registration = await register({
      request: new Request("https://league.example/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Admin Lesiones",
          email: "admin@example.com",
          password: "a-secure-password",
          level: "3.5",
          zone: "Aventura / Sunny Isles"
        })
      }),
      env
    });
    assert.equal(registration.status, 200);
    const sessionCookie = registration.headers.get("Set-Cookie").split(";")[0];
    const users = JSON.parse(github.files.get("users.json"));
    users.push({ id: "u1", name: "Joao Figiwara", role: "miembro" });
    users.push({ id: "u2", name: "Ana Torres", role: "miembro" });
    github.files.set("users.json", JSON.stringify(users));

    const response = await saveTournament({
      request: new Request("https://league.example/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sessionCookie },
        body: JSON.stringify({
          action: "save",
          tournament: {
            id: "t-lesion",
            name: "Copa Lesiones",
            mode: "knockout",
            capacity: 8,
            status: "abierto",
            stages: [{ id: "stage-1", name: "Final", kind: "bracket" }],
            participants: ["u1", "u2"],
            matches: [{ id: "m1", stageId: "stage-1", a: "u1", b: "u2", sa: null, sb: null }],
            injured: ["u1", "u1", "u-ajeno"]
          }
        })
      }),
      env
    });
    assert.equal(response.status, 200);
    const saved = (await response.json()).tournament;
    assert.deepEqual(saved.injured, ["u1"]);

    const list = await listTournaments({
      request: new Request("https://league.example/api/tournaments"),
      env
    });
    const payload = await list.json();
    const returned = payload.tournaments.find(item => item.id === "t-lesion");
    assert.deepEqual(returned.injured, ["u1"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function loadInjuryHelpers() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("const injuredList =");
  const end = source.indexOf("function notify(", start);
  assert.notEqual(start, -1, "No se encontraron los ayudantes de lesiones en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final del bloque de ayudantes");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
  const name = id => ({ u1: "Joao Figiwara", u2: "Ana Torres" }[id] || "Por asignar");
  return new Function("esc", "name", `${source.slice(start, end)} return { injuredList, isInjured, matchHasResult, fullScore, injuryNote, injuryBubble };`)(esc, name);
}

test("el aviso de jugador lesionado solo aparece en partidos sin resultado", () => {
  const helpers = loadInjuryHelpers();
  const tournament = { injured: ["u1"] };
  const pending = { a: "u1", b: "u2", sa: null, sb: null };
  const played = { a: "u1", b: "u2", sa: 2, sb: 0, score: "6-4, 6-2" };

  assert.equal(helpers.isInjured(tournament, "u1"), true);
  assert.equal(helpers.isInjured(tournament, "u2"), false);
  assert.deepEqual(helpers.injuredList({}), []);

  const note = helpers.injuryNote(tournament, pending);
  assert.match(note, /class="injury-note"/);
  assert.match(note, /<span>Jugador lesionado<\/span>/);
  assert.match(note, /Joao Figiwara/);
  assert.equal(helpers.injuryNote(tournament, played), "");
  assert.equal(helpers.injuryNote({ injured: [] }, pending), "");
});

test("en el MAIN DRAW la lesión es una burbuja sobre el jugador que solo dice Jugador lesionado", () => {
  const helpers = loadInjuryHelpers();
  const tournament = { injured: ["u1"] };

  const bubble = helpers.injuryBubble(tournament, "u1");
  assert.match(bubble, /class="injury-bubble"/);
  assert.match(bubble, /<span class="injury-tip">Jugador lesionado<\/span>/);
  assert.doesNotMatch(bubble, /Joao Figiwara/);
  assert.doesNotMatch(bubble, /injury-note/);
  assert.equal(helpers.injuryBubble(tournament, "u2"), "");
  assert.equal(helpers.injuryBubble({}, "u1"), "");

  const source = read("../public/tournament.js");
  const draw = source.slice(source.indexOf("function drawMarkup("), source.indexOf("\n    function applyDrawZoom()"));
  assert.match(draw, /injuryBubble\(tournament, id\)/);
  assert.doesNotMatch(draw, /injuryNote\(tournament, match\)/);
});

test("el marcador completo prefiere la cadena de sets y cae a sa-sb", () => {
  const helpers = loadInjuryHelpers();
  assert.equal(helpers.fullScore({ sa: 2, sb: 1, score: "6-4, 2-6, 7-5" }), "6-4, 2-6, 7-5");
  assert.equal(helpers.fullScore({ sa: 2, sb: 0, score: "" }), "2-0");
  assert.equal(helpers.fullScore({ sa: null, sb: null, score: "" }), "");
  assert.equal(helpers.fullScore({ sa: 1, sb: 1, score: "" }), "");
});

test("calendario y resultados muestra el marcador completo con el ganador", () => {
  const source = read("../public/tournament.js");
  const line = source.split("\n").find(item => item.includes("Calendario y resultados"));
  assert.ok(line, "No se encontró la vista Calendario y resultados");
  assert.doesNotMatch(line, /\$\{match\.sa\} – \$\{match\.sb\}/);
  assert.match(source, /fullScore\(match\)/);
  assert.match(source, /Ganador: \$\{esc\(name\(winner\(match\)\)\)\}/);
});

test("el administrador puede marcar y desmarcar la lesión desde participantes", () => {
  const source = read("../public/tournament.js");
  assert.match(source, /btn\(isInjured\(tournament, id\) \? "Quitar lesión" : "Lesionar", "toggle-injury", id\)/);
  assert.match(source, /action === "toggle-injury"/);
  assert.match(source, /<span class="pill injury">Lesionado<\/span>/);
});

test("los textos de lesiones están traducidos", () => {
  const source = read("../public/i18n.js");
  const start = source.indexOf("const translations = {");
  const end = source.indexOf("const localeKey", start);
  const translations = new Function(`${source.slice(start, end)} return translations;`)();
  const expected = {
    en: ["Injured player", "Injured", "Mark as injured", "Clear injury"],
    ru: ["Игрок травмирован", "Травмирован", "Отметить травму", "Снять травму"],
    he: ["שחקן פצוע", "פצוע", "סמן כפצוע", "בטל פציעה"]
  };
  const keys = ["Jugador lesionado", "Lesionado", "Lesionar", "Quitar lesión"];
  for (const locale of ["en", "ru", "he"]) {
    keys.forEach((key, index) => {
      assert.equal(translations[locale][key], expected[locale][index], `Falta la traducción de "${key}" en ${locale}`);
    });
  }
});

test("las páginas cargan la versión nueva de tournament.js", () => {
  const admin = read("../public/admin.html");
  const index = read("../public/index.html");
  assert.match(admin, /tournament\.js\?v=36/);
  assert.match(index, /tournament\.js\?v=36/);
});
