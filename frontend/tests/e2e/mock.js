// A fake backend inside the browser, with the same answer shapes as the real API.
import { PRODUCTS_DATA } from "../../src/data/catalog.js";

const orders = [{
  id: 1, orderNumber: "SC-1001", createdAt: "2026-12-01T10:00:00Z", status: "confirmed", totalAmount: 155,
  items: [{ name: "Paracetamol 500 mg Tablets", quantity: 1, unitPrice: 35 }, { name: "Vitamin C 1000 mg Effervescent", quantity: 1, unitPrice: 120 }],
  payment: { method: "card", status: "failed", failureReason: "Card declined" }, history: [{ status: "confirmed", changedAt: "2026-12-01T10:00:00Z" }],
  address: { label: "Home", street: "1 Nile St", city: "Cairo", governorate: "Cairo", postalCode: "" }, customer: { name: "Test User", email: "user@example.com" }
}];
const cart = { itemCount: 1, total: 35, requiresPrescription: false, items: [{ productId: 1, name: "Paracetamol 500 mg Tablets", image: "product-1.svg", price: 35, quantity: 1, subtotal: 35, available: true, stockQuantity: 10, requiresPrescription: false }] };

export async function mockApi(page, role = "customer", extra = {}) {
  const user = { id: "u1", fullName: "Test User", email: "test@example.com", role, ...extra };
  const calls = [];
  await page.route("**/fonts.g*/**", (r) => r.abort());
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    calls.push({ method: request.method(), path, headers: request.headers() });
    const full = role === "admin";
    const stats = { scope: full ? "full" : "operational", openOrders: 1, orders: 1, sales: 155, average: 155, lowStock: 0, byStatus: ["confirmed", "processing", "shipped", "delivered", "cancelled"].map((label) => ({ label, value: label === "confirmed" ? 1 : 0 })), salesByDay: [{ label: "12-01", value: 155 }], topProducts: [{ label: "Paracetamol 500 mg Tablets", value: 1 }] };
    const one = path.match(/^\/products\/(\d+)$/);
    const answer = one ? PRODUCTS_DATA.find((p) => String(p.id) === one[1]) : {
      "/auth/me": { user }, "/auth/login": { token: "t", user }, "/auth/logout": {},
      "/products": PRODUCTS_DATA, "/staff/products": PRODUCTS_DATA.map((p) => ({ ...p, stockQuantity: 20, isActive: true })),
      "/cart": cart, "/notifications": { unreadCount: 1, notifications: [{ _id: "n1", message: "Order shipped", createdAt: "2026-12-01T10:00:00Z", isRead: false, orderId: 1 }] },
      "/orders": request.method() === "POST" ? { order: orders[0] } : orders, "/orders/1": orders[0], "/staff/orders": orders,
      "/addresses": [{ _id: "a1", label: "Home", street: "1 Nile St", city: "Cairo", governorate: "Cairo", postalCode: "" }],
      "/prescriptions/mine": [], "/prescriptions/pending": [], "/prescriptions/reviewed": [], "/staff/stats": stats,
      "/admin/users": { items: [{ id: "u2", fullName: "Other Person", email: "o@example.com", role: "staff", isActive: true }], total: 1, page: 1, pages: 1 },
      "/admin/audit": { items: [{ id: "a1", createdAt: "2026-12-01T10:00:00Z", actorEmail: "admin@curacare.test", actorRole: "admin", action: "user.disable", entityType: "user", entityId: "abc12345", result: "success" }], total: 1, page: 1, pages: 1 }
    }[path];
    await route.fulfill({ status: answer === undefined ? 404 : 200, json: answer === undefined ? { error: "Not found" } : answer });
  });
  return calls;
}

export async function loginAs(page, role, extra = {}) {
  const calls = await mockApi(page, role, extra);
  await page.addInitScript(([r, x]) => {
    localStorage.setItem("token", "t");
    localStorage.setItem("user", JSON.stringify({ id: "u1", fullName: "Test User", role: r, ...x }));
  }, [role, extra]);
  return calls;
}
