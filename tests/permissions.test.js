const { request, setup, teardown, login, PNG } = require('./helpers');
const { AuditLog, Prescription, User, Order } = require('../backend/src/models');

let app;
const A = {};
const FAKE = '64b000000000000000000001';
const API = '/api/v1';
const ROLES = ['customer', 'staff', 'pharmacist', 'admin', 'overrideAdmin'];
const reason = '?overrideReason=Exceptional%20case%20approved%20by%20management';

beforeAll(async () => {
  app = await setup('perm');
  const who = { customer: 'user', staff: 'staff', pharmacist: 'pharmacist', admin: 'admin', overrideAdmin: 'overrideAdmin' };
  for (const [role, key] of Object.entries(who)) A[role] = await login(app, key);
});
afterAll(teardown);

const send = (r, method, path, body) => {
  let req = request(app)[method](`${API}${path}`);
  if (r) req = req.set(A[r].auth);
  return body === undefined ? req : req.send(body);
};

// [method, path, body, roles that must be let in]. Everyone else must get 403, and no token must get 401.
// Real ids are not needed: a let-in role reaches the handler and gets 404 or 400, never 401 or 403.
const MATRIX = [
  ['get', '/cart', undefined, ['customer']],
  ['post', '/cart/items', { productId: 1, quantity: 1 }, ['customer']],
  ['get', '/addresses', undefined, ['customer']],
  ['post', '/addresses', { label: 'x', street: 'x', city: 'x', governorate: 'x' }, ['customer']],
  ['get', '/orders', undefined, ['customer']],
  ['post', '/orders', { addressId: FAKE, paymentMethod: 'cash_on_delivery' }, ['customer']],
  ['get', `/orders/${FAKE}`, undefined, ['customer', 'staff', 'admin', 'overrideAdmin']],
  ['post', `/orders/${FAKE}/cancel`, undefined, ['customer']],
  ['post', `/orders/${FAKE}/pay`, { paymentMethod: 'cash_on_delivery' }, ['customer']],
  ['get', '/prescriptions/mine', undefined, ['customer']],
  ['get', '/prescriptions/pending', undefined, ['pharmacist', 'overrideAdmin']],
  ['get', '/prescriptions/reviewed', undefined, ['pharmacist', 'overrideAdmin']],
  ['get', `/prescriptions/${FAKE}/context`, undefined, ['pharmacist', 'overrideAdmin']],
  ['patch', `/prescriptions/${FAKE}/approve`, {}, ['pharmacist', 'overrideAdmin']],
  ['patch', `/prescriptions/${FAKE}/reject`, { reason: 'unclear' }, ['pharmacist', 'overrideAdmin']],
  ['post', `/prescriptions/${FAKE}/correct`, { status: 'approved', correctionReason: 'Checked again with the doctor' }, ['pharmacist', 'overrideAdmin']],
  // customers may open a file only if it is theirs (a fake id is a 404 for them, and a real foreign one is 403, tested below)
  ['get', `/prescriptions/${FAKE}/file`, undefined, ['customer', 'pharmacist', 'overrideAdmin']],
  ['post', '/products', { name: 'Matrix', description: 'd', price: 5, category: 'Misc', form: 'Tablet' }, ['staff', 'admin', 'overrideAdmin']],
  ['put', '/products/999999', { price: 5 }, ['staff', 'admin', 'overrideAdmin']],
  ['patch', '/products/999999/stock', { stockQuantity: 3 }, ['staff', 'admin', 'overrideAdmin']],
  ['delete', '/products/999999', undefined, ['staff', 'admin', 'overrideAdmin']],
  ['get', '/staff/orders', undefined, ['staff', 'admin', 'overrideAdmin']],
  ['patch', `/staff/orders/${FAKE}/status`, { status: 'processing', reason: 'Customer called us' }, ['staff', 'admin', 'overrideAdmin']],
  ['get', '/staff/products', undefined, ['staff', 'admin', 'overrideAdmin']],
  ['get', '/staff/stats', undefined, ['staff', 'admin', 'overrideAdmin']],
  ['get', '/admin/users', undefined, ['admin', 'overrideAdmin']],
  ['post', '/admin/users', { name: 'Nobody Here', email: 'nobody@example.com', password: 'longenough1', role: 'staff' }, ['admin', 'overrideAdmin'], 'creates'],
  ['patch', `/admin/users/${FAKE}`, { isActive: false }, ['admin', 'overrideAdmin']],
  ['put', `/admin/users/${FAKE}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'Needed for audits' }, ['admin', 'overrideAdmin']],
  ['get', '/admin/audit', undefined, ['admin', 'overrideAdmin']],
  ['get', '/admin/reports', undefined, ['admin', 'overrideAdmin']],
  ['post', '/admin/reports/generate', {}, ['admin', 'overrideAdmin']],
  ['get', '/admin/emails', undefined, ['admin', 'overrideAdmin']],
  ['post', '/admin/jobs/email-queue', undefined, ['admin', 'overrideAdmin']]
];
// override-mode routes need the reason in the query string
const withReason = (path) => (path.startsWith('/prescriptions/') && !path.includes('/mine') ? `${path}${reason}` : path);

describe('permission matrix: every role against every endpoint group', () => {
  test.each(MATRIX.map((m) => [`${m[0].toUpperCase()} ${m[1].replace(FAKE, ':id')}`, ...m]))('%s', async (label, method, path, body, allowed) => {
    // 401: no token
    expect((await send(null, method, withReason(path), body)).status).toBe(401);
    for (const role of ROLES) {
      const res = await send(role, method, withReason(path), body);
      if (allowed.includes(role)) expect([role, label, res.status]).not.toEqual(expect.arrayContaining([403]));
      if (allowed.includes(role)) expect([401, 403]).not.toContain(res.status);
      else expect({ role, label, status: res.status }).toEqual({ role, label, status: 403 });
    }
  });

  test('public and any-user routes: anonymous is fine on the catalogue, 401 on /auth/me, every role can read /auth/me and /notifications', async () => {
    expect((await request(app).get(`${API}/products`)).status).toBe(200);
    expect((await request(app).get(`${API}/auth/me`)).status).toBe(401);
    expect((await request(app).get(`${API}/notifications`)).status).toBe(401);
    for (const role of ROLES) {
      expect((await send(role, 'get', '/auth/me')).status).toBe(200);
      expect((await send(role, 'get', '/notifications')).status).toBe(200);
    }
  });

  test('the four roles are exactly customer, staff, pharmacist, admin, and /auth/me lists each role\'s permissions', async () => {
    expect(await User.distinct('role')).toEqual(expect.arrayContaining(['customer', 'staff', 'pharmacist', 'admin']));
    expect((await User.distinct('role')).sort()).toEqual(['admin', 'customer', 'pharmacist', 'staff']);
    expect(A.pharmacist.user.permissions).toEqual(['prescriptions:review']);
    expect(A.staff.user.permissions).not.toContain('prescriptions:review');
    expect(A.pharmacist.user.permissions).not.toContain('products:manage'); // no inheritance from staff
    expect(A.admin.user.permissions).not.toContain('prescriptions:review');
    expect(A.admin.user.prescriptionOverride).toBe(false);
    expect(A.overrideAdmin.user.prescriptionOverride).toBe(true);
  });
});

describe('customer rules', () => {
  test('sign-up always makes a customer, whatever the body says', async () => {
    const res = await request(app).post(`${API}/auth/register`).send({ fullName: 'Sneaky One', email: 'sneaky@example.com', password: 'longenough1', role: 'admin' });
    expect(res.status).toBe(400); // unknown field
    const ok = await request(app).post(`${API}/auth/register`).send({ fullName: 'Honest Two', email: 'honest@example.com', password: 'longenough1' });
    expect(ok.body.user.role).toBe('customer');
    expect(ok.body.user.permissions).toContain('orders:own');
  });
  test('a customer cannot change their own role or permissions through any route', async () => {
    const me = A.customer.user.id;
    expect((await send('customer', 'patch', `/admin/users/${me}`, { role: 'admin', reason: 'let me in' })).status).toBe(403);
    expect((await send('customer', 'put', `/admin/users/${me}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'let me in' })).status).toBe(403);
    expect((await User.findById(me)).role).toBe('customer');
  });
  test('a customer cannot read another customer\'s order, cart data or prescription file', async () => {
    const other = await login(app, 'customer2');
    const order = await Order.findOne({ userId: other.user.id });
    expect((await send('customer', 'get', `/orders/${order._id}`)).status).toBe(404);
    const rx = await Prescription.findOne({ userId: other.user.id });
    expect((await send('customer', 'get', `/prescriptions/${rx._id}/file`)).status).toBe(403);
    expect((await request(app).get(`${API}/prescriptions/${rx._id}/file`).set(other.auth)).status).toBe(200); // the owner can
  });
});

