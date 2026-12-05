import { test } from "node:test";
import assert from "node:assert/strict";
import { fileError, validateAddress, validateCard, validateLogin, validateProduct, validateRegister } from "../../src/utils/validation.js";
import { accountLinks, can, permissionsOf, tabsFor } from "../../src/utils/permissions.js";
import { CUSTOMER_ROLES, guard, matchPath, normalizePath, safeNext, STAFF_ROLES } from "../../src/utils/routes.js";
import { productFilter, toPage } from "../../src/utils/paging.js";
import { buildStats } from "../../src/utils/stats.js";

test("login validation", () => {
  assert.deepEqual(Object.keys(validateLogin({ email: "", password: "" })), ["email", "password"]);
  assert.deepEqual(validateLogin({ email: "a@b.co", password: "x" }), {});
});
test("register: short password and mismatch", () => {
  const e = validateRegister({ fullName: "Al", email: "bad", password: "123", confirmPassword: "1234" });
  assert.deepEqual(Object.keys(e), ["fullName", "email", "password", "confirmPassword"]);
});
test("address and card validation", () => {
  assert.equal(Object.keys(validateAddress({})).length, 4);
  assert.deepEqual(validateCard({ number: "4242 4242 4242 4242", expiry: "12/30", cvv: "123" }), {});
  assert.ok(validateCard({ number: "1", expiry: "13/30", cvv: "1" }).expiry);
});
test("product validation rejects negative stock", () => {
  assert.ok(validateProduct({ name: "a", description: "b", price: 1, category: "c", form: "d", stockQuantity: "-1" }).stockQuantity);
});
test("file rules", () => {
  assert.equal(fileError({ type: "application/pdf", size: 10 }), "");
  assert.ok(fileError({ type: "text/html", size: 10 }));
  assert.ok(fileError({ type: "image/png", size: 5 * 1024 * 1024 }));
});
test("route guard by role", () => {
  assert.equal(guard(null), "login");
  assert.equal(guard({ role: "customer" }, STAFF_ROLES), "forbidden");
  assert.equal(guard({ role: "pharmacist" }, STAFF_ROLES), "allow");
});
test("permission matrix: four separate roles, no inheritance", () => {
  const keys = (u) => tabsFor(u).map((t) => t.key);
  assert.deepEqual(keys({ role: "customer" }), []);
  assert.deepEqual(keys({ role: "staff" }), ["dashboard", "orders", "products"]);
  assert.deepEqual(keys({ role: "pharmacist" }), ["prescriptions"]);
  assert.deepEqual(keys({ role: "admin" }), ["dashboard", "orders", "products", "users", "audit"]);
  assert.ok(!can({ role: "pharmacist" }, "products:manage"));
  assert.ok(!can({ role: "admin" }, "prescriptions:review"));
  assert.ok(!can({ role: "admin" }, "prescriptions:override"));
  assert.ok(can({ role: "admin", permissions: [...permissionsOf({ role: "admin" }), "prescriptions:override"] }, "prescriptions:override"));
  assert.equal(guard({ role: "staff" }, CUSTOMER_ROLES), "forbidden");
});
test("redirect after login stays on this site", () => {
  assert.equal(safeNext("/cart"), "/cart");
  assert.equal(safeNext("//evil.com"), "/");
  assert.equal(safeNext("https://evil.com"), "/");
});
test("path helpers", () => {
  assert.equal(normalizePath("/products.html"), "/products");
  assert.deepEqual(matchPath("/orders/:id", "/orders/7"), { id: "7" });
  assert.equal(matchPath("/orders/:id", "/orders"), null);
});
test("paging a plain array and a server page", () => {
  const p = toPage([1, 2, 3, 4, 5], { page: 9, limit: 2 });
  assert.deepEqual([p.items, p.page, p.pages], [[5], 3, 3]);
  assert.equal(toPage({ items: [1], total: 30 }, { limit: 10 }).pages, 3);
});
test("multi-criteria product filter", () => {
  const product = { name: "Vitamin C", description: "", price: 120, audiences: ["adults"], needs: ["vitamins"] };
  assert.equal(productFilter({ need: "vitamins", budget: "100-200", search: "vita" })(product), true);
  assert.equal(productFilter({ budget: "0-50" })(product), false);
});
test("dashboard metrics skip cancelled orders", () => {
  const order = (status, totalAmount) => ({ status, totalAmount, createdAt: "2026-12-01T10:00:00Z", items: [{ name: "A", quantity: 2 }] });
  const s = buildStats([order("delivered", 100), order("cancelled", 900)], [{ stockQuantity: 2 }]);
  assert.deepEqual([s.orders, s.sales, s.average, s.lowStock], [2, 100, 100, 1]);
});

test("account menu links follow the role and never show a page the role cannot open", () => {
  const labels = (u) => accountLinks(u).map((l) => l.label);
  assert.deepEqual(accountLinks(null), []);
  assert.deepEqual(labels({ role: "customer" }), ["Profile", "My orders", "My prescriptions", "Notifications"]);
  assert.deepEqual(labels({ role: "staff" }), ["Profile", "Staff area"]);
  assert.deepEqual(labels({ role: "pharmacist" }), ["Profile", "Pharmacist area"]);
  assert.deepEqual(labels({ role: "admin" }), ["Profile", "Admin area"]);
  for (const role of ["staff", "pharmacist", "admin"]) assert.ok(!accountLinks({ role }).some((l) => ["/orders", "/prescriptions", "/cart"].includes(l.to)));
  assert.ok(!accountLinks({ role: "customer" }).some((l) => l.to === "/staff"));
});
