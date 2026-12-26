/**
 * STASH online, as a test: send a post to an account, get a sorted library back.
 *
 *   npm run online        then open http://127.0.0.1:3040/try
 *
 * It only answers this computer, keeps its own database, and never opens apps/engine/data.
 * There is no real Instagram account behind it: /try stands in for the chat, and replies
 * stay in the database instead of being sent.
 */

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describePage } from '../engine/lib/fetchpage.mjs';
import { openStore } from './lib/db.mjs';
import { readDelivery, sign, signedBy } from './lib/messages.mjs';
import { CATEGORIES, SorterDown, sortSave } from './lib/sort.mjs';
import { SAMPLES } from './samples.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOOK = path.join(HERE, '../engine/public'); // the same labels, type and colours as the library at home
const MAX_BODY = 2_000_000;
const COOKIE = 'stash_online';
const NAMES = { RECIPE: 'Recipes', WORKOUT: 'Workouts', BOOK: 'Books', MOVIE: 'Films', SHOW: 'Shows', LIFE_ADVICE: 'Advice', HOOK: 'Hooks and ideas', TOOL: 'Tools and how-tos', REPO: 'GitHub repos', JOB: 'Jobs', PRODUCT: 'Things to buy', TRAVEL: 'Places', AESTHETIC: 'Style and looks', MUSIC: 'Music and dance', NEWS: 'News and sport', PHOTO: 'Photos and moments', FUNNY: 'Funny', UNCATEGORIZED: 'Unsorted' };

const FILES = {
  '/': [HERE, 'public/index.html', 'text/html'], '/app.js': [HERE, 'public/app.js', 'text/javascript'],
  '/try': [HERE, 'public/try.html', 'text/html'], '/try.js': [HERE, 'public/try.js', 'text/javascript'],
  '/online.css': [HERE, 'public/online.css', 'text/css'],
  '/style.css': [LOOK, 'style.css', 'text/css'], '/labels.js': [LOOK, 'labels.js', 'text/javascript'], '/shelf.js': [LOOK, 'shelf.js', 'text/javascript'], '/icon-192.png': [LOOK, 'icon-192.png', 'image/png'],
  '/fonts/anek-latin-latin.woff2': [LOOK, 'fonts/anek-latin-latin.woff2', 'font/woff2'],
  '/fonts/anek-latin-latin-ext.woff2': [LOOK, 'fonts/anek-latin-latin-ext.woff2', 'font/woff2'],
};

class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Refused(413, 'Too much at once.')); req.resume(); } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const parse = (raw) => { try { return JSON.parse(raw); } catch { throw new Refused(400, 'That was not readable.'); } };

