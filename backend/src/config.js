// All settings come from environment variables (see .env.example). No secrets live in the code.
const crypto = require('crypto');
try { require('dotenv').config(); } catch { /* dotenv is optional in production */ }

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function secret(name) {
  if (env[name]) return env[name];
  if (isProd) throw new Error(`${name} must be set in production`);
  // Development fallback: random per process, so nothing guessable is ever committed.
  return crypto.randomBytes(48).toString('hex');
}

const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shifacare',
  jwtAccessSecret: secret('JWT_ACCESS_SECRET'),
  accessTtl: env.ACCESS_TOKEN_TTL || '15m',
  refreshTtlDays: Number(env.REFRESH_TOKEN_DAYS) || 7,
  cookieSameSite: (env.COOKIE_SAMESITE || 'lax').toLowerCase(),
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProd,
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5000').split(',').map((s) => s.trim()).filter(Boolean),
  bcryptRounds: isTest ? 4 : Number(env.BCRYPT_ROUNDS) || 12,
  rateLimit: {
    enabled: env.RATE_LIMIT !== 'off' && !isTest,
    windowMs: 15 * 60 * 1000,
    max: Number(env.RATE_LIMIT_MAX) || 300,
    authMax: Number(env.RATE_LIMIT_AUTH_MAX) || 20
  },
  lockout: { maxFailures: 5, minutes: 15 },
  delivery: { freeOver: 300, fee: 25 },
  maxUploadBytes: 4 * 1024 * 1024,
  cloudinary: {
    enabled: !!(env.CLOUDINARY_URL || (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)),
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    timeoutMs: Number(env.EXTERNAL_TIMEOUT_MS) || 10000
  },
  paymob: {
    enabled: !!(env.PAYMOB_API_KEY && env.PAYMOB_INTEGRATION_ID && env.PAYMOB_IFRAME_ID),
    apiKey: env.PAYMOB_API_KEY,
    integrationId: env.PAYMOB_INTEGRATION_ID,
    iframeId: env.PAYMOB_IFRAME_ID,
    hmacSecret: env.PAYMOB_HMAC_SECRET,
    baseUrl: env.PAYMOB_BASE_URL || 'https://accept.paymob.com',
    timeoutMs: Number(env.EXTERNAL_TIMEOUT_MS) || 10000
  },
  smtp: {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || 'Shifacare <no-reply@shifacare.example>'
  },
  cronSecret: env.CRON_SECRET || '',
  reportRecipient: env.REPORT_EMAIL || '',
  scheduler: env.ENABLE_SCHEDULER !== 'false' && !env.VERCEL && !isTest,
  timezone: env.TZ_NAME || 'Africa/Cairo'
};

module.exports = config;
