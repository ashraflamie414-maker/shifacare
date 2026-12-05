const crypto = require('crypto');
const { request, setup, teardown, login } = require('./helpers');
const payments = require('../backend/src/services/payments');
const jobs = require('../backend/src/services/jobs');
const { Order, EmailJob, Report } = require('../backend/src/models');
let app;
beforeAll(async () => { app = await setup('system'); });
afterAll(teardown);

describe('platform', () => {
  test('health check reports the database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  test('security headers, no x-powered-by, JSON 404 and malformed JSON handled', async () => {
    const res = await request(app).get('/api/v1/products?limit=1');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeTruthy();
    expect(res.headers['content-security-policy']).toMatch(/default-src 'none'/);
    const nf = await request(app).get('/api/v1/nope');
    expect(nf.status).toBe(404);
    expect(nf.body.error).toBeTruthy();
    const bad = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(bad.status).toBe(400);
    const huge = await request(app).post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(100000) });
    expect(huge.status).toBe(413);
  });

  test('CORS allows only the configured origin and sends credentials headers', async () => {
    const good = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app).get('/api/v1/products').set('Origin', 'https://evil.example');
    expect(evil.status).toBe(403);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('OpenAPI document and Swagger page are served under /api/v1', async () => {
    const spec = await request(app).get('/api/v1/openapi.json');
    expect(spec.body.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.body.paths)).toEqual(expect.arrayContaining(['/auth/login', '/orders', '/staff/stats', '/prescriptions']));
    const ui = await request(app).get('/api/v1/docs');
    expect(ui.status).toBe(200);
    expect(ui.text).toMatch(/swagger-ui/);
  });
});

describe('background jobs', () => {
  test('queued emails are processed (logged when SMTP is not configured)', async () => {
    await EmailJob.create({ to: 'x@example.com', subject: 's', text: 't' });
    const res = await jobs.processEmailQueue();
    expect(res.processed).toBeGreaterThan(0);
    expect(await EmailJob.countDocuments({ status: 'queued' })).toBe(0);
  });

  test('daily report job stores a report and queues an email for the admins', async () => {
    const r = await jobs.generateDailyReport(new Date().toISOString().slice(0, 10));
    expect(r.data.orders).toBeGreaterThan(0);
    expect(await Report.countDocuments({ type: 'daily-sales' })).toBe(1);
    expect(await EmailJob.countDocuments({ template: 'daily-report', to: 'admin@curacare.test' })).toBe(1);
    const { auth } = await login(app, 'admin');
    const list = await request(app).get('/api/v1/admin/reports').set(auth);
    expect(list.body.items.length).toBe(1);
  });

  test('the cron endpoint only accepts the secret', async () => {
    expect((await request(app).get('/api/v1/jobs/daily')).status).toBe(401);
    expect((await request(app).get('/api/v1/jobs/daily').set('Authorization', 'Bearer wrong')).status).toBe(401);
    const ok = await request(app).get('/api/v1/jobs/daily').set('Authorization', 'Bearer cron-test-secret');
    expect(ok.status).toBe(200);
    expect(ok.body.report).toBeTruthy();
  });
});

describe('payment gateway integration', () => {
  test('sandbox gateway: Luhn check, expired card, decline and insufficient funds', async () => {
    const c = (number, expiry = '12/39') => payments.charge({ card: { number, expiry, cvv: '123' }, amount: 10 });
    expect((await c('4242424242424242')).status).toBe('successful');
    expect((await c('4242424242424241')).failureReason).toBe('Invalid card number');
    expect((await c('4242424242424242', '01/20')).failureReason).toBe('Card expired');
    expect((await c('4000000000000002')).failureReason).toBe('Card declined by the bank');
    expect((await c('4000000000009995')).failureReason).toBe('Insufficient funds');
  });

  test('Paymob webhook: bad signature is refused; a correctly signed success marks the order paid', async () => {
    const order = await Order.findOne({ 'payment.method': 'card' });
    order.payment.gateway = 'paymob';
    order.payment.reference = '987654';
    order.payment.status = 'pending';
    order.status = 'confirmed'; // the callback applies to a live order (a cancelled one is covered in external.test.js)
    await order.save();
    const secret = 'webhook-test-secret';
    process.env.PAYMOB_HMAC_SECRET = secret;
    const config = require('../backend/src/config');
    config.paymob.hmacSecret = secret;
    const obj = { amount_cents: 1000, created_at: '2026-12-05T10:00:00', currency: 'EGP', error_occured: false, has_parent_transaction: false, id: 55, integration_id: 1, is_3d_secure: true, is_auto_captured: false, is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: 987654 }, owner: 9, pending: false, source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success: true };
    const forged = await request(app).post('/api/v1/payments/paymob/webhook?hmac=deadbeef').send({ obj });
    expect(forged.status).toBe(401);
    const hmac = crypto.createHmac('sha512', secret).update([1000, '2026-12-05T10:00:00', 'EGP', false, false, 55, 1, true, false, false, false, true, false, 987654, 9, false, '2346', 'MasterCard', 'card', true].join('')).digest('hex');
    const good = await request(app).post(`/api/v1/payments/paymob/webhook?hmac=${hmac}`).send({ obj });
    expect(good.status).toBe(200);
    expect((await Order.findById(order._id)).payment.status).toBe('successful');
  });
});
