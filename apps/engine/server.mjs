/**
 * STASH engine — http://127.0.0.1:3031
 *
 * Replaces the Supabase + Edge Function + Anthropic triangle with one Node process:
 *   POST /api/ingest      ← the Chrome extension
 *   POST /api/list        ← the same, for a part of a list that is still being read
 *   GET  /api/stats       ← what you save most
 *   GET  /api/posts       ← the library
 *   GET  /api/plan        ← this week's three actions
 *   POST /api/actions/:id/toggle
 *
 * No auth by default because it binds to loopback. If you set STASH_TOKEN, every
 * request needs `Authorization: Bearer <token>`.
 *
 * Phones use a second port (3032). It is closed until "Connect a phone" opens it, and it
 * answers only paired phones, on a short list of routes. See lib/phone.mjs.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { countWordSorted, db, insertPosts, logRun, meta, dedupedAtStartup } from './lib/db.mjs';
import { sortAgain, modelReady, ollamaUp, processQueue, queueState, CATEGORIES, MODEL } from './lib/classify.mjs';
import { extractPosts } from './lib/import.mjs';
import { insertList } from './lib/place.mjs';
import { reportSync, syncState } from './lib/sync.mjs';
import {
  PHONE_PORT, addresses, cancelCode, cookieFor, deviceFrom, devices, inboxState, newCode, pair, readInbox, removeDevice, saveShared,
} from './lib/phone.mjs';
import {
  actions, buildPlan, hydrate, isoWeek, listPosts, mostSaved, stats, toggleAction,
} from './lib/insights.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3031);
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.STASH_TOKEN || '';
const STARTED = new Date().toISOString();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.shortcut': 'application/x-apple-shortcut',
};

function log(msg) {
  process.stdout.write(`[${new Date().toISOString().slice(11, 19)}] ${msg}\n`);
}

/**
 * Only this UI and the extension may call the API. Without this check, any website open
 * in the browser could try to read the library through the loopback address.
 */
function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (origin === `http://${req.headers.host}`) return true;
  return req.door ? origin === `https://${req.headers.host}` : origin.startsWith('chrome-extension://');
}

/** A web page can point its own domain at 127.0.0.1. It cannot fake the Host header. */
function hostAllowed(req) {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  return ['127.0.0.1', 'localhost', '[::1]', HOST.toLowerCase()].includes(host);
}

/** All a paired phone may do. Settings, imports and other phones stay on the computer. */
const PHONE_ROUTES = [
  /^GET \/api\/(stats|plan|posts|queue)$/, /^GET \/api\/posts\/\d+$/, /^POST \/api\/posts\/\d+$/,
  /^POST \/api\/(plan|save)$/, /^POST \/api\/actions\/\d+\/toggle$/,
];

function startQueue() {
  setImmediate(() => processQueue().catch((err) => log(`queue: ${err.message}`)));
}

function cors(req, res) {
  if (!req.headers.origin || !originAllowed(req)) return;
  res.setHeader('access-control-allow-origin', req.headers.origin);
  res.setHeader('vary', 'origin');
  res.setHeader('access-control-allow-headers', 'authorization, content-type');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-max-age', '86400');
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'cache-control': 'no-store', 'content-type': type });
  res.end(body);
}

function sendJson(res, status, value) {
  send(res, status, JSON.stringify(value));
}

