import { gRead, gWrite, requireAuth, jsonResponse, ensureChallengeChat } from "../../_helpers.js";

const MAX_TEXT = 1200;
const MAX_COMMENT = 400;
const MAX_POSTS = 400;
const MAX_COMMENTS = 200;
const MAX_LINK = 500;
const MAX_LINK_LABEL = 40;

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").trim().slice(0, max);
}

function cleanImage(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  // Solamente imágenes subidas al propio sitio (no enlaces externos).
  return /^\/api\/uploads\/[A-Za-z0-9._-]+$/.test(url) ? url : null;
}

// Enlaces permitidos: http(s) o rutas internas del propio sitio.
function cleanLink(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (!url || url.length > MAX_LINK) return null;
  if (/^https?:\/\/[^\s]+$/i.test(url)) return url;
  if (/^\/[^\s/][^\s]*$/.test(url)) return url;
  return null;
}

function cleanLinkLabel(value) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_LINK_LABEL);
}

async function currentAccount(request, env) {
  const userId = await requireAuth(request, env);
  if (!userId) return null;
  const users = await gRead(env, "users");
  const user = (Array.isArray(users) ? users : []).find(item => item && item.id === userId);
  if (!user) return null;
  return {
    id: user.id,
    name: user.name || "Jugador",
    photo: user.photo || "",
    role: user.role || "user"
  };
}

function canParticipate(account) {
  return Boolean(account && ["member", "admin"].includes(account.role));
}

function decoratePost(post, account, isAdmin) {
  const likes = Array.isArray(post.likes) ? post.likes : [];
  return {
    ...post,
    likes: undefined,
    likeCount: likes.length,
    likedByMe: Boolean(account && likes.includes(account.id)),
    comments: Array.isArray(post.comments) ? post.comments : [],
    canDelete: Boolean(isAdmin || (account && post.authorUserId === account.id)),
    canEdit: Boolean(isAdmin || (account && post.authorUserId === account.id)),
    canPin: Boolean(isAdmin)
  };
}

function sortPosts(posts) {
  return [...posts].sort((left, right) => {
    if (Boolean(right.pinned) !== Boolean(left.pinned)) return right.pinned ? 1 : -1;
    return String(right.created || "").localeCompare(String(left.created || ""));
  });
}

export async function onRequestGet({ request, env }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para entrar al Club" }, 401);
  if (!canParticipate(account)) {
    return jsonResponse({ error: "El Club es solo para miembros de la liga" }, 403);
  }
  const posts = await gRead(env, "clubPosts");
  const list = Array.isArray(posts) ? posts : [];
  const isAdmin = account.role === "admin";
  return jsonResponse({
    posts: sortPosts(list.map(post => decoratePost(post, account, isAdmin))),
    me: account,
    isAdmin
  });
}

