import test from "node:test";
import assert from "node:assert/strict";
import { setSessionResp } from "../functions/_helpers.js";
import { onRequestGet as getClub, onRequestPost as postClub } from "../functions/api/club/index.js";
import { onRequestGet as getChats, onRequestPost as postChats } from "../functions/api/club/chats/index.js";
import { onRequestGet as getMessages, onRequestPost as postMessages } from "../functions/api/club/chats/[id]/messages.js";
import { onRequestPost as postUpload } from "../functions/api/club/uploads.js";

const env = {
  GITHUB_TOKEN: "test-token",
  GITHUB_OWNER: "test-owner",
  GITHUB_REPO: "test-repo",
  GITHUB_BRANCH: "master",
  SESSION_SECRET: "club-test-session-secret-with-32-plus-chars"
};

const users = [
  { id: "u1", name: "Ana", role: "member", photo: "" },
  { id: "u2", name: "Bruno", role: "member", photo: "" },
  { id: "u3", name: "Admin", role: "admin", photo: "" },
  { id: "u5", name: "Nuevo", role: "user", photo: "" }
];

const challenge = {
  id: "ch1",
  creatorUserId: "u1",
  acceptedBy: "u2",
  status: "accepted",
  created: "2026-12-01T10:00:00.000Z"
};

function seed(extra = {}) {
  const data = {
    "users.json": users,
    "players.json": [],
    "challenges.json": [challenge],
    "clubPosts.json": [],
    "clubChats.json": [],
    "clubMessages.json": [],
    ...extra
  };
  const files = new Map(Object.entries(data).map(([name, value]) => [name, JSON.stringify(value)]));
  const fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname !== "api.github.com") return Response.json({ message: "Unexpected request" }, { status: 500 });
    const match = url.pathname.match(/\/contents\/data\/(.+)$/);
    if (!match) {
      if (url.pathname.match(/\/repos\/[^/]+\/[^/]+\/?$/)) return Response.json({ name: "test-repo" });
      if (url.pathname.match(/\/repos\/[^/]+\/[^/]+\/branches\//)) return Response.json({ name: "master" });
      return Response.json({ message: "Unexpected request" }, { status: 500 });
    }
    const name = match[1];
    if (options.method === "PUT") {
      const body = JSON.parse(options.body);
      files.set(name, Buffer.from(body.content, "base64").toString("utf8"));
      return Response.json({ ok: true }, { status: 200 });
    }
    const value = files.get(name);
    if (!value) return Response.json({ message: "Not Found" }, { status: 404 });
    return Response.json({ sha: `sha-${name}`, content: Buffer.from(value).toString("base64") });
  };
  return { files, fetch };
}

async function withStore(store, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = store.fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

async function cookieFor(userId) {
  const request = new Request("https://league.example/api/test");
  const response = await setSessionResp({ userId }, env, request);
  return response.headers.get("Set-Cookie").split(";")[0];
}

function req(url, method = "GET", cookie, body) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
}

let filesRef = null;

function read(name) {
  return JSON.parse(filesRef.get(name) || "[]");
}

async function setup(extra) {
  const store = seed(extra);
  filesRef = store.files;
  return store;
}

test("Club: requiere sesión y membresía", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const anonymous = await getClub({ request: req("https://league.example/api/club"), env });
    assert.equal(anonymous.status, 401);

    const plainCookie = await cookieFor("u5");
    const plain = await getClub({ request: req("https://league.example/api/club", "GET", plainCookie), env });
    assert.equal(plain.status, 403);
    const payload = await plain.json();
    assert.match(payload.error, /miembros de la liga/);
  });
});

