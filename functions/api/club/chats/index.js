import { gRead, gWrite, requireAuth, jsonResponse } from "../../../_helpers.js";


async function currentAccount(request, env) {
  const userId = await requireAuth(request, env);
  if (!userId) return null;
  const users = await gRead(env, "users");
  const user = (Array.isArray(users) ? users : []).find(item => item && item.id === userId);
  if (!user) return null;
  return { id: user.id, name: user.name || "Jugador", photo: user.photo || "", role: user.role || "user" };
}

function memberSummary(ids, userById) {
  return ids.map(id => {
    const user = userById.get(id) || {};
    return { id, name: user.name || "Jugador", photo: user.photo || "" };
  });
}

function unreadCount(chat, userId, messages) {
  const since = chat.reads?.[userId] || chat.created || "";
  return messages.filter(message => message.chatId === chat.id &&
    message.userId !== userId &&
    String(message.created || "") > String(since)).length;
}

function decorateChat(chat, account, userById, messages) {
  const members = Array.isArray(chat.members) ? chat.members : [];
  const others = members.filter(id => id !== account.id);
  return {
    id: chat.id,
    kind: chat.kind || "direct",
    title: chat.title || "",
    challengeId: chat.challengeId || null,
    members: memberSummary(members, userById),
    peer: others.length ? memberSummary([others[0]], userById)[0] : null,
    lastMessage: chat.lastMessage || "",
    lastAt: chat.lastAt || chat.updated || chat.created || "",
    unread: unreadCount(chat, account.id, messages)
  };
}

export async function onRequestGet({ request, env }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para ver tus chats" }, 401);
  const [chats, messages, users] = await Promise.all([
    gRead(env, "clubChats"),
    gRead(env, "clubMessages"),
    gRead(env, "users")
  ]);
  const list = Array.isArray(chats) ? chats : [];
  const allMessages = Array.isArray(messages) ? messages : [];
  const userById = new Map((Array.isArray(users) ? users : []).map(user => [user.id, user]));
  const mine = list
    .filter(chat => chat && Array.isArray(chat.members) && chat.members.includes(account.id))
    .map(chat => decorateChat(chat, account, userById, allMessages))
    .sort((left, right) => String(right.lastAt || "").localeCompare(String(left.lastAt || "")));
  // Jugadores disponibles para iniciar una conversación directa.
  const players = (Array.isArray(users) ? users : [])
    .filter(user => user && user.id !== account.id && ["member", "admin"].includes(user.role))
    .map(user => ({ id: user.id, name: user.name || "Jugador", photo: user.photo || "" }))
    .sort((left, right) => left.name.localeCompare(right.name));
  return jsonResponse({ chats: mine, players, me: account });
}

export async function onRequestPost({ request, env }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para usar los chats" }, 401);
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

  const chats = await gRead(env, "clubChats");
  const list = Array.isArray(chats) ? chats : [];

  if (action === "open") {
    const otherId = typeof body.userId === "string" ? body.userId : "";
    if (!otherId || otherId === account.id) return jsonResponse({ error: "Elige otro jugador" }, 400);
    const users = await gRead(env, "users");
    const other = (Array.isArray(users) ? users : []).find(user => user && user.id === otherId);
    if (!other) return jsonResponse({ error: "Jugador no encontrado" }, 404);
    const existing = list.find(chat => chat && chat.kind !== "challenge" &&
      Array.isArray(chat.members) && chat.members.length === 2 &&
      chat.members.includes(account.id) && chat.members.includes(otherId));
    if (existing) {
      const messages = await gRead(env, "clubMessages");
      const userById = new Map((Array.isArray(users) ? users : []).map(user => [user.id, user]));
      return jsonResponse({ chat: decorateChat(existing, account, userById, Array.isArray(messages) ? messages : []) });
    }
    const now = new Date().toISOString();
    const chat = {
      id: `chat-${crypto.randomUUID()}`,
      kind: "direct",
      challengeId: null,
      members: [account.id, otherId],
      title: "",
      created: now,
      updated: now,
      lastMessage: "",
      lastAuthorId: null,
      reads: { [account.id]: now }
    };
    list.push(chat);
    await gWrite(env, "clubChats", list);
    const userById = new Map((Array.isArray(users) ? users : []).map(user => [user.id, user]));
    return jsonResponse({ chat: decorateChat(chat, account, userById, []) }, 201);
  }

  if (action === "read") {
    const chat = list.find(item => item && item.id === body.chatId);
    if (!chat || !Array.isArray(chat.members) || !chat.members.includes(account.id)) {
      return jsonResponse({ error: "Chat no encontrado" }, 404);
    }
    chat.reads = { ...(chat.reads || {}), [account.id]: new Date().toISOString() };
    await gWrite(env, "clubChats", list);
    return jsonResponse({ ok: true });
  }

  if (action === "delete") {
    const index = list.findIndex(item => item && item.id === body.chatId);
    if (index < 0) return jsonResponse({ error: "Chat no encontrado" }, 404);
    const chat = list[index];
    if (chat.kind === "challenge") {
      return jsonResponse({ error: "Los chats de desafío se conservan para el historial del partido" }, 409);
    }
    if (!Array.isArray(chat.members) || !chat.members.includes(account.id)) {
      return jsonResponse({ error: "Chat no encontrado" }, 404);
    }
    list.splice(index, 1);
    await gWrite(env, "clubChats", list);
    const messages = await gRead(env, "clubMessages");
    const remaining = (Array.isArray(messages) ? messages : []).filter(message => message.chatId !== chat.id);
    await gWrite(env, "clubMessages", remaining);
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: "Acción no válida" }, 400);
}
