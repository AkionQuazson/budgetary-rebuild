import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { todayLocal } from './dates.js';
import { HttpError } from './validate.js';
import { authRoutes, requireAuth } from './routes/auth.js';
import { categoryRoutes } from './routes/categories.js';
import { transactionRoutes } from './routes/transactions.js';
import { incomeRoutes } from './routes/income.js';
import { summaryRoutes } from './routes/summary.js';

/**
 * @param {object} opts
 * @param {import('better-sqlite3').Database} opts.db
 * @param {string} opts.jwtSecret
 * @param {() => string} [opts.today]  today's date as YYYY-MM-DD (tests pin it)
 * @param {string} [opts.clientDist]   built client to serve, if it exists
 */
export function createApp({ db, jwtSecret, today = () => todayLocal(), clientDist }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));

  const api = express.Router();
  api.use('/auth', authRoutes(db, jwtSecret));
  api.use(requireAuth(db, jwtSecret));
  api.use('/categories', categoryRoutes(db));
  api.use('/transactions', transactionRoutes(db));
  api.use('/income', incomeRoutes(db, { today }));
  api.use('/summary', summaryRoutes(db, { today }));
  api.use((_req, _res, next) => next(new HttpError(404, 'No such endpoint')));
  app.use('/api', api);

  // In production the API also serves the built React app.
  if (clientDist && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Express 5 sends errors thrown in handlers, sync or async, here.
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server' });
  });

  return app;
}