test("Club: feed decorado con me gusta, comentarios y permisos", async () => {
  const store = await setup({
    "clubPosts.json": [
      { id: "a", kind: "post", authorUserId: "u1", authorName: "Ana", authorPhoto: "", text: "Hola", image: null, pinned: false, likes: ["u2"], comments: [], created: "2026-12-02T10:00:00.000Z" },
      { id: "b", kind: "news", authorUserId: "u3", authorName: "Admin", text: "Torneo", image: null, pinned: true, likes: [], comments: [], created: "2026-12-01T10:00:00.000Z" }
    ]
  });
  await withStore(store, async () => {
    const memberCookie = await cookieFor("u2");
    const response = await getClub({ request: req("https://league.example/api/club", "GET", memberCookie), env });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.isAdmin, false);
    assert.equal(data.me.id, "u2");
    assert.deepEqual(data.posts.map(post => post.id), ["b", "a"]);
    const post = data.posts.find(item => item.id === "a");
    assert.equal(post.likeCount, 1);
    assert.equal(post.likedByMe, true);
    assert.equal(post.canDelete, false);
    assert.equal(post.canPin, false);
    assert.equal(post.likes, undefined);

    const adminCookie = await cookieFor("u3");
    const admin = await (await getClub({ request: req("https://league.example/api/club", "GET", adminCookie), env })).json();
    assert.equal(admin.isAdmin, true);
    assert.equal(admin.posts.find(item => item.id === "a").canPin, true);
  });
});

test("Club: publicar, reaccionar y comentar", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const cookie = await cookieFor("u1");
    const empty = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "post", text: "  " }), env });
    assert.equal(empty.status, 400);

    const created = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "post", text: "Primer post" }), env });
    assert.equal(created.status, 201);
    const { post } = await created.json();
    assert.equal(post.authorName, "Ana");
    assert.equal(post.likeCount, 0);

    const external = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "post", text: "foto", image: "https://evil.example/x.png" }), env });
    assert.equal((await external.json()).post.image, null);

    const liked = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "like", postId: post.id }), env });
    assert.equal((await liked.json()).post.likedByMe, true);
    const unliked = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "like", postId: post.id }), env });
    assert.equal((await unliked.json()).post.likeCount, 0);

    const commented = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "comment", postId: post.id, text: "¡Vamos!" }), env });
    const commentedPost = (await commented.json()).post;
    assert.equal(commentedPost.comments.length, 1);
    assert.equal(commentedPost.comments[0].name, "Ana");
  });
});

test("Club: noticias y fijado solo para administración", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const memberCookie = await cookieFor("u1");
    const forbidden = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "news", text: "No" }), env });
    assert.equal(forbidden.status, 403);

    const adminCookie = await cookieFor("u3");
    const news = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "news", text: "Inscripciones abiertas", pinned: true }), env });
    assert.equal(news.status, 201);
    const created = (await news.json()).post;
    assert.equal(created.kind, "news");
    assert.equal(created.pinned, true);

    const memberPin = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "pin", postId: created.id, pinned: false }), env });
    assert.equal(memberPin.status, 403);

    const unpin = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "pin", postId: created.id, pinned: false }), env });
    assert.equal((await unpin.json()).post.pinned, false);
  });
});

test("Club: editar publicaciones propias o desde administración", async () => {
  const posts = [
    { id: "mine", kind: "post", authorUserId: "u1", authorName: "Ana", authorPhoto: "", text: "Texto viejo", image: null, likes: [], comments: [], pinned: false, created: "2026-12-02T10:00:00.000Z" },
    { id: "other", kind: "post", authorUserId: "u2", authorName: "Bruno", authorPhoto: "", text: "Otra", image: null, likes: [], comments: [], pinned: false, created: "2026-12-02T11:00:00.000Z" }
  ];
  const store = await setup({ "clubPosts.json": posts });
  await withStore(store, async () => {
    const memberCookie = await cookieFor("u1");
    const adminCookie = await cookieFor("u3");

    const own = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "edit", postId: "mine", text: "Texto nuevo" }), env });
    assert.equal(own.status, 200);
    const edited = (await own.json()).post;
    assert.equal(edited.text, "Texto nuevo");
    assert.equal(edited.canEdit, true);
    assert.ok(edited.edited);

    const foreign = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "edit", postId: "other", text: "hack" }), env });
    assert.equal(foreign.status, 403);

    const adminEdit = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "edit", postId: "other", text: "Ajustada por admin", linkUrl: "/#ranking", linkLabel: "Ranking" }), env });
    assert.equal(adminEdit.status, 200);
    const adminPost = (await adminEdit.json()).post;
    assert.equal(adminPost.text, "Ajustada por admin");
    assert.equal(adminPost.linkUrl, "/#ranking");
    assert.equal(adminPost.linkLabel, "Ranking");

    const badLink = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "edit", postId: "other", text: "x", linkUrl: "javascript:alert(1)" }), env });
    assert.equal(badLink.status, 400);

    const empty = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "edit", postId: "mine", text: "", image: null }), env });
    assert.equal(empty.status, 400);

    const missing = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "edit", postId: "nope", text: "x" }), env });
    assert.equal(missing.status, 404);
  });
});

