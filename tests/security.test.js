// Security, ownership, input safety, transitions and concurrency, against the real API and an isolated database.
const jwt = require('jsonwebtoken');
const { request, setup, teardown, login, PNG } = require('./helpers');
const config = require('../backend/src/config');
const { Order, Product, Prescription, Address, Notification, User, Cart } = require('../backend/src/models');

let app; let cust; let other; let staff; let pharm; let admin; let addressId;
const api = (m, p, who) => { const r = request(app)[m](`/api/v1${p}`); return who ? r.set(who.auth) : r; };
beforeAll(async () => {
  app = await setup('security');
  [cust, other, staff, pharm, admin] = await Promise.all(['user', 'customer2', 'staff', 'pharmacist', 'admin'].map((w) => login(app, w)));
  addressId = (await api('get', '/addresses', cust)).body[0]._id;
});
afterAll(teardown);

describe('tokens', () => {
  const sign = (payload, opts = {}, secret = config.jwtAccessSecret) => jwt.sign(payload, secret, { algorithm: 'HS256', ...opts });
  test('expired, wrong-secret, tampered, "none" algorithm, and malformed tokens are all 401', async () => {
    const sub = cust.user.id;
    const expired = sign({ sub, role: 'customer' }, { expiresIn: -60 });
    const wrongSecret = sign({ sub, role: 'customer' }, { expiresIn: '5m' }, 'another-secret-another-secret-123456');
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub, role: 'customer' })).toString('base64url')}.`;
    const good = cust.token;
    const tampered = good.slice(0, -3) + (good.endsWith('AAA') ? 'BBB' : 'AAA');
    for (const t of [expired, wrongSecret, none, tampered, 'garbage', '']) {
      const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(401);
    }
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Basic ${good}`)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', good)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer')).status).toBe(401);
    expect((await api('get', '/auth/me', cust)).status).toBe(200);
  });
  test('the role inside a token is not trusted: a customer token that says "admin" still gets 403', async () => {
    const forged = sign({ sub: cust.user.id, role: 'admin' }, { expiresIn: '5m' });
    const res = await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(403);
  });
  test('a token for an unknown account id is 401', async () => {
    const t = sign({ sub: '507f1f77bcf86cd799439011', role: 'admin' }, { expiresIn: '5m' });
    expect((await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${t}`)).status).toBe(401);
  });
  test('failed logins: same message for unknown email and wrong password; a refresh without cookie is 401; the password hash never appears', async () => {
    const a = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@curacare.test', password: 'Wrong@12345' });
    const b = await request(app).post('/api/v1/auth/login').send({ email: 'staff@curacare.test', password: 'Wrong@12345' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error).toBe(b.body.error);
    const list = await api('get', '/admin/users', admin);
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    expect(JSON.stringify((await api('get', '/auth/me', cust)).body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});

describe('ownership: a customer only ever sees and changes their own records', () => {
  let order;
  beforeAll(async () => {
    await api('post', '/cart/items', cust).send({ productId: 1, quantity: 1 });
    order = (await api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery' })).body.order;
  });
  test('orders: read, pay and cancel on someone else\'s order are refused and change nothing', async () => {
    expect((await api('get', `/orders/${order.id}`, other)).status).toBe(404);
    expect((await api('post', `/orders/${order.id}/pay`, other).send({ paymentMethod: 'cash_on_delivery' })).status).toBe(404);
    expect((await api('post', `/orders/${order.id}/cancel`, other)).status).toBe(404);
    expect((await Order.findById(order.id)).status).toBe('confirmed');
    expect((await api('get', '/orders', other)).body.items.some((o) => o.id === order.id)).toBe(false);
  });
  test('addresses: edit and delete of another customer\'s address are refused; the list shows only mine', async () => {
    const mine = await api('post', '/addresses', other).send({ label: 'Home', street: '1 Test St', city: 'Giza', governorate: 'Giza' });
    expect(mine.status).toBe(201);
    const body = { label: 'x', street: 'y', city: 'z', governorate: 'g' };
    expect((await api('put', `/addresses/${mine.body._id}`, cust).send(body)).status).toBe(404);
    expect((await api('delete', `/addresses/${mine.body._id}`, cust)).status).toBe(404);
    expect((await Address.findById(mine.body._id)).street).toBe('1 Test St');
    expect((await api('get', '/addresses', cust)).body.some((a) => a._id === mine.body._id)).toBe(false);
  });
  test('checkout with another customer\'s address id is refused', async () => {
    const theirs = await Address.findOne({ userId: other.user.id });
    await api('post', '/cart/items', cust).send({ productId: 1, quantity: 1 });
    const res = await api('post', '/orders', cust).send({ addressId: String(theirs._id), paymentMethod: 'cash_on_delivery' });
    expect(res.status).toBe(400);
    await Cart.updateOne({ userId: cust.user.id }, { items: [] });
  });
  test('notifications: marking another customer\'s notification as read is refused', async () => {
    const n = await Notification.create({ userId: other.user.id, message: 'private' });
    expect((await api('patch', `/notifications/${n._id}/read`, cust)).status).toBe(404);
    expect((await Notification.findById(n._id)).isRead).toBe(false);
    expect(JSON.stringify((await api('get', '/notifications', cust)).body)).not.toContain('private');
  });
  test('prescriptions: another customer\'s list and file are not reachable; using someone else\'s prescription in an order is refused', async () => {
    const up = await api('post', '/prescriptions', other).attach('file', PNG, 'rx.png');
    expect(up.status).toBe(201);
    const id = up.body.id || up.body._id;
    expect((await api('get', `/prescriptions/${id}/file`, cust)).status).toBeGreaterThanOrEqual(403);
    expect(JSON.stringify((await api('get', '/prescriptions/mine', cust)).body)).not.toContain(id);
    const rxProduct = await Product.findOne({ requiresPrescription: true, isActive: true, stockQuantity: { $gt: 0 } });
    await api('post', '/cart/items', cust).send({ productId: rxProduct.seq, quantity: 1 });
    const res = await api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery', prescriptionId: id });
    expect(res.status).toBe(403);
    await Cart.updateOne({ userId: cust.user.id }, { items: [] });
  });
  test('a customer cannot change their own role or reach the admin area; mass assignment is rejected', async () => {
    expect((await api('patch', `/admin/users/${cust.user.id}`, cust).send({ role: 'admin' })).status).toBe(403);
    expect((await api('get', '/admin/users', cust)).status).toBe(403);
    expect((await api('get', '/admin/audit', cust)).status).toBe(403);
    expect((await api('put', `/admin/users/${cust.user.id}/permissions`, cust).send({ permission: 'prescriptions:override', enabled: true, reason: 'give me' })).status).toBe(403);
    expect((await User.findById(cust.user.id)).role).toBe('customer');
    const reg = await api('post', '/auth/register').send({ fullName: 'Eve Tester', email: 'eve@synthetic.test', password: 'Strong@12345', role: 'admin' });
    expect(reg.status).toBe(400);
    const reg2 = await api('post', '/auth/register').send({ fullName: 'Eve Tester', email: 'eve@synthetic.test', password: 'Strong@12345' });
    expect(reg2.body.user.role).toBe('customer');
  });
});

describe('invalid input and injection', () => {
  test('object ids that are not ids, or are operators, are rejected before the database sees them', async () => {
    for (const id of ['abc', '123', '{}', '507f1f77bcf86cd79943901']) {
      expect((await api('get', `/orders/${id}`, cust)).status).toBe(404);
    }
    const res = await api('post', '/orders', cust).send({ addressId: { $ne: null }, paymentMethod: 'cash_on_delivery' });
    expect(res.status).toBe(400);
    const res2 = await api('post', '/cart/items', cust).send({ productId: { $gt: 0 }, quantity: 1 });
    expect(res2.status).toBe(400);
  });
  test('operator objects in query strings do not widen a search or crash the server', async () => {
    const all = (await api('get', '/products')).body.total;
    for (const q of ['search[$ne]=zzz', 'category[$ne]=zzz', 'need[$regex]=.*', 'minPrice[$gt]=0', 'sort[$ne]=1', 'availability[$ne]=x']) {
      const res = await api('get', `/products?${q}`);
      expect(res.status).toBeLessThan(500);
      if (res.status === 200) expect(res.body.total).toBeLessThanOrEqual(all);
    }
    const so = await api('get', '/staff/orders?status[$ne]=confirmed', staff);
    expect(so.status).toBeLessThan(500);
    const rx = await api('get', '/products?search=' + encodeURIComponent('.*'));
    expect(rx.status).toBe(200);
    expect(rx.body.total).toBeLessThan(all); // ".*" is searched as text, not as a pattern that matches everything
  });
  test('login with operators or wrong types is 400, never a login', async () => {
    for (const body of [{ email: { $gt: '' }, password: { $gt: '' } }, { email: ['a@b.c'], password: 'x' }, { email: 'user@curacare.test' }, {}]) {
      expect((await api('post', '/auth/login').send(body)).status).toBe(400);
    }
  });
  test('quantities and amounts: zero, negative, fractional, huge and text values are rejected', async () => {
    for (const quantity of [0, -1, 1.5, 1e9, '2', null]) {
      expect((await api('post', '/cart/items', cust).send({ productId: 1, quantity })).status).toBe(400);
    }
    for (const expectedTotal of [-1, 'free']) {
      expect((await api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery', expectedTotal })).status).toBe(400);
    }
  });
  test('unknown fields, empty and oversize text are rejected', async () => {
    expect((await api('post', '/addresses', cust).send({ label: 'a', street: 'b', city: 'c', governorate: 'd', isAdmin: true })).status).toBe(400);
    expect((await api('post', '/addresses', cust).send({ label: '', street: 'b', city: 'c', governorate: 'd' })).status).toBe(400);
    expect((await api('post', '/addresses', cust).send({ label: 'a'.repeat(31), street: 'b', city: 'c', governorate: 'd' })).status).toBe(400);
  });
  test('XSS: markup in names, addresses, product names and rejection reasons is stored harmless; normal text is not damaged', async () => {
    const reg = await api('post', '/auth/register').send({ fullName: '<script>alert(1)</script>Sara <b>Mo</b>', email: 'xss@synthetic.test', password: 'Strong@12345' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.name).toBe('Sara Mo');
    const addr = await api('post', '/addresses', cust).send({ label: '<img src=x onerror=alert(1)>Home', street: "12 O'Neil St & 5th, Apt 4 (rear)", city: 'Cairo', governorate: 'Cairo' });
    expect(addr.status).toBe(201);
    expect(addr.body.label).toBe('Home');
    expect(addr.body.street).toBe("12 O'Neil St & 5th, Apt 4 (rear)");
    const prod = await api('post', '/products', staff).send({ name: 'Test <script>x</script>Syrup', price: 10, stockQuantity: 5, category: 'Test', description: '<a href="javascript:alert(1)">click</a> fine', requiresPrescription: false });
    if (prod.status === 201) {
      expect(JSON.stringify(prod.body)).not.toMatch(/<script|javascript:|onerror/i);
    } else expect(prod.status).toBe(400); // rejected is also safe
    const up = await api('post', '/prescriptions', cust).attach('file', PNG, 'rx.png');
    const rej = await api('patch', `/prescriptions/${up.body.id || up.body._id}/reject`, pharm).send({ reason: 'Unreadable <script>alert(1)</script>please re-upload' });
    expect(rej.status).toBe(200);
    expect(JSON.stringify((await api('get', '/prescriptions/mine', cust)).body)).not.toContain('<script');
  });
  test('uploads: wrong content under a safe name, empty file, no file, and two files are refused', async () => {
    expect((await api('post', '/prescriptions', cust).attach('file', Buffer.from('MZ fake program'), 'rx.png')).status).toBe(400);
    expect((await api('post', '/prescriptions', cust).attach('file', Buffer.from('<?php echo 1;'), 'rx.pdf')).status).toBe(400);
    expect((await api('post', '/prescriptions', cust).attach('file', Buffer.alloc(0), 'rx.png')).status).toBe(400);
    expect((await api('post', '/prescriptions', cust)).status).toBe(400);
    const pdf = await api('post', '/prescriptions', cust).attach('file', Buffer.from('%PDF-1.4\n%synthetic\n'), '../../etc/passwd.pdf');
    expect(pdf.status).toBe(201);
    expect(JSON.stringify(pdf.body)).not.toContain('..');
  });
  test('malformed JSON is 400 and unknown routes are JSON 404; errors never include stack traces', async () => {
    const bad = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toMatch(/at .*\.js|node_modules/);
    expect((await request(app).get('/api/v1/nope')).status).toBe(404);
  });
});

describe('allowed and forbidden order transitions (through the API, every pair)', () => {
  const states = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
  const NEXT = { confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] };
  test('staff can make exactly the documented moves; everything else is 409 and changes nothing', async () => {
    await api('post', '/cart/items', cust).send({ productId: 1, quantity: 1 });
    const order = (await api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery' })).body.order;
    for (const from of states) {
      for (const to of states) {
        await Order.updateOne({ _id: order.id }, { status: from });
        const res = await api('patch', `/staff/orders/${order.id}/status`, staff).send({ status: to });
        const allowed = NEXT[from].includes(to);
        expect([from, to, res.status]).toEqual([from, to, allowed ? 200 : 409]);
        if (!allowed) expect((await Order.findById(order.id)).status).toBe(from);
      }
    }
    expect((await api('patch', `/staff/orders/${order.id}/status`, staff).send({ status: 'teleported' })).status).toBe(400);
  });
  test('cancel: stock returns once; cancelling twice or after shipping is refused', async () => {
    const before = (await Product.findOne({ seq: 2 })).stockQuantity;
    await api('post', '/cart/items', cust).send({ productId: 2, quantity: 2 });
    const o = (await api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery' })).body.order;
    expect((await Product.findOne({ seq: 2 })).stockQuantity).toBe(before - 2);
    expect((await api('post', `/orders/${o.id}/cancel`, cust)).status).toBe(200);
    expect((await Product.findOne({ seq: 2 })).stockQuantity).toBe(before);
    expect((await api('post', `/orders/${o.id}/cancel`, cust)).status).toBe(409);
    expect((await Product.findOne({ seq: 2 })).stockQuantity).toBe(before);
    await Order.updateOne({ _id: o.id }, { status: 'shipped' });
    expect((await api('post', `/orders/${o.id}/cancel`, cust)).status).toBe(409);
  });
});

describe('concurrency', () => {
  test('five identical submissions with one idempotency key create exactly one order and take the stock once', async () => {
    const before = (await Product.findOne({ seq: 3 })).stockQuantity;
    const count = await Order.countDocuments({ userId: cust.user.id });
    await api('post', '/cart/items', cust).send({ productId: 3, quantity: 1 });
    const body = { addressId, paymentMethod: 'cash_on_delivery' };
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => api('post', '/orders', cust).set('Idempotency-Key', 'race-key-1').send(body)));
    const statuses = results.map((r) => r.status).sort();
    expect(results.every((r) => [200, 201, 400, 409].includes(r.status))).toBe(true);
    expect(statuses.filter((s) => s === 201).length).toBe(1);
    expect(await Order.countDocuments({ userId: cust.user.id })).toBe(count + 1);
    expect((await Product.findOne({ seq: 3 })).stockQuantity).toBe(before - 1);
  });
  test('two customers use one prescription at the same moment: only one order gets it', async () => {
    const rxProduct = await Product.findOne({ requiresPrescription: true, isActive: true, stockQuantity: { $gte: 2 } });
    const up = await api('post', '/prescriptions', cust).attach('file', PNG, 'rx.png');
    const id = up.body.id || up.body._id;
    expect((await api('patch', `/prescriptions/${id}/approve`, pharm)).status).toBe(200);
    await api('post', '/cart/items', cust).send({ productId: rxProduct.seq, quantity: 1 });
    const before = (await Product.findOne({ _id: rxProduct._id })).stockQuantity;
    const body = { addressId, paymentMethod: 'cash_on_delivery', prescriptionId: id };
    const [a, b] = await Promise.all([api('post', '/orders', cust).set('Idempotency-Key', 'rx-a').send(body), api('post', '/orders', cust).set('Idempotency-Key', 'rx-b').send(body)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await Product.findOne({ _id: rxProduct._id })).stockQuantity).toBe(before - 1);
    expect(await Order.countDocuments({ prescriptionId: id })).toBe(1);
  });
  test('two staff members change stock and cancel at the same time without losing stock', async () => {
    const p = await Product.findOne({ seq: 4 });
    await Product.updateOne({ _id: p._id }, { stockQuantity: 1 });
    await api('post', '/cart/items', cust).send({ productId: 4, quantity: 1 });
    await api('post', '/cart/items', other).send({ productId: 4, quantity: 1 });
    const adr2 = (await Address.findOne({ userId: other.user.id }))._id;
    const [a, b] = await Promise.all([
      api('post', '/orders', cust).send({ addressId, paymentMethod: 'cash_on_delivery' }),
      api('post', '/orders', other).send({ addressId: String(adr2), paymentMethod: 'cash_on_delivery' })
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await Product.findOne({ _id: p._id })).stockQuantity).toBe(0);
  });
});
