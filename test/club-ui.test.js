import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const html = read("public/index.html");
const adminHtml = read("public/admin.html");
const clubJs = read("public/club.js");
const clubCss = read("public/club.css");
const i18n = read("public/i18n.js");

test("Club: sección pública con navegación y assets", () => {
  assert.match(html, /id="club"/);
  assert.match(html, /class="section club-section"/);
  assert.match(html, /club\.css\?v=2/);
  assert.match(html, /club\.js\?v=2/);
  assert.match(html, /id="clubApp"/);
  assert.match(html, /href="#club"/);
  assert.match(adminHtml, /href="\/#club"/);
  // El script del Club se carga después de main.js para usar sus modales.
  assert.ok(html.indexOf("main.js?v=") < html.indexOf("club.js?v=2"));
});

test("Club: UI con pestañas, feed, noticias, chats y perfil", () => {
  for (const tab of ['["feed", "Club"', '["news", "Noticias"', '["chats", "Chats"', '["me", "Mi perfil"']) {
    assert.ok(clubJs.includes(tab), `falta la pestaña ${tab}`);
  }
  assert.match(clubJs, /data-club-tab="\$\{key\}"/);
  assert.match(clubJs, /clubPostForm/);
  assert.match(clubJs, /clubNewsForm/);
  assert.match(clubJs, /clubChatForm/);
  assert.match(clubJs, /data-club-pin/);
  assert.match(clubJs, /club-hero|club-bar/);
  assert.match(clubJs, /data-club-like/);
  assert.match(clubJs, /data-club-comment-form/);
  assert.match(clubJs, /data-club-profile/);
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
});

test("Club: traducciones para los idiomas soportados", () => {
  assert.match(i18n, /"Noticias": "News"/);
  assert.match(i18n, /"Chats": "Chats"/);
  assert.match(i18n, /"Noticias": "Новости"/);
  assert.match(i18n, /"Noticias": "חדשות"/);
  assert.match(i18n, /"Fijar arriba": "Pin to top"/);
});