describe('staff rules', () => {
  test('staff cannot open prescription files or review, and see no customer email', async () => {
    const rx = await Prescription.findOne({ status: 'pending' });
    expect((await send('staff', 'get', `/prescriptions/${rx._id}/file`)).status).toBe(403);
    expect((await send('staff', 'get', `/prescriptions/${rx._id}/file${reason}`)).status).toBe(403);
    expect((await send('staff', 'patch', `/prescriptions/${rx._id}/approve`, {})).status).toBe(403);
    const orders = (await send('staff', 'get', '/staff/orders?limit=3')).body.items;
    for (const o of orders) expect(o.customer.email).toBeUndefined();
  });
  test('staff move orders one step at a time and every change is audited', async () => {
    const conf = (await send('staff', 'get', '/staff/orders?status=confirmed&limit=1')).body.items[0];
    expect((await send('staff', 'patch', `/staff/orders/${conf.id}/status`, { status: 'shipped' })).status).toBe(409);
    const ok = await send('staff', 'patch', `/staff/orders/${conf.id}/status`, { status: 'processing' });
    expect(ok.status).toBe(200);
    const row = await AuditLog.findOne({ action: 'order.status.change', entityId: conf.id });
    expect(row).toMatchObject({ actorEmail: 'staff@curacare.test', actorRole: 'staff', result: 'success', before: { status: 'confirmed' }, after: { status: 'processing' } });
  });
  test('product create, update, stock and hide are audited', async () => {
    const c = await send('staff', 'post', '/products', { name: 'Audit Syrup', description: 'd', price: 12, category: 'Testing', form: 'Syrup', stockQuantity: 4 });
    expect(c.status).toBe(201);
    await send('staff', 'put', `/products/${c.body.id}`, { price: 15 });
    await send('staff', 'patch', `/products/${c.body.id}/stock`, { stockQuantity: 9 });
    await send('staff', 'delete', `/products/${c.body.id}`);
    const actions = (await AuditLog.find({ entityType: 'product', entityId: String(c.body.id) }).sort({ createdAt: 1 })).map((r) => r.action);
    expect(actions).toEqual(['product.create', 'product.update', 'product.stock', 'product.hide']);
  });
  test('a customer cancelling their own order is audited too', async () => {
    const { Cart } = require('../backend/src/models');
    const u = A.customer;
    const addr = (await send('customer', 'post', '/addresses', { label: 'H', street: '1 St', city: 'Cairo', governorate: 'Cairo' })).body._id;
    await send('customer', 'post', '/cart/items', { productId: 1, quantity: 1 });
    const o = await send('customer', 'post', '/orders', { addressId: addr, paymentMethod: 'cash_on_delivery' });
    expect(o.status).toBe(201);
    expect((await send('customer', 'post', `/orders/${o.body.order.id}/cancel`)).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: 'order.cancel', actorEmail: u.user.email })).toBe(1);
    expect(Cart).toBeTruthy();
  });
});

