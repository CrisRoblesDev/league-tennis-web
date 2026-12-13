import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const html = read("public/index.html");
const adminHtml = read("public/admin.html");
const clubHtml = read("public/club.html");
const clubJs = read("public/club.js");
const clubCss = read("public/club.css");
const i18n = read("public/i18n.js");
const seedPosts = JSON.parse(read("data/clubPosts.json"));

// Devuelve el CSS fuera de los @media, para comprobar que cada clase tiene estilos base.
function baseCss(css) {
  let index = 0;
  let base = "";
  while (index < css.length) {
    if (css.startsWith("@media", index)) {
      const open = css.indexOf("{", index);
      let depth = 1;
      let cursor = open + 1;
      while (depth && cursor < css.length) {
        if (css[cursor] === "{") depth += 1;
        else if (css[cursor] === "}") depth -= 1;
        cursor += 1;
      }
      index = cursor;
      continue;
    }
    base += css[index];
    index += 1;
  }
  return base;
}

function usedClasses(source) {
  const names = new Set();
  for (const match of source.matchAll(/class="([^"]*)"/g)) {
    for (const token of match[1].replace(/\$\{[^}]*\}/g, " ").split(/\s+/)) {
      if (/^club-[a-z0-9-]+$/.test(token)) names.add(token);
    }
  }
  return names;
}


test("Club: página independiente con navegación propia", () => {
  assert.match(clubHtml, /<body class="club-page" data-page="club">/);
  assert.match(clubHtml, /id="clubApp"/);
  assert.match(clubHtml, /club\.css\?v=6/);
  assert.match(clubHtml, /club\.js\?v=8/);
  assert.match(clubHtml, /main\.js\?v=/);
  assert.match(clubHtml, /href="\/club\.html" aria-label="CLUB"[^>]*aria-current="page"/);
  // El inicio ya no embebe la sección del Club.
  assert.doesNotMatch(html, /id="club"/);
  assert.doesNotMatch(html, /club\.js\?v=/);
  assert.doesNotMatch(html, /club\.css\?v=/);
  assert.match(html, /href="\/club\.html" aria-label="CLUB"/);
  assert.match(adminHtml, /href="\/club\.html" aria-label="CLUB"/);
  // La página mantiene las ventanas de sesión y perfil.
  assert.match(clubHtml, /id="loginModal"/);
  assert.match(clubHtml, /id="profileEditModal"/);
  assert.match(clubHtml, /id="clubModal"/);
  assert.match(clubHtml, /id="clubLightbox"/);
});

test("Club: feed, noticias, chats, perfil y ranking general", () => {
  for (const tab of ['["feed", "Club"', '["news", "Noticias"', '["chats", "Chats"', '["me", "Mi perfil"']) {
    assert.ok(clubJs.includes(tab), `falta la pestaña ${tab}`);
  }
  assert.match(clubJs, /data-club-tab="\$\{key\}"/);
  assert.match(clubJs, /clubPostForm/);
  assert.match(clubJs, /clubNewsForm/);
  assert.match(clubJs, /clubChatForm/);
  assert.match(clubJs, /data-club-pin/);
  assert.match(clubJs, /data-club-like/);
  assert.match(clubJs, /data-club-comment-form/);
  assert.match(clubJs, /data-club-profile/);
  assert.match(clubJs, /Ranking general/);
  assert.match(clubJs, /club-rank-item/);
  // Ya no existe la franja tipo historias que no abría nada.
  assert.doesNotMatch(clubJs, /membersStrip|club-members/);
  assert.doesNotMatch(clubCss, /club-member/);
});

