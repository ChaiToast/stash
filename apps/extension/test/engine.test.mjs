// The version with an engine, against a real engine with a library of its own.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { browser, list } from './stand-in.mjs';

const TURN_ON = { type: 'TURN_ON', site: 'instagram' };
const FINISH = { type: 'READ_ALL', site: 'instagram' };
const urls = (posts) => posts.map((post) => post.url);

async function engine(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-engine-'));
  const port = await new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const free = s.address().port; s.close(() => resolve(free)); }); });
  const base = `http://127.0.0.1:${port}`;
  let running = null;
  const e = {
    stored: { supabaseUrl: base },
    async start() {
      running = spawn(process.execPath, [fileURLToPath(new URL('../../engine/server.mjs', import.meta.url))], {
        env: { ...process.env, PORT: port, HOST: '127.0.0.1', STASH_DATA: dir, STASH_INBOX: path.join(dir, 'none.txt'), OLLAMA_HOST: 'http://127.0.0.1:9', STASH_TOKEN: '', STASH_MODEL: '' }, stdio: 'ignore',
      });
      for (;;) { try { await fetch(`${base}/api/session`); return; } catch { await new Promise((r) => { setTimeout(r, 20); }); } }
    },
    async stop() { const gone = new Promise((r) => { running.once('exit', r); }); running.kill('SIGKILL'); await gone; },
    save: (body) => fetch(`${base}/api/save`, { method: 'POST', body: JSON.stringify(body) }),
    async library() {
      const all = [];
      for (;;) {
        const { items, total } = await (await fetch(`${base}/api/posts?limit=200&offset=${all.length}`)).json();
        all.push(...items.map((item) => item.url));
        if (all.length >= total || !items.length) return all;
      }
    },
  };
  t.after(async () => { if (running.exitCode === null && !running.signalCode) await e.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  await e.start();
  return e;
}

for (const [how, end] of [
  ['the tab is closed', async (b) => b.close(b.stored.job.tabId)],
  ['Stop is pressed', (b) => b.ask({ type: 'STOP' })],
  ['Chrome is closed', async (b) => b.events.startup.fire()],
]) {
  test(`with an engine, ${how} in the middle: what was found stays, and the rest comes in under it`, async (t) => {
    const e = await engine(t);
    const posts = list(300);
    const b = await browser({ posts, store: false, fetch, stored: e.stored });
    await b.ask(TURN_ON);
    assert.ok(await b.until(() => b.stored.job?.found >= 150));
    const { found } = b.stored.job;
    await end(b);
    assert.ok(await b.idle());
    const kept = await e.library();
    assert.ok(kept.length >= found - 75, `kept ${kept.length} of the ${found} it had found`);
    assert.deepEqual(kept, urls(posts).slice(0, kept.length));
    assert.equal(b.stored.sites.instagram.status, 'unfinished');
    assert.ok(b.stored.sites.instagram.added >= found - 75);

    await e.save({ text: 'https://example.com/a-page' });
    posts.unshift(...list(20, 5000));
    await b.ask(FINISH);
    assert.ok(await b.idle());
    assert.deepEqual(await e.library(), [...urls(posts).slice(0, 20), 'https://example.com/a-page', ...urls(posts).slice(20)]);
    assert.equal(b.stored.sites.instagram.status, 'ok');
    // The extension itself holds none of them.
    assert.ok(!JSON.stringify(b.stored).includes('/p/A') && !b.data.saves.size);
  });
}

test('the engine stops in the middle of a read: the reading waits, and goes on when it is back', async (t) => {
  const e = await engine(t);
  const posts = list(300);
  const b = await browser({ posts, store: false, fetch, stored: e.stored });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.stored.job?.found >= 100));
  await e.stop();
  assert.ok(await b.until(() => b.stored.job?.waiting === 'engine'));
  assert.equal(b.badge.text, '!');
  assert.equal(b.stored.engineDown, true);
  const { found } = b.stored.job;
  await new Promise((r) => { setTimeout(r, 400); });
  assert.equal(b.stored.job.found, found);
  await e.start();
  assert.ok(await b.idle());
  assert.equal(b.stored.engineDown, false);
  assert.deepEqual(await e.library(), urls(posts));
  assert.deepEqual([b.stored.sites.instagram.status, b.stored.sites.instagram.added], ['ok', 300]);
});

test('the tab is closed while the engine is down: only the last moment has to be read again', async (t) => {
  const e = await engine(t);
  const posts = list(300);
  const b = await browser({ posts, store: false, fetch, stored: e.stored });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.stored.job?.found >= 150));
  await e.stop();
  assert.ok(await b.until(() => b.stored.job?.waiting === 'engine'));
  const { found, tabId } = b.stored.job;
  b.close(tabId);
  assert.ok(await b.idle());
  // Nothing is read as long as there is nowhere to put it.
  await b.ask(FINISH);
  assert.equal(b.stored.job, null);
  assert.equal(b.stored.engineDown, true);
  await e.start();
  assert.ok((await e.library()).length >= found - 100);
  await b.ask(FINISH);
  assert.ok(await b.idle());
  assert.deepEqual(await e.library(), urls(posts));
});

test('with an engine, one load that never comes does not pass for the end', async (t) => {
  const e = await engine(t);
  const posts = list(200);
  const b = await browser({ posts, store: false, fetch, stored: e.stored, answers: (n) => (n === 6 ? null : 200) });
  await b.ask(TURN_ON);
  assert.ok(await b.idle());
  assert.deepEqual(await e.library(), urls(posts));
});

test('with an engine, another account in the middle of a read brings nothing in', async (t) => {
  const e = await engine(t);
  const b = await browser({ posts: list(300), store: false, fetch, stored: e.stored });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.stored.job?.added >= 50));
  const answer = await b.fromPage({ type: 'PAGE_FOUND', posts: [{ post_url: 'https://www.instagram.com/p/BOB/', caption: 'Bob' }], above: [], who: 'bob' }, b.reader());
  assert.equal(answer.stop, true);
  assert.ok(await b.idle());
  assert.equal(b.stored.sites.instagram.status, 'other');
  assert.ok(!(await e.library()).some((url) => /BOB/.test(url)));
});

test('an engine from before 0.8 gets the whole list at the end, the oldest first', async () => {
  const posts = list(120);
  const got = [];
  const old = async (url, { body } = {}) => {
    if (/\/api\/list$/.test(url)) return { ok: false, status: 404, json: async () => ({ ok: false }) };
    const sent = /ingest/.test(url) ? JSON.parse(body).posts : [];
    got.push(...sent.map((post) => post.ig_url));
    return { ok: true, status: 200, json: async () => ({ inserted: sent.length, deduped: 0 }) };
  };
  const b = await browser({ posts, store: false, fetch: old, answers: (n) => (n === 4 ? null : 200) });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.stored.job?.found >= 60));
  await b.ask({ type: 'STOP' });
  assert.ok(await b.idle());
  assert.deepEqual([got.length, b.stored.sites.instagram.status, b.stored.sites.instagram.added], [0, 'unfinished', 0]);
  await b.ask(FINISH);
  assert.ok(await b.idle());
  assert.deepEqual(got.map((url) => `${url}/`), urls(posts).reverse());
  assert.equal(b.stored.sites.instagram.status, 'ok');
});
