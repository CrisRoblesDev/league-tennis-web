# Profile Style Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hacer que “Editar estilo” permita elegir colores con paletas rápidas, texturas CSS predefinidas y una frase identificatoria, reflejándolo en la tarjeta de Jugadores y en el perfil.

**Architecture:** El backend de `PATCH /api/players/:id` valida y persiste dos campos nuevos; el frontend vanilla existente los consume en `matches.js` y añade clases CSS de textura. El formulario se reorganiza por secciones con una vista previa que se actualiza sin recargar ni redibujar el formulario.

**Tech Stack:** JavaScript vanilla, Cloudflare Pages Functions, Node test runner, CSS, Playwright para verificación visual.

**Spec:** [../specs/2026-11-20-profile-style-studio-design.md](../specs/2026-11-20-profile-style-studio-design.md)

## Global Constraints

- `cardTexture` solo puede valer `none`, `gradient`, `lines`, `dots`, `mesh`.
- `tagline` es una sola frase de hasta 60 caracteres; vacía se guarda como `null`.
- `tagline` no puede contener saltos de línea ni más de un terminador de frase entre `.`, `!`, `?` y `…`; un valor que los contenga devuelve 400.
- La frase se muestra con comillas tipográficas; si está vacía no se renderiza nada.
- Las texturas se aplican solo a `.match-player-card` y `.match-detail-head`, nunca a tarjetas de desafíos.
- La vista previa se actualiza sin recargar ni redibujar el formulario.
- No se agregan subidas de imágenes ni fondos propios.
- Un desafío dobles con `slots: { A: [], B: [] }` debe mostrar 4 plazas vacías.
- No se hace commit ni deploy sin petición explícita. Cada tarea termina con la suite completa en verde, sin `git commit`.

## Review Focus

- `cardTexture` con un valor inventado debe devolver 400 y no escribir en `players.json` → test en Task 1.
- `tagline` con más de 60 caracteres debe recortarse a 60; solo espacios debe guardarse como `null`; varias frases o saltos de línea deben devolver 400 → tests en Task 1.
- Un jugador antiguo sin `cardTexture` ni `tagline` debe seguir renderizando igual, sin clases de textura ni frase → tests existentes y nuevos en Task 2.
- Un dobles con 4 plazas vacías debe mostrar 4 plazas en tarjeta y detalle → test en Task 2.
- El modal a 390px debe permitir llegar a todas las secciones sin scroll horizontal → verificación en navegador en Task 3.

---

### Task 1: Persistir textura y frase

**Files:**
- Modify: `functions/api/players/[id].js:3`, `:46-50`, `:65-70`
- Test: `test/player-style.test.js`

**Interfaces:**
- Consumes: el `onRequestPatch({ request, env, params })` existente y los helpers `createStore()`, `cookieFor()`, `request()`, `withFetch()` de `test/player-style.test.js`.
- Produces: `player.cardTexture` con valor de `["none","gradient","lines","dots","mesh"]`; `player.tagline` como `string` de máximo 60 caracteres o `null`.

- [ ] **Step 1: Agregar el test de guardado de textura y frase**

```js
test("guarda la textura y la frase identificatoria", async () => {
  const { files, githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, {
        cardTexture: "lines",
        tagline: "  Sirve con clase.  "
      }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 200);
    const updated = await response.json();
    assert.equal(updated.cardTexture, "lines");
    assert.equal(updated.tagline, "Sirve con clase.");
    const stored = JSON.parse(atob(files.get("players.json")));
    assert.equal(stored[0].cardTexture, "lines");
    assert.equal(stored[0].tagline, "Sirve con clase.");
  });
});
```

- [ ] **Step 2: Agregar el test de textura inválida**

```js
test("rechaza una textura desconocida", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { cardTexture: "rayos" }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});
```

- [ ] **Step 3: Agregar el test de longitud máxima**

```js
test("recorta la frase a 60 caracteres", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "A".repeat(75) }),
      env,
      params: { id: "p1" }
    });
    assert.equal((await response.json()).tagline.length, 60);
  });
});
```

- [ ] **Step 4: Agregar el test de frase vacía**

```js
test("guarda una frase vacía como null", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "   " }),
      env,
      params: { id: "p1" }
    });
    assert.equal((await response.json()).tagline, null);
  });
});
```

- [ ] **Step 4b: Agregar el test de frase con dos oraciones**

```js
test("rechaza una frase con dos oraciones", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "Sirve con clase. Siempre gana." }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});
```

- [ ] **Step 4c: Agregar el test de frase con salto de línea**

