import { gWriteRaw, requireAuth, jsonResponse } from "../../_helpers.js";

// Fotos del Club (publicaciones y chats). Más livianas que los PDF de la tienda.
const MAX_IMAGE_BYTES = 900 * 1024;

export async function onRequestPost({ request, env }) {
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Inicia sesión para subir imágenes" }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  const dataUrl = typeof body?.image === "string" ? body.image : "";
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return jsonResponse({ error: "Formato inválido. Sube una imagen PNG, JPG o WebP." }, 400);
  }
  const base64 = match[2];
  const bytes = Math.floor(base64.length * 3 / 4);
  if (bytes < 64) return jsonResponse({ error: "La imagen está vacía." }, 400);
  if (bytes > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: "La imagen supera el máximo de 900 KB después de comprimir." }, 400);
  }

  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  const name = `${Date.now()}-club-${userId.slice(-6)}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  try {
    await gWriteRaw(env, `data/uploads/${name}`, base64, `club upload ${name}`);
  } catch (error) {
    return jsonResponse({ error: `No se pudo guardar la imagen: ${error.message}` }, 502);
  }
  return jsonResponse({ url: `/api/uploads/${name}` }, 201);
}
