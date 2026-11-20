# Desafíos dobles con aceptaciones escalonadas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir 4 jugadores en dobles con aceptaciones en distintos horarios y mostrar el nivel en la tarjeta.

**Architecture:** El backend calcula cupo por formato y mantiene `open` hasta llenar ambos equipos; el frontend solo refleja ese estado y añade la insignia de nivel. No se cambia el editor de creación ni el modelo de resultados.

**Tech Stack:** JavaScript vanilla, Cloudflare Pages Functions, Node test runner.

**Spec:** `docs/superpowers/specs/2026-11-20-doubles-challenges-design.md`

## Global Constraints

- No se hace commit ni deploy sin petición explícita.
- No buscar, exponer ni sortear credenciales/secretos.
- No realizar operaciones destructivas o irreversibles sin confirmación explícita.
- Mantener los formatos existentes `singles` y `doubles` y los estados `open`/`scheduled`/`completed`/`cancelled`.
- Mantener la creación múltiple de desafíos con fechas y horarios distintos.

## Review Focus

- Un dobles con 3 jugadores debe seguir `open` y admitir más solicitudes: cubierto por el test de aceptaciones escalonadas.
- Un singles con 2 jugadores debe pasar a `scheduled`: cubierto por el test existente de reprogramación.
- El cuarto jugador debe entrar al equipo con espacio, no al primero por orden: cubierto por el test de aceptaciones escalonadas.
- Salir o quitar un jugador de un dobles completo debe reabrir el desafío: cubierto por un test de re-apertura.
- La tarjeta debe mostrar el nivel sin romper los filtros ni la versión cacheada: cubierto por el test UI y el bump de versión.

---

### Task 1: Cupo por formato y aceptaciones escalonadas

**Files:**
- Modify: `functions/api/matches/[id].js:6`, `:47-64`, `:95-118`, `:118-142`
- Modify: `test/match-manager-api.test.js:17-27`, después de `:150`
- Test: `test/match-manager-api.test.js`

**Interfaces:**
- Consumes: `match.format` (`"singles" | "doubles"`), `match.slots.A`, `match.slots.B` existentes.
- Produces: `teamCapacity(match) -> 1 | 2`, `isMatchFull(match) -> boolean`; `acceptJoin` deja `status: "open"` mientras falte un jugador y lo cambia a `"scheduled"` al completarse.

- [ ] **Step 1: Añadir `u4`/`p4` al fixture y escribir el test RED**

En `createStore()` agregar `{ id: "u4", name: "Dana", role: "user" }` a `users.json` y `{ id: "p4", userId: "u4", name: "Dana", level: "4.0", zone: "Kendall / Doral", photo: null, points: 0, matches: 0 }` a `players.json`. Añadir:

```js
test("un dobles admite cuatro jugadores con aceptaciones en distintos horarios", async () => {
  const { githubFetch } = createStore();
  const cookies = { u1: await cookieFor("u1"), u2: await cookieFor("u2"), u4: await cookieFor("u4") };
  const { onRequestPost } = await import("../functions/api/matches/index.js");
  const { onRequestPatch } = await import("../functions/api/matches/[id].js");
  await withFetch(githubFetch, async () => {
    const created = await onRequestPost({
      request: request("https://league.example/api/matches", "POST", cookies.u1, {
        format: "doubles", date: "2026-11-22", startTime: "10:00",
        teammatePlayerId: "p3", opponentPlayerId: "p2"
      }),
      env
    });
    const match = await created.json();
    assert.deepEqual(match.slots.A, ["p1", "p3"]);
    assert.deepEqual(match.slots.B, ["p2"]);
    assert.equal(match.status, "open");

    const first = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u2, { action: "acceptJoin" }),
      env, params: { id: match.id }
    });
    const afterFirst = await first.json();
    assert.equal(afterFirst.status, "open");
    assert.deepEqual(afterFirst.pendingRequests, []);

    const join = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u4, { action: "join" }),
      env, params: { id: match.id }
    });
    assert.equal(join.status, 200);

    const second = await onRequestPatch({
      request: request(`https://league.example/api/matches/${match.id}`, "PATCH", cookies.u4, { action: "acceptJoin" }),
      env, params: { id: match.id }
    });
    const afterSecond = await second.json();
    assert.equal(afterSecond.status, "scheduled");
    assert.deepEqual(afterSecond.slots.A, ["p1", "p3"]);
    assert.deepEqual(afterSecond.slots.B, ["p2", "p4"]);
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar RED**

Run: `node --test test/match-manager-api.test.js --test-name-pattern="aceptaciones en distintos horarios"`
Expected: FAIL porque `afterFirst.status` es `"scheduled"` y `p4` no puede aceptar.

- [ ] **Step 3: Implementar capacidad por formato**

En `functions/api/matches/[id].js` reemplazar `const OPEN_SLOTS = 2;` por:

