'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { parseSheet, writeXlsx, writeCsv } = require('../lib/sheets');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'navazano-'));
let server, base, owner, jana, petr, janaId, petrId, place;

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + url, { method, headers: { 'X-App': 'navazano', cookie, ...headers }, body: body === undefined || raw ? body : JSON.stringify(body) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
}
const order = (extra) => ({ place_name: 'Hotel Test', contact: 'Eva', phone: '+420 111', address: 'Test 1', package: 'hotel', bouquets: 1, status: 'active', delivery_time: '09:00', start_date: '2026-01-05', ...extra });
const record = (extra) => ({ place_name: 'Hotel Test', called_at: '2026-01-05T10:00', called: true, status: 'no_answer', ...extra });

test.before(async () => {
  ({ server } = await createServer({ dataDir, ownerPassword: 'owner-password' }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = client(); jana = client(); petr = client();
  assert.equal((await owner('POST', '/api/login', { name: ' sebin ', password: 'owner-password' })).status, 200);
});
test.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('nothing is visible without login', async () => {
  const anyone = client();
  for (const url of ['/api/state', '/api/pulse', '/api/backup', '/api/export/orders.csv', '/media/1']) assert.equal((await anyone('GET', url)).status, 401, url);
  assert.equal((await anyone('GET', '/data/navazano.db')).status, 401);
  assert.equal((await anyone('GET', '/../server.js')).status, 401);
});

test('changes from other websites are refused', async () => {
  assert.equal((await owner('DELETE', '/api/sample-data', undefined, { 'X-App': '' })).status, 403);
});

test('sample data has 5 hotels and can be deleted', async () => {
  let s = (await owner('GET', '/api/state')).data;
  assert.equal(s.places.length, 5);
  assert.equal(s.totals.commission, 799);
  assert.equal((await owner('DELETE', '/api/sample-data')).status, 200);
  s = (await owner('GET', '/api/state')).data;
  assert.deepEqual([s.places, s.records, s.orders, s.sellers, s.has_sample], [[], [], [], [], false]);
});

test('owner creates sellers, who log in by name without worrying about accents', async () => {
  janaId = (await owner('POST', '/api/sellers', { name: 'Jana Nováková', password: 'jana-password' })).data.id;
  petrId = (await owner('POST', '/api/sellers', { name: 'Petr', password: 'petr-password' })).data.id;
  const { sellers } = (await owner('GET', '/api/state')).data;
  assert.deepEqual(sellers.map((x) => [x.active, x.customers]), [[1, 0], [1, 0]]);
  assert.equal((await owner('POST', '/api/sellers', { name: 'jana novakova', password: 'jana-password' })).data.error, 'name_taken');
  assert.equal((await owner('POST', '/api/sellers', { name: 'Short', password: '1234567' })).data.error, 'short_password');
  assert.equal((await jana('POST', '/api/login', { name: 'jana novakova', password: 'jana-password' })).status, 200);
  assert.equal((await petr('POST', '/api/login', { name: 'Petr', password: 'petr-password' })).status, 200);
});

test('passwords and session tokens are not stored in readable form', async () => {
  const file = (await owner('GET', '/api/backup')).data;
  assert.equal(file.subarray(0, 15).toString(), 'SQLite format 3');
  assert.ok(!file.includes('jana-password'));
  assert.ok(file.includes('scrypt$'));
});

test('sellers see and change only their own data', async () => {
  place = (await owner('POST', '/api/places', { name: 'Hotel A', type: 'hotel', seller_id: janaId })).data.id;
  await owner('POST', '/api/places', { name: 'Hotel B', type: 'hotel', seller_id: petrId });
  const r = (await jana('POST', '/api/records', record({ place_id: place, person: 'Eva', seller_id: petrId }))).data.id;
  const o = (await jana('POST', '/api/orders', order({ place_id: place }))).data.id;
  const mine = (await jana('GET', '/api/state')).data, other = (await petr('GET', '/api/state')).data;
  assert.deepEqual(mine.places.map((p) => p.name), ['Hotel A']);
  assert.equal(mine.records[0].seller_id, janaId);
  assert.equal(mine.sellers, undefined);
  assert.deepEqual([other.records, other.orders, other.places.map((p) => p.name)], [[], [], ['Hotel B']]);
  assert.equal((await petr('PUT', '/api/records/' + r, record())).status, 404);
  assert.equal((await petr('PUT', '/api/orders/' + o, order())).status, 404);
  assert.equal((await petr('POST', '/api/records', record({ place_id: place }))).data.field, 'place_id');
  assert.equal((await jana('PUT', '/api/records/' + r, record({ place_id: place, said: 'Zítra' }))).status, 200);
});

test('owner functions are closed to sellers', async () => {
  const calls = [['GET', '/api/backup'], ['GET', '/api/export/orders.xlsx'], ['POST', '/api/sellers', { name: 'X', password: '12345678' }], ['DELETE', '/api/sellers/' + petrId], ['POST', `/api/sellers/${petrId}/password`, { password: '12345678' }],
    ['PUT', '/api/sellers/' + petrId, { name: 'X' }], ['POST', '/api/places', { name: 'X', type: 'hotel' }], ['DELETE', '/api/places/' + place], ['POST', '/api/places/assign', { ids: [place] }], ['POST', '/api/places/import', Buffer.from('Název\nX')],
    ['DELETE', '/api/records/1'], ['DELETE', '/api/orders/1'], ['POST', '/api/orders/seen', { ids: [1] }], ['PUT', '/api/settings', { commission: 90 }], ['POST', '/api/videos', { title: 'x', url: 'https://x.cz' }], ['PUT', '/api/videos/upload?file=a.mp4&title=x', Buffer.from('x')], ['DELETE', '/api/sample-data']];
  for (const [method, url, body] of calls) assert.equal((await jana(method, url, body)).status, 403, method + ' ' + url);
});

test('money is calculated by the server; sellers cannot change prices', async () => {
  await jana('POST', '/api/orders', order({ place_name: 'Trik', price: 1, delivery_fee: 0, commission_rate: 90, bouquets: 2 }));
  const s = (await owner('GET', '/api/state')).data, o = s.orders.find((x) => x.place_name === 'Trik');
  assert.deepEqual([o.price, o.weekly, o.monthly, o.commission, o.flag], [999, 2048, 8192, 1598, 'new']);
  assert.equal(s.totals.commission, 799 + 1598);
  await owner('PUT', '/api/orders/' + o.id, order({ place_name: 'Trik', status: 'paused' }));
  assert.equal((await owner('GET', '/api/state')).data.totals.commission, 799);
});

test('new and changed orders are highlighted until the owner has seen them', async () => {
  const flags = async () => (await owner('GET', '/api/state')).data.orders.map((o) => o.flag);
  const id = (await owner('GET', '/api/state')).data.orders.find((o) => o.place_name === 'Hotel A').id;
  await owner('POST', '/api/orders/seen', { ids: (await owner('GET', '/api/state')).data.orders.map((o) => o.id) });
  assert.deepEqual(await flags(), ['', '']);
  await jana('PUT', '/api/orders/' + id, order({ place_id: place, bouquets: 3 }));
  assert.ok((await flags()).includes('changed'));
});

test('a newer record settles the older follow-up', async () => {
  const count = async () => (await petr('GET', '/api/state')).data.follow_ups.length;
  assert.equal((await petr('POST', '/api/records', record({ status: 'callback' }))).data.field, 'follow_up');
  await petr('POST', '/api/records', record({ status: 'callback', follow_up: '2026-01-07' }));
  assert.equal(await count(), 1);
  await petr('POST', '/api/records', record({ called_at: '2026-01-07T10:00', status: 'not_interested', place_name: ' hotel  test' }));
  assert.equal(await count(), 0);
});

test('samples are only on Monday morning', async () => {
  const save = (sample_at) => petr('POST', '/api/records', record({ status: 'sample_booked', sample_at }));
  assert.equal((await save('2026-01-06T09:00')).data.error, 'sample_monday');
  assert.equal((await save('2026-01-05T14:00')).data.error, 'sample_monday');
  assert.equal((await save('2026-02-30T09:00')).data.error, 'bad_date');
  assert.equal((await save('2026-01-05T10:30')).status, 200);
});

test('imports CSV (also from Czech Excel) and XLSX, without duplicates', async () => {
  const win1250 = Buffer.from([...'N\xe1zev;Adresa;Telefon;Prodejce\r\nKav\xe1rna \x8ei\x9eka;"Dlouh\xe1; 1";+420 777;Petr\r\n;;;\r\n;x;;\r\n'].map((c) => c.charCodeAt(0)));
  let r = await owner('POST', '/api/places/import?seller=' + janaId, win1250);
  assert.deepEqual(r.data, { added: 1, duplicates: 0, no_name: 1, unknown_sellers: [] });
  let p = (await owner('GET', '/api/state')).data.places.at(-1);
  assert.deepEqual([p.name, p.type, p.address, p.seller_id], ['Kavárna Žižka', 'cafe', 'Dlouhá; 1', petrId]);
  assert.equal((await owner('POST', '/api/places/import', win1250)).data.duplicates, 1);
  const xlsx = writeXlsx([['Name', 'Type', 'City', 'Phone', 'Seller'], ['Bistro & <Co>', 'Restaurant', 'České Budějovice', 420728415630, 'Nikdo']], 'x');
  r = await owner('POST', '/api/places/import?seller=' + janaId, xlsx);
  assert.deepEqual(r.data.unknown_sellers, ['Nikdo']);
  p = (await owner('GET', '/api/state')).data.places.at(-1);
  assert.deepEqual([p.name, p.type, p.address, p.phone, p.seller_id], ['Bistro & <Co>', 'restaurant', 'České Budějovice', '420728415630', janaId]);
  assert.equal((await owner('POST', '/api/places/import', Buffer.from('foo;bar\n1;2'))).data.error, 'no_name_column');
  assert.equal((await owner('POST', '/api/places/import', Buffer.from('PK broken file ........................'))).data.error, 'bad_file');
  assert.equal((await owner('POST', '/api/places/import', Buffer.alloc(0))).data.error, 'no_name_column');
});

test('exports open again and cannot carry formulas', async () => {
  const rows = [['A', 'B'], ['=HYPERLINK("x")', '+420 728 415 630'], ['a;b "c"\nd', 5]];
  assert.deepEqual(parseSheet(writeCsv(rows)), [['A', 'B'], ['\'=HYPERLINK("x")', '+420 728 415 630'], ['a;b "c"\nd', '5']]);
  assert.deepEqual(parseSheet(writeXlsx(rows, 'x')), rows.map((r) => r.map(String)));
  for (const what of ['places', 'records', 'orders', 'sellers']) for (const format of ['csv', 'xlsx']) {
    const r = await owner('GET', `/api/export/${what}.${format}`);
    assert.equal(r.status, 200);
    assert.ok(parseSheet(r.data).length > 1, what);
  }
});

test('videos: link, upload, playing by parts, replacing', async () => {
  assert.equal((await owner('POST', '/api/videos', { title: 'x', url: 'javascript:alert(1)' })).data.error, 'bad_url');
  assert.equal((await owner('PUT', '/api/videos/upload?file=a.html&title=x', Buffer.from('x'))).data.error, 'bad_video');
  const { id } = (await owner('PUT', '/api/videos/upload?file=a.mp4&title=Intro', Buffer.from('0123456789'))).data;
  const part = await jana('GET', '/media/' + id, undefined, { range: 'bytes=2-4' });
  assert.deepEqual([part.status, part.data.toString(), part.headers.get('content-range')], [206, '234', 'bytes 2-4/10']);
  assert.equal(fs.readdirSync(path.join(dataDir, 'uploads')).length, 1);
  await owner('PUT', '/api/videos/' + id, { title: 'Intro', url: 'https://youtu.be/abcdefghijk' });
  assert.equal(fs.readdirSync(path.join(dataDir, 'uploads')).length, 0);
});

test('resetting a password and removing a seller ends their login; work is kept', async () => {
  await owner('POST', `/api/sellers/${petrId}/password`, { password: 'new-password' });
  assert.equal((await petr('GET', '/api/state')).status, 401);
  assert.equal((await petr('POST', '/api/login', { name: 'Petr', password: 'petr-password' })).status, 401);
  assert.equal((await petr('POST', '/api/login', { name: 'Petr', password: 'new-password' })).status, 200);
  assert.equal((await owner('DELETE', '/api/sellers/' + petrId)).data.kept, true);
  assert.equal((await petr('GET', '/api/state')).status, 401);
  assert.equal((await petr('POST', '/api/login', { name: 'Petr', password: 'new-password' })).status, 401);
  const s = (await owner('GET', '/api/state')).data;
  assert.ok(s.records.some((r) => r.seller_id === petrId));
  assert.ok(!s.places.some((p) => p.seller_id === petrId));
});

test('password guessing is stopped', async () => {
  const thief = client();
  for (let i = 0; i < 8; i++) assert.equal((await thief('POST', '/api/login', { name: 'Jana Nováková', password: 'guess' + i })).status, 401);
  assert.equal((await thief('POST', '/api/login', { name: 'Jana Nováková', password: 'jana-password' })).status, 429);
});

test('data survives a restart', async () => {
  const again = await createServer({ dataDir });
  assert.equal(again.newOwner, null);
  assert.ok(again.db.prepare('SELECT count(*) n FROM orders').get().n >= 2);
  again.db.close();
});
