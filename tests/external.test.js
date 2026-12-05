// External services are replaced by mocks: payment gateway (global fetch), storage (cloudinary module), email (nodemailer).
// Nothing here reaches the network, and no real key is used.
const mockUploadStream = jest.fn();
const mockSendMail = jest.fn();
jest.mock('cloudinary', () => ({ v2: { config: jest.fn(), uploader: { upload_stream: (...a) => mockUploadStream(...a) }, url: (id) => `https://mock.cloudinary.test/${id}?signed=1` } }));
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: (...a) => mockSendMail(...a) }) }));

const { request, setup, teardown, login, PNG } = require('./helpers');
const config = require('../backend/src/config');
const { Order, Prescription, EmailJob, Product } = require('../backend/src/models');
const jobs = require('../backend/src/services/jobs');
const payments = require('../backend/src/services/payments');
const crypto = require('crypto');

let app; let u; let pharm; let addressId;
const realFetch = global.fetch;
const card = { number: '4242 4242 4242 4242', expiry: '12/39', cvv: '123' };
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, arrayBuffer: async () => Buffer.from(JSON.stringify(body)) });

beforeAll(async () => {
  app = await setup('external');
  u = await login(app, 'user');
  pharm = await login(app, 'pharmacist');
  addressId = (await request(app).get('/api/v1/addresses').set(u.auth)).body[0]._id;
});
afterAll(async () => { global.fetch = realFetch; await teardown(); });
afterEach(() => { global.fetch = realFetch; config.paymob.enabled = false; config.cloudinary.enabled = false; config.smtp.host = undefined; jest.clearAllMocks(); });

const placeCardOrder = async () => {
  await request(app).post('/api/v1/cart/items').set(u.auth).send({ productId: 1, quantity: 1 });
  return request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'card', card });
};
const enablePaymob = () => { Object.assign(config.paymob, { enabled: true, apiKey: 'test-key', integrationId: '1', iframeId: '2', baseUrl: 'https://paymob.mock.test', hmacSecret: 'wh-secret', timeoutMs: 300 }); };
const paymobOk = () => jest.fn(async (url) => {
  if (url.endsWith('/api/auth/tokens')) return json(201, { token: 'tok' });
  if (url.endsWith('/api/ecommerce/orders')) return json(201, { id: 777 });
  if (url.endsWith('/api/acceptance/payment_keys')) return json(201, { token: 'paykey' });
  return json(404, {});
});