```js
test("rechaza una frase con salto de línea", async () => {
  const { githubFetch } = createStore();
  const cookie = await cookieFor("u1");
  const { onRequestPatch } = await import("../functions/api/players/[id].js");
  await withFetch(githubFetch, async () => {
    const response = await onRequestPatch({
      request: request("https://league.example/api/players/p1", "PATCH", cookie, { tagline: "Sirve con clase.\nSiempre gana" }),
      env,
      params: { id: "p1" }
    });
    assert.equal(response.status, 400);
  });
});
```

- [ ] **Step 5: Verificar que fallan**

Run: `node --test test/player-style.test.js`
Expected: FAIL porque `cardTexture` y `tagline` aún no se validan ni se guardan, y las frases múltiples se aceptan.

- [ ] **Step 6: Implementar validación y persistencia en `functions/api/players/[id].js`**

Junto a `const COLOR`, define `const TEXTURES = ["none", "gradient", "lines", "dots", "mesh"];`. Después de la validación de colores, devuelve `jsonResponse({ error: "Textura inválida" }, 400)` si `b.cardTexture !== undefined` y no está en `TEXTURES`. Junto a la persistencia de `bio`, normaliza `tagline` con `trim().slice(0, 60) || null`, pero antes devuelve `jsonResponse({ error: "Frase inválida" }, 400)` si el valor recortado contiene un salto de línea o más de un terminador de frase entre `.`, `!`, `?` y `…`; junto al bucle de colores, guarda `player.cardTexture = b.cardTexture` cuando llegue como string válido.

- [ ] **Step 7: Verificar el archivo y la suite**

Run: `node --test test/player-style.test.js`
Expected: PASS.

Run: `npm test`
Expected: PASS, 0 failures.

---

### Task 2: Renderizar textura, frase y cuatro plazas vacías

**Files:**
- Modify: `public/matches.js:69-75`, `:197-223`, `:899-932`
- Modify: `public/styles.css:2533-2553`
- Test: `test/match-results-ui.test.js`

**Interfaces:**
- Consumes: `player.cardTexture` y `player.tagline` de Task 1; `profileStyle(player)` existente.
- Produces: `profileTextureClass(player)` en `public/matches.js`, que devuelve `""` o `profile-texture--<valor>`; clases CSS `.profile-texture--gradient|lines|dots|mesh` y `.match-player-tagline`.

- [ ] **Step 1: Agregar el test de textura y frase en Jugadores**

```js
test("la tarjeta de Jugadores aplica la textura y muestra la frase", async () => {
  const players = [{
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardTexture: "lines", tagline: "Sirve con clase."
  }];
  const { get, playersTab } = setup({ players });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());

  const html = get("matchListView").innerHTML;
  assert.match(html, /profile-texture--lines/);
  assert.match(html, /match-player-tagline/);
  assert.match(html, /Sirve con clase\./);
});
```

- [ ] **Step 2: Agregar el test de textura y frase en el perfil**

```js
test("el perfil aplica la textura y muestra la frase", async () => {
  const profile = {
    id: "p2", userId: "u2", name: "Ana", category: "singles",
    cardTexture: "dots", tagline: "Sirve con clase."
  };
  const { get, playersTab } = setup({ players: [profile], profile });
  await flush();
  playersTab.listeners.click.forEach(handler => handler());
  get("matchListView").listeners.click.forEach(handler => handler({
    target: { closest: () => ({ dataset: { matchAction: "profile", id: "p2" } }) }
  }));
  await flush();

  const html = get("matchDetailView").innerHTML;
  assert.match(html, /profile-texture--dots/);
  assert.match(html, /match-player-tagline/);
  assert.match(html, /Sirve con clase\./);
});
```

- [ ] **Step 3: Agregar el test del dobles con cuatro plazas vacías**

```js
test("un dobles sin jugadores muestra cuatro plazas vacías en tarjeta y detalle", async () => {
  const matches = [{
    id: "m1", creatorUserId: "u1", status: "open", format: "doubles",
    slots: { A: [], B: [] }
  }];
  const { get } = setup({ matches });
  await flush();

  const card = get("matchListView").innerHTML;
  assert.equal((card.match(/class="match-team-player"/g) || []).length, 4);
  assert.equal((card.match(/Por definir/g) || []).length, 4);

  window.MatchManager.openDetail("m1");
  const detail = get("matchDetailView").innerHTML;
  assert.equal((detail.match(/class="match-team-row[^"]*"/g) || []).length, 4);
  assert.equal((detail.match(/Por definir/g) || []).length, 4);
});
```

- [ ] **Step 4: Verificar que fallan**

Run: `node --test test/match-results-ui.test.js`
Expected: FAIL por ausencia de clase de textura, frase y/o conteo incorrecto de plazas.

