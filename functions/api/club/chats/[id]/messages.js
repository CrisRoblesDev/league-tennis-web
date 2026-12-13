import { gRead, gWrite, requireAuth, jsonResponse } from "../../../../_helpers.js";

const MAX_MESSAGES = 200;
const MAX_TEXT = 1000;

async function currentAccount(request, env) {
  const userId = await requireAuth(request, env);
  if (!userId) return null;
  const users = await gRead(env, "users");
  const user = (Array.isArray(users) ? users : []).find(item => item && item.id === userId);
  if (!user) return null;
  return { id: user.id, name: user.name || "Jugador", photo: user.photo || "", role: user.role || "user" };
}

function memberSummary(ids, userById) {
  return (Array.isArray(ids) ? ids : []).map(id => {
    const user = userById.get(id) || {};
    return { id, name: user.name || "Jugador", photo: user.photo || "" };
  });
}

async function loadChat(env, chatId, account) {
  const chats = await gRead(env, "clubChats");
  const list = Array.isArray(chats) ? chats : [];
  const chat = list.find(item => item && item.id === chatId);
  if (!chat) return { error: jsonResponse({ error: "Chat no encontrado" }, 404) };
  if (!Array.isArray(chat.members) || !chat.members.includes(account.id)) {
    return { error: jsonResponse({ error: "Chat no encontrado" }, 404) };
  }
  return { chat, list };
}

export async function onRequestGet({ request, env, params }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para ver el chat" }, 401);
  const loaded = await loadChat(env, params.id, account);
  if (loaded.error) return loaded.error;
  const { chat } = loaded;
  const [messages, users] = await Promise.all([gRead(env, "clubMessages"), gRead(env, "users")]);
  const userById = new Map((Array.isArray(users) ? users : []).map(user => [user.id, user]));
  const list = (Array.isArray(messages) ? messages : [])
    .filter(message => message && message.chatId === chat.id)
    .sort((left, right) => String(left.created || "").localeCompare(String(right.created || "")))
    .slice(-MAX_MESSAGES);
  return jsonResponse({
    chat: {
      id: chat.id,
      kind: chat.kind || "direct",
      title: chat.title || "",
      challengeId: chat.challengeId || null,
      members: memberSummary(chat.members, userById)
    },
    messages: list
  });
}

export async function onRequestPost({ request, env, params }) {
  const account = await currentAccount(request, env);
  if (!account) return jsonResponse({ error: "Inicia sesión para escribir" }, 401);
  const loaded = await loadChat(env, params.id, account);
  if (loaded.error) return loaded.error;
  const { chat, list } = loaded;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  const text = typeof body?.text === "string" ? body.text.replace(/\r\n/g, "\n").trim().slice(0, MAX_TEXT) : "";
  if (!text) return jsonResponse({ error: "Escribe un mensaje" }, 400);

  const message = {
    id: `message-${crypto.randomUUID()}`,
    chatId: chat.id,
    userId: account.id,
    name: account.name,
    photo: account.photo || "",
    text,
    created: new Date().toISOString()
  };
  const messages = await gRead(env, "clubMessages");
  const all = Array.isArray(messages) ? messages : [];
  all.push(message);
  await gWrite(env, "clubMessages", all);

  chat.lastMessage = text.slice(0, 140);
  chat.lastAuthorId = account.id;
  chat.lastAt = message.created;
  chat.updated = message.created;
  chat.reads = { ...(chat.reads || {}), [account.id]: message.created };
  await gWrite(env, "clubChats", list);

  return jsonResponse({ message }, 201);
}
