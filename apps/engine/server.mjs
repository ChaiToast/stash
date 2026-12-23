/**
 * STASH engine — http://127.0.0.1:3031
 *
 * Replaces the Supabase + Edge Function + Anthropic triangle with one Node process:
 *   POST /api/ingest      ← the Chrome extension
 *   GET  /api/stats       ← what you save most
 *   GET  /api/posts       ← the library
 *   GET  /api/plan        ← this week's three actions
 *   POST /api/actions/:id/toggle
 *
 * No auth by default because it binds to loopback. If you set STASH_TOKEN, every
 * request needs `Authorization: Bearer <token>`.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { db, insertPosts, logRun, dedupedAtStartup } from './lib/db.mjs';
import { processQueue, queueState, CATEGORIES, MODEL } from './lib/classify.mjs';
import { extractPosts } from './lib/import.mjs';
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
  return origin === `http://${req.headers.host}` || origin.startsWith('chrome-extension://');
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
    'content-type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, '');

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const route = url.pathname;

  try {
    if (!route.startsWith('/api/')) return serveStatic(res, route);

    if (!originAllowed(req)) return sendJson(res, 403, { ok: false, error: 'origin not allowed' });
    if (!authorised(req)) return sendJson(res, 401, { ok: false, error: 'unauthorised' });

    // -- health ------------------------------------------------------------
    if (route === '/api/health') {
      let ollama = false;
      try {
        const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(1200) });
        ollama = r.ok;
      } catch { /* offline */ }

      return sendJson(res, 200, {
        ok: true,
        startedAt: STARTED,
        uptimeMinutes: Math.round((Date.now() - new Date(STARTED).getTime()) / 60000),
        ollama,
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
        note: 'imported — exports have no captions, so many of these will stay unsorted',
      });
    }

    // -- stats / most saved ------------------------------------------------
    if (route === '/api/stats') {
      return sendJson(res, 200, { ...stats(), queue: queueState(), model: MODEL });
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
        if (!status) return sendJson(res, 400, { ok: false, error: 'status must be new|done|archived' });
        db.prepare('UPDATE posts SET status = ? WHERE id = ?').run(status, row.id);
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
      const reset = db.prepare(`
        UPDATE posts SET category = 'PENDING', error = NULL
        WHERE category = 'UNCATEGORIZED' AND (error IS NOT NULL OR confidence = 0)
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
});

server.listen(PORT, HOST, () => {
  log(`STASH engine on http://${HOST}:${PORT}`);
  log(`model ${MODEL} · db apps/engine/data/stash.db · ${TOKEN ? 'token required' : 'loopback, no token'}`);
  if (dedupedAtStartup) log(`deduped ${dedupedAtStartup} duplicate save${dedupedAtStartup === 1 ? '' : 's'} by shortcode`);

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