test("Club: enlaces en publicaciones solo desde administración", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const adminCookie = await cookieFor("u3");
    const memberCookie = await cookieFor("u1");

    const external = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "news", text: "Afiche Pink", linkUrl: "https://www.aventuratenisleague.com", linkLabel: "Inscribirme al Pink", pinned: true }), env });
    assert.equal(external.status, 201);
    const created = (await external.json()).post;
    assert.equal(created.linkUrl, "https://www.aventuratenisleague.com");
    assert.equal(created.linkLabel, "Inscribirme al Pink");

    const internal = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "news", text: "Ver ranking", linkUrl: "/#ranking", linkLabel: "Ranking" }), env });
    assert.equal(internal.status, 201);
    assert.equal((await internal.json()).post.linkUrl, "/#ranking");

    const invalid = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "news", text: "Malo", linkUrl: "javascript:alert(1)" }), env });
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /enlace/i);

    const memberPost = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "post", text: "Hola", linkUrl: "https://spam.example", linkLabel: "spam" }), env });
    assert.equal(memberPost.status, 201);
    const memberCreated = (await memberPost.json()).post;
    assert.equal(memberCreated.linkUrl, null);
    assert.equal(memberCreated.linkLabel, "");

    const list = await getClub({ request: req("https://league.example/api/club", "GET", adminCookie), env });
    const posts = (await list.json()).posts;
    const seeded = posts.find(post => post.id === created.id);
    assert.equal(seeded.linkUrl, "https://www.aventuratenisleague.com");
    assert.equal(seeded.linkLabel, "Inscribirme al Pink");
  });
});

test("Club: eliminar publicaciones propias o desde administración", async () => {
  const posts = [
    { id: "own", kind: "post", authorUserId: "u1", authorName: "Ana", text: "mía", likes: [], comments: [], pinned: false, created: "2026-12-02T10:00:00.000Z" },
    { id: "other", kind: "post", authorUserId: "u2", authorName: "Bruno", text: "otra", likes: [], comments: [], pinned: false, created: "2026-12-02T11:00:00.000Z" }
  ];
  const store = await setup({ "clubPosts.json": posts });
  await withStore(store, async () => {
    const memberCookie = await cookieFor("u1");
    const foreign = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "delete", postId: "other" }), env });
    assert.equal(foreign.status, 403);
    const own = await postClub({ request: req("https://league.example/api/club", "POST", memberCookie, { action: "delete", postId: "own" }), env });
    assert.equal(own.status, 200);

    const adminCookie = await cookieFor("u3");
    const adminDelete = await postClub({ request: req("https://league.example/api/club", "POST", adminCookie, { action: "delete", postId: "other" }), env });
    assert.equal(adminDelete.status, 200);
    assert.equal(read("clubPosts.json").length, 0);
  });
});

test("Club: chat de desafío creado al aceptar y recuperable", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const outsiderCookie = await cookieFor("u3");
    const denied = await postClub({ request: req("https://league.example/api/club", "POST", outsiderCookie, { action: "challenge-chat", challengeId: "ch1" }), env });
    assert.equal(denied.status, 403);

    const cookie = await cookieFor("u1");
    const first = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "challenge-chat", challengeId: "ch1" }), env });
    assert.equal(first.status, 200);
    const { chatId } = await first.json();
    assert.match(chatId, /^chat-/);

    const again = await postClub({ request: req("https://league.example/api/club", "POST", cookie, { action: "challenge-chat", challengeId: "ch1" }), env });
    assert.equal((await again.json()).chatId, chatId);

    const chats = read("clubChats.json");
    assert.equal(chats.length, 1);
    assert.equal(chats[0].kind, "challenge");
    assert.deepEqual(chats[0].members, ["u1", "u2"]);
  });
});

