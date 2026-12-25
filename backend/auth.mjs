import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fail = (msg, status = 400) => {
  const err = new Error(msg);
  err.status = status;
  throw err;
};

function cleanName(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > 100) fail('Introduce un nombre válido (máximo 100 caracteres).');
  return s;
}

function cleanEmail(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s.length > 150 || !EMAIL_RE.test(s)) fail('Introduce un correo electrónico válido.');
  return s;
}

function cleanPassword(v) {
  const s = String(v ?? '');
  if (s.length < 8) fail('La contraseña debe tener al menos 8 caracteres.');
  if (s.length > 128) fail('La contraseña es demasiado larga.');
  return s;
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash ?? '').split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return timingSafeEqual(derived, stored);
}

export function openAuthDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
  `);

  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);

  function cleanupExpiredSessions() {
    run('DELETE FROM sessions WHERE expires_at <= ?', new Date().toISOString());
  }

  function createSession(userId) {
    cleanupExpiredSessions();
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
    run(
      'INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      token,
      userId,
      expiresAt,
      now.toISOString()
    );
    return { token, expires_at: expiresAt };
  }

  function register({ name, email, password } = {}) {
    const validName = cleanName(name);
    const validEmail = cleanEmail(email);
    const validPassword = cleanPassword(password);

    const existing = one('SELECT id FROM users WHERE email = ?', validEmail);
    if (existing) fail('Ya existe una cuenta registrada con este correo.', 409);

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(validPassword);

    run(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      validName,
      validEmail,
      passwordHash,
      createdAt
    );

    const session = createSession(id);
    return {
      user: { id, name: validName, email: validEmail, created_at: createdAt },
      ...session,
    };
  }

  function login({ email, password } = {}) {
    const validEmail = cleanEmail(email);
    const rawPassword = String(password ?? '');
    if (!rawPassword) fail('Introduce tu contraseña.', 400);

    const row = one('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?', validEmail);
    if (!row || !verifyPassword(rawPassword, row.password_hash)) {
      fail('Correo o contraseña incorrectos.', 401);
    }

    const session = createSession(row.id);
    return {
      user: { id: row.id, name: row.name, email: row.email, created_at: row.created_at },
      ...session,
    };
  }

  function validateSession(token) {
    if (!token || typeof token !== 'string') return null;
    const row = one(
      `SELECT s.token, s.expires_at, u.id, u.name, u.email, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
      token
    );
    if (!row) return null;
    if (row.expires_at <= new Date().toISOString()) {
      run('DELETE FROM sessions WHERE token = ?', token);
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      created_at: row.created_at,
    };
  }

  function logout(token) {
    if (!token || typeof token !== 'string') return;
    run('DELETE FROM sessions WHERE token = ?', token);
  }

  return {
    db,
    register,
    login,
    validateSession,
    logout,
    cleanupExpiredSessions,
    close: () => db.close(),
  };
}
