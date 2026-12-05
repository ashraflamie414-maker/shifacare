// Real HTTP check of the permission matrix against a RUNNING server (with the seeded demo accounts).
//   npm run matrix                      (uses http://localhost:5000)
//   BASE=http://localhost:5000 node backend/scripts/permission-matrix.mjs
// It logs in as each role, calls every endpoint group, and prints the request, the status and PASS/FAIL.
// It is safe on demo data: it only touches made-up ids, plus one throwaway prescription and one throwaway account.
const BASE = (process.env.BASE || 'http://localhost:5000').replace(/\/$/, '');
const API = `${BASE}/api/v1`;
const FAKE = '64b000000000000000000001';
const WHO = {
  customer: ['user@curacare.test', 'User@12345'],
  staff: ['staff@curacare.test', 'Staff@12345'],
  pharmacist: ['pharmacist@curacare.test', 'Pharma@12345'],
  admin: ['admin@curacare.test', 'Admin@12345'],
  'admin+override': ['override.admin@curacare.test', 'Override@12345']
};
const ROLES = Object.keys(WHO);
const REASON = 'overrideReason=Exceptional%20case%20checked%20by%20management';
const tokens = {};
const me = {};
let failures = 0;
let checks = 0;

async function call(role, method, path, body) {
  const headers = {};
  if (role) headers.Authorization = `Bearer ${tokens[role]}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${API}${path}`, { method: method.toUpperCase(), headers, body: payload });
  let json = null;
  const type = res.headers.get('content-type') || '';
  if (type.includes('json')) json = await res.json().catch(() => null); else await res.arrayBuffer();
  return { status: res.status, json };
}
function line(ok, who, method, path, status, expected) {
  checks += 1;
  if (!ok) failures += 1;
  const shown = path.replace(/\?overrideReason=.*/, '?overrideReason=...').replace(FAKE, ':id');
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${who.padEnd(15)} ${method.toUpperCase().padEnd(6)} ${shown.padEnd(34)} -> ${String(status).padEnd(3)} (expected ${expected})`);
}

// [method, path, body, roles that are let in]
const MATRIX = [
  ['get', '/cart', undefined, ['customer']],
  ['post', '/cart/items', { productId: 1, quantity: 1 }, ['customer']],
  ['get', '/addresses', undefined, ['customer']],
  ['get', '/orders', undefined, ['customer']],
  ['post', '/orders', { addressId: FAKE, paymentMethod: 'cash_on_delivery' }, ['customer']],
  ['get', `/orders/${FAKE}`, undefined, ['customer', 'staff', 'admin', 'admin+override']],
  ['post', `/orders/${FAKE}/cancel`, undefined, ['customer']],
  ['get', '/prescriptions/mine', undefined, ['customer']],
  ['get', `/prescriptions/pending?${REASON}`, undefined, ['pharmacist', 'admin+override']],
  ['get', `/prescriptions/reviewed?${REASON}`, undefined, ['pharmacist', 'admin+override']],
  ['get', `/prescriptions/${FAKE}/context?${REASON}`, undefined, ['pharmacist', 'admin+override']],
  ['patch', `/prescriptions/${FAKE}/approve?${REASON}`, {}, ['pharmacist', 'admin+override']],
  ['patch', `/prescriptions/${FAKE}/reject?${REASON}`, { reason: 'unclear photo' }, ['pharmacist', 'admin+override']],
  ['post', `/prescriptions/${FAKE}/correct?${REASON}`, { status: 'approved', correctionReason: 'Checked again with the doctor' }, ['pharmacist', 'admin+override']],
  ['get', `/prescriptions/${FAKE}/file?${REASON}`, undefined, ['customer', 'pharmacist', 'admin+override']],
  ['post', '/products', { name: 'Matrix', description: 'd', price: 5, category: 'Misc', form: 'Tablet' }, null, 'skip-create'],
  ['put', '/products/999999', { price: 5 }, ['staff', 'admin', 'admin+override']],
  ['patch', '/products/999999/stock', { stockQuantity: 3 }, ['staff', 'admin', 'admin+override']],
  ['delete', '/products/999999', undefined, ['staff', 'admin', 'admin+override']],
  ['get', '/staff/orders', undefined, ['staff', 'admin', 'admin+override']],
  ['patch', `/staff/orders/${FAKE}/status`, { status: 'processing', reason: 'Customer asked to rush it' }, ['staff', 'admin', 'admin+override']],
  ['get', '/staff/products', undefined, ['staff', 'admin', 'admin+override']],
  ['get', '/staff/stats', undefined, ['staff', 'admin', 'admin+override']],
  ['get', '/admin/users', undefined, ['admin', 'admin+override']],
  ['patch', `/admin/users/${FAKE}`, { isActive: false }, ['admin', 'admin+override']],
  ['put', `/admin/users/${FAKE}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'Needed for the audit' }, ['admin', 'admin+override']],
  ['get', '/admin/audit?limit=5', undefined, ['admin', 'admin+override']],
  ['get', '/admin/reports', undefined, ['admin', 'admin+override']],
  ['get', '/admin/emails', undefined, ['admin', 'admin+override']],
  ['post', '/admin/jobs/email-queue', undefined, ['admin', 'admin+override']]
];

