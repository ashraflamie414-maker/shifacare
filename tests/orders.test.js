const { request, setup, teardown, login, PNG } = require('./helpers');
const { Product, Order, Prescription } = require('../backend/src/models');
let app; let u; let addressId;
beforeAll(async () => {
  app = await setup('orders');
  u = await login(app, 'user');
  addressId = (await request(app).get('/api/v1/addresses').set(u.auth)).body[0]._id;
});
afterAll(teardown);

const add = (productId, quantity = 1, who = u) => request(app).post('/api/v1/cart/items').set(who.auth).send({ productId, quantity });
const card = { number: '4242 4242 4242 4242', expiry: '12/39', cvv: '123' };

describe('cart', () => {
  test('cart needs login', async () => { expect((await request(app).get('/api/v1/cart')).status).toBe(401); });

  test('add, change quantity, remove; totals include the delivery fee below 300 EGP', async () => {
    let res = await add(1, 2); // 2 x 35 = 70 -> fee 25
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ itemCount: 2, subtotal: 70, deliveryFee: 25, total: 95 });
    res = await request(app).put('/api/v1/cart/items/1').set(u.auth).send({ quantity: 3 });
    expect(res.body.subtotal).toBe(105);
    res = await request(app).delete('/api/v1/cart/items/1').set(u.auth);
    expect(res.body).toMatchObject({ itemCount: 0, total: 0 });
  });

  test('cannot add more than the stock, or an unknown or out-of-stock product', async () => {
    expect((await add(15, 5)).status).toBe(409); // only 4 in stock
    expect((await add(20, 1)).status).toBe(409); // sold out
    expect((await add(9999, 1)).status).toBe(404);
    expect((await add(1, 0)).status).toBe(400);
  });
});

describe('checkout', () => {
  test('place an order: stock drops, cart empties, notification appears, idempotency key prevents a duplicate', async () => {
    const before = (await Product.findOne({ seq: 5 })).stockQuantity;
    await add(5, 1); // 350 EGP, free delivery
    const body = { addressId, paymentMethod: 'cash_on_delivery', expectedTotal: 350 };
    const first = await request(app).post('/api/v1/orders').set(u.auth).set('Idempotency-Key', 'key-1').send(body);
    expect(first.status).toBe(201);
    expect(first.body.order).toMatchObject({ status: 'confirmed', totalAmount: 350, deliveryFee: 0, payment: { method: 'cash_on_delivery', status: 'pending' } });
    expect((await Product.findOne({ seq: 5 })).stockQuantity).toBe(before - 1);
    expect((await request(app).get('/api/v1/cart').set(u.auth)).body.itemCount).toBe(0);
    const again = await request(app).post('/api/v1/orders').set(u.auth).set('Idempotency-Key', 'key-1').send(body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ duplicate: true });
    expect(again.body.order.id).toBe(first.body.order.id);
    expect((await Product.findOne({ seq: 5 })).stockQuantity).toBe(before - 1);
    const notes = await request(app).get('/api/v1/notifications').set(u.auth);
    expect(notes.body.unreadCount).toBeGreaterThan(0);
    expect(notes.body.notifications[0].message).toMatch(first.body.order.orderNumber);
  });

  test('stale total returns 409 with the current total; empty cart is 400; foreign address is refused', async () => {
    await add(2, 1); // 120 + 25
    const stale = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery', expectedTotal: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.currentTotal).toBe(145);
    const other = await login(app, 'staff');
    const foreign = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId: '64b000000000000000000000', paymentMethod: 'cash_on_delivery' });
    expect(foreign.status).toBe(400);
    await request(app).delete('/api/v1/cart').set(u.auth);
    expect((await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery' })).status).toBe(400);
    expect(other.user.role).toBe('staff');
  });

  test('card payment: success, decline with retry, and the card number is never stored', async () => {
    await add(3, 1);
    const ok = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'card', card });
    expect(ok.body.order.payment).toMatchObject({ status: 'successful', cardLast4: '4242' });
    const stored = JSON.stringify(await Order.findById(ok.body.order.id).lean());
    expect(stored).not.toMatch(/4242 4242|"cvv"/);

    await add(3, 1);
    const declined = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'card', card: { ...card, number: '4000 0000 0000 0002' } });
    expect(declined.status).toBe(201);
    expect(declined.body.order.payment).toMatchObject({ status: 'failed', failureReason: 'Card declined by the bank' });
    const retry = await request(app).post(`/api/v1/orders/${declined.body.order.id}/pay`).set(u.auth).send({ paymentMethod: 'card', card });
    expect(retry.body.payment.status).toBe('successful');
    expect((await request(app).post(`/api/v1/orders/${declined.body.order.id}/pay`).set(u.auth).send({ paymentMethod: 'card', card })).status).toBe(409);
  });

  test('two buyers cannot oversell the last unit', async () => {
    await Product.updateOne({ seq: 6 }, { stockQuantity: 1 });
    const a = u;
    const b = await login(app, 'customer2');
    const bAddr = (await request(app).post('/api/v1/addresses').set(b.auth).send({ label: 'Work', street: '1 Test St', city: 'Cairo', governorate: 'Cairo' })).body._id;
    await add(6, 1, a); await add(6, 1, b);
    const results = await Promise.all([
      request(app).post('/api/v1/orders').set(a.auth).send({ addressId, paymentMethod: 'cash_on_delivery' }),
      request(app).post('/api/v1/orders').set(b.auth).send({ addressId: bAddr, paymentMethod: 'cash_on_delivery' })
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await Product.findOne({ seq: 6 })).stockQuantity).toBe(0);
  });

  test('my orders are paginated and private; cancel returns the stock', async () => {
    const list = await request(app).get('/api/v1/orders?limit=2').set(u.auth);
    expect(list.body).toMatchObject({ page: 1 });
    expect(list.body.items).toHaveLength(2);
    expect(list.body.total).toBeGreaterThan(2);
    const detail = await request(app).get(`/api/v1/orders/${list.body.items[0].id}`).set(u.auth);
    expect(detail.body.history.length).toBeGreaterThan(0);
    const mine = list.body.items.find((o) => o.status === 'confirmed');
    const stock = (await Product.findOne({ seq: mine.items[0].productId })).stockQuantity;
    const cancelled = await request(app).post(`/api/v1/orders/${mine.id}/cancel`).set(u.auth);
    expect(cancelled.body.status).toBe('cancelled');
    expect((await Product.findOne({ seq: mine.items[0].productId })).stockQuantity).toBe(stock + mine.items[0].quantity);
    expect((await request(app).post(`/api/v1/orders/${mine.id}/cancel`).set(u.auth)).status).toBe(409);
    const stranger = await login(app, 'staff');
    expect((await request(app).get(`/api/v1/orders/${mine.id}`).set(stranger.auth)).status).toBe(200); // staff may read
    const other = await request(app).post('/api/v1/auth/register').send({ fullName: 'Other Buyer', email: 'other@example.com', password: 'longenough1' });
    const o = await request(app).post('/api/v1/auth/login').send({ email: 'other@example.com', password: 'longenough1' });
    expect((await request(app).get(`/api/v1/orders/${mine.id}`).set({ Authorization: `Bearer ${o.body.token}` })).status).toBe(404); // not their order
    expect(other.status).toBe(201);
  });
});

