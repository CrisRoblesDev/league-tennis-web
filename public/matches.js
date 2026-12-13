(function () {
  "use strict";

  const panel = document.getElementById("desafios");
  if (!panel) return;

  const listView = document.getElementById("matchListView");
  const detailView = document.getElementById("matchDetailView");
  const chatSheet = document.getElementById("matchChatSheet");
  const chatForm = document.getElementById("matchChatForm");
  const body = document.getElementById("matchManagerBody");
  const gate = document.getElementById("matchLoginGate");
  const count = document.getElementById("matchCount");
  const createForm = document.getElementById("matchCreateForm");
  const createSteps = [...document.querySelectorAll("[data-create-step]")];
  const formSections = [...document.querySelectorAll(".match-form-section")];

  const state = {
    active: false,
    tab: "mine",
    createStep: 0,
    matches: [],
    players: [],
    follows: [],
    detailId: null,
    profileId: null,
    chatId: null,
    chatOpen: false,
    playerSearch: "",
    pickedPlayerId: null,
    dragPlayerId: null,
    resultEditor: null,
    messages: [],
    expiresAt: 0,
    lastAuth: null,
    panelTimer: null,
    chatTimer: null,
    loading: false
  };

  const tr = value => window.leagueI18n?.translate(value) || value;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const request = (endpoint, options) => window.api(endpoint, options);
  const notify = message => window.showToast?.(tr(message));
  const user = () => (typeof currentUser !== "undefined" ? currentUser : null);
  const myPlayer = () => state.players.find(player => player.userId === user()?.id) || null;

  const statusLabels = {
    open: "Abierto",
    scheduled: "Programado",
    completed: "Finalizado",
    cancelled: "Cancelado"
  };

  function playerById(id) {
    return state.players.find(player => player.id === id) || null;
  }

  function avatar(player) {
    if (!player) return '<span class="match-avatar">?</span>';
    if (player.photo) {
      return `<img class="match-avatar" src="${esc(player.photo)}" alt="" loading="lazy">`;
    }
    const flag = countryFlag(player.country);
    if (flag) {
      return `<span class="match-avatar is-flag" title="${esc(player.country)}" aria-label="${esc(player.country)}">${flag}</span>`;
    }
    return `<span class="match-avatar">${esc(String(player.name || "?").charAt(0).toUpperCase())}</span>`;
  }

  function profileStyle(player) {
    return [
      player.cardColor && `--profile-card-color:${esc(player.cardColor)}`,
      player.avatarBorder && `--profile-avatar-border:${esc(player.avatarBorder)}`,
      player.nameColor && `--profile-name-color:${esc(player.nameColor)}`
    ].filter(Boolean).join(";");
  }

  const PROFILE_TEXTURES = ["none", "gradient", "lines", "dots", "mesh"];
  const TEXTURE_LABELS = {
    none: "Liso", gradient: "Degradado", lines: "Líneas", dots: "Puntos", mesh: "Malla"
  };

  const STYLE_PALETTES = [
    { name: "Bosque", cardColor: "#d8f3dc", avatarBorder: "#ffffff", nameColor: "#1f2933" },
    { name: "Atardecer", cardColor: "#ffe3d3", avatarBorder: "#ffffff", nameColor: "#7a2e1d" },
    { name: "Cancha", cardColor: "#dbeafe", avatarBorder: "#ffffff", nameColor: "#17324d" },
    { name: "Nocturno", cardColor: "#2f3b52", avatarBorder: "#c8ea59", nameColor: "#f8fafc" }
  ];

  function profileTextureClass(player) {
    return PROFILE_TEXTURES.includes(player?.cardTexture) && player.cardTexture !== "none"
      ? `profile-texture--${player.cardTexture}`
      : "";
  }

  function countryFlag(name) {
    const shared = window.LeagueCountryUtils?.flag;
    if (typeof shared === "function") return shared(name);
    const key = String(name || "").trim().toLocaleLowerCase("es")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return (window.LeagueCountries || []).find(country =>
      String(country.name || "").trim().toLocaleLowerCase("es")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") === key
    )?.flag || "";
  }

  function isMine(match) {
    const id = user()?.id;
    return match.creatorUserId === id ||
      (match.pendingRequests || []).some(playerId => playerById(playerId)?.userId === id) ||
      Object.values(match.slots || {}).some(slot => slot.some(playerId =>
        playerById(playerId)?.userId === id));
  }

  function teamNames(match, slot) {
    const names = (match.slots?.[slot] || []).map(id => playerById(id)?.name).filter(Boolean);
    return names.length ? names.join(" / ") : tr("Por definir");
  }

  function teamCapacity(match) {
    return match.format === "doubles" ? 2 : 1;
  }

  function timeRange(match) {
    return match.endTime ? `${match.startTime || ""} – ${match.endTime}` : (match.startTime || "");
  }

  function filterValues() {
    return {
      level: document.getElementById("matchLevelFilter")?.value || "",
      zone: (document.getElementById("matchZoneFilter")?.value || "").trim().toLowerCase(),
      date: document.getElementById("matchDateFilter")?.value || "",
      order: document.getElementById("matchOrderFilter")?.value || "date"
    };
  }

  function filteredMatches() {
    const filters = filterValues();
    let items = state.matches;
    if (state.tab === "mine") items = items.filter(isMine);
    if (state.tab === "open") items = items.filter(match => match.status === "open");
    items = items.filter(match =>
      (!filters.level || match.level === filters.level) &&
      (!filters.zone || String(match.zone || "").toLowerCase().includes(filters.zone)) &&
      (!filters.date || match.date === filters.date)
    );
    return [...items].sort((a, b) => filters.order === "newest"
      ? String(b.created || "").localeCompare(String(a.created || ""))
      : String(a.date || "").localeCompare(String(b.date || "")));
  }

  function renderFilterSummary() {
    const filters = filterValues();
    const active = [filters.level, filters.zone && tr("Zona"), filters.date].filter(Boolean).length;
    const summary = document.getElementById("matchFilterSummary");
    if (summary) summary.textContent = active ? tr(`${active} activos`) : tr("Todos");
    const zoneList = document.getElementById("matchZoneList");
    if (zoneList) {
      const zones = [...new Set([
        ...state.matches.map(match => match.zone),
        ...state.players.map(player => player.zone)
      ].filter(Boolean))].sort((a, b) => a.localeCompare(b));
      zoneList.innerHTML = zones.map(zone => `<option value="${esc(zone)}"></option>`).join("");
    }
  }

  function openFilters() {
    renderFilterSummary();
    window.openModal("matchFilterModal");
  }

  function resetFilters() {
    ["matchLevelFilter", "matchZoneFilter", "matchDateFilter"].forEach(id => {
      const field = document.getElementById(id);
      if (field) field.value = "";
    });
    const order = document.getElementById("matchOrderFilter");
    if (order) order.value = "date";
    renderList();
  }

  function matchCard(match) {
    const me = myPlayer();
    const isCreator = match.creatorUserId === user()?.id;
    const pending = match.pendingRequests || [];
    const canAccept = pending.includes(me?.id) && match.status === "open";
    const canJoin = match.status === "open" && me && !isMine(match) && !pending.includes(me.id);
    const status = statusLabels[match.status] || match.status;
    const date = match.date ? new Date(`${match.date}T12:00:00`).toLocaleDateString(window.leagueI18n?.locale || "es") : tr("Sin fecha");
    return `
      <article class="match-card" style="--card-color:${esc(match.cardColor || "#d8f3dc")}">
        <div class="match-card-top">
          <span class="match-status" data-status="${esc(match.status)}">${tr(status)}</span>
          ${pending.includes(me?.id) && match.status === "open" ? `<span class="match-status" data-status="pending">${tr("Solicitud enviada")}</span>` : ""}
          <span class="match-meta"><span>${tr(match.format === "doubles" ? "Dobles" : "Individual")}</span></span>
          <span class="match-level" title="${tr("Nivel")}">${esc(match.level || tr("Nivel libre"))}</span>
        </div>
        <h3>${esc(date)} · ${esc(timeRange(match))}</h3>
        <div class="match-meta">
          <span>${esc(match.court || tr("Cancha por definir"))}</span>
          <span>${esc(match.zone || tr("Zona libre"))}</span>
          <span>${tr("Mejor de")} ${esc(match.bestOf || 3)}</span>
        </div>
        <div class="match-teams">
          ${["A", "B"].map(slot => {
            const ids = match.slots?.[slot] || [];
            const players = Array.from({ length: teamCapacity(match) }, (_, index) => {
              const player = playerById(ids[index]);
              return `<span class="match-team-player">${player ? avatar(player) : '<span class="match-avatar is-empty">+</span>'}<span>${esc(player?.name || tr("Por definir"))}</span></span>`;
            }).join("");
            return `<div class="match-team"><span class="match-team-label">${slot}</span>${players}</div>`;
          }).join("")}
        </div>
        <div class="match-card-actions">
          <button class="btn btn-dark" type="button" data-match-action="detail" data-id="${esc(match.id)}">${tr("Ver detalle")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="chat" data-id="${esc(match.id)}">${tr("Chat")}</button>
          ${canAccept ? `<button class="btn btn-primary" type="button" data-match-action="accept" data-id="${esc(match.id)}">${tr("Aceptar desafío")}</button>` : ""}
          ${canJoin ? `<button class="btn btn-primary" type="button" data-match-action="join" data-id="${esc(match.id)}">${tr("Solicitar plaza")}</button>` : ""}
          ${isCreator ? `<button class="btn btn-secondary" type="button" data-match-action="detail" data-id="${esc(match.id)}">${tr("Configurar")}</button>` : ""}
        </div>
      </article>`;
  }

  function playerCard(player) {
    const following = state.follows.some(item => item.targetPlayerId === player.id);
    const type = player.category === "dobles_mixtos" ? "Dobles mixtos" : (player.category === "dobles" ? "Dobles" : "Individual");
    const style = profileStyle(player);
    const texture = profileTextureClass(player);
    const courts = Array.isArray(player.courts) ? player.courts : [];
    return `
      <article class="match-player-card${texture ? ` ${texture}` : ""}"${style ? ` style="${style}"` : ""}>
        <div class="match-player-head">
          ${avatar(player)}
          <div>
            <h3 class="match-player-name">${esc(player.name)}</h3>
            <p>${tr(type)} · ${esc(player.level || "-")} · ${esc(player.zone || "-")}</p>
          </div>
        </div>
        ${player.tagline ? `<p class="match-player-tagline">“${esc(player.tagline)}”</p>` : ""}
        ${player.bio ? `<p class="match-player-bio">${esc(player.bio)}</p>` : ""}
        ${courts.length ? `<p class="match-player-courts">${courts.map(court => esc(court)).join(" · ")}</p>` : ""}
        <div class="match-player-stats">
          <span>${esc(player.points || 0)} ${tr("Puntos")}</span>
          <span>${esc(player.matches || 0)} ${tr("Partidos")}</span>
        </div>
        <div class="match-player-actions">
          <button class="btn btn-primary" type="button" data-match-action="challenge" data-id="${esc(player.id)}">${tr("Desafiar")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="${following ? "unfollow" : "follow"}" data-id="${esc(player.id)}">${tr(following ? "Dejar de seguir" : "Seguir")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="profile" data-id="${esc(player.id)}">${tr("Perfil")}</button>
        </div>
      </article>`;
  }

  function renderList() {
    detailView.hidden = true;
    listView.hidden = false;
    listView.classList.toggle("is-players", state.tab === "players");
    document.querySelectorAll("[data-match-tab]").forEach(button => {
      const active = button.dataset.matchTab === state.tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    const filterBar = document.getElementById("matchFilterBar");
    const filterToggle = filterBar?.querySelector?.(".match-filter-toggle");
    if (filterToggle) filterToggle.hidden = state.tab === "players";
    const search = document.getElementById("matchPlayerSearch");
    if (search) search.hidden = state.tab !== "players";
    const searchWrap = document.getElementById("matchPlayerSearchWrap");
    if (searchWrap) searchWrap.hidden = state.tab !== "players";
    renderFilterSummary();
    const locale = window.leagueI18n?.locale || "es";
    const query = state.playerSearch.trim().toLocaleLowerCase(locale);
    const items = state.tab === "players"
      ? state.players.filter(player => player.userId !== user()?.id &&
          (!query || String(player.name || "").toLocaleLowerCase(locale).includes(query)))
      : filteredMatches();
    listView.innerHTML = items.length
      ? items.map(item => state.tab === "players" ? playerCard(item) : matchCard(item)).join("")
      : `<div class="match-empty">${tr(query && state.tab === "players" ? "No hay jugadores con ese nombre." : state.tab === "players" ? "No hay jugadores disponibles." : "No hay partidos con estos filtros.")}</div>`;
    if (count) count.textContent = tr(`${items.length} ${state.tab === "players" ? "jugadores" : "partidos"}`);
  }

  function setTab(tab) {
    const next = ["mine", "open", "players"].includes(tab) ? tab : "mine";
    closeChat();
    state.tab = next;
    state.detailId = null;
    state.profileId = null;
    renderList();
    startTimers();
  }

  function deadlineLabel() {
    if (!state.expiresAt) return "";
    const remaining = state.expiresAt - Date.now();
    if (remaining <= 0) return tr("La conversación ha finalizado.");
    const days = Math.ceil(remaining / 86400000);
    return tr(`El chat cierra en ${days} ${days === 1 ? "día" : "días"}.`);
  }

  function renderMessages() {
    const log = document.getElementById("matchChatLog");
    if (!log) return;
    log.innerHTML = state.messages.length
      ? state.messages.map(message => `
          <div class="match-chat-message ${message.userId === user()?.id ? "is-own" : ""}">
            <strong>${esc(message.name || tr("Jugador"))}</strong>${esc(message.text)}
          </div>`).join("")
      : `<div class="match-empty">${tr("Aún no hay mensajes. Coordina el partido aquí.")}</div>`;
    log.scrollTop = log.scrollHeight;
    const expiry = document.getElementById("matchChatExpiry");
    if (expiry) expiry.textContent = deadlineLabel();
  }

  function playerOptions(selected) {
    return state.players.map(player =>
      `<option value="${esc(player.id)}" ${player.id === selected ? "selected" : ""}>${esc(player.name)} · ${esc(player.level || "-")}</option>`
    ).join("");
  }

  function creatorPlayerId(match) {
    return state.players.find(player => player.userId === match.creatorUserId)?.id || "";
  }

  function canArrangeMatch(match) {
    return Boolean(match && match.creatorUserId === user()?.id &&
      match.status !== "completed" && match.status !== "cancelled");
  }

  function teamRows(match, isCreator) {
    const owner = creatorPlayerId(match);
    const locked = match.status === "completed" || match.status === "cancelled";
    const canArrange = isCreator && !locked;
    const capacity = teamCapacity(match);
    return ["A", "B"].map(slot => {
      const ids = match.slots?.[slot] || [];
      const rows = Array.from({ length: capacity }, (_, index) => {
        const id = ids[index];
        if (!id) return `<div class="match-team-row is-empty"><span class="match-avatar is-empty">+</span><span class="match-team-empty">${tr("Por definir")}</span></div>`;
        const canRemove = isCreator && !locked && id !== owner;
        const picked = canArrange && state.pickedPlayerId === id;
        const arrangeAttrs = canArrange
          ? `draggable="true" data-match-player="${esc(id)}" data-match-action="pickPlayer" data-player="${esc(id)}" data-slot="${slot}" data-index="${index}" data-match-drop="true" data-drop-slot="${slot}" data-drop-index="${index}"`
          : "";
        return `<div class="match-team-row ${picked ? "is-picked" : ""}" ${arrangeAttrs}>
          ${canArrange ? '<span class="match-drag-handle" aria-hidden="true">⋮⋮</span>' : ""}
          ${avatar(playerById(id))}
          <span class="match-team-name">${esc(playerById(id)?.name || tr("Jugador"))}</span>
          ${canRemove ? `<button class="match-team-remove" type="button" data-match-action="removePlayer" data-player="${esc(id)}" title="${tr("Quitar jugador")}" aria-label="${tr("Quitar jugador")}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>` : ""}
        </div>`;
      }).join("");
      return `<div class="match-team match-team-block">
        <span class="match-team-label">${slot}</span>
        <div class="match-team-list" ${canArrange ? `data-match-drop="true" data-match-action="dropPlayer" data-slot="${slot}"` : ""}>${rows}</div>
      </div>`;
    }).join("");
  }

  function renderDetail() {
    const match = state.matches.find(item => item.id === state.detailId);
    if (!match) return renderList();
    listView.hidden = true;
    detailView.hidden = false;
    const me = myPlayer();
    const canAccept = match.status === "open" && (match.pendingRequests || []).includes(me?.id);
    const isCreator = match.creatorUserId === user()?.id;
    const isPlayer = Boolean(me) && ["A", "B"].some(slot => (match.slots?.[slot] || []).includes(me.id));
    const canLeave = isPlayer && !isCreator && match.status !== "completed" && match.status !== "cancelled";
    detailView.innerHTML = `
      <div class="match-detail-head">
        <div>
          <span class="match-status" data-status="${esc(match.status)}">${tr(statusLabels[match.status] || match.status)}</span>
          <h3>${esc(match.date || tr("Sin fecha"))} · ${esc(timeRange(match))}</h3>
          <p class="section-sub">${esc(match.court || "")} · ${esc(match.zone || "")} · ${tr("Mejor de")} ${esc(match.bestOf || 3)}</p>
          ${match.notes ? `<p class="match-notes">${esc(match.notes)}</p>` : ""}
        </div>
        <div class="match-detail-actions">
          <button class="btn btn-primary" type="button" data-match-action="openChat" data-id="${esc(match.id)}">${tr("Abrir chat")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="back">${tr("Volver")}</button>
        </div>
      </div>
      <div class="match-detail-grid">
        <div class="match-panel">
          <h4>${tr("Equipos")}</h4>
          <div class="match-teams match-teams-stacked">${teamRows(match, isCreator)}</div>
          ${canAccept ? `<div class="match-card-actions"><button class="btn btn-primary" type="button" data-match-action="accept" data-id="${esc(match.id)}">${tr("Aceptar desafío")}</button></div>` : ""}
          ${isCreator && (match.pendingRequests || []).length ? `
            <div class="match-card-actions">
              <span class="match-meta"><span>${tr("Solicitudes pendientes")}: ${(match.pendingRequests || []).map(id => esc(playerById(id)?.name || id)).join(", ")}</span></span>
              ${(match.pendingRequests || []).map(id => `
                <button class="btn btn-primary" type="button" data-match-action="acceptPlayer" data-player="${esc(id)}">${tr("Aceptar")} ${esc(playerById(id)?.name || "")}</button>
                <button class="btn btn-secondary" type="button" data-match-action="rejectPlayer" data-player="${esc(id)}">${tr("Rechazar")} ${esc(playerById(id)?.name || "")}</button>`).join("")}
            </div>` : ""}
          ${canLeave ? `<div class="match-card-actions"><button class="btn btn-secondary" type="button" data-match-action="leave" data-id="${esc(match.id)}">${tr("Salir del partido")}</button></div>` : ""}
        </div>
        <div class="match-panel">
          <h4>${tr("Fecha y configuración")}</h4>
          <form data-match-form="proposeDate">
            <label><span>${tr("Nueva fecha")}</span><input type="date" name="date" value="${esc(match.date || "")}" required></label>
            <label><span>${tr("Inicio")}</span><input type="time" name="startTime" value="${esc(match.startTime || "")}" required></label>
            <label><span>${tr("Fin (opcional)")}</span><input type="time" name="endTime" value="${esc(match.endTime || "")}"></label>
            <button class="btn btn-primary" type="submit">${tr("Proponer horario")}</button>
          </form>
          ${(match.dateProposals || []).filter(item => item.status === "pending").map(item => `
            <div class="match-card-actions">
              <span class="match-meta"><span>${esc(item.date)} ${esc(timeRange(item))}</span></span>
              ${isCreator ? `<button class="btn btn-primary" type="button" data-match-action="acceptDate" data-proposal="${esc(item.id)}">${tr("Aceptar fecha")}</button>` : ""}
            </div>`).join("")}
        </div>
        ${isCreator ? `
        <div class="match-panel">
          <h4>${tr("Gestionar jugadores y estilo")}</h4>
          <p class="match-form-hint">${tr("Arrastra a un jugador a otro equipo o toca al jugador y luego el equipo destino. El creador del partido no se puede quitar.")}</p>
          <form data-match-form="setColor" class="match-card-actions">
            <label><span>${tr("Color de la tarjeta")}</span><input type="color" name="cardColor" value="${esc(match.cardColor || "#d8f3dc")}"></label>
            <button class="btn btn-secondary" type="submit">${tr("Guardar color")}</button>
          </form>
          <button class="btn btn-dark" type="button" data-match-action="openResultForm" data-id="${esc(match.id)}">${tr("Registrar resultado")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="cancel">${tr("Cancelar partido")}</button>
          <button class="btn btn-danger" type="button" data-match-action="delete">${tr("Eliminar desafío")}</button>
        </div>` : ""}
      </div>`;
  }

  async function refresh() {
    if (!user() || state.loading) return;
    state.loading = true;
    try {
      const [matches, players, follows] = await Promise.all([
        request("/api/matches"),
        request("/api/players"),
        request("/api/follows")
      ]);
      state.matches = Array.isArray(matches) ? matches : [];
      state.players = Array.isArray(players) ? players : [];
      state.follows = Array.isArray(follows) ? follows : [];
      if (state.profileId) openProfile(state.profileId);
      else if (state.detailId) renderDetail();
      else renderList();
    } catch (error) {
      if (count) count.textContent = tr(error.message || "No se pudo cargar");
    } finally {
      state.loading = false;
    }
  }

  async function loadMessages() {
    if (!state.chatId || !state.chatOpen) return;
    try {
      const data = await request(`/api/matches/${encodeURIComponent(state.chatId)}/messages`);
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.expiresAt = data.expiresAt || 0;
      renderMessages();
    } catch (error) {
      const expiry = document.getElementById("matchChatExpiry");
      if (expiry) expiry.textContent = tr(error.message || "Chat no disponible");
    }
  }

  function chatTitle(match) {
    const date = match?.date
      ? new Date(`${match.date}T12:00:00`).toLocaleDateString(window.leagueI18n?.locale || "es")
      : tr("Sin fecha");
    return `${date} · ${teamNames(match, "A")} vs ${teamNames(match, "B")}`;
  }

  async function openChat(id) {
    if (!user()) return window.openModal("loginModal");
    const match = state.matches.find(item => item.id === id);
    if (!match || !chatSheet) return;
    state.chatId = id;
    state.chatOpen = true;
    chatSheet.hidden = false;
    document.body.classList.add("match-chat-open");
    const title = document.getElementById("matchChatTitle");
    if (title) title.textContent = chatTitle(match);
    const log = document.getElementById("matchChatLog");
    if (log) log.innerHTML = "";
    await loadMessages();
    startTimers();
    chatForm?.elements.namedItem("text")?.focus?.();
  }

  function closeChat() {
    if (!state.chatOpen) return;
    state.chatOpen = false;
    state.chatId = null;
    if (chatSheet) chatSheet.hidden = true;
    document.body.classList.remove("match-chat-open");
    startTimers();
  }

  function stopTimers() {
    clearInterval(state.panelTimer);
    clearInterval(state.chatTimer);
    state.panelTimer = null;
    state.chatTimer = null;
  }

  function startTimers() {
    stopTimers();
    if (!state.active || !user()) return;
    state.panelTimer = setInterval(() => {
      if (document.visibilityState === "visible" && !state.chatOpen) refresh();
    }, 60000);
    if (state.chatOpen) state.chatTimer = setInterval(loadMessages, 10000);
  }

  const isPhone = () => Boolean(window.matchMedia?.("(max-width: 700px)")?.matches);

  function syncAppState() {
    const open = !panel.hidden && isPhone();
    document.body.classList.toggle("match-app-open", open);
    panel.setAttribute("role", open ? "dialog" : "tabpanel");
    panel.setAttribute("aria-modal", open ? "true" : "false");
    if (open) document.querySelector?.(".match-app-close")?.focus();
  }

  function closeApp() {
    closeChat();
    document.body.classList.toggle("match-app-open", false);
    window.setHubTab?.("ranking");
    closeDetail();
    document.querySelector?.('[data-hub-tab="partner"]')?.focus();
  }

  function setActive(active) {
    if (state.active === active) return;
    state.active = active;
    stopTimers();
    if (active) {
      syncAuth(true);
      startTimers();
    } else {
      closeDetail();
    }
  }

  function openDetail(id) {
    state.detailId = id;
    state.pickedPlayerId = null;
    state.dragPlayerId = null;
    renderDetail();
    startTimers();
    detailView.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function closeDetail() {
    state.detailId = null;
    state.profileId = null;
    state.pickedPlayerId = null;
    state.dragPlayerId = null;
    startTimers();
    renderList();
  }

  async function patch(action, extra = {}, id) {
    const target = id || state.detailId;
    if (!target) return;
    try {
      const match = await request(`/api/matches/${encodeURIComponent(target)}`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...extra })
      });
      const index = state.matches.findIndex(item => item.id === match.id);
      if (index >= 0) state.matches[index] = match;
      renderDetail();
      notify("Partido actualizado.");
    } catch (error) {
      notify(error.message);
    }
  }

  function fillCreateSelects() {
    const options = `<option value="">${tr("Abierto a cualquier jugador")}</option>${playerOptions()}`;
    const teammate = document.getElementById("matchCreateTeammate");
    const opponent = document.getElementById("matchCreateOpponent");
    const opponent2 = document.getElementById("matchCreateOpponent2");
    [teammate, opponent, opponent2].forEach(select => {
      if (select) select.innerHTML = options;
    });
  }

  function toggleCreateFormat() {
    const doubles = document.getElementById("matchCreateFormat")?.value === "doubles";
    document.getElementById("matchTeammateLabel").hidden = !doubles;
    document.getElementById("matchOpponent2Label").hidden = !doubles;
  }

  function setCreateStep(step) {
    state.createStep = Math.max(0, Math.min(2, step));
    formSections.forEach((section, index) => section.classList.toggle("is-active", index === state.createStep));
    createSteps.forEach((button, index) => {
      const active = index === state.createStep;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "step" : "false");
    });
    const back = document.getElementById("matchCreateBack");
    const next = document.getElementById("matchCreateNext");
    if (back) back.disabled = state.createStep === 0;
    if (next) next.hidden = state.createStep === 2;
    if (createForm) createForm.dataset.step = String(state.createStep);
    const progress = document.getElementById("matchCreateProgress");
    if (progress) progress.textContent = tr(`Paso ${state.createStep + 1} de 3`);
  }

  function nextCreateStep() {
    const section = formSections[state.createStep];
    const invalid = section && [...section.querySelectorAll("input, select, textarea")]
      .find(field => field.checkValidity?.() === false);
    if (invalid) {
      invalid.reportValidity?.();
      return;
    }
    setCreateStep(state.createStep + 1);
  }

  function openCreate(playerId) {
    if (!user()) return window.openModal("loginModal");
    closeDetail();
    fillCreateSelects();
    toggleCreateFormat();
    const opponent = document.getElementById("matchCreateOpponent");
    if (playerId && opponent && [...opponent.options].some(option => option.value === playerId)) opponent.value = playerId;
    setCreateStep(playerId ? 1 : 0);
    const notice = document.getElementById("matchCreateNotice");
    if (notice) notice.textContent = "";
    window.openModal("matchCreateModal");
  }

  async function createMatch(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const invalidFields = formSections.map(section => [...section.querySelectorAll("input, select, textarea")]
      .find(field => field.checkValidity?.() === false));
    const invalidIndex = invalidFields.findIndex(Boolean);
    if (invalidIndex >= 0) {
      setCreateStep(invalidIndex);
      invalidFields[invalidIndex].reportValidity?.();
      return;
    }
    const values = Object.fromEntries(new FormData(form).entries());
    const doubles = values.format === "doubles";
    if (values.endTime && values.endTime <= values.startTime) {
      const notice = document.getElementById("matchCreateNotice");
      if (notice) notice.textContent = tr("La hora de fin debe ser posterior al inicio.");
      setCreateStep(1);
      return;
    }
    const payload = {
      format: values.format,
      date: values.date,
      startTime: values.startTime,
      endTime: values.endTime,
      court: values.court,
      zone: values.zone,
      level: values.level,
      notes: values.notes,
      bestOf: Number(values.bestOf),
      cardColor: values.cardColor,
      opponentPlayerId: values.opponentPlayerId || undefined,
      ...(doubles ? { teammatePlayerId: values.teammatePlayerId || undefined, opponent2PlayerId: values.opponent2PlayerId || undefined } : {})
    };
    try {
      const match = await request("/api/matches", { method: "POST", body: JSON.stringify(payload) });
      window.closeModal("matchCreateModal");
      form.reset();
      fillCreateSelects();
      toggleCreateFormat();
      setCreateStep(0);
      await refresh();
      openDetail(match.id);
      notify("Partido creado.");
    } catch (error) {
      const notice = document.getElementById("matchCreateNotice");
      if (notice) notice.textContent = tr(error.message);
    }
  }

  function resultUserIds(result, side) {
    const key = side === "winner" ? "winnerUserIds" : "loserUserIds";
    if (Array.isArray(result?.[key]) && result[key].length) return result[key];
    const single = result?.[side === "winner" ? "winnerUserId" : "loserUserId"];
    return single ? [single] : [];
  }

  function resultNames(result, side, ids) {
    const key = side === "winner" ? "winnerNames" : "loserNames";
    if (Array.isArray(result?.[key]) && result[key].length) return result[key];
    const single = result?.[side === "winner" ? "winnerName" : "loserName"];
    return single ? [single] : ids.map(id => playerById(id)?.name).filter(Boolean);
  }

  // Historial: todos los resultados confirmados (desafíos y torneos).
  function isConfirmedResult(result) {
    if (!result) return false;
    if (result.status && result.status !== "confirmed") return false;
    const winners = resultUserIds(result, "winner");
    const losers = resultUserIds(result, "loser");
    // Sirve cualquiera de las formas: ids de jugador, ids de cuenta o nombres.
    const hasWinner = Boolean(result.winnerId || result.winnerIds?.length || winners.length ||
      resultNames(result, "winner", winners).length);
    const hasLoser = Boolean(result.loserId || result.loserIds?.length || losers.length ||
      resultNames(result, "loser", losers).length);
    return hasWinner && hasLoser;
  }

  function resultLabel(result) {
    if (!result) return tr("Partido desafío");
    if (result.type) return result.type;
    return result.tournamentId ? tr("Torneo") : tr("Partido desafío");
  }

  function scrollProfileHistory(direction) {
    const track = document.getElementById("matchHistoryTrack");
    if (!track) return;
    const step = Math.max(track.clientWidth || 300, 240) * 0.8;
    track.scrollLeft = Math.max(0, Number(track.scrollLeft || 0) + direction * step);
  }

  // Historial: resultados confirmados + tarjetas de torneo ya jugadas por el participante.
  function profileHistoryMarkup(results, profile, reference) {
    const userId = profile?.userId || "";
    const name = profile?.name || "";
    const entries = [];
    const seen = new Set();

    for (const result of Array.isArray(results) ? results : []) {
      if (!isConfirmedResult(result)) continue;
      const winners = resultUserIds(result, "winner");
      const losers = resultUserIds(result, "loser");
      const winnerNames = resultNames(result, "winner", winners);
      const loserNames = resultNames(result, "loser", losers);
      const involved = (userId && (winners.includes(userId) || losers.includes(userId))) ||
        (name && (winnerNames.includes(name) || loserNames.includes(name)));
      if (!involved) continue;
      if (result.tournamentId && result.matchId) seen.add(`${result.tournamentId}:${result.matchId}`);
      entries.push({
        label: resultLabel(result),
        winners,
        losers,
        winnerNames,
        loserNames,
        score: result.score || "-",
        playedAt: result.playedAt || result.created || ""
      });
    }

    const tournaments = Array.isArray(reference?.tournaments) ? reference.tournaments : [];
    const usersById = new Map((Array.isArray(reference?.users) ? reference.users : []).map(user => [user.id, user.name]));
    for (const tournament of tournaments) {
      for (const match of Array.isArray(tournament.matches) ? tournament.matches : []) {
        const key = `${tournament.id}:${match.id}`;
        if (seen.has(key)) continue;
        const sideA = match.a || match.playerAId;
        const sideB = match.b || match.playerBId;
        if (!sideA || !sideB) continue;
        const hasSets = Number.isInteger(match.sa) && Number.isInteger(match.sb) && match.sa !== match.sb;
        const score = typeof match.score === "string" && match.score.trim()
          ? match.score.trim()
          : hasSets ? `${match.sa}-${match.sb}` : "";
        if (!hasSets && !score) continue;
        let winnerId = hasSets ? (match.sa > match.sb ? sideA : sideB) : null;
        if (!winnerId && (match.winner === "a" || match.winner === "b")) winnerId = match.winner === "a" ? sideA : sideB;
        if (!winnerId) continue;
        const loserId = winnerId === sideA ? sideB : sideA;
        const nameFor = id => usersById.get(id) || playerById(id)?.name ||
          state.players.find(player => player && player.userId === id)?.name || "Jugador";
        const involved = (userId && [sideA, sideB].includes(userId)) ||
          (name && [nameFor(sideA), nameFor(sideB)].includes(name));
        if (!involved) continue;
        entries.push({
          label: tr("Torneo"),
          winners: [winnerId],
          losers: [loserId],
          winnerNames: [nameFor(winnerId)],
          loserNames: [nameFor(loserId)],
          score,
          playedAt: match.date || tournament.date || tournament.updated || tournament.created || ""
        });
      }
    }

    entries.sort((left, right) => String(right.playedAt || "").localeCompare(String(left.playedAt || "")));

    if (!entries.length) {
      return `<section class="match-profile-history"><h4>${tr("Historial")}</h4><div class="match-empty">${tr("No hay resultados registrados.")}</div></section>`;
    }
    return `<section class="match-profile-history">
      <div class="match-history-head">
        <h4>${tr("Historial")}</h4>
        <div class="match-history-controls">
          <button class="btn btn-sm btn-secondary" type="button" data-match-action="historyPrev" aria-label="${tr("Anterior")}">‹</button>
          <button class="btn btn-sm btn-secondary" type="button" data-match-action="historyNext" aria-label="${tr("Siguiente")}">›</button>
        </div>
      </div>
      <div id="matchHistoryTrack" class="match-history-track" tabindex="0" aria-label="${tr("Historial")}">
        ${entries.map(entry => {
          const won = (userId && entry.winners.includes(userId)) ||
            (Boolean(name) && entry.winnerNames.includes(name));
          const rivals = won ? entry.loserNames : entry.winnerNames;
          const date = entry.playedAt || "";
          return `<article class="match-history-card">
            <span class="match-history-type">${esc(entry.label)}</span>
            <b>${tr(won ? "Victoria" : "Derrota")}</b>
            <span>${esc(rivals.join(" / ") || tr("Jugador"))}</span>
            <small>${esc(entry.score || "-")}${date ? ` · ${esc(String(date).slice(0, 10))}` : ""}</small>
          </article>`;
        }).join("")}
      </div>
    </section>`;
  }

  function openMyProfile() {
    if (!user()) return window.openModal("loginModal");
    const me = myPlayer();
    if (!me) return notify(tr("Necesitas un perfil de jugador"));
    return openProfile(me.id);
  }

  function openStyleForm(options = {}) {
    if (!user()) return window.openModal("loginModal");
    const isAdmin = user()?.role === "admin";
    const player = (isAdmin && options.playerId)
      ? (state.players.find(item => item.id === options.playerId) || myPlayer())
      : myPlayer();
    if (!player) return notify(tr("Necesitas un perfil de jugador"));
    const form = document.getElementById("playerStyleForm");
    if (!form) return;
    form.dataset.playerId = player.id;
    form.dataset.returnProfile = options.returnProfileId || "";
    form.dataset.returnAccount = options.returnToAccountProfile ? "1" : "";
    const courts = Array.isArray(player.courts) ? player.courts.join(", ") : "";
    const texture = PROFILE_TEXTURES.includes(player.cardTexture) ? player.cardTexture : "none";
    form.innerHTML = `
      <section id="stylePreview" class="style-preview style-form-section" style="${profileStyle(player)}">
        <p class="style-preview-label">${tr("Así se verá tu tarjeta")}</p>
        <div id="stylePreviewCard" class="match-player-card style-preview-card ${profileTextureClass(player)}">
          <span class="match-avatar">${esc(String(player.name || "?").charAt(0).toUpperCase())}</span>
          <div class="style-preview-identity">
            <b id="stylePreviewName">${esc(player.name || "")}</b>
            <span class="style-preview-country"><b id="stylePreviewFlag" class="style-country-flag" aria-hidden="true">${esc(countryFlag(player.country))}</b><span id="stylePreviewCountry">${esc(player.country || tr("Sin país"))}</span></span>
            <span id="stylePreviewTexture" class="style-preview-texture">${tr(TEXTURE_LABELS[texture])}</span>
            <span id="stylePreviewTagline" class="match-player-tagline">${player.tagline ? `“${esc(player.tagline)}”` : ""}</span>
          </div>
          <p id="stylePreviewBio" class="match-player-bio"${player.bio ? "" : " hidden"}>${esc(player.bio || "")}</p>
          <p id="stylePreviewCourts" class="match-player-courts"${courts ? "" : " hidden"}>${esc(courts)}</p>
        </div>
      </section>
      <div class="style-tabs profile-tabs" role="tablist" aria-label="${tr("Secciones del estilo")}">
        <button type="button" class="tab-btn is-active" data-style-tab="style" role="tab" aria-selected="true" onclick="MatchManager.setStyleTab('style')">${tr("Estilo")}</button>
        <button type="button" class="tab-btn" data-style-tab="info" role="tab" aria-selected="false" onclick="MatchManager.setStyleTab('info')">${tr("Información")}</button>
      </div>
      <section class="style-form-section" data-style-panel="style">
        <h4>${tr("Colores y diseño")}</h4>
        <div class="style-palette-grid">
          ${STYLE_PALETTES.map(palette => `
            <button type="button" class="style-palette" data-style-palette="${esc(palette.name)}"
              data-card-color="${palette.cardColor}" data-avatar-border="${palette.avatarBorder}" data-name-color="${palette.nameColor}">
              <span class="style-palette-swatch" style="background:${palette.cardColor};border-color:${palette.avatarBorder}"></span>
              <span>${esc(palette.name)}</span>
            </button>`).join("")}
        </div>
        <div class="style-color-grid">
          <label><span>${tr("Color de la tarjeta")}</span><input type="color" name="cardColor" value="${esc(player.cardColor || "#d8f3dc")}"></label>
          <label><span>${tr("Borde del avatar")}</span><input type="color" name="avatarBorder" value="${esc(player.avatarBorder || "#ffffff")}"></label>
          <label><span>${tr("Color del nombre")}</span><input type="color" name="nameColor" value="${esc(player.nameColor || "#1f2933")}"></label>
        </div>
        <h4>${tr("Diseños")}</h4>
        <div class="style-texture-grid">
          ${PROFILE_TEXTURES.map(value => `
            <label class="style-texture-option">
              <input type="radio" name="cardTexture" value="${value}"${texture === value ? " checked" : ""}>
              <span class="style-texture-swatch profile-texture--${value}" style="--swatch-color:${esc(player.cardColor || "#d8f3dc")}" aria-hidden="true"></span>
              <span>${tr(TEXTURE_LABELS[value])}</span>
            </label>`).join("")}
        </div>
      </section>
      <section class="style-form-section" data-style-panel="info" hidden>
        <h4>${tr("Bandera y país")}</h4>
        <label><span>${tr("País / Bandera")}</span>
          <span class="style-country-row">
            <input id="styleCountryInput" name="country" list="styleCountryList" value="${esc(player.country || "")}" placeholder="${tr("Busca tu país")}" autocomplete="off">
            <b id="styleCountryFlag" class="style-country-flag" aria-hidden="true">${esc(countryFlag(player.country))}</b>
          </span>
        </label>
        <small class="style-form-help">${tr("La bandera representa tu país en tus tarjetas y en tu perfil.")}</small>
        <h4>${tr("Frase")}</h4>
        <label><input name="tagline" maxlength="60" value="${esc(player.tagline || "")}" placeholder="${tr("Una frase que te defina")}"></label>
        <small class="style-form-help">${tr("Una sola frase (máx. 60 caracteres).")}</small>
        <h4>${tr("Sobre mí")}</h4>
        <label><textarea name="bio" maxlength="300" rows="3" placeholder="${tr("Cuéntales a los demás cómo juegas")}">${esc(player.bio || "")}</textarea></label>
        <h4>${tr("Canchas donde juegas")}</h4>
        <label><input name="courts" value="${esc(courts)}" placeholder="${tr("Ej. Cancha 1, Cancha 2")}"></label>
      </section>
      <div class="profile-form-actions full">
        <span class="saved-indicator">${tr("Vista previa en Jugadores y tu perfil")}</span>
        <button class="btn btn-primary" type="submit">${tr("Guardar estilo")}</button>
      </div>`;
    const datalist = document.getElementById("styleCountryList");
    if (datalist) {
      datalist.innerHTML = (window.LeagueCountries || []).map(country =>
        `<option value="${esc(country.name)}" label="${esc(country.flag)} ${esc(country.name)}"></option>`).join("");
    }
    form.querySelector?.("#styleCountryInput")?.addEventListener("input", syncStyleCountryFlag);
    window.openModal("playerStyleModal");
  }

  function syncStylePreview() {
    const form = document.getElementById("playerStyleForm");
    const values = ["cardColor", "avatarBorder", "nameColor", "cardTexture", "tagline", "bio", "courts", "country"]
      .reduce((result, name) => {
        result[name] = form?.elements?.namedItem?.(name)?.value || "";
        return result;
      }, {});
    const preview = document.getElementById("stylePreview");
    if (preview) preview.style.cssText = profileStyle(values);
    const card = document.getElementById("stylePreviewCard");
    if (card) card.className = `match-player-card style-preview-card ${profileTextureClass(values)}`.trim();
    const name = document.getElementById("stylePreviewName");
    if (name) name.textContent = myPlayer()?.name || "";
    const tagline = document.getElementById("stylePreviewTagline");
    const taglineText = values.tagline.trim();
    if (tagline) tagline.textContent = taglineText ? `“${taglineText}”` : "";
    const textureLabel = document.getElementById("stylePreviewTexture");
    if (textureLabel) textureLabel.textContent = tr(TEXTURE_LABELS[values.cardTexture] || "Liso");
    const country = document.getElementById("stylePreviewCountry");
    if (country) country.textContent = values.country.trim() || tr("Sin país");
    const flag = document.getElementById("stylePreviewFlag");
    if (flag) flag.textContent = countryFlag(values.country.trim());
    const bio = document.getElementById("stylePreviewBio");
    if (bio) {
      bio.textContent = values.bio.trim();
      bio.hidden = !values.bio.trim();
    }
    const courts = document.getElementById("stylePreviewCourts");
    if (courts) {
      courts.textContent = values.courts.trim();
      courts.hidden = !values.courts.trim();
    }
  }

  function setStyleTab(tab) {
    const target = tab === "info" ? "info" : "style";
    const form = document.getElementById("playerStyleForm");
    form?.querySelectorAll?.("[data-style-tab]").forEach(button => {
      const active = button.dataset.styleTab === target;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    form?.querySelectorAll?.("[data-style-panel]").forEach(panel => {
      panel.hidden = panel.dataset.stylePanel !== target;
    });
  }

  function applyStylePalette(event) {
    const palette = event.target?.closest?.("[data-style-palette]");
    if (!palette) return;
    const form = document.getElementById("playerStyleForm");
    ["cardColor", "avatarBorder", "nameColor"].forEach(name => {
      const input = form?.elements?.namedItem?.(name);
      if (input) input.value = palette.dataset[name];
    });
    syncStylePreview();
  }

  function syncStyleCountryFlag() {
    const value = document.getElementById("styleCountryInput")?.value || "";
    const flag = document.getElementById("styleCountryFlag");
    if (flag) flag.textContent = countryFlag(value);
  }

  async function submitStyleForm(event) {
    event.preventDefault();
    const form = event.target;
    const values = ["cardColor", "avatarBorder", "nameColor", "cardTexture", "tagline", "bio", "courts", "country"]
      .reduce((result, name) => {
        result[name] = form.elements.namedItem(name)?.value || "";
        return result;
      }, {});
    values.tagline = values.tagline.trim();
    try {
      const playerId = form.dataset.playerId || myPlayer()?.id;
      const updated = await request(`/api/players/${encodeURIComponent(playerId)}`, {
        method: "PATCH",
        body: JSON.stringify(values)
      });
      const index = state.players.findIndex(item => item.id === playerId);
      if (index >= 0) state.players[index] = { ...state.players[index], ...updated };
      const returnProfileId = form.dataset.returnProfile;
      const returnAccount = form.dataset.returnAccount === "1";
      window.closeModal("playerStyleModal");
      if (returnProfileId) openProfile(returnProfileId);
      else if (returnAccount) {
        window.openProfileEditModal?.();
        window.showProfileTab?.("jugador");
      }
      notify("Estilo guardado.");
    } catch (error) {
      notify(error.message);
    }
  }

  function openResultForm(matchId) {
    if (!user()) return window.openModal("loginModal");
    const form = document.getElementById("challengeResultForm");
    if (!form) return;
    const matches = state.matches.filter(match => isMine(match) &&
      match.status !== "completed" && match.status !== "cancelled");
    form.innerHTML = `
      <label><span>${tr("Partido")}</span>
        <select name="matchId" required>
          <option value="">${tr("Selecciona un desafío")}</option>
          ${matches.map(match => `<option value="${esc(match.id)}"${match.id === matchId ? " selected" : ""}>${esc(teamNames(match, "A"))} vs ${esc(teamNames(match, "B"))}</option>`).join("")}
        </select>
      </label>
      <div class="score-editor-root" id="challengeResultScoreEditor"></div>
      <button class="btn btn-primary full" type="submit">${tr("Guardar resultado")}</button>`;
    form.querySelector?.("select")?.addEventListener("change", syncResultEditor);
    window.openModal("challengeResultModal");
    syncResultEditor();
  }

  function syncResultEditor() {
    const form = document.getElementById("challengeResultForm");
    const root = document.getElementById("challengeResultScoreEditor");
    const match = state.matches.find(item => item.id === form?.elements?.namedItem("matchId")?.value);
    if (!root || !match || !window.TennisScore?.createEditor) return;
    state.resultEditor = window.TennisScore.createEditor(root, {
      playerAName: teamNames(match, "A"),
      playerBName: teamNames(match, "B"),
      initialSets: match.bestOf === 5 ? 3 : 2
    });
  }

  async function submitChallengeResult(event) {
    event.preventDefault();
    const form = document.getElementById("challengeResultForm");
    const matchId = form?.elements?.namedItem("matchId")?.value;
    if (!matchId) return notify(tr("Selecciona un desafío"));
    if (!state.resultEditor) syncResultEditor();
    const validation = state.resultEditor?.validate?.();
    if (validation && !validation.ok) return notify(validation.message || tr("Revisa el marcador"));
    await patch("reportResult", { score: state.resultEditor.score() }, matchId);
    window.closeModal("challengeResultModal");
  }

  async function handleAction(event) {
    const button = event.target.closest("[data-match-action]");
    if (!button || (!listView.contains(button) && !detailView.contains(button))) return;
    const action = button.dataset.matchAction;
    const id = button.dataset.id;
    if (action === "detail") return openDetail(id);
    if (action === "chat") return openChat(id);
    if (action === "openChat") return openChat(id);
    if (action === "back") return closeDetail();
    if (action === "players") {
      closeChat();
      state.tab = "players";
      state.detailId = null;
      state.profileId = null;
      return renderList();
    }
    if (action === "accept") return patch("acceptJoin", {}, id);
    if (action === "join") return patch("join", {}, id);
    if (action === "acceptPlayer") return patch("acceptJoin", { playerId: button.dataset.player });
    if (action === "rejectPlayer") return patch("rejectJoin", { playerId: button.dataset.player });
    if (action === "removePlayer") return patch("removePlayer", { playerId: button.dataset.player });
    if (action === "pickPlayer" || action === "dropPlayer") {
      const match = state.matches.find(item => item.id === state.detailId);
      if (!canArrangeMatch(match)) return;
      const playerId = state.pickedPlayerId || state.dragPlayerId;
      const dropSlot = button.dataset.dropSlot || button.dataset.slot;
      if (action === "pickPlayer" && (!playerId || playerId === button.dataset.player || !dropSlot)) {
        state.pickedPlayerId = button.dataset.player || null;
        renderDetail();
        return;
      }
      if (!playerId) return;
      const payload = { playerId, slot: dropSlot };
      const dropIndex = button.dataset.dropIndex ?? button.dataset.index;
      if (dropIndex !== undefined) payload.index = Number(dropIndex);
      state.pickedPlayerId = null;
      state.dragPlayerId = null;
      return patch("movePlayer", payload);
    }
    if (action === "historyPrev") return scrollProfileHistory(-1);
    if (action === "historyNext") return scrollProfileHistory(1);
    if (action === "acceptDate") return patch("acceptDate", { proposalId: button.dataset.proposal });
    if (action === "openResultForm") return openResultForm(id || state.detailId);
    if (action === "delete") {
      if (!window.confirm(tr("¿Eliminar este desafío? Se borrará el partido y su chat."))) return;
      try {
        await request(`/api/matches/${encodeURIComponent(state.detailId)}`, { method: "DELETE" });
        state.matches = state.matches.filter(item => item.id !== state.detailId);
        closeDetail();
        notify("Desafío eliminado.");
      } catch (error) {
        notify(error.message);
      }
      return;
    }
    if (action === "cancel") return patch("cancel");
    if (action === "leave") {
      if (!window.confirm(tr("¿Salir de este partido? Tu plaza quedará libre."))) return;
      await patch("leave", {}, id);
      closeDetail();
      notify("Has salido del partido.");
      return;
    }
    if (action === "challenge") return openCreate(id);
    if (action === "profile") return openProfile(id);
    if (action === "editStyle") {
      const returnProfileId = state.profileId;
      closeDetail();
      return openStyleForm({ returnProfileId, playerId: id || returnProfileId });
    }
    if (action === "editPlayer" && user()?.role === "admin") {
      closeDetail();
      return window.openAdminPlayerEditor?.(id);
    }
    if (action === "follow" || action === "unfollow") {
      const target = id;
      const following = action === "follow";
      try {
        await request("/api/follows", {
          method: following ? "POST" : "DELETE",
          body: JSON.stringify({ targetPlayerId: target })
        });
        state.follows = following
          ? [...state.follows, { targetPlayerId: target }]
          : state.follows.filter(item => item.targetPlayerId !== target);
        if (state.profileId === target) await openProfile(target);
        else renderList();
      } catch (error) {
        notify(error.message);
      }
    }
  }

  async function openProfile(playerId) {
    try {
      const [profile, results, reference] = await Promise.all([
        request(`/api/players/${encodeURIComponent(playerId)}`),
        request("/api/results").catch(() => []),
        request("/api/tournaments").catch(() => ({ tournaments: [], users: [] }))
      ]);
      state.profileId = playerId;
      state.detailId = null;
      detailView.hidden = false;
      listView.hidden = true;
      const type = profile.category === "dobles_mixtos" ? "Dobles mixtos" : (profile.category === "dobles" ? "Dobles" : "Individual");
      const style = profileStyle(profile);
      const texture = profileTextureClass(profile);
      const courts = Array.isArray(profile.courts) ? profile.courts : [];
      detailView.innerHTML = `
        <div class="match-detail-head${texture ? ` ${texture}` : ""}"${style ? ` style="${style}"` : ""}>
          <div class="match-player-head">${avatar(profile)}<div><h3>${esc(profile.name)}</h3>
          <p>${tr(type)} · ${esc(profile.level || "-")} · ${esc(profile.zone || "-")}</p></div></div>
          <button class="btn btn-secondary" type="button" data-match-action="back">${tr("Volver")}</button>
        </div>
        <div class="match-player-stats">
          <span><b>${profile.ranking ? `#${esc(profile.ranking)}` : "—"}</b>${tr("Ranking")}</span>
          <span><b>${esc(profile.points || 0)}</b>${tr("Puntos")}</span>
          <span><b>${esc(profile.matches || 0)}</b>${tr("Partidos")}</span>
          <span><b>${esc(profile.followers || 0)}</b>${tr("Seguidores")}</span>
          <span><b>${esc(profile.followingCount || 0)}</b>${tr("Siguiendo")}</span>
          <span><b>${esc(profile.country ? `${countryFlag(profile.country)} ${profile.country}` : "—")}</b>${tr("País")}</span>
        </div>
        ${profile.tagline ? `<p class="match-player-tagline">“${esc(profile.tagline)}”</p>` : ""}
        <p class="section-sub">${esc(profile.bio || "")}</p>
        ${courts.length ? `<p class="match-player-courts">${courts.map(court => esc(court)).join(" · ")}</p>` : ""}
        <div class="match-player-actions">
          <button class="btn btn-primary" type="button" data-match-action="challenge" data-id="${esc(profile.id)}">${tr("Desafiar")}</button>
          <button class="btn btn-secondary" type="button" data-match-action="${profile.following ? "unfollow" : "follow"}" data-id="${esc(profile.id)}">${tr(profile.following ? "Dejar de seguir" : "Seguir")}</button>
          ${user()?.role === "admin" ? `<button class="btn btn-secondary" type="button" data-match-action="editPlayer" data-id="${esc(profile.id)}">${tr("Editar datos")}</button><button class="btn btn-dark" type="button" data-match-action="editStyle">${tr("Editar estilo")}</button>` : ""}
        </div>
        ${profileHistoryMarkup(results, profile, reference)}`;
    } catch (error) {
      notify(error.message);
    }
  }

  async function handleForm(event) {
    const form = event.target.closest("[data-match-form]");
    if (!form) return;
    event.preventDefault();
    const kind = form.dataset.matchForm;
    const values = Object.fromEntries(new FormData(form).entries());
    if (kind === "message") {
      try {
        const message = await request(`/api/matches/${encodeURIComponent(state.chatId)}/messages`, {
          method: "POST",
          body: JSON.stringify({ text: values.text })
        });
        state.messages.push(message);
        form.reset();
        renderMessages();
      } catch (error) {
        notify(error.message);
      }
      return;
    }
    await patch(kind, values);
  }

  function syncAuth(force = false) {
    const current = user();
    const key = current?.id || "";
    if (!force && key === state.lastAuth) return;
    state.lastAuth = key;
    gate.hidden = Boolean(current);
    body.hidden = !current;
    count.hidden = !current;
    stopTimers();
    if (current) {
      refresh();
      startTimers();
    } else {
      state.matches = [];
      state.players = [];
      state.follows = [];
      closeChat();
      closeDetail();
    }
  }

  function init() {
    document.querySelectorAll("[data-match-tab]").forEach(button => {
      button.addEventListener("click", () => setTab(button.dataset.matchTab));
    });
    // "Encuentra tu partner" entra directamente en la vista de jugadores.
    const activeHubTab = document.querySelector?.("[data-hub-tab].is-active")?.dataset?.hubTab;
    if (activeHubTab === "partner") state.tab = "players";
    ["matchLevelFilter", "matchZoneFilter", "matchDateFilter", "matchOrderFilter"].forEach(id => {
      document.getElementById(id)?.addEventListener("input", renderList);
    });
    const playerSearch = document.getElementById("matchPlayerSearch");
    playerSearch?.addEventListener("input", event => {
      state.playerSearch = event?.target?.value ?? playerSearch.value ?? "";
      renderList();
    });
    listView.addEventListener("click", handleAction);
    detailView.addEventListener("click", handleAction);
    detailView.addEventListener("submit", handleForm);
    detailView.addEventListener("dragstart", event => {
      const row = event.target?.closest?.("[data-match-player]");
      if (!row || !canArrangeMatch(state.matches.find(item => item.id === state.detailId))) return;
      state.dragPlayerId = row.dataset.matchPlayer;
      state.pickedPlayerId = state.dragPlayerId;
      event.dataTransfer?.setData?.("text/plain", state.dragPlayerId);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    detailView.addEventListener("dragover", event => {
      if (event.target?.closest?.("[data-match-drop]")) event.preventDefault();
    });
    detailView.addEventListener("drop", event => {
      const target = event.target?.closest?.("[data-match-drop]");
      if (!target) return;
      event.preventDefault();
      const match = state.matches.find(item => item.id === state.detailId);
      const playerId = state.dragPlayerId || event.dataTransfer?.getData?.("text/plain");
      if (!canArrangeMatch(match) || !playerId) return;
      const payload = { playerId, slot: target.dataset.dropSlot || target.dataset.slot };
      if (target.dataset.dropIndex !== undefined) payload.index = Number(target.dataset.dropIndex);
      state.pickedPlayerId = null;
      state.dragPlayerId = null;
      patch("movePlayer", payload);
    });
    detailView.addEventListener("dragend", () => { state.dragPlayerId = null; });
    chatForm?.addEventListener("submit", handleForm);
    document.addEventListener("click", event => {
      if (event.target?.closest?.("[data-match-chat-close]")) return closeChat();
      if (state.chatOpen && event.target === chatSheet) closeChat();
    });
    createForm?.addEventListener("submit", createMatch);
    document.getElementById("challengeResultForm")?.addEventListener("submit", submitChallengeResult);
    const styleForm = document.getElementById("playerStyleForm");
    styleForm?.addEventListener("submit", submitStyleForm);
    styleForm?.addEventListener("input", syncStylePreview);
    styleForm?.addEventListener("change", syncStylePreview);
    styleForm?.addEventListener("click", applyStylePalette);
    document.getElementById("matchCreateFormat")?.addEventListener("change", toggleCreateFormat);
    createSteps.forEach(button => button.addEventListener("click", () => setCreateStep(Number(button.dataset.createStep))));
    document.getElementById("matchCreateBack")?.addEventListener("click", () => setCreateStep(state.createStep - 1));
    document.getElementById("matchCreateNext")?.addEventListener("click", nextCreateStep);

    new MutationObserver(() => {
      syncAppState();
      setActive(!panel.hidden);
    }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      if (state.chatOpen) return closeChat();
      if (document.body.classList.contains("match-app-open") && !document.querySelector?.(".modal.open")) closeApp();
    });
    document.getElementById("authButtons")?.addEventListener("click", () => setTimeout(() => syncAuth(), 0));
    window.addEventListener("authchange", () => {
      if (state.active) syncAuth(true);
    });
    window.addEventListener("languagechange", () => {
      if (state.profileId) openProfile(state.profileId);
      else if (state.detailId) renderDetail();
      else renderList();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.active && user() && !state.chatOpen) refresh();
    });

    syncAppState();
    setActive(!panel.hidden);
    syncAuth(true);
  }

  window.MatchManager = {
    init,
    refresh,
    setTab,
    getTab: () => state.tab,
    setStyleTab,
    openMyProfile,
    openCreate,
    openFilters,
    resetFilters,
    setActive,
    openDetail,
    openResultForm,
    syncResultEditor,
    openStyleForm,
    closeApp
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