- [ ] **Step 5: Implementar el helper y el render en `public/matches.js`**

Junto a `profileStyle(player)`, define `const PROFILE_TEXTURES = ["none", "gradient", "lines", "dots", "mesh"];` y `profileTextureClass(player)`, que devuelve `profile-texture--${player.cardTexture}` solo si el valor está en `PROFILE_TEXTURES` y no es `none`. En `playerCard()`, añade esa clase a `<article class="match-player-card">` y, entre el head y la bio, inserta `${player.tagline ? `<p class="match-player-tagline">“${esc(player.tagline)}”</p>` : ""}`. En `openProfile()`, añade la clase a `<div class="match-detail-head">` y la misma frase antes de `<p class="section-sub">`.

- [ ] **Step 6: Agregar CSS en `public/styles.css`**

Después de `.match-player-card` y `.match-detail-head`, define `.profile-texture--gradient`, `.profile-texture--lines`, `.profile-texture--dots` y `.profile-texture--mesh` usando solo `background-image`/`background-size` translúcidos. Define `.match-player-tagline` con `margin: 0`, `font-size: 13px`, `font-weight: 800`, `font-style: italic` y `color: var(--profile-name-color, var(--navy))`. No modifiques tarjetas de desafíos.

- [ ] **Step 7: Verificar el archivo y la suite**

Run: `node --test test/match-results-ui.test.js`
Expected: PASS.

Run: `npm test`
Expected: PASS, 0 failures.

---

### Task 3: Rediseñar el editor con paletas, texturas y vista previa

**Files:**
- Modify: `public/matches.js:712-769`, `:1034-1037`
- Modify: `public/index.html:8`, `:14`, `:728-735`
- Modify: `public/styles.css:1995-1997`, `:2013-2014`
- Test: `test/match-results-ui.test.js`

**Interfaces:**
- Consumes: `profileTextureClass(player)` de Task 2; campos `cardTexture` y `tagline` de Task 1.
- Produces: `syncStylePreview()` y `applyStylePalette(event)` en `public/matches.js`; IDs `stylePreview`, `stylePreviewCard`, `stylePreviewName`, `stylePreviewTagline`; nombres de campo `cardColor`, `avatarBorder`, `nameColor`, `cardTexture`, `tagline`, `bio`, `courts`, `country`.

- [ ] **Step 1: Ampliar el DOM falso del test**

En `fakeElement()` de `test/match-results-ui.test.js`, agrega `style: { cssText: "" }` y `className: ""` para poder comprobar la vista previa.

- [ ] **Step 2: Agregar el test del editor guiado**

```js
test("el editor de estilo ofrece paletas, texturas, frase y vista previa", async () => {
  const own = { id: "p1", userId: "u1", name: "Yo", cardColor: "#111111" };
  const { get } = setup({ players: [own], profile: own });
  await flush();
  window.MatchManager.openStyleForm();

  const form = get("playerStyleForm");
  assert.equal((form.innerHTML.match(/data-style-palette="/g) || []).length, 4);
  ["none", "gradient", "lines", "dots", "mesh"].forEach(value => {
    assert.match(form.innerHTML, new RegExp(`name="cardTexture"[\\s\\S]{0,200}value="${value}"`));
  });
  assert.match(form.innerHTML, /name="tagline" maxlength="60"/);
  assert.match(form.innerHTML, /id="stylePreview"/);

  const values = {
    cardColor: "#123456", avatarBorder: "#ff0000", nameColor: "#00ff00",
    cardTexture: "lines", tagline: "Sirve con clase."
  };
  form.elements = { namedItem: name => ({ value: values[name] || "" }) };
  form.listeners.input.forEach(handler => handler());

  assert.match(get("stylePreview").style.cssText, /--profile-card-color:#123456/);
  assert.match(get("stylePreviewCard").className, /profile-texture--lines/);
  assert.equal(get("stylePreviewTagline").textContent, "“Sirve con clase.”");
});
```

- [ ] **Step 3: Extender el test de guardado existente**

En el test `"el editor de estilo está junto a Filtros y guarda la personalización del jugador"`, agrega `cardTexture` y `tagline` al objeto `values` con `"lines"` y `"Sirve con clase."`, y agrega:
```js
assert.equal(call.body.cardTexture, "lines");
assert.equal(call.body.tagline, "Sirve con clase.");
```

- [ ] **Step 4: Verificar que fallan**

Run: `node --test test/match-results-ui.test.js`
Expected: FAIL porque el formulario aún no tiene paletas, texturas, frase ni vista previa.

- [ ] **Step 5: Reemplazar el `innerHTML` de `openStyleForm()` en `public/matches.js`**

