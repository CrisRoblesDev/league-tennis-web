import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function loadProfileHistoryFunctions() {
  const source = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");
  const start = source.indexOf("function resultTypeLabel(");
  const end = source.indexOf("\nasync function respondProfilePending", start);
  assert.notEqual(start, -1, "No se encontró resultTypeLabel en public/main.js");
  assert.notEqual(end, -1, "No se encontró el final de loadProfileHistory en public/main.js");
  return new Function(
    "api",
    "currentUser",
    "document",
    "escapeHtml",
    "formatLocalDate",
    `${source.slice(start, end)}\nreturn { resultTypeLabel, loadProfileHistory, scrollProfileHistory };`
  );
}

function setup(results) {
  const track = { innerHTML: "", scrollLeft: 20, clientWidth: 300 };
  const document = {
    getElementById(id) {
      if (id === "profileHistoryList") return track;
      return null;
    }
  };
  const api = async endpoint => endpoint === "/api/results" ? results : [];
  const functions = loadProfileHistoryFunctions()(
    api,
    { id: "u1" },
    document,
    value => String(value ?? ""),
    value => String(value ?? "")
  );
  return { track, ...functions };
}

test("el Historial del perfil muestra desafíos y torneos confirmados del jugador", async () => {
  const results = [
    {
      id: "r1",
      source: "desafio",
      type: "Partido desafío",
      status: "confirmed",
      score: "6-4, 6-2",
      winnerUserIds: ["u1"],
      loserUserIds: ["u2"],
      winnerNames: ["Ana"],
      loserNames: ["Beto"]
    },
    {
      id: "r2",
      source: "torneo",
      tournamentId: "t1",
      status: "confirmed",
      score: "6-1",
      winnerUserIds: ["u1"],
      loserUserIds: ["u3"],
      winnerNames: ["Ana"],
      loserNames: ["Carlos"]
    }
  ];
  const { track, loadProfileHistory } = setup(results);

  await loadProfileHistory();

  assert.match(track.innerHTML, /Partido desafío/);
  assert.match(track.innerHTML, /Beto/);
  assert.match(track.innerHTML, /6-4, 6-2/);
  // Los partidos de torneo también son parte del historial del jugador.
  assert.match(track.innerHTML, /Torneo/);
  assert.match(track.innerHTML, /Carlos/);
  assert.match(track.innerHTML, /6-1/);
});

test("el control deslizante del Historial avanza y retrocede", () => {
  const { track, scrollProfileHistory } = setup([]);

  scrollProfileHistory(1);
  assert.ok(track.scrollLeft > 20);
  scrollProfileHistory(-1);
  assert.equal(track.scrollLeft, 0);
});

test("la etiqueta de Resultados distingue desafíos de torneos", () => {
  const { resultTypeLabel } = setup([]);

  assert.equal(resultTypeLabel({ source: "desafio" }), "Partido desafío");
  assert.equal(resultTypeLabel({ type: "Partido desafío" }), "Partido desafío");
  assert.equal(resultTypeLabel({ tournamentId: "t1" }), "Torneo");
});
