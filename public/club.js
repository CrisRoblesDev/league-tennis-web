/* Club — comunidad de la liga: publicaciones, noticias fijadas, perfiles y chats. */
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
    activeChat: null,
    messages: [],
    loadingMessages: false,
    composer: { text: "", image: null, uploading: false },
    newsComposer: { text: "", image: null, pinned: true, uploading: false },
    commentDrafts: {},
    openComments: new Set(),
    profile: null,
    profilePosts: [],
    poll: null,
    listPoll: null,
    pendingPhoto: null
  };

  const root = () => document.getElementById("clubApp");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));

  function toast(message) {
    if (typeof window.showToast === "function") {
      window.showToast(message);
      return;
    }
    const note = document.getElementById("clubToast");
    if (!note) return;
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

  function timeAgo(value) {
    const time = new Date(value || "").getTime();
    if (!Number.isFinite(time)) return "";
    const diff = Math.max(0, Date.now() - time);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "ahora";
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `hace ${days} d`;
    return new Date(time).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
  }

  const clock = value => {
    const date = new Date(value || "");
    return Number.isFinite(date.getTime())
      ? date.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })
      : "";
  };

  function avatar(user, extra = "") {
    const name = typeof user === "string" ? user : user?.name;
    const photo = typeof user === "object" ? user?.photo : "";
    const id = typeof user === "object" ? user?.id || user?.userId || "" : "";
    return `<span class="club-avatar ${extra}" ${id ? `data-club-profile="${esc(id)}" role="button" tabindex="0" aria-label="Ver perfil de ${esc(name || "jugador")}"` : ""}>${
      photo ? `<img src="${esc(photo)}" alt="">` : esc(initials(name))
    }</span>`;
  }

  function badge(kind) {
    if (kind === "pinned") return '<span class="club-badge is-pinned">Fijado</span>';
    if (kind === "news") return '<span class="club-badge is-news">Noticia</span>';
    if (kind === "challenge") return '<span class="club-badge is-challenge">Desafío</span>';
    return "";
  }

  // Comprime la foto en el navegador antes de subirla (máx. 900 KB).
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
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          let quality = 0.85;
          let dataUrl = canvas.toDataURL("image/jpeg", quality);
          const limit = limitBytes;
          while (dataUrl.length * 0.75 > limit && quality > 0.4) {
            quality -= 0.1;
            dataUrl = canvas.toDataURL("image/jpeg", quality);
          }
          if (dataUrl.length * 0.75 > limit) {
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
    const data = await request("/api/club/uploads", {
      method: "POST",
      body: JSON.stringify({ image })
    });
    return data.url;
  }

  async function load() {
    state.loading = true;
    state.error = "";
    render();
    try {
      const data = await request("/api/club");
      state.posts = Array.isArray(data.posts) ? data.posts : [];
      state.me = data.me || null;
      state.isAdmin = Boolean(data.isAdmin);
      await loadChats({ silent: true });
      await loadRanking({ silent: true });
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
    if (!state.me) return;
    try {
      const players = await request("/api/players");
      state.ranking = Array.isArray(players) ? players : [];
    } catch {
      if (!silent) state.ranking = state.ranking || [];
    }
  }

  function myPlayer() {
    if (!state.me || !Array.isArray(state.ranking)) return null;
    return state.ranking.find(player => player && player.userId === state.me.id) || null;
  }

  function playerByUserId(userId) {
    if (!Array.isArray(state.ranking)) return null;
    return state.ranking.find(player => player && player.userId === userId) || null;
  }

  function rankOf(player) {
    if (!player || !Array.isArray(state.ranking)) return null;
    const index = state.ranking.findIndex(item => item.id === player.id);
    return index >= 0 ? index + 1 : null;
  }

  // ---------- Render ----------

  const ICONS = {
    feed: '<svg viewBox="0 0 24 24"><path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    news: '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5z"/><path d="M9 9h7M9 13h7M9 17h4"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 1 1-3.2-6.4L21 4l-1 4.2A8 8 0 0 1 21 12Z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>',
    me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.6-7-9.4A3.9 3.9 0 0 1 12 7a3.9 3.9 0 0 1 7 3.6C19 15.4 12 20 12 20Z"/></svg>',
    comment: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.7 7.1L4 21l1.9-5.3A8 8 0 1 1 21 12Z"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M15 8V4l6 6-6 6v-4c-5 0-7.5 2-9 5 0-6 3-9 9-9Z"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 17v5"/><path d="M8 3h8l-1 7 3 3H6l3-3z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
  };

  function tabsMarkup() {
    const tabs = [
      ["feed", "Club", ICONS.feed],
      ["news", "Noticias", ICONS.news],
      ["chats", "Chats", ICONS.chat],
      ["me", "Mi perfil", ICONS.me]
    ];
    return `<nav class="club-tabs" role="tablist" aria-label="Secciones del Club">${tabs.map(([key, label, icon]) =>
      `<button type="button" role="tab" aria-selected="${state.tab === key}" class="${state.tab === key ? "is-active" : ""}" data-club-tab="${key}">${icon}<span>${label}</span></button>`
    ).join("")}</nav>`;
  }

  function gateMarkup() {
    return `<div class="club-card"><div class="club-gate">
      <span class="eyebrow">COMUNIDAD</span>
      <h3>${state.error || "El Club es para miembros de la liga"}</h3>
      <p>Inicia sesión con tu cuenta de miembro para compartir fotos, seguir las noticias y chatear con otros jugadores.</p>
      <div class="club-me-actions">
        <button type="button" class="btn btn-primary" data-club-login>Iniciar sesión</button>
        <a class="btn btn-secondary" href="#membresia">Ver membresía</a>
      </div>
    </div></div>`;
  }

  function postCard(post, { news = false } = {}) {
    const liked = Boolean(post.likedByMe);
    const comments = Array.isArray(post.comments) ? post.comments : [];
    const open = state.openComments.has(post.id);
    const draft = state.commentDrafts[post.id] || "";
    return `<article class="club-card club-post" data-post="${esc(post.id)}">
      <header class="club-post-head">
        ${avatar({ id: post.authorUserId, name: post.authorName, photo: post.authorPhoto })}
        <div class="club-post-head-main">
          <button type="button" class="club-post-author" data-club-profile="${esc(post.authorUserId)}">${esc(post.authorName)}</button>
          <div class="club-post-meta">
            ${post.pinned ? badge("pinned") : ""}
            ${post.kind === "news" ? badge("news") : ""}
            <span>${esc(timeAgo(post.created))}</span>
          </div>
        </div>
        ${post.canPin ? `<button type="button" class="club-action" data-club-pin="${esc(post.id)}" data-pinned="${post.pinned ? "1" : "0"}" title="${post.pinned ? "Quitar fijado" : "Fijar arriba"}">${ICONS.pin}<span>${post.pinned ? "Fijado" : "Fijar"}</span></button>` : ""}
      </header>
      ${post.text ? `<p class="club-post-text">${esc(post.text)}</p>` : ""}
      ${post.image ? `<img class="club-post-media" src="${esc(post.image)}" alt="Foto compartida por ${esc(post.authorName)}" loading="lazy" data-club-photo="${esc(post.image)}">` : ""}
      <div class="club-post-actions">
        <button type="button" class="club-action ${liked ? "is-on" : ""}" data-club-like="${esc(post.id)}" aria-pressed="${liked}">${ICONS.heart}<span>${post.likeCount || 0}</span></button>
        <button type="button" class="club-action" data-club-comments="${esc(post.id)}" aria-expanded="${open}">${ICONS.comment}<span>${comments.length || "Comentar"}</span></button>
        <button type="button" class="club-action" data-club-share="${esc(post.id)}">${ICONS.share}<span>Compartir</span></button>
        <span class="club-spacer"></span>
        ${post.canDelete ? `<button type="button" class="club-action is-ghost" data-club-delete="${esc(post.id)}" title="Eliminar publicación">${ICONS.trash}</button>` : ""}
      </div>
      ${open ? `<div class="club-comments">
        ${comments.map(comment => `<div class="club-comment">
          ${avatar({ id: comment.userId, name: comment.name, photo: comment.photo }, "is-sm")}
          <div class="club-comment-body"><b>${esc(comment.name)}</b><p>${esc(comment.text)}</p></div>
        </div>`).join("")}
        <form class="club-comment-form" data-club-comment-form="${esc(post.id)}">
          <input type="text" name="text" maxlength="400" placeholder="Escribe un comentario…" value="${esc(draft)}" autocomplete="off">
          <button type="submit" class="btn btn-dark btn-sm">Enviar</button>
        </form>
      </div>` : ""}
    </article>`;
  }

  function composerMarkup({ news = false } = {}) {
    const draft = news ? state.newsComposer : state.composer;
    const formId = news ? "clubNewsForm" : "clubPostForm";
    return `<form class="club-card" id="${formId}" data-club-composer="${news ? "news" : "post"}">
      <div class="club-composer">
        ${avatar(state.me, "is-lg")}
        <div class="club-composer-body">
          <label class="sr-only" for="${formId}-text">${news ? "Escribe una noticia" : "Comparte algo con la liga"}</label>
          <textarea id="${formId}-text" name="text" maxlength="1200" placeholder="${news ? "Escribe una noticia para la comunidad…" : "Comparte una foto, un resultado o algo con la liga…"}">${esc(draft.text)}</textarea>
          ${draft.image ? `<div class="club-preview"><img src="${esc(draft.image)}" alt="Imagen adjunta"><button type="button" data-club-clear-image="${news ? "news" : "post"}" aria-label="Quitar imagen">×</button></div>` : ""}
          <div class="club-composer-actions">
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden id="${formId}-file" data-club-file="${news ? "news" : "post"}">
            <button type="button" class="btn btn-secondary btn-sm" data-club-pick-image="${news ? "news" : "post"}">${draft.uploading ? "Subiendo…" : "Añadir foto"}</button>
            ${news ? `<button type="button" class="club-chip-toggle ${draft.pinned ? "is-on" : ""}" data-club-toggle-pinned>${ICONS.pin} Fijar arriba</button>` : ""}
            <span class="club-spacer"></span>
            <button type="submit" class="btn btn-primary btn-sm" ${draft.uploading ? "disabled" : ""}>${news ? "Publicar noticia" : "Publicar"}</button>
          </div>
          <p class="club-toast-note">${news ? "Las noticias fijadas quedan arriba del Club para todos." : "Sé respetuoso: el Club es la casa de la liga."}</p>
        </div>
      </div>
    </form>`;
  }

  function sideMarkup() {
    const pinned = state.posts.filter(post => post.pinned).slice(0, 3);
    const players = state.players.slice(0, 6);
    return `<aside class="club-side">
      <div class="club-card">
        <h3 class="club-card-title">Fijado en el club</h3>
        ${pinned.length ? pinned.map(post => `<button type="button" class="club-side-item" data-club-goto-post="${esc(post.id)}">
          ${avatar({ name: post.authorName, photo: post.authorPhoto }, "is-sm")}
          <span class="club-chat-item-main"><b>${esc(post.kind === "news" ? "Noticia" : post.authorName)}</b><small>${esc((post.text || "Foto compartida").slice(0, 60))}</small></span>
        </button>`).join("") : '<p class="club-empty">La administración aún no ha fijado contenido.</p>'}
      </div>
      <div class="club-card">
        <h3 class="club-card-title">Jugadores <button type="button" class="club-action" data-club-tab="chats">Chats</button></h3>
        ${players.length ? players.map(player => `<button type="button" class="club-side-item" data-club-profile="${esc(player.id)}">
          ${avatar({ name: player.name, photo: player.photo }, "is-sm")}
          <span class="club-chat-item-main"><b>${esc(player.name)}</b><small>${esc(player.photo ? "Ver perfil" : "Jugador de la liga")}</small></span>
        </button>`).join("") : '<p class="club-empty">Todavía no hay otros jugadores disponibles.</p>'}
      </div>
    </aside>`;
  }

  function feedMarkup() {
    const posts = state.posts;
    return `<div class="club-grid">
      <div class="club-main">
        ${composerMarkup()}
        ${posts.length
          ? posts.map(post => postCard(post)).join("")
          : '<div class="club-card"><p class="club-empty">Aún no hay publicaciones. ¡Abre el Club con la primera foto de la liga!</p></div>'}
      </div>
      ${sideMarkup()}
    </div>`;
  }

  function newsMarkup() {
    const news = state.posts.filter(post => post.kind === "news");
    return `<div class="club-grid">
      <div class="club-main">
        ${state.isAdmin ? composerMarkup({ news: true }) : '<div class="club-card"><p class="club-toast-note">Las noticias las publica la administración del club.</p></div>'}
        ${news.length
          ? news.map(post => postCard(post, { news: true })).join("")
          : '<div class="club-card"><p class="club-empty">Todavía no hay noticias publicadas.</p></div>'}
      </div>
      ${sideMarkup()}
    </div>`;
  }

  function chatItem(chat) {
    const title = chat.kind === "challenge"
      ? (chat.title || "Desafío")
      : (chat.peer?.name || chat.title || "Chat");
    const photo = chat.peer?.photo || "";
    const active = state.activeChat?.id === chat.id;
    return `<button type="button" class="club-chat-item ${active ? "is-active" : ""}" data-club-open-chat="${esc(chat.id)}">
      ${avatar({ name: chat.peer?.name || title, photo }, "is-sm")}
      <span class="club-chat-item-main">
        <b>${esc(title)}</b>
        <small>${chat.kind === "challenge" ? "Desafío · " : ""}${esc(chat.lastMessage || "Nuevo chat")}</small>
      </span>
      ${chat.unread ? `<span class="club-chat-unread">${chat.unread}</span>` : ""}
    </button>`;
  }

  function chatsMarkup() {
    const isThread = Boolean(state.activeChat);
    return `<div class="club-chat-layout ${isThread ? "is-thread" : ""}">
      <div class="club-chat-list">
        <div class="club-chat-list-head">
          <h3>Conversaciones</h3>
          <button type="button" class="btn btn-dark btn-sm" data-club-new-chat>+ Nuevo</button>
        </div>
        <div class="club-chat-items">
          ${state.chats.length ? state.chats.map(chatItem).join("") : '<p class="club-empty">Sin conversaciones todavía.<br>Empieza una con “Nuevo”.</p>'}
        </div>
      </div>
      <div class="club-thread">
        ${isThread ? threadMarkup() : '<div class="club-thread-empty">Elige una conversación o inicia una nueva para coordinar partidos y desafíos.</div>'}
      </div>
    </div>`;
  }

  function threadMarkup() {
    const chat = state.activeChat;
    const title = chat.kind === "challenge" ? (chat.title || "Desafío") : (chat.peer?.name || chat.title || "Chat");
    return `<div class="club-thread-head">
      <button type="button" class="btn btn-secondary btn-sm club-thread-back" data-club-back>←</button>
      ${avatar({ id: chat.peer?.id || "", name: chat.peer?.name || title, photo: chat.peer?.photo || "" }, "is-sm")}
      <div><h3>${esc(title)}</h3><small>${chat.kind === "challenge" ? "Chat del desafío" : "Mensaje directo"}</small></div>
    </div>
    <div class="club-thread-log" id="clubThreadLog">${messagesMarkup()}</div>
    <form class="club-chat-composer" id="clubChatForm">
      <label class="sr-only" for="clubChatInput">Mensaje</label>
      <input id="clubChatInput" name="text" type="text" maxlength="1000" autocomplete="off" placeholder="Escribe un mensaje…">
      <button type="submit" class="btn btn-primary">Enviar</button>
    </form>`;
  }

  function messagesMarkup() {
    if (state.loadingMessages) return '<p class="club-thread-empty">Cargando mensajes…</p>';
    if (!state.messages.length) {
      return `<div class="club-thread-empty">${state.activeChat?.kind === "challenge"
        ? "Desafío aceptado. Coordinen aquí la fecha, la cancha y el marcador."
        : "Aún no hay mensajes. ¡Saluda!"}</div>`;
    }
    return state.messages.map(message => {
      const own = state.me && message.userId === state.me.id;
      return `<div class="club-bubble ${own ? "is-own" : ""}">
        <strong>${esc(own ? "Tú" : message.name || "Jugador")}</strong>
        ${esc(message.text)}
        <time datetime="${esc(message.created)}">${esc(clock(message.created))}</time>
      </div>`;
    }).join("");
  }

  function meMarkup() {
    const player = myPlayer();
    const mine = state.posts.filter(post => post.authorUserId === state.me?.id);
    const position = rankOf(player);
    return `<div class="club-grid">
      <div class="club-main">
        <div class="club-card club-me">
          <div class="club-me-head">
            ${avatar(state.me, "is-lg")}
            <div>
              <h3>${esc(state.me.name)}</h3>
              <p>${player ? `${esc(player.level || "Sin nivel")} · ${esc(player.zone || "Sin zona")}` : "Completa tu perfil de jugador"}</p>
            </div>
          </div>
          <div class="club-profile-stats">
            <div><b>${position ? `#${position}` : "—"}</b><small>Ranking</small></div>
            <div><b>${Number(player?.points ?? 0)}</b><small>Puntos</small></div>
            <div><b>${mine.length}</b><small>Publicaciones</small></div>
          </div>
          <div class="club-me-actions">
            <button type="button" class="btn btn-primary btn-sm" data-club-edit-profile>Personalizar perfil</button>
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden id="clubPhotoFile">
            <button type="button" class="btn btn-secondary btn-sm" data-club-change-photo>Cambiar foto</button>
            <button type="button" class="btn btn-secondary btn-sm" data-club-tab="feed">Ir al feed</button>
          </div>
          <p class="club-toast-note">Tu nombre, foto, estilo de tarjeta y datos deportivos se editan desde “Personalizar perfil”.</p>
        </div>
        <div class="club-card">
          <h3 class="club-card-title">Mis publicaciones <span>${mine.length}</span></h3>
          ${mine.length
            ? `<div class="club-profile-grid">${mine.filter(post => post.image).map(post => `<img src="${esc(post.image)}" alt="Publicación" loading="lazy" data-club-photo="${esc(post.image)}">`).join("") || '<p class="club-empty">Tus publicaciones de texto están en el feed.</p>'}</div>`
            : '<p class="club-empty">Todavía no has publicado nada.</p>'}
        </div>
      </div>
      ${sideMarkup()}
    </div>`;
  }

  function render() {
    const host = root();
    if (!host) return;
    if (state.loading) {
      host.innerHTML = `${tabsMarkup()}<div class="club-card club-loading">Cargando el Club…</div>`;
      return;
    }
    if (!state.me) {
      host.innerHTML = `${tabsMarkup()}${gateMarkup()}`;
      return;
    }
    const body = state.tab === "news" ? newsMarkup()
      : state.tab === "chats" ? chatsMarkup()
      : state.tab === "me" ? meMarkup()
      : feedMarkup();
    host.innerHTML = `${tabsMarkup()}${body}`;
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

  // ---------- Acciones ----------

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
    try {
      const data = await request("/api/club", {
        method: "POST",
        body: JSON.stringify({
          action: kind,
          text,
          image: draft.image,
          pinned: kind === "news" ? draft.pinned : false
        })
      });
      state.posts = [data.post, ...state.posts];
      if (kind === "news") state.newsComposer = { text: "", image: null, pinned: true, uploading: false };
      else state.composer = { text: "", image: null, uploading: false };
      render();
      toast(kind === "news" ? "Noticia publicada." : "Publicación compartida.");
    } catch (error) {
      toast(error.message);
    }
  }

  async function toggleLike(postId) {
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
        /* el usuario canceló: seguimos con copiar */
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
      .then(() => {
        chat.unread = 0;
      })
      .catch(() => {});
  }

  async function loadMessages(chatId) {
    try {
      const data = await request(`/api/club/chats/${encodeURIComponent(chatId)}/messages`);
      if (state.activeChat?.id !== chatId) return;
      const changed = JSON.stringify(data.messages || []) !== JSON.stringify(state.messages);
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.loadingMessages = false;
      if (changed) refreshThreadLog();
      else if (document.getElementById("clubThreadLog")?.textContent?.trim() === "Cargando mensajes…") refreshThreadLog();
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
    modal.innerHTML = `<div class="club-modal-box" role="dialog" aria-modal="true" aria-label="Nuevo chat">
      <button type="button" class="club-modal-close" data-club-close-modal aria-label="Cerrar">×</button>
      <h3 style="margin:0 0 4px;font-size:20px;">Nuevo chat</h3>
      <p class="club-toast-note" style="margin:0 0 14px;">Elige a un jugador para comenzar una conversación.</p>
      <div style="display:flex;flex-direction:column;gap:4px;">
        ${state.players.length ? state.players.map(player => `<button type="button" class="club-side-item" data-club-start-chat="${esc(player.id)}">
          ${avatar({ name: player.name, photo: player.photo }, "is-sm")}
          <span class="club-chat-item-main"><b>${esc(player.name)}</b><small>Mensaje directo</small></span>
        </button>`).join("") : '<p class="club-empty">No hay otros jugadores disponibles.</p>'}
      </div>
    </div>`;
    modal.hidden = false;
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
  }

  function openLightbox(url) {
    const lightbox = document.getElementById("clubLightbox");
    if (!lightbox) return;
    lightbox.innerHTML = `<img src="${esc(url)}" alt="Imagen ampliada">`;
    lightbox.hidden = false;
  }

  async function openProfile(userId) {
    const modal = document.getElementById("clubModal");
    if (!modal || !userId) return;
    const player = playerByUserId(userId);
    const posts = state.posts.filter(post => post.authorUserId === userId);
    const member = state.players.find(item => item.id === userId) || (state.me?.id === userId ? state.me : null);
    const name = player?.name || member?.name || posts[0]?.authorName || "Jugador";
    const photo = player?.photo || member?.photo || posts[0]?.authorPhoto || "";
    const isMe = state.me?.id === userId;
    modal.innerHTML = `<div class="club-modal-box" role="dialog" aria-modal="true" aria-label="Perfil de ${esc(name)}">
      <button type="button" class="club-modal-close" data-club-close-modal aria-label="Cerrar">×</button>
      <div class="club-profile-head">
        ${avatar({ id: userId, name, photo }, "is-lg")}
        <div><h3>${esc(name)}</h3><p>${esc(player ? `${player.level || "Sin nivel"} · ${player.zone || "Miami"}` : "Miembro de la liga")}</p></div>
      </div>
      <div class="club-profile-stats">
        <div><b>${rankOf(player) ? `#${rankOf(player)}` : "—"}</b><small>Ranking</small></div>
        <div><b>${Number(player?.points ?? 0)}</b><small>Puntos</small></div>
        <div><b>${posts.length}</b><small>Publicaciones</small></div>
      </div>
      <div class="club-profile-actions">
        ${isMe ? '<button type="button" class="btn btn-primary btn-sm" data-club-edit-profile>Personalizar perfil</button>' : `<button type="button" class="btn btn-primary btn-sm" data-club-start-chat="${esc(userId)}">Enviar mensaje</button>`}
        <button type="button" class="btn btn-secondary btn-sm" data-club-close-modal>Cerrar</button>
      </div>
      <h3 class="club-card-title">Fotos y publicaciones</h3>
      ${posts.length
        ? `<div class="club-profile-grid">${posts.filter(post => post.image).map(post => `<img src="${esc(post.image)}" alt="Publicación de ${esc(name)}" loading="lazy" data-club-photo="${esc(post.image)}">`).join("") || '<p class="club-empty">Sin fotos todavía.</p>'}</div>`
        : '<p class="club-empty">Todavía no ha publicado nada.</p>'}
    </div>`;
    modal.hidden = false;
  }

  async function changeMyPhoto(file) {
    try {
      const image = await compressImage(file, 380 * 1024);
      const data = await request("/api/profile/photo", {
        method: "POST",
        body: JSON.stringify({ image })
      });
      if (state.me) state.me.photo = data.photo || state.me.photo;
      await load();
      toast("Foto de perfil actualizada.");
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Eventos ----------

  function bind() {
    const host = root();
    if (!host || host.dataset.clubBound === "1") return;
    host.dataset.clubBound = "1";

    host.addEventListener("click", async event => {
      const target = event.target.closest("[data-club-tab],[data-club-like],[data-club-comments],[data-club-share],[data-club-delete],[data-club-pin],[data-club-profile],[data-club-open-chat],[data-club-back],[data-club-new-chat],[data-club-start-chat],[data-club-close-modal],[data-club-login],[data-club-edit-profile],[data-club-change-photo],[data-club-pick-image],[data-club-clear-image],[data-club-toggle-pinned],[data-club-photo],[data-club-goto-post]");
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
      if (event.target.id === "clubPostForm-text") state.composer.text = event.target.value;
      if (event.target.id === "clubNewsForm-text") state.newsComposer.text = event.target.value;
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

    const modal = document.getElementById("clubModal");
    modal?.addEventListener("click", event => {
      if (event.target === modal) closeModals();
    });
    const lightbox = document.getElementById("clubLightbox");
    lightbox?.addEventListener("click", () => closeModals());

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
    // Refresca la lista de chats mientras la sección está abierta.
    if (!state.listPoll) {
      state.listPoll = setInterval(() => {
        if (document.hidden || !state.me || state.tab !== "chats" || state.activeChat) return;
        loadChats({ silent: true }).then(() => render());
      }, 25000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.LeagueClub = { reload: load, openChat };
})();
