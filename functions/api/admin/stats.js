import { gRead, requireAuth, jsonResponse } from "../../_helpers.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const userId = await requireAuth(request, env);
  if (!userId) return jsonResponse({ error: "Not authenticated" }, 401);
  const users = await gRead(env, "users");
  if (!users.find(u => u.id === userId && u.role === "admin")) return jsonResponse({ error: "Not authorized" }, 403);
  const players = await gRead(env, "players");
  const orders = await gRead(env, "orders");
  const subs = await gRead(env, "subscriptions");
  return jsonResponse({
    totalUsers: users.length, totalPlayers: players.length, totalOrders: orders.length,
    revenue: orders.reduce((s, o) => s + (o.amount || 0), 0),
    activeSubscriptions: subs.filter(s => s.status === "active").length
  });
}
