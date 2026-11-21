/* Shared Score Editor — "Register result" identical throughout the app.
 *
 * Canonical flow: tournament → match (automatic players) → result.
 * The result is entered set by set with games for BOTH players:
 * the user indicates how many sets were played (2 or 3; the third only if
 * tied 1-1), and the winner is determined solely by sets won. The set view
 * is neutral (Player A / Player B); when submitting to /api/results, the score
 * is oriented to the winner's perspective, because the server validates that
 * the first column wins the match (winnerIndex === 0).
 *
 * Mirror of server-side validation (functions/_helpers.js validateMatchScore):
 *  - 2 or 3 sets; each set different (no ties);
 *  - completed set: 6-x (x<=4), 7-5, or 7-6;
 *  - third set only if the first two were split 1-1;
 *  - super tie-break (10+ with a >= 2 margin) only as the third set;
 *  - the player winning 2 sets wins the match, with no extra sets after 2-0.
 */
(() => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));

  function isCompleteSet(first, second) {
    return (first === 6 && second <= 4) ||
      (second === 6 && first <= 4) ||
      (first === 7 && (second === 5 || second === 6)) ||
      (second === 7 && (first === 5 || first === 6));
  }

  function isMatchTieBreak(first, second) {
    return Math.max(first, second) >= 10 && Math.abs(first - second) >= 2;
  }

  function setWinner(first, second) {
    if (first === second) return null;
    return first > second ? 0 : 1;
  }

  // Validates sets from A-B perspective: [[a,b],[a,b],...]. Returns
  // { ok, error, winnerIndex (0=A / 1=B / null), setsWon: [a,b], sets }.
  function validateSets(input) {
    const sets = Array.isArray(input) ? input : [];
    const parsed = [];
    for (const set of sets) {
      const rawA = Array.isArray(set) ? set[0] : "";
      const rawB = Array.isArray(set) ? set[1] : "";
      if (rawA === "" || rawB === "" || rawA === null || rawB === null || rawA === undefined || rawB === undefined) {
        return { ok: false, error: "Completa los juegos de cada set con números válidos.", setsWon: [0, 0], winnerIndex: null, sets: null };
      }
      const a = Number(rawA);
      const b = Number(rawB);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a > 30 || b > 30) {
        return { ok: false, error: "Completa los juegos de cada set con números válidos.", setsWon: [0, 0], winnerIndex: null, sets: null };
      }
      parsed.push([a, b]);
    }
    if (parsed.length < 2) {
      return { ok: false, error: "Indica al menos 2 sets.", setsWon: [0, 0], winnerIndex: null, sets: null };
    }
    const majority = Math.floor(parsed.length / 2) + 1;
    const setWinners = [];
    for (let index = 0; index < parsed.length; index++) {
      const [first, second] = parsed[index];
      if (first === second) {
        return { ok: false, error: `El set ${index + 1} no puede terminar empatado.`, setsWon: [0, 0], winnerIndex: null, sets: null };
      }
      const tb = isMatchTieBreak(first, second);
      if (!isCompleteSet(first, second) && !tb) {
        return { ok: false, error: `El set ${index + 1} no es un set completo válido (6-4, 7-5, 7-6 o súper tie-break 10+).`, setsWon: [0, 0], winnerIndex: null, sets: null };
      }
      setWinners.push(setWinner(first, second));
      const wins = [setWinners.filter(w => w === 0).length, setWinners.filter(w => w === 1).length];
      if (Math.max(...wins) === majority && index !== parsed.length - 1) {
        return { ok: false, error: "El partido ya se definió: no agregues sets extra.", setsWon: wins, winnerIndex: null, sets: null };
      }
    }
    const setsWon = [setWinners.filter(w => w === 0).length, setWinners.filter(w => w === 1).length];
    if (Math.max(...setsWon) < majority) {
      return { ok: false, error: `Faltan sets: el ganador debe ganar ${majority}.`, setsWon, winnerIndex: null, sets: null };
    }
    return { ok: true, error: "", winnerIndex: setsWon[0] >= majority ? 0 : 1, setsWon, sets: parsed };
  }

  // Builds the string expected by /api/results: first column = winner.
  function buildScoreString(sets, winnerIndex) {
    const check = validateSets(sets);
    if (!check.ok || winnerIndex === null || winnerIndex === undefined) return "";
    return check.sets.map(([a, b]) => (winnerIndex === 0 ? `${a}-${b}` : `${b}-${a}`)).join(", ");
  }

  // Parses "6-4, 4-6, 10-7*" (the tie-break * is ignored).
  function parseScoreString(value) {
    if (typeof value !== "string" || !value.trim()) return [];
    return value.split(",").map(part => {
      const match = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})\*?$/);
      return match ? [Number(match[1]), Number(match[2])] : null;
    }).filter(Boolean);
  }

  // Resolves the 2 players of a match in both data models:
  //  - monthly (/api/tournament): playerAId/playerBId are playerId values.
  //  - reference (/api/tournaments): a/b are userId → mapped to playerId.
  // parts: Map id→player (by playerId) and Map userId→player.
  function resolvePlayers(match, maps) {
    const byId = (maps && maps.byId) || new Map();
    const byUserId = (maps && maps.byUserId) || new Map();
    const fromUserId = id => (id && byUserId.get(id)) || null;
    const fromPlayerId = id => (id && byId.get(id)) || null;
    const playerA = fromPlayerId(match?.playerAId) || fromUserId(match?.a) || fromUserId(match?.playerAId) || null;
    const playerB = fromPlayerId(match?.playerBId) || fromUserId(match?.b) || fromUserId(match?.playerBId) || null;
    const nameA = playerA?.name || match?.playerAName || "Jugador A";
    const nameB = playerB?.name || match?.playerBName || "Jugador B";
    return {
      playerAId: playerA?.id || (match?.playerAId && byId.has(match.playerAId) ? match.playerAId : (match?.playerAId || null)),
      playerBId: playerB?.id || (match?.playerBId && byId.has(match.playerBId) ? match.playerBId : (match?.playerBId || null)),
      playerAName: nameA,
      playerBName: nameB
    };
  }

  // Creates the editor inside container. initialSets in A-B perspective.
  function createEditor(container, options = {}) {
    if (!container) return null;
    const opts = {
      playerAName: options.playerAName || "Jugador A",
      playerBName: options.playerBName || "Jugador B",
      initialSets: Array.isArray(options.initialSets) ? options.initialSets : [],
      onChange: typeof options.onChange === "function" ? options.onChange : null
    };
    let names = { a: opts.playerAName, b: opts.playerBName };
    let state = opts.initialSets.map(set => ({ a: set[0] ?? "", b: set[1] ?? "" }));
    while (state.length < 2) state.push({ a: "", b: "" });
    let setCount = Math.max(2, state.length);

    container.innerHTML = `
      <div class="score-editor">
        <div class="score-editor-head">
          <div class="score-editor-names">
            <span class="se-name" data-role="nameA"></span><span class="se-vs">vs</span><span class="se-name" data-role="nameB"></span>
          </div>
          <div class="score-editor-count" aria-label="Cantidad de sets">
            <label class="full">Sets<select id="setCountSelect"><option value="2">2 sets</option><option value="3">3 sets</option><option value="4">4 sets</option><option value="5">5 sets</option></select></label>
          </div>
        </div>
        <p class="score-editor-hint">¿Cuántos sets se jugaron? Completa los juegos de cada set; el ganador se detecta solo.</p>
        <div class="score-editor-rows" data-role="rows"></div>
        <div class="score-editor-preview" data-role="preview">Ingresa los juegos de cada set…</div>
        <p class="score-editor-error" data-role="error" role="alert"></p>
      </div>`;

    const nameAEl = container.querySelector('[data-role="nameA"]');
    const nameBEl = container.querySelector('[data-role="nameB"]');
    const rowsEl = container.querySelector('[data-role="rows"]');
    const previewEl = container.querySelector('[data-role="preview"]');
    const errorEl = container.querySelector('[data-role="error"]');
    const countSelect = container.querySelector("#setCountSelect");

    function readState() {
      return state.slice(0, setCount).map(row => [row.a === "" ? "" : Number(row.a), row.b === "" ? "" : Number(row.b)]);
    }

    function isEmpty() {
      return state.every(row => row.a === "" && row.b === "");
    }

    function render() {
      nameAEl.textContent = names.a;
      nameBEl.textContent = names.b;
      countSelect.value = String(setCount);
      const sets = readState();
      const check = validateSets(sets);
      rowsEl.innerHTML = state.slice(0, setCount).map((row, index) => {
        const [a, b] = sets[index];
        const aDone = Number.isInteger(a) && Number.isInteger(b) && a !== b;
        const winner = aDone ? (a > b ? "A" : "B") : "";
        const isTieBreak = aDone && Math.max(a, b) === 7;
        const isSuperTb = aDone && Math.max(a, b) >= 10;
        return `<div class="se-set">
          <span class="se-set-label">Set ${index + 1}</span>
          <input type="number" class="se-games ${winner === "A" ? "is-setwinner" : ""}" data-set="${index}" data-side="a" min="0" max="30" step="1" inputmode="numeric" value="${esc(row.a)}" aria-label="Juegos ${esc(names.a)} set ${index + 1}">
          <span class="se-dash">—</span>
          <input type="number" class="se-games ${winner === "B" ? "is-setwinner" : ""}" data-set="${index}" data-side="b" min="0" max="30" step="1" inputmode="numeric" value="${esc(row.b)}" aria-label="Juegos ${esc(names.b)} set ${index + 1}">
          <span class="se-winner" aria-hidden="true">${winner ? `✓ ${esc(winner === "A" ? names.a : names.b)}` : ""}${isTieBreak ? " · TB" : ""}${isSuperTb ? " · Súper TB" : ""}</span>
        </div>`;
      }).join("");
      rowsEl.querySelectorAll("input").forEach(input => {
        input.addEventListener("input", () => {
          const index = Number(input.dataset.set);
          const side = input.dataset.side;
          state[index][side] = input.value;
          render();
        });
      });
      if (isEmpty()) {
        previewEl.textContent = "Ingresa los juegos de cada set…";
        errorEl.textContent = "";
      } else if (check.ok) {
        const winnerName = check.winnerIndex === 0 ? names.a : names.b;
        previewEl.innerHTML = `Marcador: <b>${esc(check.sets.map(([a, b]) => `${a}-${b}`).join(", "))}</b> · Gana <b>${esc(winnerName)}</b>`;
        errorEl.textContent = "";
      } else {
        previewEl.textContent = "Revisa el marcador para continuar…";
        errorEl.textContent = check.error;
      }
      if (opts.onChange) opts.onChange(api);
    }

    countSelect.addEventListener("change", () => {
      setCount = Number(countSelect.value);
      while (state.length < setCount) state.push({ a: "", b: "" });
      render();
    });

    const api = {
      setNames(a, b) { names = { a, b }; render(); },
      setSets(setsOrString) {
        const sets = typeof setsOrString === "string" ? parseScoreString(setsOrString) : (setsOrString || []);
        state = sets.map(set => ({ a: set[0] ?? "", b: set[1] ?? "" }));
        while (state.length < 2) state.push({ a: "", b: "" });
        setCount = Math.max(2, state.length);
        render();
      },
      getSets() {
        const check = validateSets(readState());
        return check.ok ? check.sets : null;
      },
      getState() { return readState(); },
      isEmpty,
      validate() { return validateSets(readState()); },
      score() {
        const check = validateSets(readState());
        if (!check.ok) return "";
        return buildScoreString(check.sets, check.winnerIndex);
      },
      winnerIndex() {
        const check = validateSets(readState());
        return check.ok ? check.winnerIndex : null;
      },
      matchPayload() {
        const check = validateSets(readState());
        if (!check.ok) return { ok: false, error: check.error };
        const sets = check.sets.map(([a, b]) => [a, b, Math.max(a, b) === 7 && Math.min(a, b) === 6]);
        const last = check.sets[check.sets.length - 1];
        const lastMax = Math.max(last[0], last[1]);
        const lastMin = Math.min(last[0], last[1]);
        // validateTennisMatch (tennis-scoring.js) only accepts a super tie-break
        // of exactly 10-x in the final set; 11-9 is only valid in /api/results.
        if (lastMax >= 10 && !(lastMax === 10 && lastMin <= 8)) {
          return { ok: false, error: "En el cuadro, el súper tie-break es 10-x con diferencia de 2 (ej. 10-8). Usa esa forma." };
        }
        const superTiebreak = lastMax >= 10;
        return { ok: true, sets, superTiebreak, score: check.sets.map(([a, b]) => `${a}-${b}`).join(", "), setsWon: check.setsWon, winnerIndex: check.winnerIndex };
      }
    };

    render();
    return api;
  }

  window.TennisScore = { isCompleteSet, isMatchTieBreak, validateSets, buildScoreString, parseScoreString, resolvePlayers, createEditor };
})();
