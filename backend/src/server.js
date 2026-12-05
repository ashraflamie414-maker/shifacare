// Long-running server: local development, Render/Railway, or the single-process setup.
const path = require('path');
const fs = require('fs');
const express = require('express');
const config = require('./config');
const db = require('./db');
const { createApp } = require('./app');

async function main() {
  await db.connect();
  const app = createApp();
  // Optional: serve the built React app from the same process (local one-command run).
  const dist = path.join(__dirname, '../../frontend/dist');
  if (process.env.SERVE_FRONTEND !== 'false' && fs.existsSync(dist)) {
    app.use((req, res, next) => {
      if (!req.path.startsWith('/api')) res.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
      next();
    });
    app.use(express.static(dist, { index: false }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.listen(config.port, () => console.log(`Shifacare API listening on http://localhost:${config.port} (${config.env})`));
  if (config.scheduler) require('./services/jobs').startScheduler();
}
main().catch((e) => { console.error('Failed to start:', e.message); process.exit(1); });