async function readBody(req, limit = 6 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseBody(raw) {
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

function authorised(req) {
  if (!TOKEN) return true;
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC, rel);
  if (!target.startsWith(PUBLIC + path.sep) && target !== path.join(PUBLIC, 'index.html')) {
    return send(res, 403, 'forbidden', 'text/plain');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    return send(res, 404, 'not found', 'text/plain');
  }
  res.writeHead(200, {
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  fs.createReadStream(target).pipe(res);
}

async function handle(req, res) {
  if (!req.door && !hostAllowed(req)) return send(res, 403, 'forbidden', 'text/plain');
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, '');

  // A malformed address must get an answer. Thrown here, it would stop the engine.
  const url = URL.parse(`http://stash${req.url}`);
  if (!url || !req.url.startsWith('/')) return send(res, 400, 'bad request', 'text/plain');
  const route = url.pathname;

  try {
    if (!route.startsWith('/api/')) return serveStatic(res, route);

    if (!originAllowed(req)) return sendJson(res, 403, { ok: false, error: 'origin not allowed' });

    if (route === '/api/session') return sendJson(res, 200, { ok: true, phone: Boolean(req.door), connected: !req.door || Boolean(deviceFrom(req)) });

    if (req.door) {
      if (route === '/api/pair' && req.method === 'POST') {
        const body = parseBody(await readBody(req, 2000));
        const out = pair(body.code, body.name);
        if (!out.ok) return sendJson(res, 403, out);
        const secure = req.headers['x-forwarded-proto'] === 'https';
        res.setHeader('set-cookie', cookieFor(out.token, secure));
        log('phone connected');
        return sendJson(res, 200, { ok: true });
      }
      if (!deviceFrom(req)) return sendJson(res, 401, { ok: false, error: 'This phone is not connected.' });
      if (!PHONE_ROUTES.some((r) => r.test(`${req.method} ${route}`))) return sendJson(res, 403, { ok: false, error: 'Only available on your computer.' });
    } else if (!authorised(req)) {
      return sendJson(res, 401, { ok: false, error: 'unauthorised' });
    }

    // -- phones ------------------------------------------------------------
    if (route === '/api/phone' && req.method === 'GET') return sendJson(res, 200, phoneState());

    if (route === '/api/phone' && req.method === 'POST') {
      const body = parseBody(await readBody(req));
      if (typeof body.door === 'boolean') {
        if (body.door) await openDoor(); else closeDoor();
        meta('door', body.door ? 'on' : 'off');
      }
      if (typeof body.inbox === 'boolean') {
        meta('inbox', body.inbox ? 'on' : 'off');
        await checkInbox();
      }
      return sendJson(res, 200, phoneState());
    }

    if (route === '/api/phone/code' && req.method === 'POST') {
      if (!door) return sendJson(res, 409, { ok: false, error: 'Turn on phone access first.' });
      return sendJson(res, 200, { ok: true, ...newCode() });
    }

    const deviceMatch = route.match(/^\/api\/phone\/devices\/(\d+)\/remove$/);
    if (deviceMatch && req.method === 'POST') {
      removeDevice(Number(deviceMatch[1]));
      return sendJson(res, 200, phoneState());
    }

    // -- save (phones, and the Save box) -----------------------------------
    if (route === '/api/save' && req.method === 'POST') {
      const { inserted, seen } = saveShared(parseBody(await readBody(req, 64 * 1024)));
      if (!seen) return sendJson(res, 400, { ok: false, error: 'There is no link in that.' });
      logRun('save', `${seen} saved, ${inserted} new`, 1);
      startQueue();
      return sendJson(res, 202, { ok: true, inserted, deduped: seen - inserted });
    }

    // -- health ------------------------------------------------------------
    if (route === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        startedAt: STARTED,
        uptimeMinutes: Math.round((Date.now() - new Date(STARTED).getTime()) / 60000),
        ollama: await ollamaUp(),
        model: MODEL,
        categories: CATEGORIES,
        queue: queueState(),
      });
    }

    // -- ingest (the old "receiving end") ----------------------------------
    if (route === '/api/ingest' && req.method === 'POST') {
      const body = parseBody(await readBody(req));
      const posts = Array.isArray(body.posts) ? body.posts : [];
      if (!posts.length) return sendJson(res, 400, { ok: false, error: 'posts[] required' });

      const { inserted, seen } = insertPosts(posts);
      logRun('ingest', `${posts.length} received, ${inserted} new`, 1);
      log(`ingest: ${seen} valid, ${inserted} new`);

      // Return before classification finishes. A 15-post batch takes ~45s on a 4B
      // model; making Chrome wait that long is how the old flow appeared "broken".
      setImmediate(() => {
        processQueue().catch((err) => log(`queue: ${err.message}`));
      });

      return sendJson(res, 202, {
        ok: true,
        received: posts.length,
        inserted,
        deduped: seen - inserted,
        queued: queueState().running,
        note: 'saved — classification runs in the background',
      });
    }

    // -- a part of a list, newest first, that goes below the posts in `above` --
    // Older extensions use /api/ingest, and an older engine answers 404 here.
    if (route === '/api/list' && req.method === 'POST') {
      const body = parseBody(await readBody(req));
      if (!Array.isArray(body.posts)) return sendJson(res, 400, { ok: false, error: 'posts[] required' });
      const { inserted, seen } = insertList(body.posts, Array.isArray(body.above) ? body.above.slice(0, 50) : []);
      if (inserted) {
        logRun('ingest', `${seen} received, ${inserted} new`, 1);
        log(`list: ${seen} valid, ${inserted} new`);
      }
      startQueue();
      return sendJson(res, 202, { ok: true, inserted, deduped: seen - inserted });
    }

    // -- automatic saves: the extension says how its last check went ---------
    if (route === '/api/sync' && req.method === 'POST') {
      return sendJson(res, 200, { ok: true, sync: reportSync(parseBody(await readBody(req, 4000)).sites) });
    }

    // -- import (no Chrome required) ---------------------------------------
    // An Instagram data export (only post links are read), or pasted links from any site.
    if (route === '/api/import' && req.method === 'POST') {
      const body = parseBody(await readBody(req, 24 * 1024 * 1024));
      const posts = Array.isArray(body.urls)
        ? extractPosts(body.urls, body.collection || 'Imported', { anySite: true })
        : extractPosts(body, body.collection || 'Imported');

      if (!posts.length) {
        return sendJson(res, 400, {
          ok: false,
          error: 'no links found in that',
        });
      }

      const { inserted, seen } = insertPosts(posts);
      logRun('import', `${seen} found, ${inserted} new`, 1);
      log(`import: ${seen} found, ${inserted} new`);

      setImmediate(() => {
        processQueue().catch((err) => log(`queue: ${err.message}`));
      });

      return sendJson(res, 202, {
        ok: true,
        received: seen,
        inserted,
        deduped: seen - inserted,
        note: 'imported; captions are read from the public pages as saves are sorted',
      });
    }

    // -- stats / most saved ------------------------------------------------
    if (route === '/api/stats') {
      return sendJson(res, 200, { ...stats(), byWords: countWordSorted(), queue: queueState(), model: MODEL, sync: syncState() });
    }

    if (route === '/api/most-saved') {
      return sendJson(res, 200, mostSaved());
    }

    // -- library -----------------------------------------------------------
    if (route === '/api/posts' && req.method === 'GET') {
      return sendJson(res, 200, listPosts({
        category: url.searchParams.get('category') || 'ALL',
        q: url.searchParams.get('q') || '',
        status: url.searchParams.get('status') || 'ALL',
        limit: url.searchParams.get('limit'),
        offset: url.searchParams.get('offset'),
      }));
    }

    const postMatch = route.match(/^\/api\/posts\/(\d+)$/);
    if (postMatch) {
      const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(postMatch[1]));
      if (!row) return sendJson(res, 404, { ok: false, error: 'not found' });
      if (req.method === 'GET') return sendJson(res, 200, { ok: true, post: hydrate(row) });

      if (req.method === 'POST') {
        const body = parseBody(await readBody(req));
        const status = ['new', 'done', 'archived'].includes(body.status) ? body.status : null;
        const category = CATEGORIES.includes(body.category) ? body.category : null;
        if (!status && !category) return sendJson(res, 400, { ok: false, error: 'status must be new|done|archived, or category a known one' });
        if (status) db.prepare('UPDATE posts SET status = ? WHERE id = ?').run(status, row.id);
        if (category) db.prepare("UPDATE posts SET category = ?, confidence = 1, error = NULL, data = json_remove(data, '$.by') WHERE id = ?").run(category, row.id);
        return sendJson(res, 200, { ok: true, post: hydrate(db.prepare('SELECT * FROM posts WHERE id = ?').get(row.id)) });
      }
    }

    // -- plan / checklists -------------------------------------------------
    if (route === '/api/plan' && req.method === 'GET') {
      const week = url.searchParams.get('week') || isoWeek();
      return sendJson(res, 200, { ok: true, week, actions: actions(week), generated: actions(week).length > 0 });
    }

    if (route === '/api/plan' && req.method === 'POST') {
      const body = parseBody(await readBody(req));
      const out = buildPlan({ force: Boolean(body.force) });
      logRun('plan', `${out.week}: ${out.created} created`, 1);
      return sendJson(res, 200, out);
    }

    const actionMatch = route.match(/^\/api\/actions\/(\d+)\/toggle$/);
    if (actionMatch && req.method === 'POST') {
      const out = toggleAction(Number(actionMatch[1]));
      return sendJson(res, out.ok ? 200 : 404, out);
    }

    if (route === '/api/actions' && req.method === 'GET') {
      const week = url.searchParams.get('week') || isoWeek();
      return sendJson(res, 200, { ok: true, week, actions: actions(week) });
    }

    // -- reclassify --------------------------------------------------------
    if (route === '/api/reclassify' && req.method === 'POST') {
      // UNCATEGORIZED rows with an error are retryable. UNCATEGORIZED rows the model
      // deliberately chose (low confidence) are not silently re-run forever.
      // Saves that never got any text have their page opened again: the site may have been down.
      const bare = "COALESCE(caption, '') = ''";
      const reset = db.prepare(`
        UPDATE posts SET category = 'PENDING', error = NULL,
          data = CASE WHEN ${bare} THEN '{"describe":true}' ELSE data END
        WHERE category = 'UNCATEGORIZED' AND (error IS NOT NULL OR confidence = 0 OR ${bare})
      `).run();

      setImmediate(() => processQueue().catch(() => {}));
      return sendJson(res, 202, { ok: true, requeued: Number(reset.changes || 0), queue: queueState() });
    }

    if (route === '/api/queue') {
      return sendJson(res, 200, {
        ok: true,
        ...queueState(),
        pending: stats().pending,
      });
    }

    if (route === '/api/queue/run' && req.method === 'POST') {
      const out = await processQueue();
      return sendJson(res, 200, { ...out, queue: queueState(), pending: stats().pending });
    }

    // -- debug -------------------------------------------------------------
    if (route === '/api/runs') {
      return sendJson(res, 200, {
        ok: true,
        runs: db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 30').all(),
      });
    }

    return sendJson(res, 404, { ok: false, error: `unknown endpoint ${route}` });
  } catch (err) {
    log(`error ${req.method} ${route} — ${err.stack || err.message}`);
    return sendJson(res, 500, { ok: false, error: String(err.message || err) });
  }
}