describe('prescription flow', () => {
  test('Rx product cannot be ordered without an approved prescription; upload, pharmacist review, then order works once', async () => {
    await add(21, 1);
    const none = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery' });
    expect(none.status).toBe(400);

    const bad = await request(app).post('/api/v1/prescriptions').set(u.auth).attach('file', Buffer.from('not a real file'), 'x.png');
    expect(bad.status).toBe(400); // wrong magic bytes, even with a .png name
    const big = await request(app).post('/api/v1/prescriptions').set(u.auth).attach('file', Buffer.alloc(4 * 1024 * 1024 + 100, 1), 'big.pdf').then((r) => r.status, (e) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? 413 : 0));
    expect(big).toBe(413);
    const up = await request(app).post('/api/v1/prescriptions').set(u.auth).attach('file', PNG, 'my-rx.png');
    expect(up.status).toBe(201);
    expect(up.body.status).toBe('pending');
    const rxId = up.body.id;

    const pend = await login(app, 'pharmacist');
    const queue = await request(app).get('/api/v1/prescriptions/pending').set(pend.auth);
    expect(queue.body.map((p) => p.id)).toContain(rxId);
    expect(queue.body.find((p) => p.id === rxId).customer.name).toBe('Sara Customer');
    expect(queue.body.find((p) => p.id === rxId).customer.email).toBeUndefined(); // the pharmacist sees the least needed
    expect((await request(app).patch(`/api/v1/prescriptions/${rxId}/reject`).set(pend.auth).send({ reason: 'x' })).status).toBe(400);
    const file = await request(app).get(`/api/v1/prescriptions/${rxId}/file`).set(pend.auth).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.body.equals(PNG)).toBe(true);

    // not approved yet
    const early = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery', prescriptionId: rxId });
    expect(early.status).toBe(400);
    expect((await request(app).patch(`/api/v1/prescriptions/${rxId}/approve`).set(pend.auth)).body.status).toBe('approved');
    expect((await request(app).patch(`/api/v1/prescriptions/${rxId}/approve`).set(pend.auth)).status).toBe(409);

    const order = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery', prescriptionId: rxId });
    expect(order.status).toBe(201);
    expect((await Prescription.findById(rxId)).usedByOrder).toBeTruthy();
    await add(21, 1);
    const reuse = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery', prescriptionId: rxId });
    expect(reuse.status).toBe(409); // one prescription, one order
    const mine = await request(app).get('/api/v1/prescriptions/mine').set(u.auth);
    expect(mine.body.find((p) => p.id === rxId)).toMatchObject({ status: 'approved', used: true });
  });

  test("a customer cannot open someone else's prescription file", async () => {
    const other = await login(app, 'user');
    const pend = await login(app, 'pharmacist');
    const queue = await request(app).get('/api/v1/prescriptions/pending').set(pend.auth);
    const foreign = queue.body.find((p) => p.customer.name !== 'Sara Customer');
    expect((await request(app).get(`/api/v1/prescriptions/${foreign.id}/file`).set(other.auth)).status).toBe(403);
  });
});
