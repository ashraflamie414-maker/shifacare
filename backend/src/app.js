const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const db = require('./db');
const sanitize = require('./middleware/sanitize');
const { notFoundHandler, errorHandler } = require('./middleware/error');
const { health, system } = require('./routes/system');
const spec = require('./docs/openapi');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Vercel / a reverse proxy: needed for correct client IPs

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
  // API answers are data only: no scripts, no framing.
  app.use('/api', (req, res, next) => { res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); next(); });

  // Strict CORS: only the listed origins, with credentials (the refresh cookie). Same-origin calls carry no Origin header.
  app.use(cors({
    origin(origin, cb) { return !origin || config.corsOrigins.includes(origin) ? cb(null, true) : cb(new Error('CORS_BLOCKED')); },
    credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Override-Reason'], maxAge: 600
  }));

  if (config.rateLimit.enabled) {
    app.use('/api', rateLimit({ windowMs: config.rateLimit.windowMs, max: config.rateLimit.max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Slow down and try again later.' } }));
    app.use('/api/v1/auth/login', rateLimit({ windowMs: config.rateLimit.windowMs, max: config.rateLimit.authMax, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Try again later.' } }));
    app.use('/api/v1/auth/register', rateLimit({ windowMs: config.rateLimit.windowMs, max: config.rateLimit.authMax, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-ups. Try again later.' } }));
  }

  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use(sanitize);

  app.use('/api/health', health);

  // Docs need no database. Swagger UI is loaded from a CDN and gets its own, narrow CSP.
  app.get('/api/v1/openapi.json', (req, res) => res.json(spec));
  app.get('/api/v1/docs', (req, res) => {
    res.set('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https://unpkg.com; connect-src 'self'; font-src https://unpkg.com");
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shifacare API docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head><body><div id="ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>window.ui=SwaggerUIBundle({url:'/api/v1/openapi.json',dom_id:'#ui',persistAuthorization:true});</script></body></html>`);
  });

  // Every other route needs the database (cached connection, safe for serverless cold starts).
  app.use('/api', async (req, res, next) => {
    try { await db.connect(); next(); } catch { res.status(503).json({ error: 'Database unavailable. Try again shortly.' }); }
  });

  const v1 = express.Router();
  v1.use('/auth', require('./routes/auth'));
  v1.use('/products', require('./routes/products'));
  v1.use('/cart', require('./routes/cart'));
  v1.use('/addresses', require('./routes/addresses'));
  v1.use('/orders', require('./routes/orders'));
  v1.use('/prescriptions', require('./routes/prescriptions'));
  v1.use('/notifications', require('./routes/notifications'));
  v1.use('/staff', require('./routes/staff'));
  v1.use('/admin', require('./routes/admin'));
  v1.use('/', system);
  app.use('/api/v1', v1);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