const server = http.createServer(handle);

// ---------------------------------------------------------------------------
// The phone's own port
// ---------------------------------------------------------------------------

let door = null;

function openDoor() {
  if (door) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const next = http.createServer((req, res) => { req.door = true; return handle(req, res); });
    next.once('error', reject);
    next.listen(PHONE_PORT, '0.0.0.0', () => {
      door = next;
      log(`phone access on port ${PHONE_PORT}`);
      resolve();
    });
  });
}

function closeDoor() {
  cancelCode();
  door?.close();
  door?.closeAllConnections();
  door = null;
}

function phoneState() {
  return { ok: true, mac: process.platform === 'darwin', door: Boolean(door), port: PHONE_PORT, addresses: door ? addresses() : [], devices: devices(), inbox: inboxState() };
}

async function checkInbox() {
  try {
    if (await readInbox()) startQueue();
  } catch (err) { log(`inbox: ${err.message}`); }
}

/** Without the AI, saves are sorted by their words. When it appears it goes over them, without anyone pressing a button. */
let modelUp = false;
let wentOver = 0;
async function checkModel() {
  const up = await modelReady();
  // A run that is still going by words would miss it, so look again next time.
  if (up && queueState().running) return;
  // It can also fail for a moment while it stays open, so what is left is tried again every ten minutes.
  if (up && (!modelUp || (Date.now() - wentOver > 600_000 && countWordSorted()))) {
    wentOver = Date.now();
    startQueue();
  }
  modelUp = up;
}

if (meta('door') === 'on') openDoor().catch((err) => log(`phone access: ${err.message}`));
checkInbox();
checkModel();
setInterval(() => { checkInbox(); checkModel(); }, 15_000).unref();

server.listen(PORT, HOST, () => {
  log(`STASH engine on http://${HOST}:${PORT}`);
  log(`model ${MODEL} · db apps/engine/data/stash.db · ${TOKEN ? 'token required' : 'loopback, no token'}`);
  if (dedupedAtStartup) log(`deduped ${dedupedAtStartup} duplicate save${dedupedAtStartup === 1 ? '' : 's'} by shortcode`);

  const again = sortAgain();
  if (again) log(`${again} unsorted saves have a kind now`);
  const s = stats();
  if (s.pending > 0) {
    log(`${s.pending} posts waiting for classification — starting queue`);
    processQueue().catch((err) => log(`queue: ${err.message}`));
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    log(`${sig} — exiting`);
    try { db.close(); } catch { /* already closed */ }
    process.exit(0);
  });
}
