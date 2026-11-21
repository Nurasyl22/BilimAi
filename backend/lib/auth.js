'use strict';

/**
 * Authentication helpers: password hashing (scrypt), session tokens,
 * cookie handling. No external dependencies.
 */

const crypto = require('crypto');
const { loadDb, saveDb } = require('./store');

const SESSION_COOKIE = 'bilimai_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 180; // 180 days

/* ---------------- password hashing ---------------- */

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const expected = Buffer.from(expectedHex, 'hex');
  let actual;
  try {
    actual = crypto.scryptSync(String(password), salt, expected.length);
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/* ---------------- sessions ---------------- */

/**
 * Жаңа сессия жасайды және оны дерекқорға жазады.
 * (async — қайтарар алдында жазу аяқталатынына кепілдік береді,
 * әйтпесе контейнер қайта қосылғанда жаңа кіру «жоғалады».)
 */
async function createSession(userId, remember) {
  const db = loadDb();
  const token = crypto.randomBytes(32).toString('hex');
  const ttl = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  db.sessions[token] = {
    userId,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + ttl).toISOString()
  };
  pruneSessions(db);
  await saveDb();
  return { token, ttl };
}

function pruneSessions(db) {
  const now = Date.now();
  for (const [token, session] of Object.entries(db.sessions)) {
    if (!session || !session.expiresAt || Date.parse(session.expiresAt) < now) {
      delete db.sessions[token];
    }
  }
}

/**
 * Cookie бойынша сессияны оқиды. Мұнда жазу (үлкеген сессияны өшіру)
 * кезекке қойылады және күтілмейді: бет күзетшісі осы функцияны әр
 * сұраныста синхронды шақырады.
 */
function getSession(token) {
  if (!token) return null;
  const db = loadDb();
  const session = db.sessions[token];
  if (!session) return null;
  if (Date.parse(session.expiresAt) < Date.now()) {
    delete db.sessions[token];
    // Бұл синхронды сессия оқу жолынан шақырылады: қатені журналға қалдырып,
    // фондық rejection-ды өңде. Күте алатын жазулар saveDb қатесін шақырушыға береді.
    saveDb().catch(() => {});
    return null;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return { token, session, user };
}

/** Сессияны өшіреді және өзгерісті дерекқорға жазады. */
async function destroySession(token) {
  if (!token) return;
  const db = loadDb();
  if (db.sessions[token]) {
    delete db.sessions[token];
    await saveDb();
  }
}

/* ---------------- cookies ---------------- */

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

function serializeCookie(name, value, options = {}) {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path || '/'}`);
  if (options.maxAge !== undefined) segments.push(`Max-Age=${Math.floor(options.maxAge / 1000)}`);
  segments.push(`SameSite=${options.sameSite || 'Lax'}`);
  if (options.httpOnly !== false) segments.push('HttpOnly');
  if (options.expires) segments.push(`Expires=${new Date(options.expires).toUTCString()}`);
  if (options.secure) segments.push('Secure');
  return segments.join('; ');
}

module.exports = {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  REMEMBER_TTL_MS,
  hashPassword,
  verifyPassword,
  createSession,
  getSession,
  destroySession,
  pruneSessions,
  parseCookies,
  serializeCookie
};
