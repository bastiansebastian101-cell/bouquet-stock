'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ApiError, now, today, isDate, isTime, isDateTime, isMonday, normalize } = require('./util');
const auth = require('./auth');
const { insert, update, transaction, getSettings, saveSettings } = require('./db');
const { parseSheet } = require('./sheets');
const { buildExport } = require('./export');
const { PACKAGES } = require('./defaults');

const TYPES = ['hotel', 'restaurant', 'cafe', 'other'];
const RECORD_STATUSES = ['follow_up', 'callback', 'sample_booked', 'closed', 'not_interested', 'no_answer'];
const PLACE_STATUSES = ['new', ...RECORD_STATUSES];
const ORDER_STATUSES = ['sample', 'active', 'paused', 'cancelled'];

/* ---------- Reading input ---------- */

const bad = (code, field) => new ApiError(400, code, field);

function text(body, field, { required = false, max = 200 } = {}) {
  const value = String(body[field] ?? '').trim();
  if (required && !value) throw bad('required', field);
  if (value.length > max) throw bad('too_long', field);
  return value;
}
function oneOf(body, field, list) {
  if (!list.includes(body[field])) throw bad('required', field);
  return body[field];
}
function integer(body, field, min, max) {
  const value = Number(body[field]);
  if (body[field] === '' || body[field] == null || !Number.isInteger(value) || value < min || value > max) throw bad('bad_number', field);
  return value;
}
function dateValue(body, field, check, required = false) {
  const value = body[field] || null;
  if (!value && required) throw bad('required', field);
  if (value && !check(String(value))) throw bad('bad_date', field);
  return value;
}

/* ---------- Money ---------- */

function money(order, settings) {
  const bouquets = order.price * order.bouquets;
  const weekly = bouquets + order.delivery_fee;
  return {
    weekly,
    monthly: weekly * settings.weeks_per_month,
    commission: Math.round((bouquets * settings.weeks_per_month * order.commission_rate) / 100),
  };
}

/* ---------- Follow-ups ---------- */

// The same place, even when it was typed by hand instead of chosen from the list.
const placeKey = (row) => (row.place_id ? 'p' + row.place_id : `s${row.seller_id}:${normalize(row.place_name)}`);

// Only the latest call to a place counts: a newer record settles the older follow-up.
function followUpIds(records) {
  const latest = new Map();
  for (const r of records) {
    const key = placeKey(r), other = latest.get(key);
    if (!other || r.called_at > other.called_at || (r.called_at === other.called_at && r.id > other.id)) latest.set(key, r);
  }
  return [...latest.values()].filter((r) => r.follow_up).map((r) => r.id);
}

