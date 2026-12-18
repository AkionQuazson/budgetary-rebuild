import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { HttpError, badRequest, text } from '../validate.js';

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 2; // 2 days

// One message for both "no such user" and "wrong password", so the login
// form cannot be used to find out which usernames exist.
const LOGIN_FAILED = 'Incorrect username or password';

const toUser = (row) => ({ id: row.id, username: row.username, createdAt: row.created_at });

export function requireAuth(db, secret) {
  const findUser = db.prepare('SELECT id FROM users WHERE id = ?');
  return (req, _res, next) => {
    const header = req.get('Authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Please log in'));
    let payload;
    try {
      payload = jwt.verify(token, secret);
    } catch {
      return next(new HttpError(401, 'Your session has expired. Please log in again.'));
    }
    // A token outlives an account that was deleted; check the user is still there.
    if (!findUser.get(payload.sub)) return next(new HttpError(401, 'Please log in'));
    req.userId = payload.sub;
    next();
  };
}

export function authRoutes(db, secret) {
  const r = Router();
  const byName = db.prepare('SELECT * FROM users WHERE username = ?');
  const byId = db.prepare('SELECT * FROM users WHERE id = ?');
  const insert = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)');

  const session = (user) => {
    const token = jwt.sign({ sub: user.id }, secret, { expiresIn: TOKEN_TTL_SECONDS });
    const { exp } = jwt.decode(token);
    return { token, expiresAt: exp * 1000, user: toUser(user) };
  };

  const credentials = (body = {}) => {
    const username = text(body.username, 'Username', { required: true, max: 40 });
    if (!/^[\w.-]{3,40}$/.test(username)) {
      throw badRequest('Username must be 3–40 letters, numbers, dots, dashes or underscores');
    }
    if (typeof body.password !== 'string' || body.password.length < 8) {
      throw badRequest('Password must be at least 8 characters');
    }
    if (body.password.length > 200) throw badRequest('Password is too long');
    return { username, password: body.password };
  };

  r.post('/register', async (req, res) => {
    const { username, password } = credentials(req.body);
    if (byName.get(username)) throw new HttpError(409, 'That username is taken');
    const hash = await bcrypt.hash(password, 10);
    let info;
    try {
      info = insert.run(username, hash);
    } catch (err) {
      // Two sign-ups for the same name at once: the UNIQUE index catches the second.
      if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new HttpError(409, 'That username is taken');
      throw err;
    }
    res.status(201).json(session(byId.get(info.lastInsertRowid)));
  });

  r.post('/login', async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = username && byName.get(username);
    const ok = user && (await bcrypt.compare(password, user.password_hash));
    if (!ok) throw new HttpError(401, LOGIN_FAILED);
    res.json(session(user));
  });

  r.get('/me', requireAuth(db, secret), (req, res) => {
    res.json({ user: toUser(byId.get(req.userId)) });
  });

  return r;
}
