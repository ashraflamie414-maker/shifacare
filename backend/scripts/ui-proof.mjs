// End-to-end proof against the REAL API and database: drives the React app in Chromium and saves screenshots.
// Run through scripts/run-proof.sh, which starts the database and the server first.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const BASE = process.env.BASE_URL || 'http://localhost:5000';
const OUT = new URL('../../docs/screenshots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const browser = await chromium.launch();
const errors = [];
let n = 0;
const shot = async (page, name) => { n += 1; await page.screenshot({ path: `${OUT}${String(n).padStart(2, '0')}-${name}.png`, fullPage: true }); console.log('shot', name); };
const newPage = async (width = 1280, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return page;
};
const login = async (page, email, password) => {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /^log in$/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/login'));
};

// ---- customer ----
const page = await newPage();
await page.goto(`${BASE}/`);
await page.getByRole('heading', { level: 1 }).waitFor();
await shot(page, 'home');
await page.goto(`${BASE}/products?need=vitamins&page=1`);
await page.getByText(/\d+ products?/).waitFor();
await shot(page, 'products-filtered-vitamins');
await page.goto(`${BASE}/products?page=2`);
await page.getByText('Page 2 of').waitFor();
await shot(page, 'products-page-2-server-pagination');
await page.goto(`${BASE}/products/1`);
await page.getByRole('heading', { level: 1, name: /Paracetamol/ }).waitFor();
await shot(page, 'product-details');

await login(page, 'user@curacare.test', 'User@12345');
await page.goto(`${BASE}/products/1`);
await page.getByRole('button', { name: /add to cart/i }).first().click();
await page.getByText('Added to cart').waitFor();
await page.goto(`${BASE}/prescriptions`);
await page.setInputFiles('#rx-file', { name: 'my-prescription.png', mimeType: 'image/png', buffer: PNG });
await page.getByRole('button', { name: 'Upload' }).click();
await page.getByText('Uploaded. A pharmacist will review it soon.').waitFor();
await shot(page, 'customer-prescription-uploaded-pending');
await page.goto(`${BASE}/products/21`); // Amoxicillin, prescription only
await page.getByRole('button', { name: /add to cart/i }).first().click();
await page.getByText('Added to cart').waitFor();
await page.goto(`${BASE}/cart`);
await page.getByRole('heading', { name: 'Shopping cart' }).waitFor();
await shot(page, 'cart-with-prescription-notice');
await page.goto(`${BASE}/checkout`);
await page.getByRole('heading', { name: 'Checkout' }).waitFor();
await shot(page, 'checkout');
await page.getByRole('radio', { name: /Credit \/ debit card/ }).check();
await page.getByLabel('Card number').fill('4242 4242 4242 4242');
await page.getByLabel(/Expiry/).fill('12/30');
await page.getByLabel('CVV').fill('123');
await page.getByRole('button', { name: 'Place order' }).click();
await page.getByText('Order confirmed').waitFor();
await shot(page, 'order-confirmed-card-payment');
await page.goto(`${BASE}/orders`);
await page.getByRole('heading', { name: 'My orders' }).waitFor();
await shot(page, 'my-orders');
await page.goto(`${BASE}/notifications`);
await page.getByRole('heading', { name: 'Notifications' }).waitFor();
await shot(page, 'notifications');

// ---- pharmacist ----
const ph = await newPage();
await login(ph, 'pharmacist@curacare.test', 'Pharma@12345');
await ph.goto(`${BASE}/staff?tab=prescriptions`);
await ph.getByRole('button', { name: 'Approve' }).first().waitFor();
await shot(ph, 'pharmacist-review-queue');
await ph.getByRole('button', { name: 'Approve' }).first().click();
await ph.getByText('Prescription approved. The customer was notified.').waitFor();
await shot(ph, 'pharmacist-approved');

// ---- admin ----
const ad = await newPage();
await login(ad, 'admin@curacare.test', 'Admin@12345');
await ad.goto(`${BASE}/staff`);
await ad.getByText('Sales (not cancelled)').waitFor();
await ad.waitForTimeout(400);
await shot(ad, 'admin-dashboard-charts');
await ad.goto(`${BASE}/staff?tab=orders`);
await ad.getByRole('cell', { name: /SC-/ }).first().waitFor();
await shot(ad, 'staff-orders-paginated');
ad.once('dialog', (d) => d.accept('Customer called, urgent delivery'));
await ad.getByRole('button', { name: /^Update/ }).first().click();
await ad.getByText('Order updated. The customer was notified.').waitFor();
await shot(ad, 'admin-order-intervention-with-reason');
await ad.goto(`${BASE}/staff?tab=products`);
await ad.getByRole('table').waitFor();
await shot(ad, 'staff-products-stock');
await ad.goto(`${BASE}/staff?tab=users`);
await ad.getByRole('table').first().waitFor();
await shot(ad, 'admin-users-and-roles');
await ad.goto(`${BASE}/staff?tab=audit`);
await ad.getByRole('columnheader', { name: 'Action' }).waitFor();
await shot(ad, 'admin-audit-log');
const noRx = await ad.evaluate(() => [...document.querySelectorAll('nav a, [role=tablist] *')].some((e) => /Prescriptions/.test(e.textContent)));
console.log('admin (no override) sees a Prescriptions tab:', noRx);
if (noRx) throw new Error('admin must not see Prescriptions without the override');

// ---- staff: own screens only ----
const st = await newPage();
await login(st, 'staff@curacare.test', 'Staff@12345');
await st.goto(`${BASE}/staff?tab=orders`);
await st.getByRole('cell', { name: /SC-/ }).first().waitFor();
await st.getByRole('button', { name: /^Update/ }).first().click();
await st.getByText('Order updated. The customer was notified.').waitFor();
await shot(st, 'staff-order-status-updated');
await st.goto(`${BASE}/staff?tab=prescriptions`);
await shot(st, 'staff-no-prescriptions');
if (await st.getByRole('button', { name: 'Approve' }).count()) throw new Error('staff must not see Approve');

// ---- admin with the override: reason first, then the queue ----
const ov = await newPage();
await login(ov, 'override.admin@curacare.test', 'Override@12345');
await ov.goto(`${BASE}/staff?tab=prescriptions`);
await shot(ov, 'override-admin-asked-for-reason');
await ov.getByLabel('Override reason').fill('Pharmacist unavailable, urgent customer case');
await ov.getByRole('button', { name: 'Use override' }).click();
await ov.getByRole('button', { name: 'Review history' }).waitFor();
await shot(ov, 'override-admin-queue-after-reason');
await ov.goto(`${BASE}/staff?tab=audit`);
await ov.getByRole('columnheader', { name: 'Action' }).waitFor();
await shot(ov, 'override-admin-audit-log');

// ---- customer cannot enter staff area ----
const cu = await newPage();
await login(cu, 'user@curacare.test', 'User@12345');
await cu.goto(`${BASE}/staff`);
await cu.getByText('Access denied').waitFor();
await shot(cu, 'customer-denied-staff-area');

// ---- account menu, each role, real accounts ----
for (const [email, pass, role] of [['user@curacare.test', 'User@12345', 'customer'], ['staff@curacare.test', 'Staff@12345', 'staff'], ['pharmacist@curacare.test', 'Pharma@12345', 'pharmacist'], ['admin@curacare.test', 'Admin@12345', 'admin']]) {
  const ac = await newPage(1280, 700);
  await login(ac, email, pass);
  await ac.goto(`${BASE}/`);
  const btn = ac.getByRole('button', { name: /^Account menu for/ });
  const shownName = (await btn.locator('.account-name').innerText()).trim();
  await btn.click();
  const panel = ac.locator('.account-panel');
  const text = await panel.innerText();
  if (!text.includes(email) || !text.includes(shownName)) throw new Error(`account menu for ${role} shows the wrong user: ${text}`);
  console.log(`account menu ${role}: name "${shownName}", email shown, items: ${(await ac.getByRole('menuitem').allInnerTexts()).join(' | ')}`);
  await shot(ac, `account-menu-open-${role}`);
  await ac.goto(`${BASE}/profile`);
  await ac.getByRole('heading', { name: 'Profile' }).waitFor();
  if (!(await ac.getByText(email).count())) throw new Error('profile does not show the email');
  await btn.click();
  await ac.getByRole('menuitem', { name: 'Log out' }).click();
  await ac.getByRole('link', { name: 'Log in' }).first().waitFor();
  if (await ac.evaluate(() => localStorage.getItem('token'))) throw new Error('token still stored after Log out');
  if (role === 'customer') await shot(ac, 'account-menu-signed-out-after-logout');
}
{
  const ph = await newPage(375, 800);
  await login(ph, 'user@curacare.test', 'User@12345');
  await ph.goto(`${BASE}/`);
  await ph.getByRole('button', { name: /^Account menu for/ }).click();
  await ph.locator('.account-panel').waitFor();
  await shot(ph, 'account-menu-open-phone-375');
  const kb = await newPage(1280, 700);
  await login(kb, 'admin@curacare.test', 'Admin@12345');
  await kb.goto(`${BASE}/`);
  await kb.getByRole('button', { name: /^Account menu for/ }).focus();
  await kb.keyboard.press('Enter');
  await kb.keyboard.press('End');
  await shot(kb, 'account-menu-keyboard-focus-on-logout');
  await kb.keyboard.press('Escape');
  if (!(await kb.getByRole('button', { name: /^Account menu for/ }).count())) throw new Error('Escape logged the user out');
}
for (const w of [1181, 1200, 1280]) {
  const wp = await newPage(w, 700);
  await login(wp, 'admin@curacare.test', 'Admin@12345');
  await wp.goto(`${BASE}/products`);
  await wp.getByText(/\d+ products?/).waitFor();
  const over = await wp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`header at ${w}px: horizontal overflow = ${over > 0}`);
  if (over > 0) throw new Error(`header overflows at ${w}px`);
}

// ---- responsive ----
for (const [w, h] of [[375, 800], [768, 1000]]) {
  const r = await newPage(w, h);
  await r.goto(`${BASE}/products`);
  await r.getByText(/\d+ products?/).waitFor();
  const overflow = await r.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  console.log(`viewport ${w}: horizontal overflow = ${overflow}`);
  await shot(r, `responsive-${w}px-products`);
}
// ---- swagger ----
const sw = await newPage();
await sw.goto(`${BASE}/api/v1/docs`);
await sw.locator('.swagger-ui').waitFor({ timeout: 20000 });
await sw.waitForTimeout(800);
await shot(sw, 'swagger-docs');

await browser.close();
console.log(errors.length ? `BROWSER ERRORS (${errors.length}):\n${[...new Set(errors)].join('\n')}` : 'No browser console errors.');
process.exit(errors.length ? 2 : 0);
