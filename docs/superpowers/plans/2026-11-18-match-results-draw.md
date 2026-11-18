# Resultados y fechas del MAIN DRAW Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar fecha y resultado real en cada tarjeta del MAIN DRAW, precargar el resultado en el editor del administrador y hacer que todo registro de resultado nazca de una tarjeta real del MAIN DRAW.

**Architecture:** Se reutiliza `GET /api/tournaments` como fuente única y `drawMarkup` sigue siendo el único renderizador del cuadro. Se añaden funciones puras junto a `setupResultCascade` para seleccionar las mismas tarjetas, resolver nombres y precargar marcadores; `tournament.js` recibe cambios puntuales en fechas/resultados y en `editMatch`; el backend conserva `score` y valida la tarjeta.

**Tech Stack:** JavaScript vanilla, Cloudflare Pages Functions, JSON en GitHub, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-18-match-results-draw-design.md`

## Global Constraints

- Fecha ausente: texto exacto `no definida`.
- Resultado ausente: texto exacto `no definida`.
- Etapas y nombres se toman de los datos reales; no se permite `Jugador A`/`Jugador B` en los formularios de resultado.
- Tarjetas elegibles: fase de grupos por `groupId` y llaves con `slot !== null`; ambas con `a` y `b` no nulos.
- `score` se almacena en perspectiva ganador-primero; el editor de `tournament.js` trabaja en perspectiva A-B.
- No se inventan juegos cuando solo existen conteos `sa/sb`.
- No se hace commit ni deploy sin petición explícita.

## Review Focus

- Tarjeta sin fecha → `Fecha: no definida` en admin y público; pinned en Task 1.
- Resultado con B ganador → el editor muestra set invertido y no escribe `0-0` si queda vacío; pinned en Task 2.
- Tarjeta rápida con `slot: null` o jugador faltante → no aparece en el selector; pinned en Task 3.
- Admin usa el store heredado `/api/admin/tournaments` y no resuelve `a/b`; pinned en Task 3.
- Resultado duplicado o con jugadores ajenos a la tarjeta → rechazado por el servidor; pinned en Task 4.

---

### Task 1: Resultado y fecha en las tarjetas del MAIN DRAW

**Files:**
- Modify: `public/tournament.js:406-464`
- Modify: `public/tournament.css` (junto a `.match-node`)
- Modify: `functions/api/tournaments/index.js:124-135`
- Modify: `public/i18n.js` (nuevas claves exactas)
- Test: `test/admin-tournament-ui.test.js`

**Interfaces:**
- Consumes: `match.date`, `match.sa`, `match.sb`, `match.score`, `winner(match)`, `name(id)`.
- Produces: `matchResultLabel(match)` and `matchDateLabel(match)`, usadas por las dos ramas de `drawMarkup`.

- [ ] **Step 1: Write the failing test**

En `test/admin-tournament-ui.test.js`, ampliar el fixture de `loadDrawMarkupHarness()` con `score: "6-4, 6-2"` en una tarjeta, `date: ""` en otra y `sa/sb: null` en ambas. Añadir:

```js
test("cada tarjeta del draw muestra fecha y resultado reales", () => {
  const render = admin => loadDrawMarkupHarness()(...dependencies).drawMarkup(tournament, admin);
  for (const html of [render(true), render(false)]) {
    assert.match(html, /Fecha: no definida/);
    assert.match(html, /Resultado: 6-4, 6-2/);
    assert.equal((html.match(/Resultado:/g) || []).length, 2);
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --test-name-pattern="cada tarjeta del draw"`
Expected: FAIL por ausencia de `Fecha:`/`Resultado:`.

- [ ] **Step 3: Implement the helpers and render them**

Definir dentro de `drawMarkup` o junto a él:
`matchResultLabel(match)` → `String(match.score || "").trim()` si existe; si no, `${match.sa}-${match.sb}` cuando ambos conteos son distintos de null; si no, `no definida`.
`matchDateLabel(value)` → `no definida` si falta; si no, `new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("es-CL")`.
Insertar en la cabecera de grupo y de llave un `<span>Fecha: ${esc(matchDateLabel(match.date))}</span>` junto al control de borrado, y una línea `<div class="match-result">Resultado: ${esc(matchResultLabel(match))}</div>` antes de los jugadores. Añadir estilo mínimo para `.match-result` con el mismo tamaño/color que `.text-[10px] muted`.

- [ ] **Step 4: Preserve detailed score in the API**

En `functions/api/tournaments/index.js:124-135`, añadir `score: hasResult ? cleanText(match.score, 80) : ""` al objeto normalizado, sin alterar `sa/sb`.

- [ ] **Step 5: Translate exact new strings**

Añadir a los diccionarios `en`, `ru` y `he` de `public/i18n.js` las claves exactas `no definida`, `Resultado`, `Fecha`, `Resultado pendiente`, `Seleccionar tarjeta del main draw`. No colocarlas en diccionarios `*Extra`. Ampliar la prueba de traducciones para verificar las cinco claves por idioma.

- [ ] **Step 6: Run tests**

Run: `npm test`
Expected: PASS, incluida la nueva prueba y las 31 existentes.

---

### Task 2: Precarga del resultado en el editor del partido

**Files:**
- Modify: `public/tournament.js:656-798`
- Test: `test/admin-tournament-ui.test.js`

**Interfaces:**
- Consumes: `match.score` ganador-primero, `match.sa`, `match.sb`, `window.TennisScore.createEditor({initialSets})`.
- Produces: `initialSetsForMatch(match)` → `Array<[number, number]>`; `savedCounts(match)` → `{sa, sb} | null`.

- [ ] **Step 1: Write the failing test**

Extraer `editMatch` con `new Function` hasta `function wizardSave()` y simular `window.TennisScore.createEditor` capturando `options.initialSets`. Afirmar:

```js
assert.deepEqual(captured.initialSets, [[4, 6], [2, 6]]); // score "6-4, 6-2", gana B
assert.deepEqual(captured.initialSetsForCountOnly, []);
```

Además, verificar que el código no contiene `sa: sa === "" ? null : +sa` y que conserva `match?.sa` cuando el editor está vacío.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --test-name-pattern="precarga"`
Expected: FAIL porque `createEditor` no recibe `initialSets`.

- [ ] **Step 3: Implement prefill and count preservation**

Definir `initialSetsForMatch(match)` usando `window.TennisScore.parseScoreString(match.score)` e invirtiendo cada par cuando `match.sb > match.sa`; devolver `[]` si no hay `score`. Pasar `initialSets` a `createEditor` y usar nombres reales (`name(a)`/`name(b)`) con `— Por definir` como único fallback. Cuando el editor esté vacío, calcular `sa`/`sb` desde `match?.sa`/`match?.sb` en vez de leer `form.get("sa")`; cuando no esté vacío, usar `check.setsWon` y guardar también `match.score = editor.score()`.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

---

### Task 3: Selector de tarjetas reales en las tres formas de resultado

**Files:**
- Modify: `public/main.js:892-1057`, `1087-1205`, `2228`, `2255-2288`, `2580-2677`, `3000-3058`, `3223-3266`
- Modify: `public/index.html:485-503`, `613-624`
- Test: `test/result-card-picker.test.js` (nuevo)

**Interfaces:**
- Consumes: `GET /api/tournaments` → `{tournaments, users}` y `players` global.
- Produces:
  - `drawCardEntries(tournament)` → `Array<{stage, group, match}>` en orden de etapas y grupos.
  - `resolveDrawSides(match, users, playerList)` → `{aId, bId, aName, bName}`; nombres reales o `Por definir`.
  - `resultLabelForCard(match)` → texto con `#cardNo`, nombres, fecha y resultado.
  - `editorSetsForCard(match)` → sets en perspectiva A-B.
  - `loadResultTournaments()` → `{tournaments, users}`.
  - `setupResultCascade(config)` → `{setTournaments(list, users), applyMatch(id), selectTournament(id)}`.

- [ ] **Step 1: Write the failing test**

Crear `test/result-card-picker.test.js` con harness `new Function` sobre el bloque de ayudantes. Afirmar:

```js
assert.deepEqual(drawCardEntries(t).map(e => e.match.id), ["g1", "b1"]);
assert.equal(resolveDrawSides(card, users, []).aName, "Ana");
assert.doesNotMatch(resultLabelForCard(card), /Jugador [AB]/);
assert.deepEqual(editorSetsForCard({ score: "6-4, 6-2", sa: 2, sb: 0 }), [[4, 6], [2, 6]]);
assert.equal(formDate("2026-10-10T16:20"), "2026-10-10");
```

Incluir una tarjeta con `slot: null` y otra con `b: null`, ambas excluidas.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --test-name-pattern="selector de tarjetas"`
Expected: FAIL porque los ayudantes no existen.

- [ ] **Step 3: Implement helpers and cascade**

Sustituir `stageLabel`, `normalizedMatches` y `playerOptions` por los ayudantes anteriores. `fillMatchSelect` debe crear `<optgroup label="Etapa">` con opciones etiquetadas por `resultLabelForCard`; el texto inicial es `Seleccionar tarjeta del main draw` y un mensaje deshabilitado cuando no haya tarjetas. `applyMatch` debe pasar en `onPlayers` el payload existente más `match`, `tournament`, `playedAt` y `sets`, y asignar el valor de fecha al `config.dateInput`.

- [ ] **Step 4: Wire the three forms**

`loadResultTournaments()` debe usar solo `/api/tournaments`, guardar `resultUsers = data.users` y devolver `{tournaments, users}`; quitar el fallback a `adminTournaments`. Los tres `onPlayers` deben aplicar nombres, `setSets(payload.sets)` y actualizar el hidden `score`. Eliminar los bloques `syncManual`, los selects manuales de `index.html` y del formulario admin generado, y hacer `required` los selects de torneo y partido. En admin, `openAdminResultForm()` debe cargar la misma fuente, poblar el selector y seleccionar el primer torneo; el botón «Registrar resultado» de desafíos debe llamar a `openAdminResultForm()` sin ids preestablecidos.

- [ ] **Step 5: Enforce card selection in submit handlers**

Los tres `submit` deben rechazar el envío si falta `tournamentId` o `matchId`, leer jugadores solo de `principalResultPlayers`/`profileResultPlayers`/`adminResultPlayers`, y enviar esos ids sin `|| null`. Los mensajes de error deben pedir una tarjeta del MAIN DRAW. Los reset deben usar `—` en vez de `Jugador A`/`Jugador B`.

- [ ] **Step 6: Bump cache versions**

Subir a `v=26` las referencias a `main.js` en `public/index.html`, `public/admin.html` y `public/tienda.html`; subir a `v=18` `i18n.js` en esos tres archivos y a `v=28` `tournament.js` en `index.html` y `admin.html`; `tournament.css` pasa a `v=8`.

- [ ] **Step 7: Run tests**

Run: `npm test`
Expected: PASS sin `Jugador A`/`Jugador B` en la ruta de registro.

---

### Task 4: Validación server-side de la tarjeta

**Files:**
- Modify: `functions/api/results.js:48-110`
- Test: `test/results-sync.test.js`

**Interfaces:**
- Consumes: `body.tournamentId`, `body.matchId`, `winner.userId`, `loser.userId`, `gRead(env, "tournamentsReference")`.
- Produces: respuestas 400/409 para tarjeta inválida o duplicado por `matchId`.

- [ ] **Step 1: Write the failing tests**

Añadir pruebas con `onRequestPost` y el mock existente: (a) sin `matchId` → 400; (b) `matchId` de otro torneo → 400; (c) jugadores que no son `match.a`/`match.b` → 400; (d) segundo resultado pendiente con el mismo `matchId` → 409; (e) resultado válido con `ref-t1`/`m1` → 201.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --test-name-pattern="tarjeta"`
Expected: FAIL porque hoy se aceptan ids nulos.

- [ ] **Step 3: Implement validation**

Tras resolver `winner`/`loser`, leer `tournamentsReference`, localizar torneo y partido, exigir `a`/`b` presentes y que el conjunto de `winner.userId`/`loser.userId` coincida con `match.a`/`match.b`. Rechazar si ya existe un resultado pendiente con el mismo `tournamentId` y `matchId`. Mantener el resto del flujo y `syncTournamentMatch` intacto.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

---

### Task 5: Verificación final

- [ ] **Step 1: Run full suite**

Run: `npm test`
Expected: todas las pruebas pasan; reportar el conteo exacto.

- [ ] **Step 2: Run a verification workflow**

Usar Workflow con revisores independientes para comprobar: resultado/fecha en público y admin, prefill real, ausencia de `Jugador A/B`, fuente admin correcta y validación backend. Corregir cualquier hallazgo confirmado y repetir `npm test`.

- [ ] **Step 3: Report**

No hacer commit ni deploy. Informar archivos cambiados, pruebas y cualquier limitación (por ejemplo, conteos sin detalle de juegos).
