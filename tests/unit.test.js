// Unit tests: pure functions, no database, no network.
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-123456';
const crypto = require('crypto');
const payments = require('../backend/src/services/payments');
const storage = require('../backend/src/services/storage');
const { clean } = require('../backend/src/middleware/sanitize');
const { pageParams, pageResult, isId, escapeRegex, money } = require('../backend/src/utils/helpers');
const { NEXT } = require('../backend/src/services/orders');
const { deliveryFor } = require('../backend/src/services/cart');
const { ROLES, ROLE_PERMISSIONS, can, permissionsOf } = require('../backend/src/middleware/permissions');

describe('card checks (sandbox gateway rules)', () => {
  test('Luhn accepts valid numbers and rejects a changed digit', () => {
    expect(payments.luhn('4242424242424242')).toBe(true);
    expect(payments.luhn('4242424242424243')).toBe(false);
    expect(payments.luhn('0000000000000000')).toBe(true);
  });
  test('sandbox charge: missing card, bad number, expired, declined, insufficient funds, success; the full number is never returned', async () => {
    const ok = { number: '4242 4242 4242 4242', expiry: '12/39', cvv: '123' };
    expect((await payments.charge({ amount: 10 })).failureReason).toBe('Card details are missing');
    expect((await payments.charge({ amount: 10, card: { ...ok, number: '4242424242424243' } })).failureReason).toBe('Invalid card number');
    expect((await payments.charge({ amount: 10, card: { ...ok, expiry: '01/20' } })).failureReason).toBe('Card expired');
    expect((await payments.charge({ amount: 10, card: { ...ok, number: '4000000000000002' } })).failureReason).toBe('Card declined by the bank');
    expect((await payments.charge({ amount: 10, card: { ...ok, number: '4000000000009995' } })).failureReason).toBe('Insufficient funds');
    const good = await payments.charge({ amount: 10, card: ok });
    expect(good).toMatchObject({ status: 'successful', cardLast4: '4242', gateway: 'sandbox' });
    expect(JSON.stringify(good)).not.toContain('4242424242424242');
  });
});

describe('Paymob signature', () => {
  const obj = { amount_cents: 100, id: 1, order: { id: 9 }, success: true, source_data: { pan: '2346' } };
  test('a signature made with the secret is accepted; any change, a wrong secret or a missing value is refused', () => {
    const sig = payments.paymobHmac(obj, 's3cret');
    expect(payments.verifyPaymobHmac(obj, sig, 's3cret')).toBe(true);
    expect(payments.verifyPaymobHmac({ ...obj, amount_cents: 101 }, sig, 's3cret')).toBe(false);
    expect(payments.verifyPaymobHmac(obj, sig, 'other')).toBe(false);
    expect(payments.verifyPaymobHmac(obj, '', 's3cret')).toBe(false);
    expect(payments.verifyPaymobHmac(obj, sig, '')).toBe(false);
    expect(payments.verifyPaymobHmac(obj, sig.slice(0, 20), 's3cret')).toBe(false);
  });
});

