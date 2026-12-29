'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const N = 32768, R = 8, P = 1, KEY_LENGTH = 32;
const MIN_PASSWORD = 8;
const SESSION_DAYS = 30;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  const [, n, r, p, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, {
    N: +n, r: +r, p: +p, maxmem: 128 * n * r * 2,
  });
  return crypto.timingSafeEqual(actual, expected);
}

// Easy to read out over the phone: no 0/O, 1/l/I.
function generatePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const group = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
  return [group(), group(), group()].join('-');
}

// Only the hash of a session token is stored, so a stolen database cannot be used to log in.
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(tokenHash(token), userId, Date.now() + SESSION_DAYS * 86400e3);
  return token;
}

function sessionUser(db, token) {
  if (!token) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).get(tokenHash(token), Date.now()) || null;
}

const deleteSession = (db, token) =>
  token && db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));

// Slows down password guessing.
class LoginLimiter {
  constructor(windowMs = 15 * 60e3) {
    this.windowMs = windowMs;
    this.fails = new Map();
  }
  recent(key) {
    const list = (this.fails.get(key) || []).filter((t) => t > Date.now() - this.windowMs);
    if (list.length) this.fails.set(key, list);
    else this.fails.delete(key);
    return list;
  }
  blocked(ip, login) {
    return this.recent('ip:' + ip).length >= 30 || this.recent(`l:${ip}:${login}`).length >= 8;
  }
  // Counted before the password is checked, so parallel guesses are counted too.
  attempt(ip, login) {
    if (this.fails.size > 5000) for (const key of [...this.fails.keys()]) this.recent(key);
    for (const key of ['ip:' + ip, `l:${ip}:${login}`]) this.fails.set(key, [...this.recent(key), Date.now()]);
  }
  success(ip, login) {
    this.fails.delete(`l:${ip}:${login}`);
    const list = this.recent('ip:' + ip).slice(0, -1);
    this.fails.set('ip:' + ip, list);
  }
}

module.exports = {
  MIN_PASSWORD, SESSION_DAYS, hashPassword, verifyPassword, generatePassword,
  createSession, sessionUser, deleteSession, LoginLimiter,
};
