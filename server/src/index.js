import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(path.join(serverDir, '.env'));
} catch {
  // No .env file: fall back to the defaults below.
}

const port = Number(process.env.PORT) || 4005;
const dbFile = path.resolve(serverDir, process.env.DATABASE_FILE || 'data/budgetary.db');

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  if (process.env.NODE_ENV === 'production') {
    console.error('JWT_SECRET must be set in production. See server/.env.example.');
    process.exit(1);
  }
  jwtSecret = 'dev-only-secret-do-not-use-in-production';
  console.warn('JWT_SECRET is not set; using an insecure development secret.');
}

const db = openDb(dbFile);
const app = createApp({
  db,
  jwtSecret,
  clientDist: path.resolve(serverDir, '..', 'client', 'dist'),
});

app.listen(port, () => {
  console.log(`Budgetary API on http://localhost:${port} (database: ${dbFile})`);
});