describe('payment gateway (Paymob mocked)', () => {
  test('success: order stays pending, the customer gets a hosted payment link, no card data goes to the gateway', async () => {
    enablePaymob();
    global.fetch = paymobOk();
    const res = await placeCardOrder();
    expect(res.status).toBe(201);
    expect(res.body.order.payment).toMatchObject({ gateway: 'paymob', status: 'pending' });
    expect(res.body.order.payment.paymentUrl).toContain('https://paymob.mock.test/api/acceptance/iframes/2?payment_token=paykey');
    for (const [url, opts] of global.fetch.mock.calls) {
      expect(url.startsWith('https://paymob.mock.test/')).toBe(true);
      expect(String(opts.body)).not.toContain('4242');
    }
  });

  test('gateway answers 500: the order exists, payment is failed with a clear message, and the customer can switch to cash', async () => {
    enablePaymob();
    global.fetch = jest.fn(async () => json(500, {}));
    const res = await placeCardOrder();
    expect(res.status).toBe(201);
    expect(res.body.order.payment).toMatchObject({ status: 'failed', gateway: 'paymob' });
    expect(res.body.order.payment.failureReason).toMatch(/not reachable/i);
    const pay = await request(app).post(`/api/v1/orders/${res.body.order.id}/pay`).set(u.auth).send({ paymentMethod: 'cash_on_delivery' });
    expect(pay.status).toBe(200);
    expect(pay.body.payment).toMatchObject({ method: 'cash_on_delivery', status: 'pending' });
  });

  test('network failure is handled as a failed payment, not a server crash', async () => {
    enablePaymob();
    global.fetch = jest.fn(async () => { throw new TypeError('fetch failed'); });
    const res = await placeCardOrder();
    expect(res.status).toBe(201);
    expect(res.body.order.payment.status).toBe('failed');
  });

  test('timeout: a gateway that never answers is cut off and the payment fails', async () => {
    enablePaymob();
    global.fetch = jest.fn((url, opts) => new Promise((_, reject) => {
      opts?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })));
    }));
    const started = Date.now();
    const res = await placeCardOrder();
    expect(res.status).toBe(201);
    expect(res.body.order.payment.status).toBe('failed');
    expect(Date.now() - started).toBeLessThan(5000);
  }, 15000);

  test('invalid response: a 200 without a token or order id is a failed payment, never a link with "undefined" in it', async () => {
    enablePaymob();
    global.fetch = jest.fn(async () => json(200, { unexpected: true }));
    const res = await placeCardOrder();
    expect(res.status).toBe(201);
    expect(res.body.order.payment.status).toBe('failed');
    expect(JSON.stringify(res.body)).not.toContain('undefined');
  });

  const signed = (extra) => {
    const obj = { amount_cents: 3500, created_at: '2026-12-05T10:00:00', currency: 'EGP', error_occured: false, has_parent_transaction: false, id: 55, integration_id: 1, is_3d_secure: true, is_auto_captured: false, is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: 777 }, owner: 9, pending: false, source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success: true, ...extra };
    return { obj, hmac: payments.paymobHmac(obj, 'wh-secret') };
  };
  const send = async ({ obj, hmac }) => { const r = await request(app).post(`/api/v1/payments/paymob/webhook?hmac=${hmac}`).send({ obj }); if (process.env.DBG) console.log(r.status, JSON.stringify(r.body)); return r; };
  const paymobOrder = async (state = {}) => {
    await Order.updateMany({ 'payment.reference': '777' }, { $unset: { 'payment.reference': 1 } });
    const o = await Order.findOne({ userId: u.user.id });
    o.payment = { method: 'card', gateway: 'paymob', reference: '777', status: 'pending', ...state };
    o.status = state.orderStatus || 'confirmed';
    await o.save();
    return o;
  };

  test('webhook: unsigned, wrongly signed and body-less calls are refused with 401', async () => {
    enablePaymob();
    expect((await request(app).post('/api/v1/payments/paymob/webhook').send({ obj: signed().obj })).status).toBe(401);
    expect((await request(app).post('/api/v1/payments/paymob/webhook?hmac=abc').send({ obj: signed().obj })).status).toBe(401);
    expect((await request(app).post('/api/v1/payments/paymob/webhook?hmac=abc').send({})).status).toBe(401);
  });

  test('webhook: pending leaves the order pending; failure marks it failed; success marks it paid; a replay changes nothing', async () => {
    enablePaymob();
    const o = await paymobOrder();
    await send(signed({ pending: true, success: false }));
    expect((await Order.findById(o._id)).payment.status).toBe('pending');
    await send(signed({ success: false }));
    expect((await Order.findById(o._id)).payment.status).toBe('failed');
    await send(signed({ success: true }));
    const paid = await Order.findById(o._id);
    expect(paid.payment.status).toBe('successful');
    const paidAt = String(paid.payment.paidAt);
    expect((await send(signed({ success: true }))).status).toBe(200);
    expect(String((await Order.findById(o._id)).payment.paidAt)).toBe(paidAt);
  });

  test('webhook for an unknown order is accepted without effect (200), and a refunded order is never turned back into paid', async () => {
    enablePaymob();
    expect((await send(signed({ order: { id: 424242 } }))).status).toBe(200);
    const o = await paymobOrder({ status: 'refunded', orderStatus: 'cancelled' });
    await send(signed({ success: true }));
    expect((await Order.findById(o._id)).payment.status).toBe('refunded');
  });
});