module.exports = function createApi({ db, dataDir, limiter = new auth.LoginLimiter() }) {
  const uploads = path.join(dataDir, 'uploads');
  const get = (table, id) => {
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id) || 0);
    if (!row) throw new ApiError(404, 'not_found');
    return row;
  };
  const isOwner = (user) => user.role === 'owner';
  const requireOwner = (user) => { if (!isOwner(user)) throw new ApiError(403, 'forbidden'); };
  const publicUser = (u) => ({ id: u.id, role: u.role, name: u.name });

  // A place shows the result of its latest call, or "closed" when it has a running order.
  function syncPlace(placeId) {
    if (!placeId) return;
    const running = db.prepare("SELECT 1 FROM orders WHERE place_id = ? AND status IN ('active','paused')").get(placeId);
    const last = db.prepare('SELECT status FROM records WHERE place_id = ? ORDER BY called_at DESC, id DESC LIMIT 1').get(placeId);
    db.prepare('UPDATE places SET status = ? WHERE id = ?').run(running ? 'closed' : last?.status ?? 'new', placeId);
  }

  // The seller an owner picked; sellers always write under their own account.
  function sellerFor(user, body, existing) {
    if (!isOwner(user)) return user;
    const id = Number(body.seller_id) || existing?.seller_id || user.id;
    const seller = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!seller || (!seller.active && seller.id !== existing?.seller_id)) throw bad('required', 'seller_id');
    return seller;
  }

  function placeFor(user, body, existing) {
    const id = Number(body.place_id) || null;
    if (!id) return { place_id: null, place_name: text(body, 'place_name', { required: true }) };
    const place = db.prepare('SELECT * FROM places WHERE id = ?').get(id);
    const allowed = place && (isOwner(user) || place.seller_id === user.id || existing?.place_id === id);
    if (!allowed) throw bad('required', 'place_id');
    return { place_id: id, place_name: place.name };
  }

  /* ---------- Login ---------- */

  async function login({ body, ip }) {
    const key = normalize(body.name).slice(0, 200);
    if (limiter.blocked(ip, key)) throw new ApiError(429, 'too_many');
    limiter.attempt(ip, key);
    const user = db.prepare('SELECT * FROM users WHERE login_key = ? AND active = 1').get(key);
    const password = String(body.password ?? '').slice(0, 200);
    // The same work is done for unknown names, so response time does not reveal which names exist.
    const ok = user ? await auth.verifyPassword(password, user.password_hash) : (await auth.hashPassword(password), false);
    if (!ok) throw new ApiError(401, 'bad_login');
    limiter.success(ip, key);
    db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(now(), user.id);
    return { user: publicUser(user), $session: auth.createSession(db, user.id) };
  }

  function logout({ token }) {
    auth.deleteSession(db, token);
    return { $session: '' };
  }

  async function checkedPassword(body, field) {
    const password = String(body[field] ?? '');
    if (password.length < auth.MIN_PASSWORD) throw bad('short_password', field);
    if (password.length > 200) throw bad('too_long', field);
    return auth.hashPassword(password);
  }

  async function changePassword({ user, body, ip }) {
    if (limiter.blocked(ip, user.login_key)) throw new ApiError(429, 'too_many');
    limiter.attempt(ip, user.login_key);
    if (!(await auth.verifyPassword(String(body.old_password ?? '').slice(0, 200), user.password_hash))) throw bad('wrong_password', 'old_password');
    limiter.success(ip, user.login_key);
    const hash = await checkedPassword(body, 'password');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    return { $session: auth.createSession(db, user.id) };
  }

  /* ---------- Everything a user may see ---------- */

  function loadRows(user) {
    const mine = (table, order) => isOwner(user)
      ? db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all()
      : db.prepare(`SELECT * FROM ${table} WHERE seller_id = ? ORDER BY ${order}`).all(user.id);
    return {
      places: mine('places', 'id'),
      records: mine('records', 'called_at DESC, id DESC'),
      orders: mine('orders', 'created_at DESC, id DESC'),
    };
  }

  function summarize(rows, settings) {
    const active = rows.orders.filter((o) => o.status === 'active').map((o) => money(o, settings));
    const sum = (key) => active.reduce((n, o) => n + o[key], 0);
    const distinct = (status) => new Set(rows.records.filter((r) => r.status === status).map(placeKey)).size;
    return {
      calls: rows.records.filter((r) => r.called).length,
      records: rows.records.length,
      samples: distinct('sample_booked'),
      closed: distinct('closed'),
      orders: rows.orders.length,
      customers: new Set(rows.orders.filter((o) => o.status === 'active').map(placeKey)).size,
      weekly: sum('weekly'), monthly: sum('monthly'), commission: sum('commission'),
    };
  }

  function sellerRows(rows, settings) {
    const by = (list) => Map.groupBy(list, (x) => x.seller_id);
    const places = by(rows.places), records = by(rows.records), orders = by(rows.orders);
    return db.prepare("SELECT * FROM users WHERE role = 'seller' ORDER BY active DESC, name").all().map((u) => {
      const own = { records: records.get(u.id) ?? [], orders: orders.get(u.id) ?? [] };
      const dates = [u.last_login, ...own.records.map((r) => r.updated_at), ...own.orders.map((o) => o.created_at)].filter(Boolean).sort();
      return {
        id: u.id, name: u.name, phone: u.phone, active: u.active, is_sample: u.is_sample,
        places: (places.get(u.id) ?? []).length, ...summarize(own, settings), last_activity: dates.at(-1) ?? null,
      };
    });
  }

  function state({ user }) {
    const settings = getSettings(db);
    const rows = loadRows(user);
    const result = {
      user: publicUser(user), settings, today: today(),
      videos: db.prepare('SELECT id, title, url, file FROM videos ORDER BY id').all(),
      places: rows.places,
      records: rows.records,
      follow_ups: followUpIds(rows.records),
      orders: rows.orders.map((o) => ({ ...o, ...money(o, settings), flag: isOwner(user) ? o.flag : undefined })),
      totals: summarize(rows, settings),
    };
    if (isOwner(user)) {
      result.sellers = sellerRows(rows, settings);
      result.has_sample = ['users', 'places', 'records', 'orders']
        .some((t) => db.prepare(`SELECT 1 FROM ${t} WHERE is_sample = 1 LIMIT 1`).get());
    }
    return result;
  }

  /* ---------- Places ---------- */

  function placeSeller(body) {
    const id = Number(body.seller_id) || null;
    if (id && !db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'seller' AND active = 1").get(id)) throw bad('required', 'seller_id');
    return id;
  }

  const placeFields = (body) => ({
    name: text(body, 'name', { required: true }), type: oneOf(body, 'type', TYPES),
    address: text(body, 'address'), phone: text(body, 'phone', { max: 60 }), contact: text(body, 'contact'),
    status: oneOf(body, 'status', PLACE_STATUSES), note: text(body, 'note', { max: 2000 }), seller_id: placeSeller(body),
  });

  function savePlace({ user, body, id }) {
    requireOwner(user);
    if (id) { get('places', id); update(db, 'places', id, placeFields(body)); return { id: Number(id) }; }
    return { id: insert(db, 'places', { ...placeFields({ status: 'new', ...body }), created_at: now() }) };
  }

  function idList(body) {
    if (!Array.isArray(body.ids) || !body.ids.length || !body.ids.every(Number.isInteger)) throw bad('required', 'ids');
    return body.ids;
  }

  function assignPlaces({ user, body }) {
    requireOwner(user);
    const seller = placeSeller(body), stmt = db.prepare('UPDATE places SET seller_id = ? WHERE id = ?');
    transaction(db, () => idList(body).forEach((id) => stmt.run(seller, id)));
    return {};
  }

  const COLUMNS = {
    name: ['nazev', 'nazev podniku', 'nazev mista', 'jmeno podniku', 'podnik', 'misto', 'firma', 'name', 'place', 'place name', 'business', 'business name', 'company'],
    type: ['typ', 'typ podniku', 'druh', 'kategorie', 'type', 'category'],
    address: ['adresa', 'ulice', 'address', 'street'],
    city: ['mesto', 'obec', 'city', 'town'],
    phone: ['telefon', 'tel', 'tel.', 'telefonni cislo', 'cislo', 'mobil', 'phone', 'phone number', 'telephone', 'mobile'],
    contact: ['kontakt', 'kontaktni osoba', 'osoba', 'odpovedna osoba', 'contact', 'contact person', 'person', 'responsible person'],
    note: ['poznamka', 'poznamky', 'note', 'notes'],
    seller: ['prodejce', 'seller'],
  };
  const guessType = (s) => (/hotel|penzion|pension/.test(s) ? 'hotel' : /restau|hospod|pizz/.test(s) ? 'restaurant' : /kavar|caf|coffee/.test(s) ? 'cafe' : null);

  function importPlaces({ user, raw, query }) {
    requireOwner(user);
    const rows = parseSheet(raw).filter((r) => r.some((c) => c.trim()));
    const header = (rows.shift() ?? []).map((c) => normalize(c));
    const columns = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, header.findIndex((h) => names.includes(h))]));
    if (columns.name < 0) throw bad('no_name_column');
    const chosen = placeSeller({ seller_id: query.get('seller') });
    const sellers = new Map(db.prepare("SELECT id, login_key FROM users WHERE role = 'seller' AND active = 1").all().map((u) => [u.login_key, u.id]));
    const key = (p) => normalize(p.name) + '|' + normalize(p.address);
    const known = new Set(db.prepare('SELECT name, address FROM places').all().map(key));
    const result = { added: 0, duplicates: 0, no_name: 0, unknown_sellers: [] };
    transaction(db, () => {
      for (const row of rows) {
        const cell = (c, max = 200) => (columns[c] < 0 ? '' : (row[columns[c]] ?? '').trim().slice(0, max));
        const name = cell('name');
        if (!name) { result.no_name++; continue; }
        const city = cell('city'), street = cell('address');
        const address = (city && !normalize(street).includes(normalize(city)) ? [street, city].filter(Boolean).join(', ') : street).slice(0, 200);
        if (known.has(key({ name, address }))) { result.duplicates++; continue; }
        known.add(key({ name, address }));
        const sellerName = cell('seller'), named = sellers.get(normalize(sellerName));
        if (sellerName && !named && !result.unknown_sellers.includes(sellerName)) result.unknown_sellers.push(sellerName);
        insert(db, 'places', {
          name, address, phone: cell('phone', 60), contact: cell('contact'), note: cell('note', 2000),
          type: guessType(normalize(cell('type'))) ?? guessType(normalize(name)) ?? 'other',
          seller_id: named ?? chosen, created_at: now(),
        });
        result.added++;
      }
    });
    return result;
  }

  /* ---------- Call records ---------- */

  function saveRecord({ user, body, id }) {
    const existing = id ? get('records', id) : null;
    if (existing && !isOwner(user) && existing.seller_id !== user.id) throw new ApiError(404, 'not_found');
    const status = oneOf(body, 'status', RECORD_STATUSES);
    const sampleAt = status === 'sample_booked' ? dateValue(body, 'sample_at', isDateTime, true) : null;
    if (sampleAt && (!isMonday(sampleAt) || sampleAt.slice(11) >= '12:00')) throw bad('sample_monday', 'sample_at');
    const row = {
      seller_id: sellerFor(user, body, existing).id,
      ...placeFor(user, body, existing),
      phone: text(body, 'phone', { max: 60 }), person: text(body, 'person'),
      called_at: dateValue(body, 'called_at', isDateTime, true), called: body.called ? 1 : 0,
      said: text(body, 'said', { max: 4000 }), status, sample_at: sampleAt,
      package: body.package ? oneOf(body, 'package', PACKAGES) : null,
      follow_up: dateValue(body, 'follow_up', isDate, status === 'follow_up' || status === 'callback'),
      note: text(body, 'note', { max: 4000 }), updated_at: now(),
    };
    return transaction(db, () => {
      const recordId = existing ? (update(db, 'records', id, row), existing.id) : insert(db, 'records', { ...row, created_at: now() });
      if (row.place_id && row.person) db.prepare("UPDATE places SET contact = ? WHERE id = ? AND contact = ''").run(row.person, row.place_id);
      syncPlace(row.place_id);
      if (existing && existing.place_id !== row.place_id) syncPlace(existing.place_id);
      return { id: recordId };
    });
  }

  /* ---------- Orders ---------- */

  function saveOrder({ user, body, id }) {
    const existing = id ? get('orders', id) : null;
    if (existing && !isOwner(user) && existing.seller_id !== user.id) throw new ApiError(404, 'not_found');
    const settings = getSettings(db);
    const seller = sellerFor(user, body, existing);
    const pack = oneOf(body, 'package', PACKAGES);
    const email = text(body, 'email');
    if (email && !/^\S+@\S+\.\S+$/.test(email)) throw bad('bad_email', 'email');

    // Prices are fixed when the order is made. Sellers cannot change them; the owner can.
    let price = existing && existing.package === pack ? existing.price : settings.prices[pack];
    let fee = existing ? existing.delivery_fee : settings.delivery_fee;
    if (isOwner(user)) {
      if (body.price != null && body.price !== '') price = integer(body, 'price', 0, 100000);
      if (body.delivery_fee != null && body.delivery_fee !== '') fee = integer(body, 'delivery_fee', 0, 10000);
    }
    const rate = seller.role === 'owner' ? 0
      : existing && existing.seller_id === seller.id ? existing.commission_rate : settings.commission;

    const row = {
      seller_id: seller.id, ...placeFor(user, body, existing),
      contact: text(body, 'contact', { required: true }), phone: text(body, 'phone', { required: true, max: 60 }), email,
      address: text(body, 'address', { required: true }), package: pack, price,
      bouquets: integer(body, 'bouquets', 1, 100), delivery_fee: fee, commission_rate: rate,
      status: oneOf(body, 'status', ORDER_STATUSES),
      delivery_time: dateValue(body, 'delivery_time', isTime, true), delivery_place: text(body, 'delivery_place'),
      start_date: dateValue(body, 'start_date', isDate, true), note: text(body, 'note', { max: 4000 }), updated_at: now(),
    };
    if (!isOwner(user)) row.flag = existing && existing.flag !== 'new' ? 'changed' : 'new';
    return transaction(db, () => {
      const orderId = existing ? (update(db, 'orders', id, row), existing.id) : insert(db, 'orders', { ...row, created_at: now() });
      syncPlace(row.place_id);
      if (existing && existing.place_id !== row.place_id) syncPlace(existing.place_id);
      return { id: orderId };
    });
  }

  function markSeen({ user, body }) {
    requireOwner(user);
    const stmt = db.prepare("UPDATE orders SET flag = '' WHERE id = ?");
    transaction(db, () => idList(body).forEach((id) => stmt.run(id)));
    return {};
  }

  const remove = (table) => ({ user, id }) => {
    requireOwner(user);
    const row = get(table, id);
    transaction(db, () => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id);
      if (row.place_id) syncPlace(row.place_id);
    });
    return {};
  };

  /* ---------- Sellers ---------- */

  function getSeller(id) {
    const seller = get('users', id);
    if (seller.role !== 'seller') throw new ApiError(404, 'not_found');
    return seller;
  }

  function freeName(body, id) {
    const name = text(body, 'name', { required: true, max: 80 });
    const other = db.prepare('SELECT id FROM users WHERE login_key = ?').get(normalize(name));
    if (other && other.id !== id) throw bad('name_taken', 'name');
    return { name, login_key: normalize(name) };
  }

  async function addSeller({ user, body }) {
    requireOwner(user);
    freeName(body);
    const hash = await checkedPassword(body, 'password');
    return { id: insert(db, 'users', { role: 'seller', ...freeName(body), phone: text(body, 'phone', { max: 60 }), password_hash: hash, created_at: now() }) };
  }

  function editSeller({ user, body, id }) {
    requireOwner(user);
    const seller = getSeller(id);
    if (body.restore) update(db, 'users', seller.id, { active: 1 });
    else update(db, 'users', seller.id, { ...freeName(body, seller.id), phone: text(body, 'phone', { max: 60 }) });
    return {};
  }

  async function resetPassword({ user, body, id }) {
    requireOwner(user);
    const seller = getSeller(id);
    const hash = await checkedPassword(body, 'password');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, seller.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(seller.id);
    return {};
  }

  const hasWork = (id) => ['records', 'orders'].some((t) => db.prepare(`SELECT 1 FROM ${t} WHERE seller_id = ? LIMIT 1`).get(id));

  // A seller with records or orders is only switched off, so no customer or call history is lost.
  function removeSeller({ user, id }) {
    requireOwner(user);
    const seller = getSeller(id);
    return transaction(db, () => {
      db.prepare('UPDATE places SET seller_id = NULL WHERE seller_id = ?').run(seller.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(seller.id);
      const kept = hasWork(seller.id);
      if (kept) update(db, 'users', seller.id, { active: 0 });
      else db.prepare('DELETE FROM users WHERE id = ?').run(seller.id);
      return { kept };
    });
  }

  function deleteSample({ user }) {
    requireOwner(user);
    transaction(db, () => {
      for (const t of ['records', 'orders', 'places']) db.exec(`DELETE FROM ${t} WHERE is_sample = 1`);
      for (const { id } of db.prepare('SELECT id FROM users WHERE is_sample = 1').all()) {
        if (hasWork(id)) update(db, 'users', id, { is_sample: 0 }); // Real work was saved under this account
        else db.prepare('DELETE FROM users WHERE id = ?').run(id);
      }
    });
    return {};
  }

  /* ---------- Training ---------- */

  function editSettings({ user, body }) {
    requireOwner(user);
    const bothLanguages = (field) => ({
      cs: text(body, field + '_cs', { required: true, max: 20000 }), en: text(body, field + '_en', { required: true, max: 20000 }),
    });
    const values = {};
    if ('sheet_cs' in body) values.sheet = bothLanguages('sheet');
    if ('faq_cs' in body) values.faq = bothLanguages('faq');
    if ('delivery_fee' in body) {
      values.prices = Object.fromEntries(PACKAGES.map((p) => [p, integer(body, 'price_' + p, 1, 100000)]));
      values.delivery_fee = integer(body, 'delivery_fee', 0, 10000);
      values.commission = integer(body, 'commission', 0, 100);
      values.contact = {
        name: text(body, 'contact_name', { required: true }), phone: text(body, 'contact_phone', { required: true }),
        email: text(body, 'contact_email', { required: true }),
      };
    }
    saveSettings(db, values);
    return {};
  }

  const deleteFile = (file) => { if (file) fs.rmSync(path.join(uploads, file), { force: true }); };

  // file is the name of an already uploaded file, given by the server itself.
  function saveVideo({ user, body, id, file = null }) {
    requireOwner(user);
    const existing = id ? get('videos', id) : null;
    const title = text(body, 'title', { required: true });
    let url = null;
    if (!file) {
      url = text(body, 'url', { max: 1000 });
      if (url) {
        let parsed;
        try { parsed = new URL(url); } catch { throw bad('bad_url', 'url'); }
        if (parsed.protocol !== 'https:') throw bad('bad_url', 'url');
      } else if (existing?.file) { update(db, 'videos', id, { title }); return { id: existing.id }; }
      else throw bad('required', 'url');
    }
    if (!existing) return { id: insert(db, 'videos', { title, url, file, created_at: now() }) };
    update(db, 'videos', existing.id, { title, url, file });
    deleteFile(existing.file);
    return { id: existing.id };
  }

  function deleteVideo({ user, id }) {
    requireOwner(user);
    const video = get('videos', id);
    db.prepare('DELETE FROM videos WHERE id = ?').run(video.id);
    deleteFile(video.file);
    return {};
  }

  function exportFile({ user, params, query }) {
    requireOwner(user);
    const settings = getSettings(db), rows = loadRows(user);
    return buildExport({
      what: params[0], format: params[1], lang: query.get('lang') === 'en' ? 'en' : 'cs',
      rows: { ...rows, orders: rows.orders.map((o) => ({ ...o, ...money(o, settings) })), sellers: sellerRows(rows, settings) },
      names: new Map(db.prepare('SELECT id, name FROM users').all().map((u) => [u.id, u.name])),
    });
  }

  function backup({ user }) {
    requireOwner(user);
    const file = path.join(dataDir, `backup-${process.pid}-${Date.now()}.tmp`);
    try {
      db.prepare('VACUUM INTO ?').run(file);
      return { $file: fs.readFileSync(file), $name: `navazano-${today()}.db`, $type: 'application/octet-stream' };
    } finally {
      fs.rmSync(file, { force: true });
    }
  }

  const ID = '(\\d+)';
  // [method, path, handler, options]
  const routes = [
    ['POST', '/api/login', login, { public: true }],
    ['POST', '/api/logout', logout, { public: true }],
    ['POST', '/api/password', changePassword],
    ['GET', '/api/state', state],
    ['POST', '/api/places', savePlace],
    ['POST', '/api/places/assign', assignPlaces],
    ['POST', '/api/places/import', importPlaces, { raw: true }],
    ['PUT', '/api/places/' + ID, savePlace],
    ['DELETE', '/api/places/' + ID, remove('places')],
    ['POST', '/api/records', saveRecord],
    ['PUT', '/api/records/' + ID, saveRecord],
    ['DELETE', '/api/records/' + ID, remove('records')],
    ['POST', '/api/orders', saveOrder],
    ['POST', '/api/orders/seen', markSeen],
    ['PUT', '/api/orders/' + ID, saveOrder],
    ['DELETE', '/api/orders/' + ID, remove('orders')],
    ['POST', '/api/sellers', addSeller],
    ['PUT', '/api/sellers/' + ID, editSeller],
    ['DELETE', '/api/sellers/' + ID, removeSeller],
    ['POST', '/api/sellers/' + ID + '/password', resetPassword],
    ['PUT', '/api/settings', editSettings],
    ['POST', '/api/videos', saveVideo],
    ['PUT', '/api/videos/' + ID, saveVideo],
    ['DELETE', '/api/videos/' + ID, deleteVideo],
    ['GET', '/api/export/(places|records|orders|sellers)\\.(csv|xlsx)', exportFile],
    ['GET', '/api/backup', backup],
    ['DELETE', '/api/sample-data', deleteSample],
  ].map(([method, pattern, handler, options = {}]) => ({ method, pattern: new RegExp(`^${pattern}$`), handler, options }));

  return { routes, saveVideo, requireOwner, uploads };
};
