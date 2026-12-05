import { expect, test } from "@playwright/test";
import { loginAs, mockApi } from "./mock.js";

test("guest is sent to login from a protected page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/cart");
  await expect(page).toHaveURL(/\/login\?next=%2Fcart/);
});
test("login validates while typing, then returns to the requested page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/login?next=%2Fcart");
  await page.getByLabel("Email address").fill("bad");
  await page.getByLabel("Password").focus();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await page.getByLabel("Email address").fill("user@example.com");
  await expect(page.getByText("Enter a valid email address")).toBeHidden();
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Shopping cart" })).toBeVisible();
});
test("customer cannot open the staff area", async ({ page }) => {
  await loginAs(page, "customer");
  await page.goto("/staff");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
});
test("staff sees operational numbers only (no sales), and drills into orders", async ({ page }) => {
  await loginAs(page, "staff");
  await page.goto("/staff");
  await expect(page.getByText("Open orders")).toBeVisible();
  await expect(page.getByText("Sales (not cancelled)")).toBeHidden();
  await page.getByRole("button", { name: /confirmed/ }).click();
  await expect(page).toHaveURL(/status=confirmed/);
  await expect(page.getByRole("cell", { name: /SC-1001/ }).first()).toBeVisible();
});
const sections = (page) => page.getByRole("navigation", { name: "Sections" }).getByRole("button");
test("pharmacist sees the prescriptions section only", async ({ page }) => {
  await loginAs(page, "pharmacist");
  await page.goto("/staff?tab=orders"); // a section the role does not have falls back to its own
  await expect(sections(page)).toHaveText(["Prescriptions"]);
  await expect(page.getByRole("button", { name: "Review history" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My Orders" })).toBeHidden();
});
test("admin sees dashboard, orders, products, users and audit, but not prescriptions without the override", async ({ page }) => {
  await loginAs(page, "admin");
  await page.goto("/staff");
  await expect(sections(page)).toHaveText(["Dashboard", "Orders", "Products & stock", "Users", "Audit log"]);
  await expect(page.getByText("Sales (not cancelled)")).toBeVisible();
  await page.getByRole("button", { name: "Users" }).click();
  await expect(page.getByText("Other Person")).toBeVisible();
  await expect(page.getByText("Create a staff or pharmacist account")).toBeVisible();
  await page.getByRole("button", { name: "Audit log" }).click();
  await expect(page.getByText("user.disable")).toBeVisible();
});
test("admin with the override permission must give a reason before the prescription list loads", async ({ page }) => {
  await loginAs(page, "admin", { permissions: ["users:manage", "orders:view", "stats:full", "audit:read", "prescriptions:override"] });
  await page.goto("/staff?tab=prescriptions");
  await expect(page.getByRole("button", { name: "Review history" })).toBeHidden();
  await page.getByLabel("Override reason").fill("Pharmacist is on leave");
  await page.getByRole("button", { name: "Use override" }).click();
  await expect(page.getByRole("button", { name: "Review history" })).toBeVisible();
});
test("staff and pharmacists have no customer pages", async ({ page }) => {
  await loginAs(page, "staff");
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My Orders" })).toBeHidden();
});
test("products: pagination and filtering are kept in the URL", async ({ page }) => {
  await mockApi(page);
  await page.goto("/products");
  await expect(page.getByText(/Page 1 of/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("searchbox", { name: "Search" }).fill("thermometer");
  await expect(page.getByText("1 product", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/search=thermometer/);
});
test("old .html links still work", async ({ page }) => {
  await mockApi(page);
  await page.goto("/product-details.html?id=1");
  await expect(page).toHaveURL(/\/products\/1$/);
  await expect(page.getByRole("heading", { level: 1, name: /Paracetamol/ })).toBeVisible();
});
test("keyboard: skip link is the first stop", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});
test("checkout sends an Idempotency-Key", async ({ page }) => {
  const calls = await loginAs(page, "customer");
  await page.goto("/checkout");
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("SC-1001")).toBeVisible();
  const post = calls.find((c) => c.method === "POST" && c.path === "/orders");
  expect(post.headers["idempotency-key"]).toMatch(/^co-/);
});

const pages = ["/", "/products", "/products/1", "/product-finder", "/favorites", "/login", "/register", "/cart", "/checkout", "/orders", "/orders/1", "/prescriptions", "/notifications", "/staff", "/staff?tab=orders", "/staff?tab=products", "/staff?tab=prescriptions"];
for (const width of [375, 768, 1024, 1280, 1440]) {
  test(`no horizontal scroll and no script errors at ${width}px`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !m.text().includes("ERR_FAILED") && errors.push(m.text()));
    await page.setViewportSize({ width, height: 900 });
    await loginAs(page, "pharmacist");
    for (const path of pages) {
      // /login redirects when logged in, which is fine here
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}

// ---------- account menu ----------
const PEOPLE = {
  customer: { fullName: "Mona Customer", email: "mona@example.com" },
  staff: { fullName: "Sami Staff", email: "sami@example.com" },
  pharmacist: { fullName: "Dina Pharmacist", email: "dina@example.com" },
  admin: { fullName: "Adam Admin", email: "adam@example.com" }
};
const MENU_LINKS = {
  customer: ["Profile", "My orders", "My prescriptions", "Notifications", "Log out"],
  staff: ["Profile", "Staff area", "Log out"],
  pharmacist: ["Profile", "Pharmacist area", "Log out"],
  admin: ["Profile", "Admin area", "Log out"]
};
const accountButton = (page) => page.getByRole("button", { name: /^Account menu for/ });
const shotTo = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

for (const role of Object.keys(PEOPLE)) {
  test(`account menu for ${role}: real name and email, only this role's links, no logout until its own item`, async ({ page }) => {
    const calls = await loginAs(page, role, PEOPLE[role]);
    await page.goto("/");
    await expect(accountButton(page)).toContainText(PEOPLE[role].fullName); // name next to the icon on a wide screen
    await accountButton(page).click();
    const panel = page.locator(".account-panel");
    await expect(panel).toContainText(PEOPLE[role].fullName);
    await expect(panel).toContainText(PEOPLE[role].email);
    const items = await page.getByRole("menuitem").allInnerTexts();
    expect(items).toEqual(MENU_LINKS[role]);
    expect(calls.some((c) => c.path === "/auth/logout")).toBe(false); // opening the menu does not log out
    await shotTo(page, `account-menu-${role}`);
    await page.getByRole("menuitem", { name: "Log out" }).click();
    await expect.poll(() => calls.some((c) => c.path === "/auth/logout" && c.method === "POST")).toBe(true);
    await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
    await expect(accountButton(page)).toHaveCount(0);
  });
}

test("account menu: clicking the icon and clicking away never logs out", async ({ page }) => {
  const calls = await loginAs(page, "customer", PEOPLE.customer);
  await page.goto("/");
  await accountButton(page).click();
  await accountButton(page).click();
  await accountButton(page).click();
  await page.getByRole("heading", { level: 1 }).first().click();
  await expect(page.locator(".account-panel")).toHaveCount(0);
  await expect(accountButton(page)).toBeVisible();
  expect(calls.some((c) => c.path === "/auth/logout")).toBe(false);
});

test("account menu keyboard path: Enter opens, arrows move, Escape closes and returns focus, Tab leaves and closes", async ({ page }) => {
  const calls = await loginAs(page, "admin", PEOPLE.admin);
  await page.goto("/");
  await accountButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Admin area" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Log out" })).toBeFocused();
  await shotTo(page, "account-menu-keyboard-focus-on-logout");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused(); // wraps around
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Log out" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".account-panel")).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
  expect(calls.some((c) => c.path === "/auth/logout")).toBe(false); // focus on Log out and Escape did not log out
  await page.keyboard.press("Space");
  await expect(page.locator(".account-panel")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(page.locator(".account-panel")).toHaveCount(0);
  await accountButton(page).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // Enter on Profile follows the link
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(page.getByText(PEOPLE.admin.email).first()).toBeVisible();
  expect(calls.some((c) => c.path === "/auth/logout")).toBe(false);
});

test("account menu signed out: a Log in option instead of a name and menu", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(accountButton(page)).toHaveCount(0);
  await shotTo(page, "account-signed-out");
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile/);
});

test("account menu on a phone: name only inside the menu, menu stays on screen, long names do not overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await loginAs(page, "customer", { fullName: "Muhammad Abdelrahman Al-Sayed Hassan Ibrahim", email: "muhammad.abdelrahman.alsayed.hassan.ibrahim@example.com" });
  await page.goto("/");
  await expect(page.locator(".account-name")).toBeHidden();
  await accountButton(page).click();
  const box = await page.locator(".account-panel").boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await expect(page.locator(".account-panel")).toContainText("Muhammad Abdelrahman");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await shotTo(page, "account-menu-phone-375");
});

test("profile page shows the signed-in user and only their own pages", async ({ page }) => {
  await loginAs(page, "pharmacist", PEOPLE.pharmacist);
  await page.goto("/profile");
  await expect(page.getByText(PEOPLE.pharmacist.fullName).first()).toBeVisible();
  await expect(page.getByText("Pharmacist", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "My orders" })).toHaveCount(0);
});
