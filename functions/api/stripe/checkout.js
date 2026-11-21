import { gRead, requireAuth, jsonResponse } from "../../_helpers.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Sign in to continue" }, 401);
  const stripeSecretKey = typeof env.STRIPE_SECRET_KEY === "string" ? env.STRIPE_SECRET_KEY : "";
  if (!/^(sk|rk)_(test|live)_/.test(stripeSecretKey)) {
    return jsonResponse({
      error: "STRIPE_SECRET_KEY is invalid. For testing, use the sandbox secret key sk_test_... (or the restricted key rk_test_...); do not use the publishable key pk_test_.... Configure it as a runtime secret in Cloudflare Pages and redeploy."
    }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid product" }, 400);
  }
  if (typeof body.productId !== "string" && typeof body.donation !== "object") {
    return jsonResponse({ error: "Invalid product" }, 400);
  }

  const origin = new URL(request.url).origin;
  const successUrls = (params) => new URLSearchParams({
    client_reference_id: userId,
    success_url: `${origin}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?payment=canceled`,
    "metadata[userId]": userId,
    ...params
  });

  if (body.donation && typeof body.donation === "object" && !Array.isArray(body.donation)) {
    const amount = body.donation.amountCents;
    const recurring = body.donation.recurring === "month" ? "month" : null;
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 1000000) {
      return jsonResponse({ error: "Invalid donation amount (minimum $1 USD)." }, 400);
    }
    const params = successUrls({
      mode: recurring ? "subscription" : "payment",
      "payment_method_types[]": "card",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(amount),
      "line_items[0][price_data][product_data][name]": recurring
        ? "Monthly donation · League Tennis Aventura"
        : "Donation · League Tennis Aventura",
      "line_items[0][quantity]": "1",
      "metadata[productId]": "donacion",
      "metadata[amount]": String(amount)
    });
    if (recurring) params.set("line_items[0][price_data][recurring][interval]", "month");
    return createStripeSession(params);
  }

  const [products, users] = await Promise.all([
    gRead(env, "products"),
    gRead(env, "users")
  ]);
  const product = products.find(item => item.id === body.productId && item.active);
  const user = users.find(item => item.id === userId);
  if (!user) return jsonResponse({ error: "User not found" }, 404);
  if (!product || !Number.isSafeInteger(product.price) || product.price < 1) {
    return jsonResponse({ error: "Product unavailable" }, 404);
  }
  if (product.type === "subscription" && !["month", "year"].includes(product.interval || "month")) {
    return jsonResponse({ error: "Invalid subscription interval" }, 400);
  }

  const params = successUrls({
    mode: product.type === "subscription" ? "subscription" : "payment",
    "payment_method_types[]": "card",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(product.price),
    "line_items[0][price_data][product_data][name]": product.name,
    "line_items[0][price_data][product_data][description]": product.description || "",
    "line_items[0][quantity]": "1",
    "metadata[productId]": product.id
  });

  if (product.type === "subscription") {
    params.set("line_items[0][price_data][recurring][interval]", product.interval || "month");
    params.set("subscription_data[metadata][userId]", userId);
    params.set("subscription_data[metadata][productId]", product.id);
  }

  return createStripeSession(params);

  async function createStripeSession(params) {
    const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });
    const result = await response.json();
    if (!response.ok) {
      return jsonResponse({ error: result.error?.message || "Stripe could not create the payment session" }, 502);
    }
    if (!result.url) return jsonResponse({ error: "Stripe did not return the payment URL" }, 502);
    return jsonResponse({ url: result.url });
  }
}
