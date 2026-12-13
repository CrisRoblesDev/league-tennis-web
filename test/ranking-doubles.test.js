import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setSessionResp } from "../functions/_helpers.js";
import { onRequestPatch as updateAdminPlayer } from "../functions/api/admin/players.js";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../public/main.js", import.meta.url), "utf8");

test("el ranking público abre en General y ofrece pestañas de categoría", () => {
  const tabs = html.match(/<div class="ranking-category-tabs"[\s\S]*?<\/div>/)?.[0] || "";
  assert.match(tabs, /class="active" data-ranking-category=""[^>]*>General/);
  assert.match(tabs, /data-ranking-category="singles"[^>]*>Singles/);
  assert.match(tabs, /data-ranking-category="dobles"[^>]*>Dobles/);
  assert.doesNotMatch(tabs, /class="active" data-ranking-category="dobles"/, "Dobles no debe abrir activo");
  assert.match(tabs, /data-ranking-category="dobles_mixtos"[^>]*>Dobles Mixtos/);
  assert.doesNotMatch(html, /id="categoryFilter"/, "el selector duplicaba las pestañas");
  assert.match(main, /let rankingCategory = "";/);
  assert.match(main, /function setRankingCategory\(value\) \{[\s\S]*?rankingCategory = value;/);
  assert.match(main, /rankingViewForCategory\(rankingData, rankingCategory\)/);
});

test("el ranking admin filtra por categoría y permite asignar Dobles desde la tabla", () => {
  assert.match(main, /id="adminRankingCategory" onchange="renderAdminRanking\(\)"/);
  assert.match(main, /getElementById\("adminRankingCategory"\)\?\.value/);
  assert.match(main, /onchange="saveRankingCategory\(this\)"/);
  assert.match(main, /function saveRankingCategory\(select\) \{[\s\S]*?body: JSON\.stringify\(\{ playerId, updates: \{ category \} \}\)/);
});

test("el API admin persiste la categoría dobles de un jugador", async () => {
  const files = new Map([
    ["users.json", JSON.stringify([
      { id: "admin-1", name: "Admin", email: "admin@example.com", password: "hash", role: "admin" }
    ])],
    ["players.json", JSON.stringify([
      { id: "p1", userId: "u1", name: "Ana", level: "4.0", zone: "Aventura / Sunny Isles", category: "singles" }
    ])]
  ]);
  const env = {
    GITHUB_TOKEN: "test-token",
    GITHUB_OWNER: "test-owner",
    GITHUB_REPO: "test-repo",
    GITHUB_BRANCH: "master",
    SESSION_SECRET: "doubles-ranking-test-session-secret-32",
    ADMIN_EMAIL: "admin@example.com"
  };
  const githubFetch = async (input, options = {}) => {
    const url = new URL(input);
    const match = url.pathname.match(/\/contents\/data\/([^/]+)$/);
    if (options.method === "PUT" && match) {
      files.set(match[1], Buffer.from(JSON.parse(options.body).content, "base64").toString("utf8"));
      return Response.json({ ok: true });
    }
    if (match && files.has(match[1])) {
      return Response.json({ sha: `sha-${match[1]}`, content: Buffer.from(files.get(match[1])).toString("base64") });
    }
    return Response.json({ message: "Not Found" }, { status: 404 });
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = githubFetch;
  try {
    const session = await setSessionResp(
      { userId: "admin-1", user: { id: "admin-1", role: "admin" } },
      env,
      new Request("https://league.example")
    );
    const cookie = session.headers.get("Set-Cookie").split(";")[0];
    const response = await updateAdminPlayer({
      request: new Request("https://league.example/api/admin/players", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ playerId: "p1", updates: { category: "dobles" } })
      }),
      env
    });
    assert.equal(response.status, 200);
    assert.equal(JSON.parse(files.get("players.json"))[0].category, "dobles");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