```js
function teamCapacity(match) {
  return match.format === "doubles" ? 2 : 1;
}

function isMatchFull(match) {
  const capacity = teamCapacity(match);
  return (match.slots?.A || []).length >= capacity && (match.slots?.B || []).length >= capacity;
}
```

- [ ] **Step 4: Ajustar `acceptJoin`**

En la rama `acceptJoin`, elegir el equipo con espacio libre (si ambos tienen espacio, el de menor longitud; en empate `A`), validar contra `teamCapacity(match)` en vez de `OPEN_SLOTS`, y reemplazar `match.status = "scheduled"` por `if (isMatchFull(match)) match.status = "scheduled";`.

- [ ] **Step 5: Reabrir al liberar un puesto**

En las ramas `removePlayer` y `leave`, reemplazar `if (participantCount(match) < 2) match.status = "open";` por `if (!isMatchFull(match) && match.status === "scheduled") match.status = "open";`. En `movePlayer`, reemplazar el chequeo `destination.length >= OPEN_SLOTS` por `destination.length >= teamCapacity(match)`.

- [ ] **Step 6: Verificar GREEN y regresión singles**

Run: `node --test test/match-manager-api.test.js`
Expected: PASS, incluidos los tests existentes de singles y de salida del partido.

### Task 2: Nivel visible y botón de aceptación coherente

**Files:**
- Modify: `public/matches.js:151-184` (`matchCard`), `:307-315` (`renderDetail`)
- Modify: `public/styles.css:2512-2519`
- Modify: `public/index.html` (bumps `matches.js?v=8` → `v9`, `styles.css?v=37` → `v38`)
- Test: `test/match-results-ui.test.js`

**Interfaces:**
- Consumes: `match.level` ya persistido por `POST /api/matches`.
- Produces: `.match-level` en la tarjeta; `canAccept` en el detalle exige `match.status === "open"`.

- [ ] **Step 1: Escribir el test RED del nivel en tarjeta**

```js
test("la tarjeta del desafío muestra su nivel", async () => {
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    level: "4.0", slots: { A: ["p1"], B: [] }
  }];
  const { get } = setup({ matches });
  await flush();
  assert.match(get("matchListView").innerHTML, /class="match-level"[^>]*>4\.0/);
});
```

- [ ] **Step 2: Ejecutar el test y verificar RED**

Run: `node --test test/match-results-ui.test.js --test-name-pattern="muestra su nivel"`
Expected: FAIL por falta de `.match-level`.

- [ ] **Step 3: Renderizar la insignia**

En `matchCard()`, añadir dentro de `.match-card-top`, junto a estado y formato:

```js
<span class="match-level" title="${tr("Nivel")}">${esc(match.level || tr("Nivel libre"))}</span>
```

- [ ] **Step 4: Dar estilo y actualizar versión**

Añadir en `public/styles.css` junto a `.match-card-top`:

```css
.match-level { display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border-radius:999px; border:1px solid rgba(39,110,74,.2); background:rgba(212,243,220,.9); color:#1d5137; font-size:10px; font-weight:900; letter-spacing:.06em; text-transform:uppercase; }
.match-level::before { content:"🎾"; font-size:11px; }
```

Subir las versiones de `matches.js` y `styles.css` en `public/index.html` a `v9` y `v38`.

- [ ] **Step 5: Evitar ofrecer aceptación en partido no abierto**

En `renderDetail()`, cambiar `const canAccept = (match.pendingRequests || []).includes(me?.id);` por `const canAccept = match.status === "open" && (match.pendingRequests || []).includes(me?.id);`.

- [ ] **Step 6: Verificar GREEN**

Run: `node --test test/match-results-ui.test.js`
Expected: PASS.

### Task 3: Verificación completa

**Files:** ninguno.

**Interfaces:**
- Consumes: Task 1 y Task 2.

- [ ] **Step 1: Suite completa**

Run: `npm test`
Expected: todos los tests pasan, sin failures.

- [ ] **Step 2: Verificación en navegador**

Run: recargar `http://localhost:8788/?v=3#desafios`, abrir “Partidos abiertos” y revisar que un dobles incompleto conserve estado `Abierto`, muestre niveles y permita seguir aceptando mientras haya puestos libres.
Expected: sin errores de aplicación; los `404` de `/api/*` del servidor estático son esperados.

- [ ] **Step 3: No publicar**

No ejecutar commit ni deploy.

## Self-Review

- Spec coverage: cupo por formato y aceptaciones escalonadas (Task 1), estado abierto y re-apertura (Task 1), nivel en tarjeta (Task 2), creación múltiple preservada (sin cambios), verificación (Task 3).
- Tipos y nombres: `teamCapacity`, `isMatchFull`, `.match-level` y `canAccept` se usan de forma consistente.
- Proporción: el plan decide archivos, firmas y asserts; no transcribe el resto del código.
