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

test("el texto restante en español tiene traducción al inglés", () => {
  const start = js.indexOf("const translations = {");
  const end = js.indexOf("const localeKey", start);
  const translations = new Function(`${js.slice(start, end)} return translations;`)();
  const expected = {
    "Filtrar ranking": "Filter ranking",
    "Ranking 3D interactivo": "Interactive 3D ranking",
    "Reglamento y preguntas frecuentes": "Rules and frequently asked questions",
    "tu@email.com": "you@email.com",
    "Main Draw y calendario": "Main Draw and calendar",
    "Cargando campeonatos…": "Loading tournaments…",
    "Ver todos": "View all",
    "Vive la liga": "Live the league",
    "como un profesional.": "like a professional.",
    "Asegura tu cupo en cada campeonato antes que nadie.": "Secure your spot in every tournament before anyone else.",
    "Comunidad de competencia": "Competitive community",
    "Mejor de 3 sets.": "Best of 3 sets.",
    "Primeros 2 sets a 6 juegos, tie-break en 6-6.": "First 2 sets to 6 games, tie-break at 6-6.",
    "Round Robin (todos contra todos).": "Round robin (everyone plays everyone).",
    "3. Niveles de juego": "3. Playing levels",
    "7. Ausencias y clima": "7. Absences and weather",
    "8. Fair play y reclamos": "8. Fair play and appeals",
    "Secciones": "Sections",
    "Libros": "Books",
    "Vista previa": "Preview",
    "Ej. +1 305 555 0123": "e.g. +1 305 555 0123",
    "Ej. 0123": "e.g. 0123",
    "Acceso prioritario": "Priority access",
    "Beneficios exclusivos": "Exclusive benefits",
    "✓ Cancela cuando quieras": "✓ Cancel anytime",
    "Formatos:": "Formats:",
    "Llegar puntualmente.": "Arrive on time.",
    "Tolerancia recomendada: 15 minutos.": "Recommended grace period: 15 minutes.",
    "Recuperar acceso": "Recover access",
    "Mi cuenta": "My account",
    "Miembro": "Member"
  };
  for (const [source, english] of Object.entries(expected)) {
    assert.equal(translations.en[source], english, `Falta la traducción de "${source}"`);
  }

  for (const page of ["index.html", "admin.html"]) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /Encuentra tu partner/);
  }
});
