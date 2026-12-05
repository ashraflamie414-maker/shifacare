// Payment gateway (advanced feature 3).
//  - "paymob": Paymob Accept (Egyptian gateway). Used when PAYMOB_* is configured. The customer pays on
//    Paymob's hosted page, so card data never touches this server. A signed webhook confirms the result.
//  - "sandbox": built-in test gateway. Nothing is charged. Used when Paymob keys are not set.
//    Test cards: any Luhn-valid number succeeds; ...0002 is declined; ...9995 has insufficient funds.
const crypto = require('crypto');
const config = require('../config');

const luhn = (digits) => {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
};

function expired(expiry) {
  const [mm, yy] = String(expiry).split('/').map(Number);
  const end = new Date(2000 + yy, mm, 1); // first day after the expiry month
  return end <= new Date();
}

async function sandboxCharge({ card, amount }) {
  const digits = String(card?.number || '').replace(/\s/g, '');
  const last4 = digits.slice(-4);
  const ref = `sbx_${crypto.randomBytes(6).toString('hex')}`;
  const fail = (reason) => ({ status: 'failed', gateway: 'sandbox', reference: ref, cardLast4: last4, failureReason: reason });
  if (!card || !digits) return fail('Card details are missing');
  if (!luhn(digits)) return fail('Invalid card number');
  if (expired(card.expiry)) return fail('Card expired');
  if (digits.endsWith('0002')) return fail('Card declined by the bank');
  if (digits.endsWith('9995')) return fail('Insufficient funds');
  return { status: 'successful', gateway: 'sandbox', reference: ref, cardLast4: last4, amount, paidAt: new Date() };
}

async function paymobJson(path, body) {
  // A gateway that never answers must not hold the request open: give up after the timeout.
  const res = await fetch(`${config.paymob.baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(config.paymob.timeoutMs) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Paymob ${path} failed with ${res.status}`);
  return data;
}
const need = (value, what) => { if (value === undefined || value === null || value === '') throw new Error(`Paymob answer has no ${what}`); return value; };

async function paymobCharge({ amount, user, orderNumber }) {
  try {
    const token = need((await paymobJson('/api/auth/tokens', { api_key: config.paymob.apiKey })).token, 'token');
    const cents = Math.round(amount * 100);
    const order = await paymobJson('/api/ecommerce/orders', {
      auth_token: token, delivery_needed: false, amount_cents: cents, currency: 'EGP', merchant_order_id: orderNumber, items: []
    });
    const [first, ...rest] = String(user.name).split(' ');
    const key = await paymobJson('/api/acceptance/payment_keys', {
      auth_token: token, amount_cents: cents, expiration: 3600, order_id: need(order.id, 'order id'), currency: 'EGP',
      integration_id: Number(config.paymob.integrationId),
      billing_data: {
        first_name: first, last_name: rest.join(' ') || 'NA', email: user.email, phone_number: user.phone || 'NA',
        apartment: 'NA', floor: 'NA', street: 'NA', building: 'NA', shipping_method: 'NA', postal_code: 'NA', city: 'NA', country: 'EG', state: 'NA'
      }
    });
    return {
      status: 'pending', gateway: 'paymob', reference: String(order.id),
      paymentUrl: `${config.paymob.baseUrl}/api/acceptance/iframes/${config.paymob.iframeId}?payment_token=${need(key.token, 'payment key')}`
    };
  } catch (e) {
    return { status: 'failed', gateway: 'paymob', failureReason: 'The payment service is not reachable. Try again or pay on delivery.' };
  }
}

const charge = (args) => (config.paymob.enabled ? paymobCharge(args) : sandboxCharge(args));
const gatewayName = () => (config.paymob.enabled ? 'paymob' : 'sandbox');

// Paymob signs its "transaction processed" callback with HMAC-SHA512 over these fields, in this order.
const HMAC_FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id',
  'is_3d_secure', 'is_auto_captured', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner',
  'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
const dig = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const paymobHmac = (obj, secret = config.paymob.hmacSecret) =>
  crypto.createHmac('sha512', secret).update(HMAC_FIELDS.map((f) => String(dig(obj, f) ?? '')).join('')).digest('hex');
function verifyPaymobHmac(obj, received, secret = config.paymob.hmacSecret) {
  if (!secret || !received) return false;
  const a = Buffer.from(paymobHmac(obj, secret));
  const b = Buffer.from(String(received));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { charge, gatewayName, verifyPaymobHmac, paymobHmac, luhn };
