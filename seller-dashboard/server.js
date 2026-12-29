'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const { openDatabase } = require('./lib/db');
const { ApiError } = require('./lib/util');
const auth = require('./lib/auth');
const createApi = require('./lib/api');

const MAX_JSON = 200e3, MAX_IMPORT = 10e6, MAX_VIDEO = 1e9;
const VIDEO_TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
const FILE_TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', txt: 'text/plain' };

const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};

function loadStatic(dir) {
  const files = new Map();
  for (const name of fs.readdirSync(dir)) {
    const body = fs.readFileSync(path.join(dir, name));
    const file = {
      body, gzip: zlib.gzipSync(body), type: FILE_TYPES[name.split('.').pop()] + '; charset=utf-8',
      etag: '"' + crypto.createHash('sha256').update(body).digest('base64url').slice(0, 20) + '"',
    };
    files.set('/' + name, file);
    if (name === 'index.html') files.set('/', file);
  }
  return files;
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new ApiError(413, 'too_big');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function createServer({ dataDir, trustProxy = false, ...options }) {
  const { db, newOwner } = await openDatabase(dataDir, options);
  const api = createApi({ db, dataDir });
  const files = loadStatic(path.join(__dirname, 'public'));
  // Changes with every write. Open browsers compare it to know when to reload their data.
  let revision = 1;
  const boot = Date.now().toString(36);

  function send(req, res, status, body, type, headers = {}) {
    let data = Buffer.isBuffer(body) ? body : Buffer.from(body);
    if (data.length > 1000 && /json/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      data = zlib.gzipSync(data);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-store', ...headers });
    res.end(data);
  }
  const json = (req, res, status, value, headers) => send(req, res, status, JSON.stringify(value), 'application/json; charset=utf-8', headers);

  function sessionCookie(req, token) {
    const secure = trustProxy && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? auth.SESSION_DAYS * 86400 : 0}${secure}`;
  }

  async function uploadVideo(req, user, url) {
    api.requireOwner(user);
    const extension = (url.searchParams.get('file') ?? '').split('.').pop().toLowerCase();
    if (!Object.hasOwn(VIDEO_TYPES, extension)) throw new ApiError(400, 'bad_video', 'file');
    if (Number(req.headers['content-length']) > MAX_VIDEO) throw new ApiError(413, 'too_big', 'file');
    const name = crypto.randomUUID() + '.' + extension;
    const target = path.join(api.uploads, name);
    let size = 0;
    const counter = new Transform({
      transform(chunk, _, done) {
        size += chunk.length;
        done(size > MAX_VIDEO ? new ApiError(413, 'too_big', 'file') : null, chunk);
      },
    });
    try {
      await pipeline(req, counter, fs.createWriteStream(target));
      if (!size) throw new ApiError(400, 'bad_video', 'file');
      return api.saveVideo({ user, id: url.searchParams.get('id'), body: { title: url.searchParams.get('title') }, file: name });
    } catch (e) {
      fs.rmSync(target, { force: true });
      throw e;
    }
  }

  // Supports byte ranges: without them videos do not play on iPhones.
  async function sendVideo(req, res, id) {
    const video = db.prepare('SELECT file FROM videos WHERE id = ?').get(Number(id));
    const file = video?.file && path.join(api.uploads, video.file);
    if (!file || !fs.existsSync(file)) throw new ApiError(404, 'not_found');
    const size = fs.statSync(file).size;
    const headers = { 'Content-Type': VIDEO_TYPES[file.split('.').pop()], 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
    let start = 0, end = size - 1, status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = +range[1]; if (range[2]) end = Math.min(+range[2], end); } else start = Math.max(0, size - range[2]);
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    res.writeHead(status, { ...headers, 'Content-Length': end - start + 1 });
    await pipeline(fs.createReadStream(file, { start, end }), res).catch(() => {}); // The viewer closed the video
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    const file = files.get(pathname);
    if (file && (req.method === 'GET' || req.method === 'HEAD')) {
      const headers = { ETag: file.etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
      if (req.headers['if-none-match'] === file.etag) { res.writeHead(304, headers); return res.end(); }
      const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
      if (gzip) headers['Content-Encoding'] = 'gzip';
      return send(req, res, 200, gzip ? file.gzip : file.body, file.type, headers);
    }
    if (pathname === '/health') return send(req, res, 200, 'ok', 'text/plain');

    const changes = req.method !== 'GET' && req.method !== 'HEAD';
    // Other websites cannot send this header, so they cannot act in the name of a logged-in user.
    if (changes && req.headers['x-app'] !== 'navazano') throw new ApiError(403, 'forbidden');
    const token = /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
    const user = auth.sessionUser(db, token);

    let match;
    const route = api.routes.find((r) => r.method === req.method && (match = r.pattern.exec(pathname)));
    const upload = req.method === 'PUT' && pathname === '/api/videos/upload';
    const media = req.method === 'GET' && /^\/media\/(\d+)$/.exec(pathname);
    if (!user && !route?.options.public) throw new ApiError(401, 'login');
    if (media) return sendVideo(req, res, media[1]);
    if (pathname === '/api/pulse') return json(req, res, 200, { revision: `${boot}.${revision}` });

    let result;
    if (upload) result = await uploadVideo(req, user, url);
    else {
      if (!route) throw new ApiError(404, 'not_found');
      const context = { user, token, query: url.searchParams, id: match[1], params: match.slice(1) };
      context.ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
      if (route.options.raw) {
        api.requireOwner(user);
        context.raw = await readBody(req, MAX_IMPORT);
      } else if (changes) {
        const raw = await readBody(req, MAX_JSON);
        try { context.body = raw.length ? JSON.parse(raw) : {}; } catch { throw new ApiError(400, 'bad_request'); }
        if (typeof context.body !== 'object' || context.body === null) throw new ApiError(400, 'bad_request');
      }
      if (pathname === '/api/state') context.revision = revision;
      result = await route.handler(context);
      if (pathname === '/api/state') result.revision = `${boot}.${context.revision}`;
    }
    if (changes) revision++;
    if (result.$file) {
      return send(req, res, 200, result.$file, result.$type, { 'Content-Disposition': `attachment; filename="${result.$name}"` });
    }
    const { $session, ...value } = result;
    json(req, res, 200, value, $session === undefined ? {} : { 'Set-Cookie': sessionCookie(req, $session) });
  }

  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    handle(req, res).catch((e) => {
      if (!(e instanceof ApiError)) console.error(new Date().toISOString(), req.method, req.url.split('?')[0], e);
      if (res.headersSent) return res.destroy();
      if (!req.complete) res.setHeader('Connection', 'close');
      json(req, res, e.status ?? 500, { error: e instanceof ApiError ? e.code : 'server', field: e.field });
    });
  });
  server.requestTimeout = 60 * 60e3; // Long enough for a big video on a slow connection
  server.on('close', () => db.close());
  return { server, db, newOwner };
}

if (require.main === module) {
  try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env is optional */ }
  const { PORT = 3000, HOST = '0.0.0.0', DATA_DIR = path.join(__dirname, 'data'), TRUST_PROXY, OWNER_NAME, OWNER_PASSWORD } = process.env;
  createServer({
    dataDir: path.resolve(DATA_DIR), trustProxy: TRUST_PROXY === '1',
    ownerName: OWNER_NAME || undefined, ownerPassword: OWNER_PASSWORD || undefined,
  }).then(({ server, newOwner }) => {
    server.listen(PORT, HOST, () => {
      console.log(`Seller dashboard is running: http://localhost:${PORT}`);
      if (newOwner) {
        console.log('\n==============================================');
        console.log('  OWNER LOGIN (shown only this one time)');
        console.log('  Name:     ' + newOwner.name);
        console.log('  Password: ' + (newOwner.password ?? '(the one you set in .env)'));
        console.log('==============================================\n');
      }
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
  }).catch((e) => { console.error('Could not start:', e.message); process.exit(1); });
}

module.exports = { createServer };
