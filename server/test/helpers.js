import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

// Starts the app on a random port with a fresh in-memory database.
// `clock.today` can be changed mid-test to move time forward.
export async function startServer({ today = '2026-04-15' } = {}) {
  const clock = { today };
  const db = openDb(':memory:');
  const app = createApp({ db, jwtSecret: 'test-secret', today: () => clock.today });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(method, path, { body, token } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  // A client bound to one user's token.
  async function signUp(username = 'alice', password = 'password123') {
    const { status, body } = await call('POST', '/auth/register', { body: { username, password } });
    if (status !== 201) throw new Error(`register failed: ${status} ${JSON.stringify(body)}`);
    const { token } = body;
    const as = (method) => (path, payload) => call(method, path, { body: payload, token });
    return {
      token,
      user: body.user,
      get: as('GET'),
      post: as('POST'),
      patch: as('PATCH'),
      del: as('DELETE'),
    };
  }

  return {
    clock,
    db,
    call,
    signUp,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