describe('file storage (Cloudinary mocked)', () => {
  test('upload goes to Cloudinary as an authenticated asset, no file bytes or public URL are stored in our database or returned', async () => {
    config.cloudinary.enabled = true;
    mockUploadStream.mockImplementation((opts, cb) => ({ end: () => cb(null, { public_id: 'shifacare/prescriptions/abc', resource_type: 'image', format: 'png' }) }));
    const up = await request(app).post('/api/v1/prescriptions').set(u.auth).attach('file', PNG, 'rx.png');
    expect(up.status).toBe(201);
    expect(mockUploadStream.mock.calls[0][0]).toMatchObject({ type: 'authenticated' });
    const rx = await Prescription.findById(up.body.id || up.body._id).select('+fileData');
    expect(rx.storage).toMatchObject({ provider: 'cloudinary', publicId: 'shifacare/prescriptions/abc' });
    expect(rx.fileData == null || rx.fileData.length === 0).toBe(true);
    expect(JSON.stringify(up.body)).not.toMatch(/cloudinary|signed/i);
    // the owner can read it; the API fetches the signed URL itself
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => PNG }));
    const file = await request(app).get(`/api/v1/prescriptions/${rx._id}/file`).set(u.auth);
    expect(file.status).toBe(200);
    expect(global.fetch.mock.calls[0][0]).toContain('https://mock.cloudinary.test/');
    // a customer who does not own it, and staff, are refused before any storage call
    global.fetch = jest.fn();
    const other = await login(app, 'customer2');
    expect((await request(app).get(`/api/v1/prescriptions/${rx._id}/file`).set(other.auth)).status).toBeGreaterThanOrEqual(403);
    expect((await request(app).get(`/api/v1/prescriptions/${rx._id}/file`).set((await login(app, 'staff')).auth)).status).toBe(403);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('upload failure: clean 5xx, no prescription record is left behind, no internal message leaks', async () => {
    config.cloudinary.enabled = true;
    mockUploadStream.mockImplementation((opts, cb) => ({ end: () => cb(new Error('secret-api-key-leak ECONNRESET')) }));
    const before = await Prescription.countDocuments();
    const up = await request(app).post('/api/v1/prescriptions').set(u.auth).attach('file', PNG, 'rx.png');
    expect(up.status).toBeGreaterThanOrEqual(500);
    expect(JSON.stringify(up.body)).not.toContain('secret-api-key-leak');
    expect(await Prescription.countDocuments()).toBe(before);
  });

  test('read failure and timeout: the download fails cleanly and quickly instead of hanging', async () => {
    const rx = await Prescription.create({ userId: u.user.id, originalName: 'x.png', mimeType: 'image/png', size: 10, status: 'pending', storage: { provider: 'cloudinary', publicId: 'p1', resourceType: 'image', format: 'png' } });
    config.cloudinary.enabled = true;
    global.fetch = jest.fn(async () => ({ ok: false, status: 404 }));
    const miss = await request(app).get(`/api/v1/prescriptions/${rx._id}/file`).set(u.auth);
    expect(miss.status).toBeGreaterThanOrEqual(500);
    expect(JSON.stringify(miss.body)).not.toContain('mock.cloudinary.test');
    config.cloudinary.timeoutMs = 300;
    global.fetch = jest.fn((url, opts) => new Promise((_, reject) => opts?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })))));
    const started = Date.now();
    const slow = await request(app).get(`/api/v1/prescriptions/${rx._id}/file`).set(u.auth);
    expect(slow.status).toBeGreaterThanOrEqual(500);
    expect(Date.now() - started).toBeLessThan(5000);
  }, 15000);
});

describe('email (nodemailer mocked)', () => {
  const queue = (n) => EmailJob.create({ to: `t${n}@synthetic.test`, subject: 's', text: 't' });
  beforeEach(async () => { await EmailJob.deleteMany({}); });

  test('without SMTP settings jobs are kept as "logged" and nothing is sent', async () => {
    await queue(1);
    expect(await jobs.processEmailQueue()).toMatchObject({ processed: 1, logged: 1, sent: 0 });
    expect(mockSendMail).not.toHaveBeenCalled();
  });
  test('with SMTP: success marks the job sent with the right recipient', async () => {
    config.smtp.host = 'smtp.mock.test';
    mockSendMail.mockResolvedValue({ messageId: 'x' });
    const j = await queue(2);
    expect(await jobs.processEmailQueue()).toMatchObject({ sent: 1, failed: 0 });
    expect(mockSendMail.mock.calls[0][0]).toMatchObject({ to: 't2@synthetic.test', subject: 's' });
    expect((await EmailJob.findById(j._id)).status).toBe('sent');
  });
  test('failure and timeout: the job is retried, and after 3 attempts it is marked failed with a short error', async () => {
    config.smtp.host = 'smtp.mock.test';
    mockSendMail.mockRejectedValue(Object.assign(new Error('Connection timeout ' + 'x'.repeat(400)), { code: 'ETIMEDOUT' }));
    const j = await queue(3);
    expect(await jobs.processEmailQueue()).toMatchObject({ failed: 0 });
    expect((await EmailJob.findById(j._id)).status).toBe('queued');
    await jobs.processEmailQueue();
    expect(await jobs.processEmailQueue()).toMatchObject({ failed: 1 });
    const done = await EmailJob.findById(j._id);
    expect(done).toMatchObject({ status: 'failed', attempts: 3 });
    expect(done.error.length).toBeLessThanOrEqual(200);
    expect(await jobs.processEmailQueue()).toMatchObject({ processed: 0 });
  });
  test('one bad email does not stop the others in the same run', async () => {
    config.smtp.host = 'smtp.mock.test';
    mockSendMail.mockRejectedValueOnce(new Error('550 mailbox unavailable')).mockResolvedValue({});
    await queue(4); await queue(5);
    expect(await jobs.processEmailQueue()).toMatchObject({ processed: 2, sent: 1 });
  });
  test('an order creates a queued email for the customer, never a direct send during the request', async () => {
    config.smtp.host = 'smtp.mock.test';
    await request(app).post('/api/v1/cart/items').set(u.auth).send({ productId: 1, quantity: 1 });
    const res = await request(app).post('/api/v1/orders').set(u.auth).send({ addressId, paymentMethod: 'cash_on_delivery' });
    expect(res.status).toBe(201);
    expect(mockSendMail).not.toHaveBeenCalled();
    expect(await EmailJob.findOne({ to: 'user@curacare.test', template: 'order-confirmed' })).toBeTruthy();
  });
});
