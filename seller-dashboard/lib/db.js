'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, generatePassword, MIN_PASSWORD } = require('./auth');
const { now, today, addDays, mondayFrom, normalize } = require('./util');
const defaults = require('./defaults');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('owner','seller')),
  name TEXT NOT NULL,
  login_key TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,
  last_login TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS places (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  note TEXT NOT NULL DEFAULT '',
  seller_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  place_id INTEGER REFERENCES places(id) ON DELETE SET NULL,
  place_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  person TEXT NOT NULL DEFAULT '',
  called_at TEXT NOT NULL,
  called INTEGER NOT NULL,
  said TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  sample_at TEXT,
  package TEXT,
  follow_up TEXT,
  note TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  place_id INTEGER REFERENCES places(id) ON DELETE SET NULL,
  place_name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  package TEXT NOT NULL,
  price INTEGER NOT NULL,
  bouquets INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  commission_rate REAL NOT NULL,
  status TEXT NOT NULL,
  delivery_time TEXT NOT NULL,
  delivery_place TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  flag TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT,
  file TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS records_seller ON records(seller_id);
CREATE INDEX IF NOT EXISTS records_place ON records(place_id);
CREATE INDEX IF NOT EXISTS orders_seller ON orders(seller_id);
CREATE INDEX IF NOT EXISTS orders_place ON orders(place_id);
CREATE INDEX IF NOT EXISTS places_seller ON places(seller_id);
`;

function insert(db, table, row) {
  const keys = Object.keys(row);
  const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
  return Number(db.prepare(sql).run(...Object.values(row)).lastInsertRowid);
}

function update(db, table, id, row) {
  const sql = `UPDATE ${table} SET ${Object.keys(row).map((k) => k + ' = ?').join(', ')} WHERE id = ?`;
  db.prepare(sql).run(...Object.values(row), id);
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function getSettings(db) {
  const settings = structuredClone(defaults.settings);
  for (const { key, value } of db.prepare('SELECT * FROM settings').all()) settings[key] = JSON.parse(value);
  return settings;
}

function saveSettings(db, values) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  transaction(db, () => { for (const [k, v] of Object.entries(values)) stmt.run(k, JSON.stringify(v)); });
}

// Clearly invented hotels, removable with one button in the dashboard.
async function addSampleData(db) {
  const time = now();
  const passwordHash = await hashPassword(generatePassword()); // Nobody knows it: the owner sets a new one to try the account.
  const monday = mondayFrom(addDays(today(), 1));
  transaction(db, () => {
    const seller = insert(db, 'users', {
      role: 'seller', name: 'Ukázkový prodejce', login_key: normalize('Ukázkový prodejce'),
      password_hash: passwordHash, is_sample: 1, created_at: time,
    });
    const hotels = ['Hotel Lípa', 'Hotel Na Nábřeží', 'Hotel Zahrada', 'Hotel U Zvonu', 'Hotel Slunce'];
    const statuses = ['closed', 'sample_booked', 'follow_up', 'no_answer', 'new'];
    const ids = hotels.map((name, i) => insert(db, 'places', {
      name: `${name} (ukázka)`, type: 'hotel', address: `Ukázková ${i + 1}, České Budějovice`,
      phone: `+420 000 000 00${i + 1}`, contact: i < 3 ? ['Paní Ukázková', 'Pan Vzorový', 'Paní Příkladná'][i] : '',
      status: statuses[i], seller_id: seller, is_sample: 1, created_at: time,
    }));
    const record = (i, extra) => insert(db, 'records', {
      seller_id: seller, place_id: ids[i], place_name: `${hotels[i]} (ukázka)`, phone: `+420 000 000 00${i + 1}`,
      called_at: time, called: 1, is_sample: 1, created_at: time, updated_at: time, status: statuses[i], ...extra,
    });
    record(0, { person: 'Paní Ukázková', said: 'Ukázka se líbila, chtějí pokračovat.', package: 'hotel' });
    record(1, { person: 'Pan Vzorový', said: 'Chtějí vyzkoušet první kytici.', package: 'hotel', sample_at: monday + 'T09:00' });
    record(2, { person: 'Paní Příkladná', said: 'Máme zavolat později.', follow_up: addDays(today(), -1) });
    record(3, { said: '', follow_up: addDays(today(), 2) });
    insert(db, 'orders', {
      seller_id: seller, place_id: ids[0], place_name: 'Hotel Lípa (ukázka)', contact: 'Paní Ukázková',
      phone: '+420 000 000 001', address: 'Ukázková 1, České Budějovice', package: 'hotel', price: 999, bouquets: 1,
      delivery_fee: 50, commission_rate: 20, status: 'active', delivery_time: '09:00', delivery_place: 'Recepce',
      start_date: monday, flag: 'new', is_sample: 1, created_at: time, updated_at: time,
    });
  });
}

async function openDatabase(dataDir, { ownerName = 'Sebin', ownerPassword = '', sampleData = true } = {}) {
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'navazano.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);

  let newOwner = null;
  if (!db.prepare("SELECT 1 FROM users WHERE role = 'owner'").get()) {
    if (ownerPassword && ownerPassword.length < MIN_PASSWORD) {
      throw new Error(`OWNER_PASSWORD must have at least ${MIN_PASSWORD} characters.`);
    }
    const password = ownerPassword || generatePassword();
    insert(db, 'users', {
      role: 'owner', name: ownerName, login_key: normalize(ownerName),
      password_hash: await hashPassword(password), created_at: now(),
    });
    newOwner = { name: ownerName, password: ownerPassword ? null : password };
    if (sampleData) await addSampleData(db);
  }
  return { db, newOwner };
}

module.exports = { openDatabase, insert, update, transaction, getSettings, saveSettings };
