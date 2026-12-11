'use strict';
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const express = require('express');
const cors = require('cors');
const compression = require('compression');
const { connect } = require('./db');
const { authRouter, requireAuth } = require('./auth');
const readRoutes = require('./routes/read');
const adminRoutes = require('./routes/admin');

const PORT = Number(process.env.PORT) || 4000;
// If the React app has been built (frontend/dist), the API serves it too, so one server is enough in production.
const FRONTEND_DIST = process.env.FRONTEND_DIST || path.join(__dirname, '..', '..', 'frontend', 'dist');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    });
    next();
  });

  app.use(compression()); // gzip: the station list in /api/meta shrinks about 8 times

  // Health check for an uptime pinger (keeps a free Render instance awake). No login, no data.
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  if (process.env.CORS_ORIGIN) {
    const origins = process.env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean);
    app.use('/api', cors({ origin: origins, credentials: true }));
  }

  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', (req, res, next) => {
    // A write that carries a body must be JSON: blocks cross-site HTML form posts.
    const hasBody = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'];
    if (req.method !== 'GET' && hasBody && !req.is('application/json')) return res.status(415).json({ error: 'JSON body required' });
    next();
  });

  app.use('/api', authRouter);
  app.use('/api', requireAuth);
  app.use('/api', readRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  if (fs.existsSync(path.join(FRONTEND_DIST, 'index.html'))) {
    app.use(express.static(FRONTEND_DIST));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(FRONTEND_DIST, 'index.html')) : next()));
  }

  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    let status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    let message = err.message;
    if (err.code === 11000) { status = 409; message = 'That entry already exists'; }
    if (err.name === 'CastError' || err.name === 'ValidationError') { status = 400; message = 'Invalid value'; }
    if (status >= 500) { console.error(err); message = 'Something went wrong on the server'; }
    res.status(status).json({ error: message });
  });
  return app;
}

connect()
  .then(() => createApp().listen(PORT, () => console.log(`API running at http://localhost:${PORT}`)))
  .catch(err => {
    console.error(`\nCould not start: ${err.message}\n`);
    process.exit(1);
  });