test("Club: las X cierran las ventanas y el buscador de chats filtra", () => {
  assert.match(clubJs, /data-club-close-modal/);
  assert.match(clubJs, /document\.addEventListener\("click", event => \{\s*if \(event\.target\.closest\("\[data-club-close-modal\]"\)\)/);
  assert.match(clubJs, /club-lightbox-close/);
  assert.match(clubJs, /clubChatSearch/);
  assert.match(clubCss, /html\.club-modal-open/);
});

test("Club: los botones dentro de las ventanas funcionan (mensajes, perfil, fotos)", () => {
  // El delegado principal escucha en document para alcanzar #clubModal (fuera de #clubApp).
  assert.match(clubJs, /document\.addEventListener\("click", event => \{\s*const target = event\.target\.closest\(CLICK_SELECTOR\);/);
  assert.doesNotMatch(clubJs, /host\.addEventListener\("click"/);
  assert.match(clubJs, /target\.dataset\.clubStartChat\b/);
  assert.match(clubJs, /async function startChat\(userId\)/);
  assert.match(clubJs, /body: JSON\.stringify\(\{ action: "open", userId \}\)/);
  assert.match(clubJs, /target\.dataset\.clubEditProfile/);
  assert.match(clubJs, /target\.dataset\.clubPhoto/);
});

test("Club: se pueden editar publicaciones desde el feed y el perfil", () => {
  assert.match(clubJs, /data-club-edit="\$\{esc\(post\.id\)\}"/);
  assert.match(clubJs, /function openPostEditor\(postId\)/);
  assert.match(clubJs, /id="clubEditForm"/);
  assert.match(clubJs, /action: "edit"/);
  assert.match(clubJs, /club-profile-posts/);
  assert.match(clubJs, /canEdit/);
  assert.match(clubCss, /\.club-editor-box \{/);
  assert.match(clubCss, /\.club-edit-form textarea \{/);
  assert.match(clubCss, /\.club-profile-post \{/);
  assert.match(clubJs, /retriedImages/);
  assert.match(clubJs, /retry=\$\{Date\.now\(\)\}/);
});

test("Club: cada clase usada tiene estilos base (nada de iconos gigantes)", () => {
  const base = baseCss(clubCss);
  const missing = [...usedClasses(clubJs + clubHtml)].filter(name => !base.includes(`.${name}`));
  assert.deepEqual(missing, []);
  for (const extra of ["club-post-link-icon", "club-post-link-text", "club-post-link-arrow", "c-side-arrow"]) {
    assert.ok(base.includes(`.${extra}`), `falta el estilo base de ${extra}`);
  }
  assert.match(base, /\.club-post-link-icon svg \{ width: 14px; height: 14px; display: block; \}/);
  assert.match(base, /\.club-post-link \{[^}]*text-decoration: none;/);
  assert.match(base, /\.club-toast-note \{[^}]*position: fixed;/);
  assert.match(base, /\.club-toast-note\[hidden\] \{ display: none !important; \}/);
});

test("Club: la administración puede adjuntar enlaces a las publicaciones", () => {
  assert.match(clubJs, /link: '<path/);
  assert.match(clubJs, /function normalizeLink/);
  assert.match(clubJs, /club-composer-link/);
  assert.match(clubJs, /name="linkUrl"/);
  assert.match(clubJs, /name="linkLabel"/);
  assert.match(clubJs, /club-post-link/);
  assert.match(clubJs, /rel="noopener noreferrer"/);
  assert.match(clubCss, /\.club-post-link \{/);
  assert.match(clubCss, /\.club-composer-link \{/);
});

test("Club: afiches fijados de la administración en el feed", () => {
  assert.equal(seedPosts.length, 5);
  for (const post of seedPosts) {
    assert.equal(post.kind, "news");
    assert.equal(post.pinned, true);
    assert.equal(post.authorName, "Administración");
    assert.match(post.image, /^\/images\/club\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(`public${post.image}`), `falta ${post.image}`);
    assert.ok(post.linkUrl.startsWith("/#") || post.linkUrl.startsWith("https://"), post.linkUrl);
    assert.ok(post.linkLabel.length > 0 && post.linkLabel.length <= 40);
  }
  const images = seedPosts.map(post => post.image);
  assert.equal(new Set(images).size, 5);
});

test("Club: usa rutas relativas y comprime imágenes antes de subir", () => {
  assert.match(clubJs, /"\/api\/club"/);
  assert.match(clubJs, /\/api\/club\/chats/);
  assert.match(clubJs, /\/api\/club\/uploads/);
  assert.doesNotMatch(clubJs, /http:\/\/localhost/);
  assert.doesNotMatch(clubJs, /127\.0\.0\.1/);
  assert.match(clubJs, /toDataURL\("image\/jpeg"/);
  assert.match(clubJs, /credentials: "include"/);
});

test("Club: estilos responsive para escritorio y móvil", () => {
  assert.match(clubCss, /\.club-layout/);
  assert.match(clubCss, /\.club-chat-layout/);
  assert.match(clubCss, /@media \(max-width: 1023px\)/);
  assert.match(clubCss, /@media \(max-width: 560px\)/);
  assert.match(clubCss, /\.club-modal\[hidden\]/);
  assert.match(clubCss, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(clubCss, /safe-area-inset-bottom/);
  assert.match(clubCss, /prefers-reduced-motion/);
});

test("Club: traducciones para los idiomas soportados", () => {
  assert.match(i18n, /"Noticias": "News"/);
  assert.match(i18n, /"Chats": "Chats"/);
  assert.match(i18n, /"Noticias": "Новости"/);
  assert.match(i18n, /"Noticias": "חדשות"/);
  assert.match(i18n, /"Fijar arriba": "Pin to top"/);
});
