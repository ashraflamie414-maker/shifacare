const { request, setup, teardown, login } = require('./helpers');
let app;
beforeAll(async () => { app = await setup('staff'); });
afterAll(teardown);

describe('role based access control (enforced on the server)', () => {
  const routes = [
    ['get', '/api/v1/staff/orders'], ['get', '/api/v1/staff/products'], ['get', '/api/v1/staff/stats'],
    ['get', '/api/v1/prescriptions/pending'], ['get', '/api/v1/admin/users'], ['get', '/api/v1/admin/reports']
  ];
  test('anonymous users get 401 on every protected route', async () => {
    for (const [m, p] of routes) expect((await request(app)[m](p)).status).toBe(401);
  });
  test('a customer gets 403 on every staff, pharmacist and admin route', async () => {
    const { auth } = await login(app, 'user');
    for (const [m, p] of routes) expect((await request(app)[m](p).set(auth)).status).toBe(403);
  });
  test('staff can run the shop but cannot review prescriptions or use admin routes', async () => {
    const { auth } = await login(app, 'staff');
    expect((await request(app).get('/api/v1/staff/orders').set(auth)).status).toBe(200);
    expect((await request(app).get('/api/v1/prescriptions/pending').set(auth)).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/users').set(auth)).status).toBe(403);
  });
  test('pharmacist reviews prescriptions but cannot use admin routes; admin can do everything', async () => {
    const ph = await login(app, 'pharmacist');
    expect((await request(app).get('/api/v1/prescriptions/pending').set(ph.auth)).status).toBe(200);
    expect((await request(app).get('/api/v1/admin/users').set(ph.auth)).status).toBe(403);
    const ad = await login(app, 'admin');
    for (const [m, p] of routes.filter(([, path]) => !path.includes('/prescriptions/'))) expect((await request(app)[m](p).set(ad.auth)).status).toBe(200);
    // an admin is not a reviewer: prescriptions need the separate override permission
    expect((await request(app).get('/api/v1/prescriptions/pending').set(ad.auth)).status).toBe(403);
  });
  test('a token for a deleted-or-disabled account stops working at once', async () => {
    const ad = await login(app, 'admin');
    const reg = await request(app).post('/api/v1/auth/register').send({ fullName: 'Soon Gone', email: 'gone@example.com', password: 'longenough1' });
    const l = await request(app).post('/api/v1/auth/login').send({ email: 'gone@example.com', password: 'longenough1' });
    const auth = { Authorization: `Bearer ${l.body.token}` };
    expect((await request(app).get('/api/v1/auth/me').set(auth)).status).toBe(200);
    expect((await request(app).patch(`/api/v1/admin/users/${reg.body.user.id}`).set(ad.auth).send({ isActive: false })).status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth)).status).toBe(401);
  });
});

describe('staff orders, stats and filters', () => {
  test('staff/orders is paginated and filterable', async () => {
    const { auth } = await login(app, 'staff');
    const all = await request(app).get('/api/v1/staff/orders?limit=10').set(auth);
    expect(all.body).toMatchObject({ total: 45, page: 1, pages: 5 });
    expect(all.body.items[0].customer.name).toBeTruthy();
    expect(all.body.items[0].customer.email).toBeUndefined(); // staff do not see customer email addresses
    const delivered = await request(app).get('/api/v1/staff/orders?status=delivered&paymentMethod=card').set(auth);
    expect(delivered.body.items.every((o) => o.status === 'delivered' && o.payment.method === 'card')).toBe(true);
    const search = await request(app).get('/api/v1/staff/orders?search=SC-SEED-0001').set(auth);
    expect(search.body.total).toBe(1);
    const range = await request(app).get('/api/v1/staff/orders?minTotal=200&maxTotal=400').set(auth);
    expect(range.body.items.every((o) => o.totalAmount >= 200 && o.totalAmount <= 400)).toBe(true);
    expect((await request(app).get('/api/v1/staff/orders?status=bogus').set(auth)).status).toBe(400);
  });

  test('order status follows the allowed steps and notifies the customer', async () => {
    const { auth } = await login(app, 'staff');
    const conf = await request(app).get('/api/v1/staff/orders?status=confirmed&limit=1').set(auth);
    const id = conf.body.items[0].id;
    expect((await request(app).patch(`/api/v1/staff/orders/${id}/status`).set(auth).send({ status: 'delivered' })).status).toBe(409); // cannot skip steps
    const step = await request(app).patch(`/api/v1/staff/orders/${id}/status`).set(auth).send({ status: 'processing' });
    expect(step.body.status).toBe('processing');
    expect(step.body.history.map((h) => h.status)).toEqual(['confirmed', 'processing']);
    const { EmailJob } = require('../backend/src/models');
    expect(await EmailJob.countDocuments({ template: 'order-status' })).toBeGreaterThan(0);
  });

  test('GET /staff/stats returns aggregates computed by the database', async () => {
    const { auth } = await login(app, 'staff');
    const stats = (await request(app).get('/api/v1/staff/stats').set(auth)).body;
    expect(stats.orders).toBe(45);
    expect(stats.byStatus.map((s) => s.label)).toEqual(['confirmed', 'processing', 'shipped', 'delivered', 'cancelled']);
    expect(stats.byStatus.reduce((n, s) => n + s.value, 0)).toBe(45);
    expect(stats.scope).toBe('operational');
    expect(stats.sales).toBeUndefined(); // staff get operational numbers only
    const admin = (await request(app).get('/api/v1/staff/stats').set((await login(app, 'admin')).auth)).body;
    expect(admin.scope).toBe('full');
    expect(admin.sales).toBeGreaterThan(0);
    expect(admin.topProducts.length).toBeGreaterThan(0);
    expect(admin.salesByDay.length).toBeGreaterThan(5);
    expect(stats.lowStock).toBeGreaterThanOrEqual(2);
    const week = (await request(app).get('/api/v1/staff/stats?days=7').set(auth)).body;
    expect(week.orders).toBeLessThan(stats.orders);
  });
});
