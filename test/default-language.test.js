import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../public/i18n.js", import.meta.url), "utf8");

test("el idioma predeterminado es inglés y respeta la preferencia guardada", () => {
  assert.match(
    js,
    /let locale = supported\.includes\(localStorage\.getItem\(localeKey\)\) \? localStorage\.getItem\(localeKey\) : "en";/,
    "sin preferencia guardada debe usarse inglés"
  );
});