describe('pharmacist rules', () => {
  let rxId;
  beforeAll(async () => {
    const up = await send('customer', 'post', '/prescriptions').attach('file', PNG, 'perm.png');
    rxId = up.body.id;
  });
  test('pharmacist has no staff powers: no products, no order status, no stats', async () => {
    expect((await send('pharmacist', 'post', '/products', { name: 'X', description: 'd', price: 5, category: 'Misc', form: 'Tablet' })).status).toBe(403);
    expect((await send('pharmacist', 'patch', '/products/1/stock', { stockQuantity: 5 })).status).toBe(403);
    expect((await send('pharmacist', 'get', '/staff/orders')).status).toBe(403);
    expect((await send('pharmacist', 'patch', `/staff/orders/${FAKE}/status`, { status: 'processing' })).status).toBe(403);
    expect((await send('pharmacist', 'get', '/staff/stats')).status).toBe(403);
    expect((await send('pharmacist', 'get', '/admin/users')).status).toBe(403);
  });
  test('the review queue shows the customer name only, and the context shows only what the review needs', async () => {
    const q = (await send('pharmacist', 'get', '/prescriptions/pending')).body;
    const item = q.find((p) => p.id === rxId);
    expect(item.customer).toEqual({ name: 'Sara Customer' });
    const ctx = (await send('pharmacist', 'get', `/prescriptions/${rxId}/context`)).body;
    expect(Object.keys(ctx).sort()).toEqual(['items', 'order', 'prescription']);
    expect(JSON.stringify(ctx)).not.toMatch(/email|phone|street|passwordHash/);
  });
  test('rejecting needs a reason; the decision is audited with who, when and why; opening the file is audited', async () => {
    expect((await send('pharmacist', 'patch', `/prescriptions/${rxId}/reject`, { reason: 'x' })).status).toBe(400);
    expect((await send('pharmacist', 'get', `/prescriptions/${rxId}/file`)).status).toBe(200);
    const rej = await send('pharmacist', 'patch', `/prescriptions/${rxId}/reject`, { reason: 'Photo is not readable' });
    expect(rej.body.status).toBe('rejected');
    const row = await AuditLog.findOne({ action: 'prescription.reject', entityId: rxId });
    expect(row).toMatchObject({ actorEmail: 'pharmacist@curacare.test', actorRole: 'pharmacist', reason: 'Photo is not readable', result: 'success', meta: { mode: 'review' } });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(await AuditLog.countDocuments({ action: 'prescription.file.view', entityId: rxId, actorRole: 'pharmacist' })).toBe(1);
    const log = (await send('pharmacist', 'get', '/prescriptions/reviewed')).body.find((p) => p.id === rxId);
    expect(log).toMatchObject({ status: 'rejected', reviewedBy: { name: 'Dr. Mona Pharmacist' } });
  });
  test('a decision is final except through a documented correction, and never after the prescription was used', async () => {
    expect((await send('pharmacist', 'patch', `/prescriptions/${rxId}/approve`, {})).status).toBe(409);
    expect((await send('pharmacist', 'post', `/prescriptions/${rxId}/correct`, { status: 'approved', correctionReason: 'short' })).status).toBe(400);
    const fixed = await send('pharmacist', 'post', `/prescriptions/${rxId}/correct`, { status: 'approved', correctionReason: 'Doctor confirmed the prescription by phone' });
    expect(fixed.body.status).toBe('approved');
    expect(await AuditLog.countDocuments({ action: 'prescription.correction', entityId: rxId })).toBe(1);
    await Prescription.updateOne({ _id: rxId }, { usedByOrder: FAKE });
    expect((await send('pharmacist', 'post', `/prescriptions/${rxId}/correct`, { status: 'rejected', reason: 'changed my mind', correctionReason: 'Second thoughts about it' })).status).toBe(409);
  });
});

