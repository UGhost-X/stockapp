const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const compression = require('compression');
const config = require('./config');
const logger = require('./logger');
const apiRoutes = require('./routes/api');

const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.debug('HTTP request completed', {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      elapsedMs: Number(elapsedMs.toFixed(2)),
    });
  });
  next();
});

app.use('/api', (req, res, next) => {
  if (req.method === 'GET' && config.apiCacheSeconds > 0) {
    res.setHeader('Cache-Control', `public, max-age=${config.apiCacheSeconds}, stale-while-revalidate=30`);
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}, apiRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

if (fs.existsSync(path.join(config.frontendDist, 'index.html'))) {
  app.use(express.static(config.frontendDist, {
    maxAge: '1h',
    etag: true,
  }));
  app.get('*', (req, res) => res.sendFile(path.join(config.frontendDist, 'index.html')));
}

app.use((error, req, res, next) => {
  logger.error('Unhandled request error', {
    path: req.originalUrl,
    message: error.message,
    stack: error.stack,
  });
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'internal server error' });
});

module.exports = app;
