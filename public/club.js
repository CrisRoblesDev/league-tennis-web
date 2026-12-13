/* Club — comunidad de la liga: feed, noticias fijadas, perfiles y chats. */
(() => {
  const state = {
    me: null,
    isAdmin: false,
    error: "",
    loading: true,
    tab: "feed",
    posts: [],
    chats: [],
    players: [],
    ranking: [],
    activeChat: null,
    messages: [],
    loadingMessages: false,
    chatQuery: "",
    composer: { text: "", image: null, uploading: false, linkUrl: "", linkLabel: "" },
    newsComposer: { text: "", image: null, pinned: true, uploading: false, linkUrl: "", linkLabel: "" },
    commentDrafts: {},
    openComments: new Set(),
    poll: null,
    listPoll: null
  };

  const LIMITS = { post: 1200, comment: 400, message: 1000 };

  /* ---------- Utilidades ---------- */

  const root = () => document.getElementById("clubApp");

  const LINK_MAX = 500;
  const LINK_LABEL_MAX = 40;

  // Acepta https://… o rutas internas (/#torneo, /tienda).
  function normalizeLink(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\/[^\s]+$/i.test(raw)) return raw.slice(0, LINK_MAX);
    if (/^\/[^\s/][^\s]*$/.test(raw)) return raw.slice(0, LINK_MAX);
    if (/^(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/i.test(raw)) return `https://${raw}`.slice(0, LINK_MAX);
    return "";
  }

  function isExternalLink(url) {
    return /^https?:\/\//i.test(String(url || ""));
  }

  function linkLabelFor(url) {
    if (!url) return "";
    if (!isExternalLink(url)) return "Ver en la web";
    try {
      return new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      return "Abrir enlace";
    }
  }
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));

  const ICON_PATHS = {
    feed: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    news: '<path d="M5 4.5h10.5L19 8v11.5H5z"/><path d="M9 9h6M9 12.5h6M9 16h3.5"/>',
    chat: '<path d="M20.5 11.4a7.9 7.9 0 0 1-11.6 7L4 20l1.5-4.4a7.9 7.9 0 1 1 15-4.2Z"/><path d="M8.6 11.5h.01M12 11.5h.01M15.4 11.5h.01"/>',
    user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.8 20.2a7.4 7.4 0 0 1 14.4 0"/>',
    heart: '<path d="M12 20.2s-7.4-4.7-7.4-9.8A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.4 3.1c0 5.1-7.4 9.8-7.4 9.8Z"/>',
    comment: '<path d="M20.6 11.6a7.9 7.9 0 0 1-11.6 7L4.4 20l1.4-4.4a7.9 7.9 0 1 1 14.8-4Z"/>',
    send: '<path d="M21 3 10.4 13.6"/><path d="M21 3l-6.9 18-3.7-7.4L3 9.9 21 3Z"/>',
    share: '<path d="M14.5 8.5V5L21 11l-6.5 6v-3.6c-4.6 0-7.2 1.6-8.9 4.6 0-6 2.8-9.5 8.9-9.5Z"/>',
    pin: '<path d="M9 3.5h6l-.8 6 3.2 3.3H6.6l3.2-3.3-.8-6Z"/><path d="M12 12.8V20.5"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.6h5V7M6.8 7l1 12.4h8.4l1-12.4"/><path d="M10.6 10.8v5.4M13.4 10.8v5.4"/>',
    plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
    camera: '<path d="M4.4 8.6h3.1L9 6.4h6l1.5 2.2h3.1v9.5H4.4z"/><circle cx="12" cy="13.2" r="3.1"/>',
    x: '<path d="M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    search: '<circle cx="11" cy="11" r="6.3"/><path d="M15.7 15.7 20.5 20.5"/>',
    check: '<path d="M5 12.4l4.4 4.4L19 7.2"/>',
    sparkle: '<path d="M12 3.5l1.9 5.3 5.3 1.9-5.3 1.9L12 18l-1.9-5.4-5.3-1.9 5.3-1.9L12 3.5Z"/>',
    users: '<circle cx="9" cy="8.4" r="3.4"/><path d="M2.8 19.6a6.4 6.4 0 0 1 12.4 0"/><path d="M16 5.4a3.4 3.4 0 0 1 0 6.5M17.6 14.2a6.4 6.4 0 0 1 3.6 5.4"/>',
    arrow: '<path d="M4.8 12h14.4M13.4 6l6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3.1 1.9"/>',
    image: '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="2.6"/><circle cx="8.7" cy="9.6" r="1.6"/><path d="M4.4 16.4 9.8 11l4 4 2.4-2.3 3.4 3.3"/>',
    info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5.2M12 8.1h.01"/>',
    expand: '<path d="M9.2 4.2H4.2v5M14.8 4.2h5v5M14.8 19.8h5v-5M9.2 19.8h-5v-5"/>',
    link: '<path d="M10.4 13.6a4.1 4.1 0 0 0 5.8 0l2.6-2.6a4.1 4.1 0 1 0-5.8-5.8L11.6 6.6"/><path d="M13.6 10.4a4.1 4.1 0 0 0-5.8 0l-2.6 2.6a4.1 4.1 0 1 0 5.8 5.8l1.4-1.4"/>',
    edit: '<path d="M4.6 19.4h4L19 9a2.1 2.1 0 0 0-3-3L5.6 16.4l-1 3Z"/><path d="M14.6 6.6l2.8 2.8"/>'
  };

  function icon(name, extra = "") {
    const paths = ICON_PATHS[name] || "";
    // width/height por defecto: si algún CSS faltara, el icono nunca se sale de escala.
    return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${extra}">${paths}</svg>`;
  }

  function toast(message) {
    const note = document.getElementById("clubToast");
    if (!note) {
      window.showToast?.(message);
      return;
    }
    note.textContent = message;
    note.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { note.hidden = true; }, 4200);
  }

  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `Error del servidor (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const initials = name => String(name || "Jugador")
    .split(/\s+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase();

  const toneFor = name => {
    let hash = 0;
    for (const character of String(name || "")) hash = (hash * 31 + character.charCodeAt(0)) % 6;
    return `tone-${hash}`;
  };

  function timeAgo(value) {
    const time = new Date(value || "").getTime();
    if (!Number.isFinite(time)) return "";
    const diff = Math.max(0, Date.now() - time);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "ahora";
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} d`;
    return new Date(time).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
  }

  function shortTime(value) {
    const date = new Date(value || "");
    if (!Number.isFinite(date.getTime())) return "";
    const days = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (days === 0) return date.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    if (days < 7) return date.toLocaleDateString("es-CL", { weekday: "short" });
    return date.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit" });
  }

  const clock = value => {
    const date = new Date(value || "");
    return Number.isFinite(date.getTime())
      ? date.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })
      : "";
  };

  function avatar(user, size = "") {
    const name = typeof user === "string" ? user : user?.name;
    const photo = typeof user === "object" ? user?.photo : "";
    const id = typeof user === "object" ? user?.id || user?.userId || "" : "";
    const sizeClass = size ? `is-${size}` : "";
    return `<span class="club-avatar ${sizeClass} ${toneFor(name)}" ${id
      ? `data-club-profile="${esc(id)}" role="button" tabindex="0" aria-label="Ver perfil de ${esc(name || "jugador")}"`
      : "aria-hidden=\"true\""}>${photo ? `<img src="${esc(photo)}" alt="">` : esc(initials(name))}</span>`;
  }

  function chip(label, kind, iconName) {
    return `<span class="club-chip ${kind ? `is-${kind}` : ""}">${iconName ? icon(iconName) : ""}${esc(label)}</span>`;
  }

  function emptyState(title, text, iconName = "sparkle") {
    return `<div class="club-empty">${icon(iconName)}<b>${esc(title)}</b><span>${esc(text)}</span></div>`;
  }

  /* ---------- Imágenes ---------- */

  function compressImage(file, limitBytes = 900 * 1024) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Elige una imagen PNG, JPG o WebP."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("No se pudo procesar la imagen."));
        image.onload = () => {
          const maxSide = 1600;
          const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          let quality = 0.85;
          let dataUrl = canvas.toDataURL("image/jpeg", quality);
          while (dataUrl.length * 0.75 > limitBytes && quality > 0.4) {
            quality -= 0.1;
            dataUrl = canvas.toDataURL("image/jpeg", quality);
          }
          if (dataUrl.length * 0.75 > limitBytes) {
            reject(new Error("La imagen pesa demasiado. Intenta con otra foto."));
            return;
          }
          resolve(dataUrl);
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadImage(file) {
    const image = await compressImage(file);
    const data = await request("/api/club/uploads", { method: "POST", body: JSON.stringify({ image }) });
    return data.url;
  }

  /* ---------- Datos ---------- */

  async function load() {
    state.loading = true;
    state.error = "";
    render();
    await loadRanking({ silent: true });
    try {
      const data = await request("/api/club");
      state.posts = Array.isArray(data.posts) ? data.posts : [];
      state.me = data.me || null;
      state.isAdmin = Boolean(data.isAdmin);
      await loadChats({ silent: true });
    } catch (error) {
      state.error = error.message;
      if (error.status === 401) state.me = null;
    } finally {
      state.loading = false;
      render();
    }
  }

  async function loadChats({ silent = false } = {}) {
    if (!state.me) return;
    try {
      const data = await request("/api/club/chats");
      state.chats = Array.isArray(data.chats) ? data.chats : [];
      state.players = Array.isArray(data.players) ? data.players : [];
      if (state.activeChat) {
        const current = state.chats.find(chat => chat.id === state.activeChat.id);
        if (current) state.activeChat = current;
      }
    } catch (error) {
      if (!silent) toast(error.message);
    }
  }

  async function loadRanking({ silent = false } = {}) {
    try {
      const players = await request("/api/players");
      state.ranking = Array.isArray(players) ? players : [];
    } catch {
      if (!silent) state.ranking = state.ranking || [];
    }
  }

  const normalizeName = value => String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

  // El ranking general se resuelve por userId y, si falta, por nombre.
  function findRanked(userId, name) {
    if (userId) {
      const byUser = state.ranking.find(player => player && player.userId === userId);
      if (byUser) return byUser;
    }
    const key = normalizeName(name);
    if (!key) return null;
    return state.ranking.find(player => normalizeName(player.name) === key) || null;
  }

  const playerByUserId = (userId, name) => findRanked(userId, name);
  const myPlayer = () => (state.me ? findRanked(state.me.id, state.me.name) : null);
  const rankOf = player => {
    if (!player) return null;
    const index = state.ranking.findIndex(item => item.id === player.id);
    return index >= 0 ? index + 1 : null;
  };

  /* ---------- Componentes ---------- */

  function tabsMarkup() {
    const tabs = [
      ["feed", "Club", "feed"],
      ["news", "Noticias", "news"],
      ["chats", "Chats", "chat"],
      ["me", "Mi perfil", "user"]
    ];
    const unread = state.chats.reduce((total, chat) => total + (Number(chat.unread) || 0), 0);
    return `<div class="club-bar"><nav class="club-tabs" role="tablist" aria-label="Secciones del Club">${tabs.map(([key, label, iconName]) =>
      `<button type="button" role="tab" aria-selected="${state.tab === key}" class="${state.tab === key ? "is-active" : ""}" data-club-tab="${key}">${icon(iconName)}<span>${label}</span>${key === "chats" && unread ? `<i class="club-tab-badge">${unread > 9 ? "9+" : unread}</i>` : ""}</button>`
    ).join("")}</nav></div>`;
  }

  function gateMarkup() {
    return `<div class="club-gate">
      <span class="club-gate-icon">${icon("users")}</span>
      <h3>${esc(state.error || "El Club es para miembros de la liga")}</h3>
      <p>Inicia sesión con tu cuenta de miembro para compartir fotos, seguir las noticias y chatear con otros jugadores.</p>
      <div class="club-gate-actions">
        <button type="button" class="c-btn" data-club-login>Iniciar sesión</button>
        <a class="c-btn is-light" href="#membresia">Ver membresía</a>
      </div>
    </div>`;
  }

  function heroMarkup() {
    const players = state.ranking.length;
    const posts = state.posts.length;
    const stack = state.ranking.slice(0, 4)
      .map(player => avatar({ name: player.name, photo: player.photo }, "sm"))
      .join("");
    return `<header class="club-hero">
      <div class="club-hero-copy">
        <span class="club-eyebrow"><span class="club-eyebrow-dot" aria-hidden="true"></span>Comunidad de la liga</span>
        <h1 class="club-hero-title">Club</h1>
        <p class="club-hero-sub">Comparte fotos, sigue las noticias fijadas y chatea con otros jugadores.</p>
        <div class="club-hero-meta">
          ${stack ? `<span class="club-avatar-stack" aria-hidden="true">${stack}</span>` : ""}
          <span class="club-hero-stat"><b>${players || "—"}</b> jugadores en la liga</span>
          ${state.me ? `<span class="club-hero-sep" aria-hidden="true"></span><span class="club-hero-stat"><b>${posts}</b> publicaciones</span>` : ""}
        </div>
      </div>
      <div class="club-hero-actions">
        ${state.me
          ? `<button type="button" class="c-btn" data-club-compose>${icon("plus")}Publicar</button>`
          : `<button type="button" class="c-btn" data-club-login>Iniciar sesión</button>`}
        <a class="c-btn is-ghost" href="/#ranking">${icon("sparkle")}Ranking</a>
      </div>
    </header>`;
  }

  function skeletonMarkup() {
    return `<div class="club-layout">
      <div class="club-main">
        <div class="club-composer club-skeleton-card">
          <div class="club-skeleton-avatar"></div>
          <div class="club-skeleton-lines"><span class="club-skeleton-line w60"></span><span class="club-skeleton-line w40"></span></div>
        </div>
        <div class="club-post club-skeleton-card">
          <div class="club-skeleton-head">
            <div class="club-skeleton-avatar"></div>
            <div class="club-skeleton-lines"><span class="club-skeleton-line w30"></span><span class="club-skeleton-line w20"></span></div>
          </div>
          <div class="club-skeleton-media"></div>
          <div class="club-skeleton-lines pad"><span class="club-skeleton-line w80"></span><span class="club-skeleton-line w50"></span></div>
        </div>
      </div>
    </div>`;
  }

  function rankingPanel() {
    const top = state.ranking.slice(0, 5);
    return `<section class="club-panel">
      <div class="club-panel-head">
        <h3>${icon("sparkle")}Ranking general</h3>
        <a class="club-panel-link" href="/#ranking">Ver todo</a>
      </div>
      ${top.length ? `<ol class="club-rank">${top.map((player, index) => {
        const position = index + 1;
        const isMe = Boolean(state.me && player.userId === state.me.id);
        const zone = player.zone ? String(player.zone).split("/")[0].trim() : "";
        return `<li class="club-rank-item ${isMe ? "is-me" : ""}">
          <span class="club-rank-pos ${position <= 3 ? `is-podium podium-${position}` : ""}">${position}</span>
          ${avatar({ id: player.userId || "", name: player.name, photo: player.photo }, "sm")}
          <span class="club-rank-main"><b>${esc(player.name)}</b><small>${esc(player.level || "Sin nivel")}${zone ? ` · ${esc(zone)}` : ""}</small></span>
          <span class="club-rank-points">${Number(player.points || 0)}<small>pts</small></span>
        </li>`;
      }).join("")}</ol>` : emptyState("Ranking en juego", "Aún no hay puntos registrados esta temporada.", "sparkle")}
    </section>`;
  }

  function composerMarkup({ news = false } = {}) {
    const draft = news ? state.newsComposer : state.composer;
    const formId = news ? "clubNewsForm" : "clubPostForm";
    const kind = news ? "news" : "post";
    const count = draft.text.length;
    return `<form class="club-composer" id="${formId}" data-club-composer="${kind}">
      <div class="club-composer-body">
        ${avatar(state.me, "md")}
        <div class="club-composer-fields">
          <label class="sr-only" for="${formId}-text">${news ? "Escribe una noticia" : "Comparte algo con la liga"}</label>
          <textarea id="${formId}-text" name="text" maxlength="${LIMITS.post}" rows="2"
            placeholder="${news ? "Escribe una noticia para la comunidad…" : `Comparte algo, ${esc((state.me?.name || "").split(" ")[0])}…`}">${esc(draft.text)}</textarea>
          ${draft.image ? `<div class="club-preview"><img src="${esc(draft.image)}" alt="Imagen adjunta"><button type="button" data-club-clear-image="${kind}" aria-label="Quitar imagen">${icon("x")}</button></div>` : ""}
          ${state.isAdmin ? `<div class="club-composer-link">
            <label class="club-link-field" for="${formId}-link">
              ${icon("link")}
              <input type="text" id="${formId}-link" name="linkUrl" maxlength="${LINK_MAX}" inputmode="url" autocomplete="off"
                placeholder="Enlace (https://… o /#torneo)" value="${esc(draft.linkUrl || "")}">
            </label>
            <input type="text" id="${formId}-link-label" name="linkLabel" maxlength="${LINK_LABEL_MAX}" autocomplete="off"
              placeholder="Texto del botón (opcional)" value="${esc(draft.linkLabel || "")}">
          </div>` : ""}
          <div class="club-composer-tools">
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden id="${formId}-file" data-club-file="${kind}">
            <button type="button" class="club-tool" data-club-pick-image="${kind}" ${draft.uploading ? "disabled" : ""}>
              ${icon("camera")}<span>${draft.uploading ? "Subiendo…" : "Foto"}</span>
            </button>
            ${news ? `<button type="button" class="club-tool ${draft.pinned ? "is-on" : ""}" data-club-toggle-pinned aria-pressed="${draft.pinned}">${icon("pin")}<span>Fijar arriba</span></button>` : ""}
            <span class="club-spacer"></span>
            <span class="club-counter" data-club-counter="${kind}">${count}/${LIMITS.post}</span>
            <button type="submit" class="c-btn is-accent is-sm" ${draft.uploading ? "disabled" : ""}>${news ? "Publicar noticia" : "Publicar"}</button>
          </div>
        </div>
      </div>
    </form>`;
  }

  function postCard(post) {
    const liked = Boolean(post.likedByMe);
    const comments = Array.isArray(post.comments) ? post.comments : [];
    const open = state.openComments.has(post.id);
    const draft = state.commentDrafts[post.id] || "";
    const badges = [
      post.pinned ? chip("Fijado", "pinned", "pin") : "",
      post.kind === "news" ? chip("Noticia", "news", "news") : "",
      post.edited ? chip("Editado", "edited", "edit") : ""
    ].join("");
    return `<article class="club-post" data-post="${esc(post.id)}">
      <header class="club-post-head">
        ${avatar({ id: post.authorUserId, name: post.authorName, photo: post.authorPhoto })}
        <div class="club-post-user">
          <button type="button" class="club-post-author" data-club-profile="${esc(post.authorUserId)}">${esc(post.authorName)}</button>
          <div class="club-post-meta">${badges}<span>${esc(timeAgo(post.created))}</span></div>
        </div>
        <div class="club-post-tools">
          ${post.canEdit ? `<button type="button" class="c-icon-btn" data-club-edit="${esc(post.id)}"
            aria-label="Editar publicación" title="Editar publicación">${icon("edit")}</button>` : ""}
          ${post.canPin ? `<button type="button" class="c-icon-btn" data-club-pin="${esc(post.id)}" data-pinned="${post.pinned ? "1" : "0"}"
            aria-label="${post.pinned ? "Quitar fijado" : "Fijar arriba"}" title="${post.pinned ? "Quitar fijado" : "Fijar arriba"}">${icon("pin")}</button>` : ""}
          ${post.canDelete ? `<button type="button" class="c-icon-btn is-danger" data-club-delete="${esc(post.id)}"
            aria-label="Eliminar publicación" title="Eliminar publicación">${icon("trash")}</button>` : ""}
        </div>
      </header>
      ${post.image ? `<figure class="club-media" data-post-media="${esc(post.id)}">
        <img class="club-post-media" src="${esc(post.image)}" alt="${post.linkUrl ? "Afiche" : "Foto"} compartida por ${esc(post.authorName)}" loading="lazy">
        <button type="button" class="club-media-expand" data-club-photo="${esc(post.image)}" aria-label="Ampliar foto">${icon("expand")}</button>
      </figure>` : ""}
      <div class="club-post-actions">
        <button type="button" class="club-act ${liked ? "is-liked" : ""}" data-club-like="${esc(post.id)}" aria-pressed="${liked}" aria-label="Me gusta">
          ${icon("heart")}<span>${post.likeCount || 0}</span>
        </button>
        <button type="button" class="club-act" data-club-comments="${esc(post.id)}" aria-expanded="${open}" aria-label="Comentarios">
          ${icon("comment")}<span>${comments.length || 0}</span>
        </button>
        <button type="button" class="club-act is-sending" data-club-share="${esc(post.id)}" aria-label="Compartir publicación">
          ${icon("send")}<span class="club-act-label">Compartir</span>
        </button>
      </div>
      ${post.text ? `<p class="club-post-text">${esc(post.text)}</p>` : ""}
      ${post.linkUrl ? `<a class="club-post-link" href="${esc(post.linkUrl)}"${isExternalLink(post.linkUrl) ? ' target="_blank" rel="noopener noreferrer"' : ""}>
        <span class="club-post-link-icon">${icon("link")}</span>
        <span class="club-post-link-text">${esc(post.linkLabel || linkLabelFor(post.linkUrl))}</span>
        ${icon("arrow", "club-post-link-arrow")}
      </a>` : ""}
      ${open ? `<div class="club-comments">
        ${comments.map(comment => `<div class="club-comment">
          ${avatar({ id: comment.userId, name: comment.name, photo: comment.photo }, "sm")}
          <div class="club-comment-body"><b>${esc(comment.name)}</b><p>${esc(comment.text)}</p></div>
        </div>`).join("")}
        <form class="club-comment-form" data-club-comment-form="${esc(post.id)}">
          ${avatar(state.me, "sm")}
          <input type="text" name="text" maxlength="${LIMITS.comment}" placeholder="Escribe un comentario…" value="${esc(draft)}" autocomplete="off" aria-label="Comentario">
          <button type="submit" class="c-btn is-sm" aria-label="Enviar comentario">${icon("send")}</button>
        </form>
      </div>` : ""}
    </article>`;
  }

  function sideMarkup() {
    const pinned = state.posts.filter(post => post.pinned).slice(0, 3);
    return `<aside class="club-side">
      <section class="club-panel">
        <div class="club-panel-head"><h3>${icon("pin")}Fijado en el club</h3><span class="club-panel-count">${pinned.length}</span></div>
        ${pinned.length ? pinned.map(post => `<button type="button" class="club-side-item" data-club-goto-post="${esc(post.id)}">
          ${avatar({ name: post.authorName, photo: post.authorPhoto }, "sm")}
          <span class="club-side-item-main">
            <b>${esc(post.kind === "news" ? "Noticia de la liga" : post.authorName)}</b>
            <small>${esc((post.text || "Foto compartida").slice(0, 54))}</small>
          </span>
          ${icon("arrow", "c-side-arrow")}
        </button>`).join("") : emptyState("Nada fijado", "La administración aún no fijó contenido.", "pin")}
      </section>
      ${rankingPanel()}
    </aside>`;
  }

  function feedMarkup() {
    const posts = state.posts;
    return `<div class="club-layout">
      <div class="club-main">
        ${composerMarkup()}
        ${posts.length
          ? posts.map(post => postCard(post)).join("")
          : `<div class="club-panel">${emptyState("El Club está en silencio", "Publica la primera foto o comparte un resultado con la liga.", "image")}</div>`}
      </div>
      ${sideMarkup()}
    </div>`;
  }

  function newsMarkup() {
    const news = state.posts.filter(post => post.kind === "news");
    return `<div class="club-layout">
      <div class="club-main">
        ${state.isAdmin ? composerMarkup({ news: true }) : `<div class="club-panel">${emptyState("Noticias oficiales", "Las noticias las publica la administración del club.", "news")}</div>`}
        ${news.length
          ? news.map(post => postCard(post)).join("")
          : `<div class="club-panel">${emptyState("Sin noticias por ahora", "Cuando la administración publique algo, aparecerá aquí.", "news")}</div>`}
      </div>
      ${sideMarkup()}
    </div>`;
  }

  function chatTitle(chat) {
    if (!chat) return "";
    if (chat.kind === "challenge") return chat.title || "Desafío";
    return chat.peer?.name || chat.title || "Chat";
  }

  function chatItemsMarkup() {
    const query = state.chatQuery.trim().toLowerCase();
    const chats = query
      ? state.chats.filter(chat => `${chatTitle(chat)} ${chat.lastMessage || ""}`.toLowerCase().includes(query))
      : state.chats;
    if (!chats.length) {
      return emptyState(query ? "Sin resultados" : "Sin conversaciones",
        query ? "Prueba con otro nombre." : "Empieza una nueva con el botón +.", "chat");
    }
    return chats.map(chat => {
      const title = chatTitle(chat);
      const last = chat.lastMessage || (chat.kind === "challenge" ? "Desafío aceptado" : "Nuevo chat");
      return `<button type="button" class="club-chat-item ${state.activeChat?.id === chat.id ? "is-active" : ""} ${chat.unread ? "is-unread" : ""}"
        data-club-open-chat="${esc(chat.id)}">
        <span class="club-chat-avatar">${avatar({ name: chat.peer?.name || title, photo: chat.peer?.photo || "" }, "md")}</span>
        <span class="club-chat-item-main">
          <span class="club-chat-item-top"><b>${esc(title)}</b><time>${esc(shortTime(chat.lastAt))}</time></span>
          <small>${chat.kind === "challenge" ? "Desafío · " : ""}${esc(last)}</small>
        </span>
        ${chat.unread ? `<span class="club-chat-unread">${chat.unread > 9 ? "9+" : chat.unread}</span>` : ""}
      </button>`;
    }).join("");
  }

  function chatsMarkup() {
    const isThread = Boolean(state.activeChat);
    return `<div class="club-chat-layout ${isThread ? "is-thread" : ""}">
      <section class="club-inbox">
        <div class="club-inbox-head">
          <h3>Mensajes</h3>
          <button type="button" class="c-icon-btn" data-club-new-chat aria-label="Nuevo chat" title="Nuevo chat">${icon("plus")}</button>
        </div>
        <div class="club-search">${icon("search")}
          <input id="clubChatSearch" type="search" autocomplete="off" placeholder="Buscar conversación" value="${esc(state.chatQuery)}" aria-label="Buscar conversación">
        </div>
        <div class="club-chat-items" id="clubChatItems">${chatItemsMarkup()}</div>
      </section>
      <section class="club-thread">
        ${isThread ? threadMarkup() : `<div class="club-thread-empty">${icon("chat")}<b>Tus mensajes</b><span>Elige una conversación o inicia una nueva para coordinar partidos y desafíos.</span>
          <button type="button" class="c-btn is-light is-sm" data-club-new-chat>Nuevo chat</button></div>`}
      </section>
    </div>`;
  }

  function threadMarkup() {
    const chat = state.activeChat;
    const title = chatTitle(chat);
    const isChallenge = chat.kind === "challenge";
    return `<div class="club-thread-head">
      <button type="button" class="c-icon-btn club-thread-back" data-club-back aria-label="Volver">${icon("back")}</button>
      ${avatar({ name: chat.peer?.name || title, photo: chat.peer?.photo || "" }, "sm")}
      <div class="club-thread-head-copy">
        <h3>${esc(title)}</h3>
        <small>${isChallenge ? chip("Desafío", "challenge", "sparkle") : "Mensaje directo"}</small>
      </div>
    </div>
    <div class="club-thread-log" id="clubThreadLog" aria-live="polite">${messagesMarkup()}</div>
    <form class="club-chat-composer" id="clubChatForm">
      <label class="sr-only" for="clubChatInput">Mensaje</label>
      <input id="clubChatInput" name="text" type="text" maxlength="${LIMITS.message}" autocomplete="off" placeholder="Escribe un mensaje…">
      <button type="submit" class="club-send" aria-label="Enviar mensaje">${icon("send")}</button>
    </form>`;
  }

  function dayLabel(date) {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86400000);
    const sameDay = (a, b) => a.toDateString() === b.toDateString();
    if (sameDay(date, today)) return "Hoy";
    if (sameDay(date, yesterday)) return "Ayer";
    return date.toLocaleDateString("es-CL", { day: "numeric", month: "long" });
  }

  function messagesMarkup() {
    if (state.loadingMessages) {
      return `<div class="club-thread-empty"><span class="club-spinner"></span><span>Cargando mensajes…</span></div>`;
    }
    if (!state.messages.length) {
      return `<div class="club-thread-empty">${icon("sparkle")}<b>${state.activeChat?.kind === "challenge" ? "Desafío aceptado" : "Sin mensajes"}</b>
        <span>${state.activeChat?.kind === "challenge"
          ? "Coordinen aquí la fecha, la cancha y el marcador."
          : "Escribe el primero para romper el hielo."}</span></div>`;
    }
    let lastDay = "";
    let lastAuthor = "";
    let lastTime = 0;
    return state.messages.map(message => {
      const own = state.me && message.userId === state.me.id;
      const date = new Date(message.created);
      const validDate = Number.isFinite(date.getTime());
      let output = "";
      if (validDate && date.toDateString() !== lastDay) {
        output += `<div class="club-day"><span>${esc(dayLabel(date))}</span></div>`;
        lastDay = date.toDateString();
        lastAuthor = "";
      }
      const grouped = lastAuthor === message.userId && validDate && date.getTime() - lastTime < 5 * 60000;
      output += `<div class="club-bubble-row ${own ? "is-own" : ""} ${grouped ? "is-grouped" : ""}">
        <div class="club-bubble">
          ${grouped ? "" : `<strong>${esc(own ? "Tú" : message.name || "Jugador")}</strong>`}
          ${esc(message.text)}
          <time datetime="${esc(message.created)}">${esc(clock(message.created))}</time>
        </div>
      </div>`;
      lastAuthor = message.userId;
      lastTime = validDate ? date.getTime() : lastTime;
      return output;
    }).join("");
  }

  function meMarkup() {
    const player = myPlayer();
    const mine = state.posts.filter(post => post.authorUserId === state.me?.id);
    const photos = mine.filter(post => post.image);
    const position = rankOf(player);
    return `<div class="club-layout is-single">
      <div class="club-main">
        <section class="club-profile">
          <div class="club-profile-cover" aria-hidden="true"></div>
          <div class="club-profile-body">
            <div class="club-profile-head">
              ${avatar(state.me, "xl")}
              <div class="club-profile-id">
                <h3>${esc(state.me.name)}</h3>
                <p>${player ? `${esc(player.level || "Sin nivel")} · ${esc(player.zone || "Miami")}` : "Completa tu perfil de jugador"}</p>
              </div>
            </div>
            <div class="club-stats">
              <div><b>${position ? `#${position}` : "—"}</b><small>Ranking</small></div>
              <div><b>${Number(player?.points ?? 0)}</b><small>Puntos</small></div>
              <div><b>${mine.length}</b><small>Publicaciones</small></div>
            </div>
            <div class="club-profile-actions">
              <button type="button" class="c-btn is-sm" data-club-edit-profile>Personalizar perfil</button>
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden id="clubPhotoFile">
              <button type="button" class="c-btn is-light is-sm" data-club-change-photo>${icon("camera")}Cambiar foto</button>
              <button type="button" class="c-btn is-ghost is-sm" data-club-tab="feed">Ir al feed</button>
              <a class="c-btn is-ghost is-sm" href="/#ranking">Ranking general</a>
            </div>
            <p class="club-hint" style="margin-top:12px">Tu nombre, foto, estilo de tarjeta y datos deportivos se editan desde “Personalizar perfil”.</p>
          </div>
        </section>
        <section class="club-panel">
          <div class="club-panel-head">
            <h3>Mis publicaciones</h3><span class="club-panel-count">${photos.length}</span>
          </div>
          ${photos.length
            ? `<div class="club-grid-photos">${photos.map(post => `<img src="${esc(post.image)}" alt="Publicación" loading="lazy" data-club-photo="${esc(post.image)}">`).join("")}</div>`
            : emptyState("Sin fotos todavía", "Cuando publiques una foto, aparecerá aquí.", "image")}
        </section>
      </div>
    </div>`;
  }

  function render() {
    const host = root();
    if (!host) return;
    const hero = heroMarkup();
    if (state.loading) {
      host.innerHTML = `${hero}${tabsMarkup()}${skeletonMarkup()}`;
      return;
    }
    if (!state.me) {
      host.innerHTML = `${hero}${tabsMarkup()}${gateMarkup()}`;
      return;
    }
    const body = state.tab === "news" ? newsMarkup()
      : state.tab === "chats" ? chatsMarkup()
      : state.tab === "me" ? meMarkup()
      : feedMarkup();
    host.innerHTML = `${hero}${tabsMarkup()}${body}`;
    if (state.tab === "chats") {
      const log = document.getElementById("clubThreadLog");
      if (log) log.scrollTop = log.scrollHeight;
    }
  }

  function refreshThreadLog() {
    const log = document.getElementById("clubThreadLog");
    if (!log) return;
    log.innerHTML = messagesMarkup();
    log.scrollTop = log.scrollHeight;
  }

  /* ---------- Acciones ---------- */

  function updatePost(updated) {
    state.posts = state.posts.map(post => post.id === updated.id ? updated : post);
  }

  async function createPost(form, kind) {
    const draft = kind === "news" ? state.newsComposer : state.composer;
    const text = String(new FormData(form).get("text") || "").trim();
    if (!text && !draft.image) {
      toast("Agrega un texto o una foto.");
      return;
    }
    const rawLink = String(draft.linkUrl || "").trim();
    const linkUrl = state.isAdmin ? normalizeLink(rawLink) : "";
    if (rawLink && !linkUrl) {
      toast("El enlace no es válido: usa https://… o /#torneo");
      return;
    }
    try {
      const data = await request("/api/club", {
        method: "POST",
        body: JSON.stringify({
          action: kind,
          text,
          image: draft.image,
          linkUrl: linkUrl || undefined,
          linkLabel: linkUrl ? String(draft.linkLabel || "").trim().slice(0, LINK_LABEL_MAX) : "",
          pinned: kind === "news" ? draft.pinned : false
        })
      });
      state.posts = [data.post, ...state.posts];
      if (kind === "news") state.newsComposer = { text: "", image: null, pinned: true, uploading: false, linkUrl: "", linkLabel: "" };
      else state.composer = { text: "", image: null, uploading: false, linkUrl: "", linkLabel: "" };
      render();
      toast(kind === "news" ? "Noticia publicada." : "Publicación compartida.");
    } catch (error) {
      toast(error.message);
    }
  }

  async function toggleLike(postId) {
    const button = document.querySelector(`[data-club-like="${CSS.escape(postId)}"]`);
    button?.classList.add("is-liked");
    try {
      const data = await request("/api/club", { method: "POST", body: JSON.stringify({ action: "like", postId }) });
      updatePost(data.post);
      render();
    } catch (error) {
      toast(error.message);
    }
  }

  async function sendComment(postId, form) {
    const text = String(new FormData(form).get("text") || "").trim();
    if (!text) return;
    try {
      const data = await request("/api/club", { method: "POST", body: JSON.stringify({ action: "comment", postId, text }) });
      updatePost(data.post);
      state.commentDrafts[postId] = "";
      render();
    } catch (error) {
      toast(error.message);
    }
  }

  async function deletePost(postId) {
    if (!window.confirm("¿Eliminar esta publicación del Club?")) return;
    try {
      await request("/api/club", { method: "POST", body: JSON.stringify({ action: "delete", postId }) });
      state.posts = state.posts.filter(post => post.id !== postId);
      render();
      toast("Publicación eliminada.");
    } catch (error) {
      toast(error.message);
    }
  }

  async function togglePin(postId, pinned) {
    try {
      const data = await request("/api/club", { method: "POST", body: JSON.stringify({ action: "pin", postId, pinned }) });
      state.posts = state.posts
        .map(post => post.id === postId ? data.post : post)
        .sort((left, right) => {
          if (Boolean(right.pinned) !== Boolean(left.pinned)) return right.pinned ? 1 : -1;
          return String(right.created || "").localeCompare(String(left.created || ""));
        });
      render();
      toast(data.post.pinned ? "Publicación fijada arriba." : "Publicación desfijada.");
    } catch (error) {
      toast(error.message);
    }
  }

  async function sharePost(postId) {
    const post = state.posts.find(item => item.id === postId);
    if (!post) return;
    const url = `${location.origin}${location.pathname}#club`;
    const text = post.text ? `${post.authorName}: ${post.text.slice(0, 120)}` : `Publicación de ${post.authorName} en el Club`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "League Tennis Club", text, url });
        return;
      } catch {
        /* cancelado: seguimos con copiar */
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast("Enlace copiado. ¡Compártelo!");
    } catch {
      toast("No se pudo compartir en este dispositivo.");
    }
  }

  async function pickImage(kind, file) {
    const draft = kind === "news" ? state.newsComposer : state.composer;
    draft.uploading = true;
    render();
    try {
      draft.image = await uploadImage(file);
    } catch (error) {
      toast(error.message);
    } finally {
      draft.uploading = false;
      render();
    }
  }

  async function openChat(chatId) {
    const chat = state.chats.find(item => item.id === chatId);
    if (!chat) {
      toast("No pudimos abrir el chat. Revisa tu acceso al Club.");
      return;
    }
    state.activeChat = chat;
    state.messages = [];
    state.loadingMessages = true;
    state.tab = "chats";
    render();
    await loadMessages(chatId);
    startPolling();
    request("/api/club/chats", { method: "POST", body: JSON.stringify({ action: "read", chatId }) })
      .then(() => { chat.unread = 0; })
      .catch(() => {});
  }

  async function loadMessages(chatId) {
    try {
      const data = await request(`/api/club/chats/${encodeURIComponent(chatId)}/messages`);
      if (state.activeChat?.id !== chatId) return;
      const changed = JSON.stringify(data.messages || []) !== JSON.stringify(state.messages);
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.loadingMessages = false;
      if (changed || document.getElementById("clubThreadLog")?.querySelector(".club-spinner")) refreshThreadLog();
    } catch (error) {
      state.loadingMessages = false;
      toast(error.message);
    }
  }

  async function sendMessage(form) {
    const input = form.querySelector('input[name="text"]');
    const text = String(input?.value || "").trim();
    if (!text || !state.activeChat) return;
    input.value = "";
    try {
      const data = await request(`/api/club/chats/${encodeURIComponent(state.activeChat.id)}/messages`, {
        method: "POST",
        body: JSON.stringify({ text })
      });
      state.messages = [...state.messages, data.message];
      refreshThreadLog();
      loadChats({ silent: true });
    } catch (error) {
      toast(error.message);
      input.value = text;
    }
  }

  function startPolling() {
    stopPolling();
    state.poll = setInterval(() => {
      if (document.hidden || !state.activeChat) return;
      loadMessages(state.activeChat.id);
      loadChats({ silent: true });
    }, 12000);
  }

  function stopPolling() {
    if (state.poll) clearInterval(state.poll);
    state.poll = null;
  }

  function openNewChatModal() {
    const modal = document.getElementById("clubModal");
    if (!modal) return;
    modal.hidden = false;
    lockScroll(true);
    modal.innerHTML = `<div class="club-modal-box" role="dialog" aria-modal="true" aria-label="Nuevo chat">
      <button type="button" class="club-modal-close" data-club-close-modal aria-label="Cerrar">${icon("x")}</button>
      <div class="club-modal-profile">
        <h3 style="margin:18px 0 4px;font-size:22px;letter-spacing:-.02em">Nuevo chat</h3>
        <p class="club-hint" style="margin:0 0 14px">Elige a un jugador para comenzar una conversación.</p>
        <div class="club-modal-list">
          ${state.players.length ? state.players.map(player => `<button type="button" class="club-side-item" data-club-start-chat="${esc(player.id)}">
            ${avatar({ name: player.name, photo: player.photo }, "md")}
            <span class="club-side-item-main"><b>${esc(player.name)}</b><small>Mensaje directo</small></span>
            ${icon("arrow", "c-side-arrow")}
          </button>`).join("") : emptyState("Sin jugadores", "No hay otros miembros disponibles.", "users")}
        </div>
      </div>
    </div>`;
  }

  async function startChat(userId) {
    try {
      const data = await request("/api/club/chats", { method: "POST", body: JSON.stringify({ action: "open", userId }) });
      closeModals();
      await loadChats({ silent: true });
      await openChat(data.chat.id);
    } catch (error) {
      toast(error.message);
    }
  }

  function lockScroll(locked) {
    document.documentElement.classList.toggle("club-modal-open", locked);
  }

  function closeModals() {
    const modal = document.getElementById("clubModal");
    if (modal) {
      modal.hidden = true;
      modal.innerHTML = "";
    }
    const lightbox = document.getElementById("clubLightbox");
    if (lightbox) {
      lightbox.hidden = true;
      lightbox.innerHTML = "";
    }
    lockScroll(false);
  }

  function openLightbox(url) {
    const lightbox = document.getElementById("clubLightbox");
    if (!lightbox) return;
    lightbox.innerHTML = `<button type="button" class="club-lightbox-close" data-club-close-modal aria-label="Cerrar">${icon("x")}</button>
      <img src="${esc(url)}" alt="Imagen ampliada">`;
    lightbox.hidden = false;
    lockScroll(true);
  }

  function openProfile(userId) {
    const modal = document.getElementById("clubModal");
    if (!modal || !userId) return;
    const posts = state.posts.filter(post => post.authorUserId === userId);
    const photos = posts.filter(post => post.image);
    const member = state.players.find(item => item.id === userId) || (state.me?.id === userId ? state.me : null);
    const name = member?.name || posts[0]?.authorName || "Jugador";
    // Ranking general por userId (y respaldo por nombre para perfiles antiguos).
    const player = findRanked(userId, name);
    const photo = player?.photo || member?.photo || posts[0]?.authorPhoto || "";
    const isMe = state.me?.id === userId;
    const position = rankOf(player);
    modal.hidden = false;
    lockScroll(true);
    modal.innerHTML = `<div class="club-modal-box" role="dialog" aria-modal="true" aria-label="Perfil de ${esc(name)}">
      <div class="club-modal-profile">
        <button type="button" class="club-modal-close" data-club-close-modal aria-label="Cerrar">${icon("x")}</button>
        <div class="club-profile-cover" aria-hidden="true"></div>
        <div class="club-profile-head">
          ${avatar({ name, photo }, "xl")}
          <div class="club-profile-id">
            <h3>${esc(name)}</h3>
            <p>${esc(player ? `${player.level || "Sin nivel"} · ${player.zone || "Miami"}` : "Miembro de la liga")}</p>
          </div>
        </div>
        <div class="club-stats">
          <div><b>${position ? `#${position}` : "—"}</b><small>Ranking</small></div>
          <div><b>${Number(player?.points ?? 0)}</b><small>Puntos</small></div>
          <div><b>${photos.length}</b><small>Fotos</small></div>
        </div>
        <div class="club-profile-actions">
          ${isMe
            ? `<button type="button" class="c-btn is-sm" data-club-edit-profile>Personalizar perfil</button>`
            : `<button type="button" class="c-btn is-sm" data-club-start-chat="${esc(userId)}">${icon("send")}Enviar mensaje</button>`}
          <button type="button" class="c-btn is-light is-sm" data-club-close-modal>Cerrar</button>
        </div>
        <h3 class="club-panel-title">Publicaciones</h3>
        ${posts.length
          ? `<div class="club-profile-posts">${posts.map(post => `<article class="club-profile-post">
            ${post.image
              ? `<img class="club-profile-post-thumb" src="${esc(post.image)}" alt="" loading="lazy" data-club-photo="${esc(post.image)}">`
              : `<span class="club-profile-post-icon">${icon(post.kind === "news" ? "news" : "comment")}</span>`}
            <div class="club-profile-post-main">
              <p>${esc(post.text || "Foto compartida")}</p>
              <small>${esc(post.kind === "news" ? "Noticia" : "Publicación")} · ${esc(timeAgo(post.created))}${post.pinned ? " · Fijada" : ""}</small>
            </div>
            ${post.canEdit ? `<button type="button" class="c-icon-btn" data-club-edit="${esc(post.id)}"
              aria-label="Editar publicación" title="Editar publicación">${icon("edit")}</button>` : ""}
          </article>`).join("")}</div>`
          : emptyState("Sin publicaciones", "Todavía no ha publicado nada.", "chat")}
        ${photos.length ? `<h3 class="club-panel-title">Fotos</h3>
        <div class="club-grid-photos">${photos.map(post => `<img src="${esc(post.image)}" alt="Publicación de ${esc(name)}" loading="lazy" data-club-photo="${esc(post.image)}">`).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  async function changeMyPhoto(file) {
    try {
      const image = await compressImage(file, 380 * 1024);
      const data = await request("/api/profile/photo", { method: "POST", body: JSON.stringify({ image }) });
      if (state.me) state.me.photo = data.photo || state.me.photo;
      await load();
      toast("Foto de perfil actualizada.");
    } catch (error) {
      toast(error.message);
    }
  }

  function openPostEditor(postId) {
    const post = state.posts.find(item => item.id === postId);
    if (!post) return;
    if (!post.canEdit) {
      toast("No puedes editar esta publicación.");
      return;
    }
    const modal = document.getElementById("clubModal");
    if (!modal) return;
    modal.hidden = false;
    lockScroll(true);
    modal.innerHTML = `<div class="club-modal-box club-editor-box" role="dialog" aria-modal="true" aria-label="Editar publicación">
      <button type="button" class="club-modal-close" data-club-close-modal aria-label="Cerrar">${icon("x")}</button>
      <h3 class="club-editor-title">Editar publicación</h3>
      <p class="club-editor-hint">Cambia el texto, la foto o el enlace. Los cambios se ven al instante en el feed.</p>
      <form class="club-edit-form" id="clubEditForm" data-club-edit-form="${esc(post.id)}">
        <label class="sr-only" for="clubEditText">Texto de la publicación</label>
        <textarea id="clubEditText" name="text" maxlength="${LIMITS.post}" rows="4" placeholder="Escribe el texto…">${esc(post.text)}</textarea>
        <input type="hidden" name="image" value="${esc(post.image || "")}">
        <div class="club-edit-media">
          <div class="club-edit-media-preview" ${post.image ? "" : "hidden"}>
            <img src="${esc(post.image || "")}" alt="Foto de la publicación">
          </div>
          <div class="club-edit-media-actions">
            <button type="button" class="club-tool" data-club-edit-pick>${icon("camera")}<span>${post.image ? "Cambiar foto" : "Agregar foto"}</span></button>
            <button type="button" class="club-tool" data-club-edit-remove ${post.image ? "" : "hidden"}>${icon("trash")}<span>Quitar foto</span></button>
            <input type="file" id="clubEditFile" accept="image/png,image/jpeg,image/webp" hidden>
            <span class="club-edit-uploading" hidden>Subiendo…</span>
          </div>
        </div>
        ${state.isAdmin ? `<div class="club-composer-link">
          <label class="club-link-field" for="clubEditLink">
            ${icon("link")}
            <input type="text" id="clubEditLink" name="linkUrl" maxlength="${LINK_MAX}" inputmode="url" autocomplete="off"
              placeholder="Enlace (https://… o /#torneo)" value="${esc(post.linkUrl || "")}">
          </label>
          <input type="text" id="clubEditLinkLabel" name="linkLabel" maxlength="${LINK_LABEL_MAX}" autocomplete="off"
            placeholder="Texto del botón (opcional)" value="${esc(post.linkLabel || "")}">
        </div>` : ""}
        <div class="club-edit-actions">
          <button type="button" class="c-btn is-light is-sm" data-club-close-modal>Cancelar</button>
          <button type="submit" class="c-btn is-accent is-sm">${icon("check")}Guardar cambios</button>
        </div>
      </form>
    </div>`;
  }

  async function replaceEditImage(file) {
    const input = document.querySelector('#clubEditForm input[name="image"]');
    const preview = document.querySelector(".club-edit-media-preview");
    const image = preview?.querySelector("img");
    const note = document.querySelector(".club-edit-uploading");
    const remove = document.querySelector("[data-club-edit-remove]");
    if (note) note.hidden = false;
    try {
      const url = await uploadImage(file);
      if (input) input.value = url;
      if (image) image.src = url;
      if (preview) preview.hidden = false;
      if (remove) remove.hidden = false;
      toast("Foto lista. Guarda los cambios.");
    } catch (error) {
      toast(error.message);
    } finally {
      if (note) note.hidden = true;
    }
  }

  function removeEditImage() {
    const input = document.querySelector('#clubEditForm input[name="image"]');
    const preview = document.querySelector(".club-edit-media-preview");
    const remove = document.querySelector("[data-club-edit-remove]");
    if (input) input.value = "";
    if (preview) preview.hidden = true;
    if (remove) remove.hidden = true;
  }

  async function savePostEdit(form) {
    const postId = form.dataset.clubEditForm;
    const data = new FormData(form);
    const text = String(data.get("text") || "").trim();
    const image = String(data.get("image") || "").trim();
    if (!text && !image) {
      toast("Agrega un texto o una foto.");
      return;
    }
    const payload = { action: "edit", postId, text, image: image || null };
    if (state.isAdmin) {
      payload.linkUrl = String(data.get("linkUrl") || "").trim();
      payload.linkLabel = String(data.get("linkLabel") || "").trim();
    }
    try {
      const response = await request("/api/club", { method: "POST", body: JSON.stringify(payload) });
      updatePost(response.post);
      closeModals();
      render();
      toast("Publicación actualizada.");
    } catch (error) {
      toast(error.message);
    }
  }

  /* ---------- Eventos ---------- */

  const CLICK_SELECTOR = "[data-club-tab],[data-club-like],[data-club-comments],[data-club-share],[data-club-delete],[data-club-pin],[data-club-profile],[data-club-open-chat],[data-club-back],[data-club-new-chat],[data-club-start-chat],[data-club-close-modal],[data-club-login],[data-club-edit-profile],[data-club-change-photo],[data-club-pick-image],[data-club-clear-image],[data-club-toggle-pinned],[data-club-photo],[data-club-goto-post],[data-club-compose]";

  function bind() {
    const host = root();
    if (!host || host.dataset.clubBound === "1") return;
    host.dataset.clubBound = "1";

    // Delegado en document: las ventanas (perfil, nuevo chat) viven fuera de #clubApp.
    document.addEventListener("click", event => {
      const target = event.target.closest(CLICK_SELECTOR);
      if (!target) return;

      if (target.dataset.clubTab) {
        state.tab = target.dataset.clubTab;
        if (state.tab !== "chats") {
          state.activeChat = null;
          stopPolling();
        }
        render();
        return;
      }
      if (target.dataset.clubCompose !== undefined) {
        state.tab = "feed";
        render();
        const textarea = document.getElementById("clubPostForm-text");
        textarea?.scrollIntoView({ block: "center", behavior: "smooth" });
        textarea?.focus({ preventScroll: true });
        return;
      }
      if (target.dataset.clubLogin !== undefined) {
        window.openModal?.("loginModal");
        return;
      }
      if (target.dataset.clubEditProfile !== undefined) {
        closeModals();
        window.openProfileEditModal?.();
        return;
      }
      if (target.dataset.clubChangePhoto !== undefined) {
        document.getElementById("clubPhotoFile")?.click();
        return;
      }
      if (target.dataset.clubLike) return toggleLike(target.dataset.clubLike);
      if (target.dataset.clubComments) {
        const id = target.dataset.clubComments;
        if (state.openComments.has(id)) state.openComments.delete(id);
        else state.openComments.add(id);
        render();
        return;
      }
      if (target.dataset.clubShare) return sharePost(target.dataset.clubShare);
      if (target.dataset.clubDelete) return deletePost(target.dataset.clubDelete);
      if (target.dataset.clubPin) return togglePin(target.dataset.clubPin, target.dataset.pinned !== "1");
      if (target.dataset.clubProfile) return openProfile(target.dataset.clubProfile);
      if (target.dataset.clubOpenChat) return openChat(target.dataset.clubOpenChat);
      if (target.dataset.clubBack !== undefined) {
        state.activeChat = null;
        stopPolling();
        render();
        return;
      }
      if (target.dataset.clubNewChat !== undefined) return openNewChatModal();
      if (target.dataset.clubStartChat) return startChat(target.dataset.clubStartChat);
      if (target.dataset.clubCloseModal !== undefined) return closeModals();
      if (target.dataset.clubPickImage) {
        const kind = target.dataset.clubPickImage;
        document.getElementById(kind === "news" ? "clubNewsForm-file" : "clubPostForm-file")?.click();
        return;
      }
      if (target.dataset.clubClearImage) {
        const draft = target.dataset.clubClearImage === "news" ? state.newsComposer : state.composer;
        draft.image = null;
        render();
        return;
      }
      if (target.dataset.clubTogglePinned !== undefined) {
        state.newsComposer.pinned = !state.newsComposer.pinned;
        render();
        return;
      }
      if (target.dataset.clubPhoto) return openLightbox(target.dataset.clubPhoto);
      if (target.dataset.clubGotoPost) {
        state.tab = "feed";
        render();
        const post = host.querySelector(`[data-post="${CSS.escape(target.dataset.clubGotoPost)}"]`);
        post?.scrollIntoView({ behavior: "smooth", block: "center" });
        post?.classList.add("is-highlight");
        setTimeout(() => post?.classList.remove("is-highlight"), 1600);
      }
    });

    host.addEventListener("input", event => {
      const input = event.target;
      if (input.id === "clubPostForm-text") {
        state.composer.text = input.value;
        const counter = host.querySelector('[data-club-counter="post"]');
        if (counter) counter.textContent = `${input.value.length}/${LIMITS.post}`;
      }
      if (input.id === "clubPostForm-link") state.composer.linkUrl = input.value;
      if (input.id === "clubPostForm-link-label") state.composer.linkLabel = input.value;
      if (input.id === "clubNewsForm-link") state.newsComposer.linkUrl = input.value;
      if (input.id === "clubNewsForm-link-label") state.newsComposer.linkLabel = input.value;
      if (input.id === "clubNewsForm-text") {
        state.newsComposer.text = input.value;
        const counter = host.querySelector('[data-club-counter="news"]');
        if (counter) counter.textContent = `${input.value.length}/${LIMITS.post}`;
      }
      if (input.id === "clubChatSearch") {
        state.chatQuery = input.value;
        const items = document.getElementById("clubChatItems");
        if (items) items.innerHTML = chatItemsMarkup();
      }
    });

    host.addEventListener("change", async event => {
      const input = event.target;
      if (input.id === "clubPostForm-file" && input.files?.[0]) await pickImage("post", input.files[0]);
      if (input.id === "clubNewsForm-file" && input.files?.[0]) await pickImage("news", input.files[0]);
      if (input.id === "clubPhotoFile" && input.files?.[0]) await changeMyPhoto(input.files[0]);
    });

    host.addEventListener("submit", event => {
      const form = event.target;
      if (form.id === "clubPostForm") {
        event.preventDefault();
        return createPost(form, "post");
      }
      if (form.id === "clubNewsForm") {
        event.preventDefault();
        return createPost(form, "news");
      }
      if (form.id === "clubChatForm") {
        event.preventDefault();
        return sendMessage(form);
      }
      if (form.dataset.clubCommentForm) {
        event.preventDefault();
        return sendComment(form.dataset.clubCommentForm, form);
      }
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeModals();
    });

    // Si una foto falla (404 cacheado, red lenta), se reintenta una vez con caché nueva.
    const retriedImages = new WeakSet();
    document.addEventListener("error", event => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement)) return;
      if (!image.matches(".club-post-media, .club-profile-post-thumb, .club-edit-media-preview img, .club-grid-photos img")) return;
      if (retriedImages.has(image)) return;
      const src = image.getAttribute("src") || "";
      if (!src || src.startsWith("data:")) return;
      retriedImages.add(image);
      image.src = `${src}${src.includes("?") ? "&" : "?"}retry=${Date.now()}`;
    }, true);

    // Editor de publicaciones dentro del modal (fuera de #clubApp).
    document.addEventListener("click", event => {
      const edit = event.target.closest("[data-club-edit]");
      if (edit) {
        openPostEditor(edit.dataset.clubEdit);
        return;
      }
      if (event.target.closest("[data-club-edit-pick]")) {
        document.getElementById("clubEditFile")?.click();
        return;
      }
      if (event.target.closest("[data-club-edit-remove]")) {
        removeEditImage();
      }
    });

    document.addEventListener("submit", event => {
      if (event.target.id !== "clubEditForm") return;
      event.preventDefault();
      savePostEdit(event.target);
    });

    document.addEventListener("change", event => {
      if (event.target.id !== "clubEditFile") return;
      const file = event.target.files?.[0];
      if (file) replaceEditImage(file);
    });

    // La X y el fondo funcionan aunque el modal viva fuera de #clubApp.
    document.addEventListener("click", event => {
      if (event.target.closest("[data-club-close-modal]")) {
        closeModals();
        return;
      }
      const modal = document.getElementById("clubModal");
      if (modal && !modal.hidden && event.target === modal) {
        closeModals();
        return;
      }
      const lightbox = document.getElementById("clubLightbox");
      if (lightbox && !lightbox.hidden && event.target === lightbox) {
        closeModals();
      }
    });

    // Doble toque en la foto = me gusta, con corazón animado.
    host.addEventListener("dblclick", event => {
      const image = event.target.closest(".club-post-media");
      if (!image) return;
      const postId = image.closest("[data-post]")?.dataset.post;
      if (!postId) return;
      const figure = image.closest(".club-media");
      if (figure && !figure.querySelector(".club-heart-burst")) {
        const burst = document.createElement("span");
        burst.className = "club-heart-burst";
        burst.innerHTML = icon("heart");
        figure.appendChild(burst);
        setTimeout(() => burst.remove(), 800);
      }
      const post = state.posts.find(item => item.id === postId);
      if (post && !post.likedByMe) toggleLike(postId);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      if (state.activeChat) loadMessages(state.activeChat.id);
      loadChats({ silent: true });
    });
  }

  function init() {
    if (!document.getElementById("clubApp")) return;
    bind();
    load();
    if (!state.listPoll) {
      state.listPoll = setInterval(() => {
        if (document.hidden || !state.me || state.tab !== "chats" || state.activeChat) return;
        loadChats({ silent: true }).then(() => {
          const items = document.getElementById("clubChatItems");
          if (items) items.innerHTML = chatItemsMarkup();
        });
      }, 25000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.LeagueClub = {
    reload: load,
    openChat,
    render: () => { state.tab = "chats"; render(); }
  };
})();
