const { request, setup, teardown, login } = require('./helpers');
let app;
beforeAll(async () => { app = await setup('catalog'); });
afterAll(teardown);

describe('products', () => {
  test('list is paginated as { items, total, page, pages }', async () => {
    const res = await request(app).get('/api/v1/products?page=2&limit=8');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 24, page: 2, pages: 3 });
    expect(res.body.items).toHaveLength(8);
    expect(res.body.items[0]).toMatchObject({ id: 9 });
  });

  test('filters combine: need + audience + price range + availability', async () => {
    const res = await request(app).get('/api/v1/products?need=pain&audience=kids&minPrice=40&maxPrice=50&availability=in-stock');
    expect(res.body.items.map((p) => p.name)).toEqual(["Children's Paracetamol Syrup"]);
    const none = await request(app).get('/api/v1/products?need=skin&maxPrice=10');
    expect(none.body).toMatchObject({ total: 0, items: [] });
  });

  test('search is case-insensitive and treats regex characters as plain text', async () => {
    expect((await request(app).get('/api/v1/products?search=PARACETAMOL')).body.total).toBe(2);
    const evil = await request(app).get('/api/v1/products?search=' + encodeURIComponent('.*'));
    expect(evil.status).toBe(200);
    expect(evil.body.total).toBe(0);
  });

  test('out-of-stock filter and invalid filter values', async () => {
    const out = await request(app).get('/api/v1/products?availability=out-of-stock');
    expect(out.body.items.map((p) => p.name)).toContain('Adhesive Bandages Assorted');
    expect(out.body.items.every((p) => p.available === false)).toBe(true);
    expect((await request(app).get('/api/v1/products?need=magic')).status).toBe(400);
    expect((await request(app).get('/api/v1/products?limit=9999')).status).toBe(400);
  });

  test('GET /products/:id returns one product, 404 for unknown, 400 for junk', async () => {
    const ok = await request(app).get('/api/v1/products/21');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: 21, requiresPrescription: true, category: 'Prescription Medicines' });
    expect((await request(app).get('/api/v1/products/9999')).status).toBe(404);
    expect((await request(app).get('/api/v1/products/abc')).status).toBe(400);
  });

  test('no filters still returns products so older screens keep working', async () => {
    const res = await request(app).get('/api/v1/products');
    expect(res.body.items.length).toBeGreaterThanOrEqual(20);
  });
});

describe('product management and RBAC', () => {
  test('customers and anonymous users cannot create products', async () => {
    const body = { name: 'Test', description: 'd', price: 10, category: 'Misc', form: 'Tablet' };
    expect((await request(app).post('/api/v1/products').send(body)).status).toBe(401);
    const { auth } = await login(app, 'user');
    expect((await request(app).post('/api/v1/products').set(auth).send(body)).status).toBe(403);
  });

  test('staff create, edit, restock, hide and restore a product', async () => {
    const { auth } = await login(app, 'staff');
    const created = await request(app).post('/api/v1/products').set(auth).send({
      name: '<b>Test</b> <script>alert(1)</script>Syrup', description: 'A test product', price: 20, category: 'Testing', form: 'Syrup', needs: ['pain'], audiences: ['kids'], stockQuantity: 5
    });
    expect(created.status).toBe(201);
    expect(created.body.name).toBe('Test Syrup'); // XSS: HTML tags are stripped on the way in
    const id = created.body.id;
    expect((await request(app).put(`/api/v1/products/${id}`).set(auth).send({ price: 25 })).body.price).toBe(25);
    expect((await request(app).patch(`/api/v1/products/${id}/stock`).set(auth).send({ stockQuantity: -1 })).status).toBe(400);
    expect((await request(app).patch(`/api/v1/products/${id}/stock`).set(auth).send({ stockQuantity: 9 })).body.stockQuantity).toBe(9);
    expect((await request(app).delete(`/api/v1/products/${id}`).set(auth)).status).toBe(200);
    expect((await request(app).get(`/api/v1/products/${id}`)).status).toBe(404); // hidden from shoppers
    const hidden = await request(app).get('/api/v1/staff/products?active=false').set(auth);
    expect(hidden.body.items.map((p) => p.id)).toContain(id);
    expect((await request(app).put(`/api/v1/products/${id}`).set(auth).send({ isActive: true })).body.isActive).toBe(true);
  });

  test('unknown fields are rejected, so mass-assignment is not possible', async () => {
    const { auth } = await login(app, 'staff');
    const res = await request(app).put('/api/v1/products/1').set(auth).send({ price: 30, seq: 999 });
    expect(res.status).toBe(400);
  });
});
