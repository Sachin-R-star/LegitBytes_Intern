const express = require('express');
const cors = require('cors');
const multer = require('multer');
const config = require('./config');
const projectsRouter = require('./routes/projects');
const scansRouter = require('./routes/scans');
const findingsRouter = require('./routes/findings');
const dashboardRouter = require('./routes/dashboard');

function buildCorsOptions() {
  const raw = (config.corsOrigin || '').trim();
  if (!raw || raw === '*') {
    return { origin: true };
  }

  const allowed = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Allow non-browser requests (curl, healthchecks, server-to-server)
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (allowed.includes(clean)) return callback(null, true);
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
  };
}

function createApp() {
  const app = express();
  app.set('etag', false);

  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/projects', projectsRouter);
  app.use('/api/scans', scansRouter);
  app.use('/api/findings', findingsRouter);
  app.use('/api/dashboard', dashboardRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: `Uploaded file exceeds the ${Math.round(
            config.maxUploadBytes / (1024 * 1024)
          )} MB limit.`,
        });
      }
      return res.status(400).json({ error: err.message });
    }

    const status = err.status || 500;
    if (status >= 500) {
      console.error('[express] Unhandled error:', err);
    }
    return res.status(status).json({
      error: status >= 500 ? 'Internal server error.' : err.message,
    });
  });

  return app;
}

module.exports = { createApp };
