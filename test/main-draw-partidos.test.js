import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setSessionResp } from "../functions/_helpers.js";
import { onRequestPost as saveTournament } from "../functions/api/tournaments/index.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

function loadSlotHelpers() {
  const source = read("../public/tournament.js");
  const start = source.indexOf("function stageMatchList(");
  const end = source.indexOf("function reconcile(", start);
  assert.notEqual(start, -1, "No se encontraron los helpers de cupos en public/tournament.js");
  assert.notEqual(end, -1, "No se encontró el final de los helpers de cupos");
  return new Function(`${source.slice(start, end)} return { stageMatchList, nextFreeSlot, ensureBracketSlots };`)();
}

test("un partido de cuadro guardado sin cupo recibe el primer hueco libre de su etapa", () => {
  const { ensureBracketSlots, nextFreeSlot } = loadSlotHelpers();
  const tournament = {
    stages: [
      { id: "st-week1", name: "WEEK 1", kind: "bracket" },
      { id: "st-groups", name: "GROUPS", kind: "groups" },
      { id: "st-semi", name: "SEMI-FINALISTS", kind: "bracket" }
    ],
    matches: [
      { id: "m1", stageId: "st-week1", slot: 0, a: "p1", b: "p2" },
      { id: "m2", stageId: "st-week1", slot: 1, a: "p3", b: "p4" },
      { id: "semi", stageId: "st-semi", slot: null, a: "p1", b: "p3" },
      { id: "group", stageId: "st-groups", slot: null, a: "p2", b: "p4" }
    ]
  };

  assert.equal(nextFreeSlot(tournament, "st-week1"), 2);
  assert.equal(nextFreeSlot(tournament, "st-semi"), 0);

  ensureBracketSlots(tournament);

  assert.equal(tournament.matches.find(match => match.id === "semi").slot, 0);
  assert.equal(tournament.matches.find(match => match.id === "group").slot, null);
});

test("los cupos repetidos se reasignan para que ninguna tarjeta quede oculta", () => {
  const { ensureBracketSlots } = loadSlotHelpers();
  const tournament = {
    stages: [{ id: "st-final", name: "FINAL", kind: "bracket" }],
    matches: [
      { id: "a", stageId: "st-final", slot: 0 },
      { id: "b", stageId: "st-final", slot: 0 },
      { id: "c", stageId: "st-final", slot: null }
    ]
  };

  ensureBracketSlots(tournament);

  const slots = tournament.matches.map(match => match.slot);
  assert.deepEqual([...slots].sort(), [0, 1, 2]);
  assert.equal(new Set(slots).size, slots.length);
});

test('la pestaña "Partidos" crea las tarjetas con cupo y el MAIN DRAW las muestra', () => {
  const source = read("../public/tournament.js");

  const submitStart = source.indexOf('event.target.id !== "match-form"');
  assert.notEqual(submitStart, -1);
  const submit = source.slice(submitStart, source.indexOf("refresh(\"Partido asignado.\")", submitStart));
  assert.match(submit, /slot: stage\?\.kind === "bracket" \? nextFreeSlot\(tournament, stageId\) : null/);
  assert.doesNotMatch(submit, /slot: null/);

  const draw = source.slice(source.indexOf("function drawMarkup("), source.indexOf("function applyDrawZoom("));
  assert.match(draw, /ensureBracketSlots\(tournament\)/);
  assert.match(draw, /sort\(\(left, right\) => left\.slot - right\.slot\)/);
  assert.match(draw, /data-action="add-bracket-match"/);
});