export async function start({
  port = 3040, data = path.join(HERE, 'data'), secret = randomBytes(32).toString('hex'), verify = randomBytes(16).toString('hex'),
  sorter = sortSave, readPage = describePage, workers = 2, retryMs = 15_000,
} = {}) {
  const store = openStore(data);
  let base = '';
  let closing = false;

  // -------------------------------------------------------------------------
  // Messages in, replies out
  // -------------------------------------------------------------------------

  const libraryLink = (person) => `${base}/#open=${store.makeKey(person, 'link')}`;

  function take(m) {
    if (m.type === 'unsent') {
      store.firstTime(m.mid); // so a late copy of the original is not saved after all
      const who = store.person(m.sender);
      if (who) store.unsend(who.id, m.mid);
      return;
    }
    if (!store.firstTime(m.mid)) return;

    const known = store.person(m.sender);
    if (m.type === 'saves') {
      const who = known || store.addPerson(m.sender);
      if (!known) store.reply(m.sender, `Got it. I'm STASH, an automated account, and I sort what you send me. This is your library. Keep the link to yourself: ${libraryLink(who.id)}`);
      for (const save of m.saves) {
        const { added, post } = store.addPost(who.id, save);
        if (added) continue;
        // Sending it again means they want it, even if they had put it away.
        store.change(who.id, post.id, { status: 'new' });
        store.reply(m.sender, post.category === 'PENDING' ? 'You sent me this one already. I am still sorting it.' : `You have this one already, under ${NAMES[post.category]}.`);
      }
    } else if (known && /^\s*(my\s+)?(library|link|stash)\s*[.!?]*\s*$/i.test(m.text)) {
      store.reply(m.sender, `Here is your library. The link works for 7 days: ${libraryLink(known.id)}`);
    } else if (m.type === 'unreadable') {
      store.reply(m.sender, 'I can read posts, reels and links. Send me one of those.');
    } else {
      store.reply(m.sender, known ? 'Send me a post, a reel or a link and I will sort it. Say "library" to get your link again.' : 'I am STASH, an automated account. Send me a post, a reel or a link and I will sort it for you.');
    }
  }

  // -------------------------------------------------------------------------
  // Sorting, a few at a time
  // -------------------------------------------------------------------------

  const busy = new Map();
  let pausedUntil = 0;
  let wake;

  async function sortOne(post) {
    let { caption } = post;
    if (!caption && post.kind === 'link') caption = String(await readPage(post.url).catch(() => '')).slice(0, 5000);
    let result;
    try {
      result = caption || post.url ? await sorter({ kind: post.kind, url: post.url, caption }) : null;
    } catch (err) {
      if (err instanceof SorterDown) { pausedUntil = Date.now() + retryMs; return; }
      if (store.failed(post.id) < 2) return;
    }
    const done = { category: 'UNCATEGORIZED', summary: '', next_step: '', ...result, caption };
    done.title = done.title || caption.split('\n')[0].slice(0, 90) || 'Untitled save';
    if (closing || !store.sorted(post.id, done)) return;
    store.reply(post.sender, done.category === 'UNCATEGORIZED'
      ? `Saved "${done.title}". I could not tell what kind it is, so it is under Unsorted.`
      : `${NAMES[done.category]}: ${done.title}.${done.next_step ? ` Start here: ${done.next_step}` : ''}`);
  }

  function work() {
    clearTimeout(wake);
    if (closing) return;
    const rest = pausedUntil - Date.now();
    if (rest > 0) { wake = setTimeout(work, rest); return; }
    while (busy.size < workers) {
      const post = store.nextWaiting([...busy.keys()]);
      if (!post) return;
      const job = sortOne(post).catch((err) => { console.error('sorting:', err.message); pausedUntil = Date.now() + retryMs; })
        .finally(() => { busy.delete(post.id); work(); });
      busy.set(post.id, job);
    }
  }

  // -------------------------------------------------------------------------
  // HTTP
  // -------------------------------------------------------------------------

  const headers = (type) => ({
    'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  });
  const cookieOf = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const setCookie = (value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`;

  async function handle(req, res) {
    const url = new URL(req.url, base);
    const at = `${req.method} ${url.pathname}`;
    const send = (body, extra = {}, status = 200) => { res.writeHead(status, { ...headers('application/json'), ...extra }); res.end(JSON.stringify(body)); };

    // Another site's page can point its own name at this computer. Answer to ours only.
    if (`http://${req.headers.host}` !== base) throw new Refused(421, 'Wrong address.');

    if (at === 'GET /webhook') {
      const q = url.searchParams;
      if (q.get('hub.mode') !== 'subscribe' || q.get('hub.verify_token') !== verify) throw new Refused(403, 'Not verified.');
      res.writeHead(200, headers('text/plain'));
      return res.end(q.get('hub.challenge') || '');
    }
    if (at === 'POST /webhook') {
      const raw = await readBody(req);
      if (!signedBy(raw, req.headers['x-hub-signature-256'], secret)) throw new Refused(401, 'Not signed by Instagram.');
      const messages = readDelivery(parse(raw));
      store.together(() => messages.forEach(take)); // kept before answering, sorted after
      send({ ok: true });
      return work();
    }

    if (req.method === 'GET' && Object.hasOwn(FILES, url.pathname)) {
      const [root, file, type] = FILES[url.pathname];
      const body = await readFile(path.join(root, file));
      res.writeHead(200, headers(type));
      return res.end(body);
    }

    let input = {};
    if (req.method === 'POST') {
      const from = req.headers.origin;
      if (from && from !== base) throw new Refused(403, 'Not from this page.');
      if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Refused(415, 'Send JSON.');
      input = parse(await readBody(req)) ?? {};
    }

    // The stand-in chat. It can only speak as made-up senders.
    if (url.pathname.startsWith('/try/')) {
      const sender = String(input.sender ?? url.searchParams.get('sender') ?? '');
      if (!/^test-[\w-]{8,40}$/.test(sender)) throw new Refused(400, 'Not a test sender.');
      if (at === 'GET /try/chat') return send({ samples: SAMPLES.map(({ id, name, type }) => ({ id, name, type })), replies: store.replies(sender) });
      if (at === 'POST /try/send') {
        const message = { mid: `test-${randomBytes(12).toString('hex')}` };
        const sample = SAMPLES.find((s) => s.id === input.sample);
        if (sample) {
          message.attachments = [{ type: sample.type, payload: {
            [sample.type === 'ig_reel' ? 'reel_video_id' : 'ig_post_media_id']: sample.id, title: sample.title,
            url: `https://media.invalid/?asset_id=${sample.id}&signature=${randomBytes(6).toString('hex')}`,
          } }];
        } else message.text = String(input.text || '').slice(0, 1000);
        const raw = JSON.stringify({ object: 'instagram', entry: [{ id: 'stash', time: Date.now(), messaging: [{ sender: { id: sender }, recipient: { id: 'stash' }, timestamp: Date.now(), message }] }] });
        // Through the front door, signed, the way Instagram would.
        const out = await fetch(`${base}/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(raw, secret) }, body: raw });
        if (!out.ok) throw new Refused(502, 'STASH did not take the message.');
        return send({ ok: true });
      }
    }

    if (at === 'POST /api/open') {
      const person = store.whoHas(String(input.key || ''), 'link');
      if (!person) throw new Refused(401, 'This link has run out. Send STASH the word "library" for a new one.');
      return send({ ok: true }, { 'set-cookie': setCookie(store.makeKey(person, 'session'), 90 * 86400) });
    }

    if (url.pathname.startsWith('/api/')) {
      const person = store.whoHas(cookieOf(req), 'session');
      if (!person) throw new Refused(401, 'Open the link STASH sent you.');
      if (at === 'GET /api/library') {
        const q = url.searchParams;
        const whole = (name, most, or) => { const n = Number(q.get(name) ?? or); return Number.isInteger(n) && n >= 0 ? Math.min(n, most) : or; };
        return send({ kinds: store.counts(person), picks: store.picks(person),
          ...store.list(person, { category: q.get('category') || 'ALL', q: (q.get('q') || '').slice(0, 200), status: q.get('status') || 'ACTIVE', limit: whole('limit', 200, 40), offset: whole('offset', 1e6, 0) }) });
      }
      const id = req.method === 'POST' && Number(url.pathname.match(/^\/api\/posts\/(\d{1,15})$/)?.[1]);
      if (id) {
        const { status, category } = input;
        if (status !== undefined && !['new', 'done', 'archived'].includes(status)) throw new Refused(400, 'Unknown status.');
        if (category !== undefined && !CATEGORIES.includes(category)) throw new Refused(400, 'Unknown kind.');
        if (!store.change(person, id, { status, category })) throw new Refused(404, 'That save is gone.');
        return send({ ok: true });
      }
      if (at === 'POST /api/leave') { store.dropKey(cookieOf(req)); return send({ ok: true }, { 'set-cookie': setCookie('', 0) }); }
      if (at === 'POST /api/delete-everything') {
        if (input.sure !== true) throw new Refused(400, 'Not confirmed.');
        store.forget(person);
        return send({ ok: true }, { 'set-cookie': setCookie('', 0) });
      }
    }
    throw new Refused(404, 'Nothing here.');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (!err.status) console.error(err);
      if (res.headersSent) return res.destroy();
      res.writeHead(err.status || 500, headers('application/json'));
      res.end(JSON.stringify({ ok: false, error: err.status ? err.message : 'Something went wrong here.' }));
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  work();

  return {
    base, secret, verify, store,
    async close() {
      closing = true;
      clearTimeout(wake);
      server.closeAllConnections();
      await new Promise((r) => { server.close(r); });
      await Promise.all(busy.values());
      store.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await start({ port: Number(process.env.PORT) || 3040, ...(process.env.STASH_ONLINE_DATA ? { data: process.env.STASH_ONLINE_DATA } : {}) });
  console.log(`STASH online, test version: ${app.base}/try`);
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => app.close().then(() => process.exit(0)));
}