describe('prescription file type detection (by content, not name)', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  test('PNG, JPEG and PDF are recognised; text, scripts, empty and short buffers are not', () => {
    expect(storage.detectType(PNG)).toBe('image/png');
    expect(storage.detectType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg');
    expect(storage.detectType(Buffer.from('%PDF-1.4 x'))).toBe('application/pdf');
    expect(storage.detectType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(storage.detectType(Buffer.from('MZ\x90\x00 fake exe'))).toBeNull();
    expect(storage.detectType(Buffer.alloc(0))).toBeNull();
    expect(storage.detectType(Buffer.from('%PD'))).toBeNull();
  });
});

describe('input cleaning', () => {
  test('script and HTML are removed, normal punctuation is kept as typed', () => {
    expect(clean('<script>alert(1)</script>Ali')).toBe('Ali');
    expect(clean('<img src=x onerror=alert(1)>Hi')).toBe('Hi');
    expect(clean('<b>bold</b> text')).toBe('bold text');
    for (const ok of ["O'Neil & Sons", 'Panadol 500mg (10 tabs) - 15,50 EGP; ok', 'ahmed@example.com', 'شارع النيل، القاهرة', '5 + 5 = 10', '"quoted"']) {
      expect(clean(ok)).toBe(ok);
    }
  });
  test('ordinary text with < and > is not cut or escaped (regression)', () => {
    for (const ok of ['5 < 6', 'Take 2 tabs if pain > 5', '<3 you', 'temp >= 38 and < 40']) expect(clean(ok)).toBe(ok);
  });
  test('tricks that rebuild a tag after cleaning, unclosed tags and upper-case script are all removed', () => {
    for (const bad of ['<<b>script>alert(1)<</b>/script>', '<scr<script>ipt>alert(1)</scr</script>ipt>', '<img src=x onerror=alert(1)', '<SCRIPT>x</SCRIPT>', '<!-- c --><svg onload=alert(1)>', '<style>*{}</style>']) {
      expect(clean(bad)).not.toMatch(/<\s*\/?\s*(script|img|svg|style)|onerror|onload|alert/i);
    }
  });
  test('keys starting with $ or containing a dot are dropped; passwords and card fields are left exactly as typed', () => {
    expect(clean({ a: 1, $ne: 2, 'b.c': 3, n: { $gt: 1, ok: '<i>x</i>' } })).toEqual({ a: 1, n: { ok: 'x' } });
    expect(clean({ password: 'a<b>&"c', number: '4242 4242', cvv: '123' })).toEqual({ password: 'a<b>&"c', number: '4242 4242', cvv: '123' });
  });
});

describe('helpers', () => {
  test('page params: defaults, clamping to the maximum, junk input', () => {
    expect(pageParams({})).toEqual({ page: 1, limit: 10, skip: 0 });
    expect(pageParams({ page: '3', limit: '20' })).toEqual({ page: 3, limit: 20, skip: 40 });
    expect(pageParams({ page: '-4', limit: '9999' })).toMatchObject({ page: 1, limit: 50 });
    expect(pageParams({ page: 'abc', limit: 'x' })).toMatchObject({ page: 1, limit: 10 });
    expect(pageResult([1], 0, { page: 1, limit: 10 }).pages).toBe(1);
    expect(pageResult([], 101, { page: 1, limit: 10 }).pages).toBe(11);
  });
  test('ids, regex escaping and money rounding', () => {
    expect(isId('507f1f77bcf86cd799439011')).toBe(true);
    expect(isId('507f1f77bcf86cd79943901')).toBe(false);
    expect(isId({ $ne: 1 })).toBe(false);
    expect(isId('abcdefghijkl')).toBe(false); // 12 characters: valid for the driver as raw bytes, but not an id we issue
    expect(new RegExp(escapeRegex('a.b*c(')).test('a.b*c(')).toBe(true);
    expect(new RegExp(`^${escapeRegex('.*')}$`).test('abc')).toBe(false);
    expect(money(0.1 + 0.2)).toBe(0.3);
  });
  test('delivery fee follows the documented rule: 25 EGP below 300, free from 300', () => {
    expect(deliveryFor(299.99)).toBe(25);
    expect(deliveryFor(300)).toBe(0);
    expect(deliveryFor(1000)).toBe(0);
  });
});

describe('order status transitions (allowed steps only)', () => {
  const states = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
  test('the table allows exactly the documented steps', () => {
    expect(NEXT).toEqual({ confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] });
    for (const s of states) expect(NEXT[s]).not.toContain(s);
    expect(NEXT.shipped).not.toContain('cancelled');
  });
});

describe('permission rules', () => {
  test('exactly four roles; every role has its own list; nothing is shared by inheritance', () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual(['admin', 'customer', 'pharmacist', 'staff']);
    expect(ROLES.slice().sort()).toEqual(['admin', 'customer', 'pharmacist', 'staff']);
    expect(ROLE_PERMISSIONS.pharmacist).toEqual(['prescriptions:review']);
    for (const p of ROLE_PERMISSIONS.pharmacist) expect(ROLE_PERMISSIONS.staff).not.toContain(p);
    expect(ROLE_PERMISSIONS.admin).not.toContain('prescriptions:review');
    expect(ROLE_PERMISSIONS.admin).not.toContain('prescriptions:override');
  });
  test('can(): override only when stored on the account and only for an admin', () => {
    expect(can({ role: 'admin', permissions: [] }, 'prescriptions:override')).toBe(false);
    expect(can({ role: 'admin', permissions: ['prescriptions:override'] }, 'prescriptions:override')).toBe(true);
    expect(can({ role: 'staff', permissions: ['prescriptions:override'] }, 'prescriptions:override')).toBe(false);
    expect(can({ role: 'customer', permissions: ['users:manage'] }, 'users:manage')).toBe(false);
    expect(can({ role: 'ghost' }, 'orders:view')).toBe(false);
    expect(can(null, 'orders:view')).toBe(false);
    expect(permissionsOf({ role: 'pharmacist', permissions: [] })).toEqual(['prescriptions:review']);
  });
});

describe('test database isolation guard', () => {
  const { assertIsolated } = require('./helpers');
  test('only throw-away shifacare_test_* databases on a local server are accepted', () => {
    expect(() => assertIsolated('mongodb://127.0.0.1:27017/shifacare_test_orders')).not.toThrow();
    expect(() => assertIsolated('mongodb://127.0.0.1:27017/shifacare')).toThrow(/Refusing/);
    expect(() => assertIsolated('mongodb://127.0.0.1:27017/shifacare_test_x?retryWrites=true')).not.toThrow();
    expect(() => assertIsolated('mongodb+srv://u:p@cluster0.abc.mongodb.net/shifacare_test_orders')).toThrow(/remote/);
    expect(() => assertIsolated('mongodb://u:p@ac-1.mongodb.net:27017/shifacare_test_orders')).toThrow(/remote/);
    expect(() => assertIsolated('mongodb://127.0.0.1/admin')).toThrow(/Refusing/);
  });
});