test("el modal de partido permite elegir jugadores en una etapa de cuadro", () => {
  const source = read("../public/tournament.js");
  const modalStart = source.indexOf("function editMatch(");
  const modal = source.slice(modalStart, source.indexOf("function wizardSave(", modalStart));

  const selectStart = modal.indexOf("const select = (key, value, label)");
  const selectLine = modal.slice(selectStart, modal.indexOf("\n", selectStart));
  assert.doesNotMatch(selectLine, /disabled/);
  assert.doesNotMatch(modal, /const x = \(newIsBracket && !match/);
  assert.match(modal, /const x = form\.get\("a"\)/);
  assert.match(modal, /slotValue = nextFreeSlot\(tournament, targetStageId\)/);
});

function githubMock(seed) {
  const files = new Map(Object.entries(seed).map(([name, value]) => [name, JSON.stringify(value)]));
  return {
    files,
    fetch: async (input, options = {}) => {
      const url = new URL(input);
      if (url.hostname !== "api.github.com") return Response.json({ message: "Unexpected request" }, { status: 500 });
      const match = url.pathname.match(/\/contents\/data\/([^/]+)$/);
      if (!match) return Response.json({ message: "Unexpected request" }, { status: 500 });
      const name = match[1];
      if (options.method === "PUT") {
        const body = JSON.parse(options.body);
        files.set(name, Buffer.from(body.content, "base64").toString("utf8"));
        return Response.json({ ok: true }, { status: 200 });
      }
      const value = files.get(name);
      if (!value) return Response.json({ message: "Not Found" }, { status: 404 });
      return Response.json({ sha: `sha-${name}`, content: Buffer.from(value).toString("base64") });
    }
  };
}

const env = {
  GITHUB_TOKEN: "test-token",
  GITHUB_OWNER: "test-owner",
  GITHUB_REPO: "test-repo",
  GITHUB_BRANCH: "master",
  SESSION_SECRET: "main-draw-partidos-test-session-secret-32-chars",
  ADMIN_EMAIL: "admin@example.com"
};

test("el servidor persiste un partido de cuadro sin cupo con un cupo visible", async () => {
  const originalFetch = globalThis.fetch;
  const players = ["p1", "p2", "p3", "p4"].map(id => ({ id, name: id.toUpperCase(), level: "4.0" }));
  const seed = {
    "users.json": [{ id: "admin-1", name: "Admin", email: "admin@example.com", password: "hash", role: "admin" }],
    "tournaments-reference.json": [{
      id: "tournament-1",
      name: "Men's Round Robin",
      mode: "groups",
      capacity: 4,
      date: "2026-11-02",
      status: "en proceso",
      participants: players.map(player => player.id),
      stages: [
        { id: "stage-week1", name: "WEEK 1", kind: "bracket" },
        { id: "stage-semi", name: "SEMI-FINALISTS", kind: "bracket" }
      ],
      groups: [],
      matches: [
        { id: "match-semi", stageId: "stage-semi", groupId: null, a: "p1", b: "p2", slot: null, sa: null, sb: null, score: "" }
      ],
      connections: []
    }]
  };
  const github = githubMock(seed);
  globalThis.fetch = github.fetch;
  try {
    const session = await setSessionResp({ userId: "admin-1", user: { id: "admin-1", role: "admin" } }, env, new Request("https://league.example"));
    const cookie = session.headers.get("Set-Cookie").split(";")[0];
    const tournament = JSON.parse(github.files.get("tournaments-reference.json"))[0];
    tournament.matches.push({ id: "match-final", stageId: "stage-semi", a: "p3", b: "p4", slot: null, sa: null, sb: null, score: "" });

    const response = await saveTournament({
      request: new Request("https://league.example/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ action: "save", tournament })
      }),
      env
    });

    assert.equal(response.status, 200);
    const saved = (await response.json()).tournament;
    const semi = saved.matches.find(match => match.id === "match-semi");
    const final = saved.matches.find(match => match.id === "match-final");
    assert.equal(semi.slot, 0);
    assert.equal(final.slot, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cada etapa de cuadro permite añadir una tarjeta, incluso la siguiente ronda vacía", () => {
  const source = read("../public/tournament.js");
  const draw = source.slice(source.indexOf("function drawMarkup("), source.indexOf("function applyDrawZoom("));

  assert.match(draw, /data-action="add-bracket-match"/);
  assert.match(draw, /data-slot="\$\{nextFreeSlot\(tournament, stageId\)\}"/);
  assert.doesNotMatch(draw, /admin && !realMatches\.length/);
});

test('la pestaña "Partidos" ofrece crear la etapa de la siguiente ronda', () => {
  const source = read("../public/tournament.js");
  const matchesTab = source.slice(source.indexOf('if (tab === "matches") {'), source.indexOf('if (tab === "draw") {'));
  assert.match(matchesTab, /data-action="add-stage"[^>]*>\+ Nueva etapa</);

  // Al crear una etapa de cuadro desde "Partidos" se abre de inmediato la
  // tarjeta para cargar los jugadores.
  const handler = source.slice(source.indexOf('if (action === "add-stage" || action === "add-group") {'));
  const branch = handler.slice(0, handler.indexOf("return;"));
  assert.match(branch, /newStageKind === "bracket" && tab === "matches"/);
  assert.match(branch, /editMatch\(null, newStageId, 0\)/);
});