console.log(`Permission matrix against ${API}\n`);
for (const [role, [email, password]] of Object.entries(WHO)) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const j = await r.json();
  if (!r.ok) { console.error(`Cannot log in as ${role} (${email}): ${r.status} ${j.error}. Run "npm run seed" first.`); process.exit(2); }
  tokens[role] = j.token; me[role] = j.user;
  console.log(`login ${role.padEnd(15)} ${email.padEnd(32)} role=${j.user.role} permissions=[${j.user.permissions.join(', ')}]`);
}

console.log('\n--- 1. No token: every protected endpoint must answer 401 ---');
for (const [method, path, body, , skip] of MATRIX) {
  if (skip) continue;
  const r = await call(null, method, path, body);
  line(r.status === 401, 'no token', method, path, r.status, 401);
}

console.log('\n--- 2. Every role against every endpoint (let in = not 401/403, refused = 403) ---');
for (const [method, path, body, allowed, skip] of MATRIX) {
  if (skip) continue;
  for (const role of ROLES) {
    const r = await call(role, method, path, body);
    const let_in = allowed.includes(role);
    line(let_in ? r.status !== 401 && r.status !== 403 : r.status === 403, role, method, path, r.status, let_in ? 'not 401/403' : 403);
  }
}
console.log('\n--- 2b. Product create (staff and admin may, others refused) ---');
for (const role of ROLES) {
  const r = await call(role, 'post', '/products', { name: `Matrix ${role}`, description: 'matrix check', price: 5, category: 'Matrix', form: 'Tablet', stockQuantity: 1 });
  const let_in = ['staff', 'admin', 'admin+override'].includes(role);
  line(let_in ? r.status === 201 : r.status === 403, role, 'post', '/products', r.status, let_in ? 201 : 403);
}
console.log('\n--- 2c. Admin accounts: create staff / pharmacist; never admin or customer ---');
const stamp = Date.now();
for (const role of ROLES) {
  const r = await call(role, 'post', '/admin/users', { name: 'Matrix Staff', email: `matrix.${stamp}.${role.replace('+', '')}@example.com`, password: 'longenough1', role: 'staff' });
  const let_in = ['admin', 'admin+override'].includes(role);
  line(let_in ? r.status === 201 : r.status === 403, role, 'post', '/admin/users (staff)', r.status, let_in ? 201 : 403);
  if (r.status === 201) await call(role, 'patch', `/admin/users/${r.json.id}`, { isActive: false, reason: 'matrix check cleanup' });
}
for (const bad of ['admin', 'customer']) {
  const r = await call('admin', 'post', '/admin/users', { name: 'Matrix Bad', email: `matrix.${stamp}.${bad}@example.com`, password: 'longenough1', role: bad });
  line(r.status === 400, 'admin', 'post', `/admin/users (role=${bad})`, r.status, 400);
}

console.log('\n--- 3. Override: refused by default, needs a reason, audited ---');
const fd = new FormData();
fd.append('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'matrix.png');
const up = await call('customer', 'post', '/prescriptions', fd);
line(up.status === 201, 'customer', 'post', '/prescriptions (upload)', up.status, 201);
const rx = up.json.id;
let r = await call('admin', 'get', `/prescriptions/${rx}/file?${REASON}`);
line(r.status === 403, 'admin', 'get', `/prescriptions/${rx}/file`, r.status, '403 (override is off by default)');
r = await call('admin', 'patch', `/prescriptions/${rx}/approve?${REASON}`, {});
line(r.status === 403, 'admin', 'patch', `/prescriptions/${rx}/approve`, r.status, '403 (override is off by default)');
r = await call('staff', 'get', `/prescriptions/${rx}/file`);
line(r.status === 403, 'staff', 'get', `/prescriptions/${rx}/file`, r.status, 403);
r = await call('admin+override', 'get', `/prescriptions/${rx}/file`);
line(r.status === 400, 'admin+override', 'get', `/prescriptions/${rx}/file (no reason)`, r.status, '400 (reason required)');
r = await call('admin+override', 'get', `/prescriptions/${rx}/file?${REASON}`);
line(r.status === 200, 'admin+override', 'get', `/prescriptions/${rx}/file (reason)`, r.status, 200);
r = await call('admin+override', 'patch', `/prescriptions/${rx}/approve?${REASON}`, {});
line(r.status === 200 && r.json.status === 'approved', 'admin+override', 'patch', `/prescriptions/${rx}/approve`, r.status, 200);
r = await call('admin', 'put', `/admin/users/${me.admin.id}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'give it to myself' });
line(r.status === 409, 'admin', 'put', '/admin/users/<self>/permissions', r.status, '409 (never self-granted)');

console.log('\n--- 4. What the audit log recorded (newest first) ---');
r = await call('admin', 'get', '/admin/audit?limit=100');
const rows = r.json.items.filter((a) => a.entityId === rx || (a.action.startsWith('prescription.override.denied') && a.actorEmail === 'admin@curacare.test')).slice(0, 8);
for (const a of rows) console.log(`  ${a.createdAt}  ${String(a.actorEmail).padEnd(30)} ${a.action.padEnd(32)} result=${a.result}${a.reason ? `  reason="${a.reason}"` : ''}`);
const has = (name) => r.json.items.some((a) => a.action === name && (a.entityId === rx || name.endsWith('denied')));
for (const name of ['prescription.override.denied', 'prescription.override.access', 'prescription.file.view', 'prescription.approve']) {
  checks += 1;
  const ok = has(name);
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  audit log has ${name}`);
}

console.log(`\n${checks - failures} of ${checks} checks passed${failures ? `, ${failures} FAILED` : ''}.`);
process.exit(failures ? 1 : 0);