Genera este orden: vista previa con los cuatro IDs indicados; sección “Colores” con cuatro botones `data-style-palette` y los tres inputs `type=color` existentes; sección “Textura” con radios `name="cardTexture"` para `none`, `gradient`, `lines`, `dots`, `mesh` etiquetados Liso, Degradado, Líneas, Puntos y Malla; sección “Frase” con `input name="tagline" maxlength="60"`; sección “Identidad” con `bio`; sección “Cancha y país” con `courts`, `styleCountryInput` y `styleCountryFlag`; acciones existentes. Usa estas paletas exactas, en este orden:

| Nombre | `data-card-color` | `data-avatar-border` | `data-name-color` |
|---|---|---|---|
| Bosque | `#d8f3dc` | `#ffffff` | `#1f2933` |
| Atardecer | `#ffe3d3` | `#ffffff` | `#7a2e1d` |
| Cancha | `#dbeafe` | `#ffffff` | `#17324d` |
| Nocturno | `#2f3b52` | `#c8ea59` | `#f8fafc` |

Conserva el llenado de `#styleCountryList` y el listener de `#styleCountryInput`.

- [ ] **Step 6: Implementar vista previa y paletas en `public/matches.js`**

Define `syncStylePreview()` para leer los ocho nombres de campo desde `form.elements.namedItem()`, asignar las tres variables CSS a `stylePreview.style.cssText`, asignar `stylePreviewCard.className` usando `profileTextureClass({ cardTexture })`, y actualizar `stylePreviewName`/`stylePreviewTagline`. La frase de la vista previa lleva comillas tipográficas o queda vacía. Define `applyStylePalette(event)` para tomar `event.target.closest("[data-style-palette]")`, copiar `dataset.cardColor`, `dataset.avatarBorder` y `dataset.nameColor` a los inputs correspondientes y llamar `syncStylePreview()`. Registra en la inicialización, junto al listener de `submit`, los listeners `input`, `change` y `click` del formulario para `syncStylePreview`, `syncStylePreview` y `applyStylePalette` respectivamente.

- [ ] **Step 7: Actualizar `submitStyleForm()`**

Incluye `cardTexture` y `tagline` en el arreglo de nombres enviados a `PATCH /api/players/:id`; no cambies los demás campos ni el manejo de errores.

- [ ] **Step 8: Agregar CSS del editor en `public/styles.css`**

Define `.style-form`, `.style-form-section`, `.style-preview`, `.style-preview-card`, `.style-palette-grid`, `.style-palette`, `.style-texture-grid` y `.style-texture-option` para que cada sección sea una tarjeta pequeña, las paletas y texturas se vean como botones elegibles y la vista previa quede fija arriba dentro del modal. En `@media (max-width: 640px)`, fuerza una sola columna y `min-width: 0` en las opciones para evitar scroll horizontal.

- [ ] **Step 9: Cambiar la clase del formulario y los versionados en `public/index.html`**

Cambia `<form id="playerStyleForm" class="profile-form admin-form">` por `<form id="playerStyleForm" class="profile-form admin-form style-form">`. Cambia `styles.css?v=39` por `styles.css?v=40` y `matches.js?v=10` por `matches.js?v=11`.

- [ ] **Step 10: Verificar el archivo y la suite**

Run: `node --test test/match-results-ui.test.js`
Expected: PASS.

Run: `npm test`
Expected: PASS, 0 failures.

- [ ] **Step 11: Verificar en navegador**

Sirve `public` con `python -m http.server 8788 --directory public`, abre `http://localhost:8788/index.html` con rutas `**/api/**` simuladas y autentica con el patrón ya usado en este proyecto (`window.eval("currentUser = { id: 'u1' }")` seguido de `authchange`). A 390px y 1280px: abre Desafíos → Filtros → Editar estilo, aplica la paleta Atardecer, elige textura Líneas, escribe “Sirve con clase.” y confirma que la vista previa cambia sin perder el formulario; guarda y confirma que el PATCH incluye `cardTexture` y `tagline`. Comprueba que no hay errores de consola ni scroll horizontal (`scrollWidth <= innerWidth`) y toma capturas de ambos anchos.

---

## Self-Review

- Cobertura del spec: paletas en Task 3, texturas en Tasks 1-3, frase en Tasks 1-3, vista previa en Task 3, render en Task 2, cuatro plazas vacías en Task 2, sin imágenes ni commit en Global Constraints.
- Los nombres `cardTexture`, `tagline`, `profileTextureClass`, `syncStylePreview` y `applyStylePalette` son consistentes en todas las tareas.
- Ninguna tarea incluye `git commit` ni deploy, por la restricción explícita del usuario.
- La verificación final usa `npm test` y navegador a dos anchos.
