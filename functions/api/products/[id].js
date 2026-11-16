import { gRead, gWrite, requireAuth, jsonResponse, PRODUCT_CATEGORIES } from "../../_helpers.js";

function validImage(value) {
  return typeof value === "string" && value.trim().length <= 500 &&
    (/^\//.test(value.trim()) || /^https:\/\//i.test(value.trim()));
}

function validLink(value) {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (v === "") return true;
  return v.length <= 1000 && (/^https?:\/\//i.test(v) || /^\//.test(v));
}

export async function onRequestPut(context) {
  const { request, env, params } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const users = await gRead(env, "users");
  if (!users.some(user => user.id === userId && user.role === "admin")) {
    return jsonResponse({ error: "No autorizado" }, 403);
  }
  const id = params.id;
  const products = await gRead(env, "products");
  const idx = products.findIndex(p => p.id === id);
  if (idx < 0) return jsonResponse({ error: "No encontrado" }, 404);
  let updates;
  try {
    updates = await request.json();
  } catch {
    return jsonResponse({ error: "Solicitud JSON inválida" }, 400);
  }
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    return jsonResponse({ error: "Actualización inválida" }, 400);
  }
  if (updates.name !== undefined) {
    if (typeof updates.name !== "string" || !updates.name.trim()) return jsonResponse({ error: "Nombre inválido" }, 400);
    products[idx].name = updates.name.trim();
  }
  if (updates.price !== undefined) {
    if (!Number.isSafeInteger(updates.price) || updates.price < 1) return jsonResponse({ error: "Precio inválido" }, 400);
    products[idx].price = updates.price;
  }
  if (updates.description !== undefined) {
    if (typeof updates.description !== "string") return jsonResponse({ error: "Descripción inválida" }, 400);
    products[idx].description = updates.description.trim();
  }
  if (updates.type !== undefined) {
    if (!["digital", "subscription"].includes(updates.type)) return jsonResponse({ error: "Tipo inválido" }, 400);
    products[idx].type = updates.type;
  }
  if (updates.category !== undefined) {
    if (typeof updates.category !== "string" || !PRODUCT_CATEGORIES.includes(updates.category)) {
      return jsonResponse({ error: "Categoría inválida" }, 400);
    }
    products[idx].category = updates.category;
  }
  if (updates.interval !== undefined) {
    if (!["month", "year"].includes(updates.interval)) return jsonResponse({ error: "Intervalo inválido" }, 400);
    products[idx].interval = updates.interval;
  }
  if (updates.active !== undefined) {
    if (typeof updates.active !== "boolean") return jsonResponse({ error: "Estado inválido" }, 400);
    products[idx].active = updates.active;
  }
  if (updates.image !== undefined) {
    if (!validImage(updates.image)) return jsonResponse({ error: "Imagen inválida" }, 400);
    products[idx].image = updates.image.trim() || null;
  }
  const linkAliasKeys = ["link", "url", "purchaseUrl", "purchaseLink", "buyUrl", "buyLink", "href", "productUrl", "externalUrl", "externalLink", "linkUrl"];
  const presentLinkKeys = linkAliasKeys.filter(key => Object.prototype.hasOwnProperty.call(updates, key));
  if (presentLinkKeys.length) {
    let linkValue;
    for (const key of presentLinkKeys) {
      if (!validLink(updates[key])) return jsonResponse({ error: "Enlace inválido" }, 400);
      if (linkValue === undefined) {
        linkValue = typeof updates[key] === "string" ? updates[key].trim() : "";
      }
    }
    const v = linkValue || "";
    if (v) {
      products[idx].link = v;
      products[idx].url = v;
    } else {
      delete products[idx].link;
      delete products[idx].url;
    }
    for (const key of presentLinkKeys) {
      if (v) products[idx][key] = v;
      else delete products[idx][key];
    }
  }

  // Optional payment link (separate from download link)
  const paymentLinkAliasKeys = ["paymentLink", "paymentUrl", "buyLink", "buyUrl", "purchaseLink", "purchaseUrl", "checkoutUrl", "checkoutLink", "stripeUrl", "stripeLink"];
  const presentPaymentLinkKeys = paymentLinkAliasKeys.filter(key => Object.prototype.hasOwnProperty.call(updates, key));
  if (presentPaymentLinkKeys.length) {
    let paymentLinkValue;
    for (const key of presentPaymentLinkKeys) {
      if (!validLink(updates[key])) return jsonResponse({ error: "Enlace de pago inválido" }, 400);
      if (paymentLinkValue === undefined) {
        paymentLinkValue = typeof updates[key] === "string" ? updates[key].trim() : "";
      }
    }
    const v = paymentLinkValue || "";
    if (v) {
      products[idx].paymentLink = v;
      products[idx].paymentUrl = v;
    } else {
      delete products[idx].paymentLink;
      delete products[idx].paymentUrl;
    }
    for (const key of presentPaymentLinkKeys) {
      if (v) products[idx][key] = v;
      else delete products[idx][key];
    }
  }
  // Optional download link (book file URL)
  const downloadLinkAliasKeys = ["downloadUrl", "downloadLink", "fileUrl", "bookUrl", "bookFile"];
  const presentDownloadLinkKeys = downloadLinkAliasKeys.filter(key => Object.prototype.hasOwnProperty.call(updates, key));
  if (presentDownloadLinkKeys.length) {
    let downloadLinkValue;
    for (const key of presentDownloadLinkKeys) {
      if (!validLink(updates[key])) return jsonResponse({ error: "Enlace de descarga inválido" }, 400);
      if (downloadLinkValue === undefined) {
        downloadLinkValue = typeof updates[key] === "string" ? updates[key].trim() : "";
      }
    }
    const v = downloadLinkValue || "";
    if (v) {
      products[idx].downloadUrl = v;
      products[idx].downloadLink = v;
    } else {
      delete products[idx].downloadUrl;
      delete products[idx].downloadLink;
    }
    for (const key of presentDownloadLinkKeys) {
      if (v) products[idx][key] = v;
      else delete products[idx][key];
    }
  }
  if (updates.file !== undefined || updates.bookFile !== undefined) {
    const fv = (updates.file ?? updates.bookFile);
    if (fv === null || fv === "") {
      delete products[idx].file;
    } else if (typeof fv === "string") {
      products[idx].file = fv.trim();
    } else {
      return jsonResponse({ error: "Archivo inválido" }, 400);
    }
  }
  await gWrite(env, "products", products);
  return jsonResponse(products[idx]);
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "No autenticado" }, 401);
  const users = await gRead(env, "users");
  if (!users.some(user => user.id === userId && user.role === "admin")) {
    return jsonResponse({ error: "No autorizado" }, 403);
  }
  const id = params.id;
  const products = await gRead(env, "products");
  const idx = products.findIndex(p => p.id === id);
  if (idx >= 0) products.splice(idx, 1);
  await gWrite(env, "products", products);
  return jsonResponse({ ok: true });
}