test("Club: chats directos, no leídos y mensajes", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const ana = await cookieFor("u1");
    const bruno = await cookieFor("u2");

    const self = await postChats({ request: req("https://league.example/api/club/chats", "POST", ana, { action: "open", userId: "u1" }), env });
    assert.equal(self.status, 400);

    const opened = await postChats({ request: req("https://league.example/api/club/chats", "POST", ana, { action: "open", userId: "u2" }), env });
    assert.equal(opened.status, 201);
    const chat = (await opened.json()).chat;
    assert.equal(chat.peer.name, "Bruno");

    const reopened = await postChats({ request: req("https://league.example/api/club/chats", "POST", ana, { action: "open", userId: "u2" }), env });
    assert.equal((await reopened.json()).chat.id, chat.id);
    assert.equal(read("clubChats.json").length, 1);

    const list = await (await getChats({ request: req("https://league.example/api/club/chats", "GET", ana), env })).json();
    assert.equal(list.chats.length, 1);
    assert.deepEqual(list.players.map(player => player.id).sort(), ["u2", "u3"]);

    const sent = await postMessages({
      request: req(`https://league.example/api/club/chats/${chat.id}/messages`, "POST", bruno, { text: "¿Jugamos el sábado?" }),
      env,
      params: { id: chat.id }
    });
    assert.equal(sent.status, 201);

    const emptyMessage = await postMessages({
      request: req(`https://league.example/api/club/chats/${chat.id}/messages`, "POST", bruno, { text: "   " }),
      env,
      params: { id: chat.id }
    });
    assert.equal(emptyMessage.status, 400);

    const anaList = await (await getChats({ request: req("https://league.example/api/club/chats", "GET", ana), env })).json();
    assert.equal(anaList.chats[0].unread, 1);
    assert.match(anaList.chats[0].lastMessage, /sábado/);

    const thread = await (await getMessages({
      request: req(`https://league.example/api/club/chats/${chat.id}/messages`, "GET", ana),
      env,
      params: { id: chat.id }
    })).json();
    assert.equal(thread.messages.length, 1);
    assert.equal(thread.messages[0].name, "Bruno");

    const outsider = await cookieFor("u3");
    const forbidden = await getMessages({
      request: req(`https://league.example/api/club/chats/${chat.id}/messages`, "GET", outsider),
      env,
      params: { id: chat.id }
    });
    assert.equal(forbidden.status, 404);

    const readChat = await postChats({ request: req("https://league.example/api/club/chats", "POST", ana, { action: "read", chatId: chat.id }), env });
    assert.equal(readChat.status, 200);
    const afterRead = await (await getChats({ request: req("https://league.example/api/club/chats", "GET", ana), env })).json();
    assert.equal(afterRead.chats[0].unread, 0);
  });
});

test("Club: subida de imágenes valida formato y tamaño", async () => {
  const store = await setup();
  await withStore(store, async () => {
    const anonymous = await postUpload({ request: req("https://league.example/api/club/uploads", "POST", null, { image: "data:image/png;base64,AAAA" }), env });
    assert.equal(anonymous.status, 401);

    const cookie = await cookieFor("u1");
    const invalid = await postUpload({ request: req("https://league.example/api/club/uploads", "POST", cookie, { image: "https://example.com/a.png" }), env });
    assert.equal(invalid.status, 400);

    const png = `data:image/png;base64,${Buffer.alloc(400, 1).toString("base64")}`;
    const ok = await postUpload({ request: req("https://league.example/api/club/uploads", "POST", cookie, { image: png }), env });
    assert.equal(ok.status, 201);
    assert.match((await ok.json()).url, /^\/api\/uploads\/.+\.png$/);

    const big = `data:image/jpeg;base64,${"A".repeat(1300000)}`;
    const tooBig = await postUpload({ request: req("https://league.example/api/club/uploads", "POST", cookie, { image: big }), env });
    assert.equal(tooBig.status, 400);
  });
});