describe('admin: accounts, roles and the audit log', () => {
  let created;
  test('admin creates staff and pharmacist accounts (never an admin) and the new login works with its own role', async () => {
    expect((await send('admin', 'post', '/admin/users', { name: 'New Admin', email: 'na@example.com', password: 'longenough1', role: 'admin' })).status).toBe(400);
    expect((await send('admin', 'post', '/admin/users', { name: 'New Admin', email: 'na@example.com', password: 'longenough1', role: 'customer' })).status).toBe(400);
    const s = await send('admin', 'post', '/admin/users', { name: 'New Staff', email: 'new.staff@example.com', password: 'longenough1', role: 'staff' });
    expect(s.status).toBe(201);
    expect(JSON.stringify(s.body)).not.toMatch(/passwordHash|longenough1/);
    expect((await send('admin', 'post', '/admin/users', { name: 'New Staff', email: 'new.staff@example.com', password: 'longenough1', role: 'staff' })).status).toBe(409);
    const p = await send('admin', 'post', '/admin/users', { name: 'New Pharm', email: 'new.pharm@example.com', password: 'longenough1', role: 'pharmacist' });
    created = { staff: s.body, pharmacist: p.body };
    const l = await request(app).post(`${API}/auth/login`).send({ email: 'new.pharm@example.com', password: 'longenough1' });
    expect(l.body.user.role).toBe('pharmacist');
    expect(await AuditLog.countDocuments({ action: { $in: ['user.create.staff', 'user.create.pharmacist'] }, actorEmail: 'admin@curacare.test', 'meta.email': { $in: ['new.staff@example.com', 'new.pharm@example.com'] } })).toBe(2);
  });
  test('role change, disable and enable work, are audited, and take effect at once', async () => {
    const id = created.staff.id;
    expect((await send('admin', 'patch', `/admin/users/${id}`, { role: 'admin' })).status).toBe(400); // making an admin needs a reason
    const roleRes = await send('admin', 'patch', `/admin/users/${id}`, { role: 'pharmacist', reason: 'Moved to the pharmacy desk' });
    expect(roleRes.body.role).toBe('pharmacist');
    const dis = await send('admin', 'patch', `/admin/users/${id}`, { isActive: false, reason: 'Left the company' });
    expect(dis.status).toBe(200);
    expect((await request(app).post(`${API}/auth/login`).send({ email: 'new.staff@example.com', password: 'longenough1' })).status).toBe(401);
    await send('admin', 'patch', `/admin/users/${id}`, { isActive: true });
    const actions = (await AuditLog.find({ entityId: id, entityType: 'user' }).sort({ createdAt: 1 })).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['user.create.staff', 'user.role.change', 'user.disable', 'user.enable']));
    const roleRow = await AuditLog.findOne({ action: 'user.role.change', entityId: id });
    expect(roleRow).toMatchObject({ reason: 'Moved to the pharmacy desk', before: { role: 'staff' }, after: { role: 'pharmacist' } });
  });
  test('an admin cannot change their own role, status or permissions', async () => {
    const me = A.admin.user.id;
    expect((await send('admin', 'patch', `/admin/users/${me}`, { isActive: false })).status).toBe(409);
    expect((await send('admin', 'put', `/admin/users/${me}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'give myself it' })).status).toBe(409);
    expect((await User.findById(me)).permissions).toEqual([]);
  });
  test('the audit log is paginated, filterable, readable only by admins and cannot be changed', async () => {
    const page = await send('admin', 'get', '/admin/audit?limit=5');
    expect(page.body).toMatchObject({ page: 1 });
    expect(page.body.items.length).toBeLessThanOrEqual(5);
    expect(page.body.total).toBeGreaterThan(5);
    const one = (await send('admin', 'get', '/admin/audit?action=user.disable')).body;
    expect(one.items.every((r) => r.action === 'user.disable')).toBe(true);
    expect((await send('admin', 'get', '/admin/audit?entityType=bogus')).status).toBe(400);
    for (const r of ['customer', 'staff', 'pharmacist']) expect((await send(r, 'get', '/admin/audit')).status).toBe(403);
    // no route can edit or delete audit rows
    for (const m of ['put', 'patch', 'delete', 'post']) expect([404, 405]).toContain((await send('admin', m, `/admin/audit/${FAKE}`, {})).status);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/cannot be changed or deleted/);
    await expect(AuditLog.updateOne({}, { reason: 'edited' })).rejects.toThrow(/cannot be changed or deleted/);
    const row = await AuditLog.findOne();
    row.reason = 'edited';
    await expect(row.save()).rejects.toThrow(/cannot be changed or deleted/);
  });
  test('admin intervention on an order needs a reason and is audited as an intervention', async () => {
    const conf = (await send('admin', 'get', '/staff/orders?status=confirmed&limit=1')).body.items[0];
    expect((await send('admin', 'patch', `/staff/orders/${conf.id}/status`, { status: 'processing' })).status).toBe(400);
    const ok = await send('admin', 'patch', `/staff/orders/${conf.id}/status`, { status: 'processing', reason: 'Customer phoned to rush it' });
    expect(ok.status).toBe(200);
    expect(await AuditLog.findOne({ action: 'order.status.intervention', entityId: conf.id })).toMatchObject({ reason: 'Customer phoned to rush it', actorRole: 'admin' });
  });
});

describe('prescriptions:override (separate, optional, off by default, audited)', () => {
  let rxId;
  beforeAll(async () => {
    const up = await send('customer', 'post', '/prescriptions').attach('file', PNG, 'override.png');
    rxId = up.body.id;
  });
  test('an admin is refused by default and the refusal is audited', async () => {
    const was = await AuditLog.countDocuments({ action: 'prescription.override.denied', actorEmail: 'admin@curacare.test' });
    for (const [m, p, b] of [['get', '/prescriptions/pending'], ['get', `/prescriptions/${rxId}/file`], ['patch', `/prescriptions/${rxId}/approve`, {}]]) {
      expect((await send('admin', m, `${p}${reason}`, b)).status).toBe(403); // even with a reason
    }
    const denied = await AuditLog.find({ action: 'prescription.override.denied', actorEmail: 'admin@curacare.test' });
    expect(denied.length).toBe(was + 3);
    expect(denied.every((r) => r.result === 'denied')).toBe(true);
    expect((await Prescription.findById(rxId)).status).toBe('pending');
  });
  test('an admin cannot grant it to themselves; another admin can, with a reason, and it is audited', async () => {
    const id = A.admin.user.id;
    expect((await send('admin', 'put', `/admin/users/${id}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'for myself' })).status).toBe(409);
    expect((await send('overrideAdmin', 'put', `/admin/users/${id}/permissions`, { permission: 'prescriptions:override', enabled: true })).status).toBe(400); // no reason
    expect((await send('overrideAdmin', 'put', `/admin/users/${A.pharmacist.user.id}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'not an admin' })).status).toBe(409);
    const ok = await send('overrideAdmin', 'put', `/admin/users/${id}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'Covering the pharmacist on leave' });
    expect(ok.status).toBe(200);
    expect(ok.body.prescriptionOverride).toBe(true);
    expect(await AuditLog.findOne({ action: 'permission.grant', entityId: id })).toMatchObject({ actorEmail: 'override.admin@curacare.test', reason: 'Covering the pharmacist on leave', meta: { permission: 'prescriptions:override' } });
    // the grant works at once, with the existing token
    expect((await send('admin', 'get', `/prescriptions/pending${reason}`)).status).toBe(200);
    // revoke again so the other tests keep their meaning
    expect((await send('overrideAdmin', 'put', `/admin/users/${id}/permissions`, { permission: 'prescriptions:override', enabled: false, reason: 'Pharmacist is back' })).status).toBe(200);
    expect((await send('admin', 'get', `/prescriptions/pending${reason}`)).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: 'permission.revoke', entityId: id })).toBe(1);
  });
  test('with the permission, a reason is required for every use and every use is audited', async () => {
    expect((await send('overrideAdmin', 'get', '/prescriptions/pending')).status).toBe(400);
    expect((await send('overrideAdmin', 'get', '/prescriptions/pending?overrideReason=abc')).status).toBe(400);
    expect((await send('overrideAdmin', 'get', `/prescriptions/${rxId}/file`)).status).toBe(400);
    const before = await AuditLog.countDocuments({ action: 'prescription.override.access' });
    expect((await send('overrideAdmin', 'get', `/prescriptions/pending${reason}`)).status).toBe(200);
    expect((await send('overrideAdmin', 'get', `/prescriptions/${rxId}/file${reason}`)).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: 'prescription.override.access' })).toBe(before + 2);
    expect(await AuditLog.findOne({ action: 'prescription.file.view', actorEmail: 'override.admin@curacare.test' })).toMatchObject({ entityId: rxId, meta: { mode: 'override' } });
    const approve = await send('overrideAdmin', 'patch', `/prescriptions/${rxId}/approve${reason}`, {});
    expect(approve.body.status).toBe('approved');
    const row = await AuditLog.findOne({ action: 'prescription.approve', entityId: rxId });
    expect(row).toMatchObject({ actorEmail: 'override.admin@curacare.test', reason: 'Exceptional case approved by management', meta: { mode: 'override' } });
  });
  test('changing a role drops extra permissions', async () => {
    const t = await send('admin', 'post', '/admin/users', { name: 'Temp Pharm', email: 'temp@example.com', password: 'longenough1', role: 'pharmacist' });
    expect((await send('overrideAdmin', 'patch', `/admin/users/${t.body.id}`, { role: 'admin', reason: 'Temporary admin cover' })).status).toBe(200);
    await send('overrideAdmin', 'put', `/admin/users/${t.body.id}/permissions`, { permission: 'prescriptions:override', enabled: true, reason: 'Temporary cover' });
    const back = await send('overrideAdmin', 'patch', `/admin/users/${t.body.id}`, { role: 'staff' });
    expect(back.body.permissions).not.toContain('prescriptions:override');
    expect((await User.findById(t.body.id)).permissions).toEqual([]);
  });
});