export async function onRequestPost({ request, env }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para entrar al Club" }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid request" }, 400);
  }
  const action = typeof body.action === "string" ? body.action : "";
  const isAdmin = account.role === "admin";

  const posts = await gRead(env, "clubPosts");
  const list = Array.isArray(posts) ? posts : [];

  if (action === "post" || action === "news") {
    if (!canParticipate(account)) {
      return jsonResponse({ error: "El Club es solo para miembros de la liga" }, 403);
    }
    if (action === "news" && !isAdmin) {
      return jsonResponse({ error: "Solo la administración puede publicar noticias" }, 403);
    }
    if (list.length >= MAX_POSTS) {
      return jsonResponse({ error: "El Club alcanzó el máximo de publicaciones guardadas" }, 409);
    }
    const text = cleanText(body.text, MAX_TEXT);
    const image = cleanImage(body.image);
    if (!text && !image) return jsonResponse({ error: "Agrega un texto o una imagen" }, 400);
    // Solo la administración puede adjuntar un enlace a una publicación.
    let linkUrl = null;
    let linkLabel = "";
    if (isAdmin && typeof body.linkUrl === "string" && body.linkUrl.trim()) {
      linkUrl = cleanLink(body.linkUrl);
      if (!linkUrl) {
        return jsonResponse({ error: "El enlace no es válido: usa https://… o una ruta del sitio (/#torneo)" }, 400);
      }
      linkLabel = cleanLinkLabel(body.linkLabel);
    }
    const post = {
      id: `post-${crypto.randomUUID()}`,
      kind: action === "news" ? "news" : "post",
      authorUserId: account.id,
      authorName: account.name,
      authorPhoto: account.photo || "",
      text,
      image,
      linkUrl,
      linkLabel,
      pinned: action === "news" ? Boolean(body.pinned) : false,
      likes: [],
      comments: [],
      created: new Date().toISOString()
    };
    list.push(post);
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ post: decoratePost(post, account, isAdmin) }, 201);
  }

  if (action === "edit") {
    const post = list.find(item => item && item.id === body.postId);
    if (!post) return jsonResponse({ error: "Publicación no encontrada" }, 404);
    const isAuthor = post.authorUserId === account.id;
    if (!isAdmin && !isAuthor) {
      return jsonResponse({ error: "Solo puedes editar tus publicaciones" }, 403);
    }

    const text = cleanText(body.text, MAX_TEXT);
    let image = post.image || null;
    if (body.image !== undefined) {
      if (!body.image) {
        image = null;
      } else {
        image = cleanImage(body.image);
        if (!image) return jsonResponse({ error: "Imagen no válida" }, 400);
      }
    }
    if (!text && !image) return jsonResponse({ error: "Agrega un texto o una foto" }, 400);

    // El enlace sigue siendo exclusivo de la administración.
    let linkUrl = post.linkUrl || null;
    let linkLabel = post.linkLabel || "";
    if (isAdmin && body.linkUrl !== undefined) {
      const raw = typeof body.linkUrl === "string" ? body.linkUrl.trim() : "";
      if (!raw) {
        linkUrl = null;
        linkLabel = "";
      } else {
        const clean = cleanLink(raw);
        if (!clean) {
          return jsonResponse({ error: "El enlace no es válido: usa https://… o una ruta del sitio (/#torneo)" }, 400);
        }
        linkUrl = clean;
        linkLabel = cleanLinkLabel(body.linkLabel);
      }
    }

    post.text = text;
    post.image = image;
    post.linkUrl = linkUrl;
    post.linkLabel = linkLabel;
    post.edited = new Date().toISOString();
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ post: decoratePost(post, account, isAdmin) });
  }

  if (action === "like") {
    if (!canParticipate(account)) {
      return jsonResponse({ error: "El Club es solo para miembros de la liga" }, 403);
    }
    const post = list.find(item => item && item.id === body.postId);
    if (!post) return jsonResponse({ error: "Publicación no encontrada" }, 404);
    const likes = Array.isArray(post.likes) ? post.likes : [];
    post.likes = likes.includes(account.id)
      ? likes.filter(id => id !== account.id)
      : [...likes, account.id];
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ post: decoratePost(post, account, isAdmin) });
  }

  if (action === "comment") {
    if (!canParticipate(account)) {
      return jsonResponse({ error: "El Club es solo para miembros de la liga" }, 403);
    }
    const post = list.find(item => item && item.id === body.postId);
    if (!post) return jsonResponse({ error: "Publicación no encontrada" }, 404);
    const text = cleanText(body.text, MAX_COMMENT);
    if (!text) return jsonResponse({ error: "Escribe un comentario" }, 400);
    const comments = Array.isArray(post.comments) ? post.comments : [];
    if (comments.length >= MAX_COMMENTS) {
      return jsonResponse({ error: "Esta publicación ya tiene demasiados comentarios" }, 409);
    }
    comments.push({
      id: `comment-${crypto.randomUUID()}`,
      userId: account.id,
      name: account.name,
      photo: account.photo || "",
      text,
      created: new Date().toISOString()
    });
    post.comments = comments;
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ post: decoratePost(post, account, isAdmin) });
  }

  if (action === "pin") {
    if (!isAdmin) return jsonResponse({ error: "Solo la administración puede fijar publicaciones" }, 403);
    const post = list.find(item => item && item.id === body.postId);
    if (!post) return jsonResponse({ error: "Publicación no encontrada" }, 404);
    post.pinned = Boolean(body.pinned);
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ post: decoratePost(post, account, isAdmin) });
  }

  if (action === "delete") {
    const index = list.findIndex(item => item && item.id === body.postId);
    if (index < 0) return jsonResponse({ error: "Publicación no encontrada" }, 404);
    const post = list[index];
    if (!isAdmin && post.authorUserId !== account.id) {
      return jsonResponse({ error: "Solo puedes eliminar tus publicaciones" }, 403);
    }
    list.splice(index, 1);
    await gWrite(env, "clubPosts", list);
    return jsonResponse({ ok: true });
  }

  if (action === "challenge-chat") {
    const challenges = await gRead(env, "leagueChallenges");
    const challenge = (Array.isArray(challenges) ? challenges : []).find(item => item && item.id === body.challengeId);
    if (!challenge) return jsonResponse({ error: "Desafío no encontrado" }, 404);
    if (![challenge.creatorUserId, challenge.acceptedBy].includes(account.id)) {
      return jsonResponse({ error: "No participas en este desafío" }, 403);
    }
    const chat = await ensureChallengeChat(env, challenge);
    if (!chat) return jsonResponse({ error: "El desafío todavía no tiene dos jugadores" }, 409);
    return jsonResponse({ chatId: chat.id }, 200);
  }

  return jsonResponse({ error: "Acción no válida" }, 400);
}
