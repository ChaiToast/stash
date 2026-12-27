import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { allPostsPath, collectionFromPath, missedSome, pageKind } from '../../extension/src/lib/sites.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-sync-'));
process.env.STASH_DATA = path.join(dir, 'db');
const { applyClassification, db, dedupeByAddress, describePost, insertPosts, pendingPosts } = await import('../lib/db.mjs');
const { reportSync, syncState } = await import('../lib/sync.mjs');
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const row = (code) => db.prepare('SELECT * FROM posts WHERE ig_url = ?').get(`https://www.instagram.com/p/${code}/`);
/** What the extension sends for a tile in the Saved grid: the picture's text, twice. */
const tile = (code, text) => ({ ig_url: `https://www.instagram.com/ana.cooks/reel/${code}`, caption: text, image_alt: text, source_account: 'ana.cooks' });
const AUTO = 'Video by Ana on May 2, 2026. May be an image of lentils and text.';

test("Instagram's own picture text is not stored as the caption", () => {
  insertPosts([tile('A1', AUTO), tile('A2', 'Photo shared by Ana on May 2, 2026 tagging @bo. May be an image of bread.'), tile('A3', 'Dal, four whistles')]);
  for (const code of ['A1', 'A2']) {
    assert.equal(row(code).caption, '');
    assert.equal(row(code).data, '{"describe":true}');
  }
  assert.equal(row('A1').image_alt, AUTO);
  assert.equal(row('A3').caption, 'Dal, four whistles');
  assert.equal(row('A3').data, '{}');
});

test('a sync never replaces a real caption with picture text', () => {
  insertPosts([{ ig_url: 'https://www.instagram.com/p/B1/', caption: 'Dal, four whistles' }]);
  insertPosts([tile('B1', AUTO)]);
  assert.equal(row('B1').caption, 'Dal, four whistles');
});

test('a sync gives an unsorted bare link another try, once', () => {
  insertPosts([{ ig_url: 'https://www.instagram.com/p/C1/', describe: true }]);
  const unsorted = () => { describePost(row('C1').id, ''); applyClassification([{ id: row('C1').id, category: 'UNCATEGORIZED', confidence: 0.3, title: '', summary: '' }]); };
  unsorted();
  insertPosts([tile('C1', AUTO)]);
  assert.equal(row('C1').category, 'PENDING');
  assert.equal(row('C1').data, '{"describe":true}');
  unsorted();
  insertPosts([tile('C1', AUTO)]);
  assert.equal(row('C1').category, 'UNCATEGORIZED');
});

test('a sync never replaces the note someone added', () => {
  const url = 'https://x.com/i/status/42';
  insertPosts([{ ig_url: url, caption: 'try this for the launch' }]);
  insertPosts([{ ig_url: url, caption: 'Ship it and rest\nBy ana' }]);
  assert.equal(db.prepare('SELECT caption FROM posts WHERE ig_url = ?').get(url).caption, 'try this for the launch');
});

test('old rows move to today\'s address, so a sync does not add them again', () => {
  const add = (url) => Number(db.prepare("INSERT INTO posts (ig_url, created_at) VALUES (?, '2026-01-01')").run(url).lastInsertRowid);
  const first = add('https://x.com/ana/status/77?s=46');
  const second = add('https://x.com/i/status/77');
  db.prepare("INSERT INTO actions (week, post_id, kind, text, created_at) VALUES ('w', ?, 'k', 't', 'now')").run(second);
  assert.equal(dedupeByAddress(), 1);
  assert.deepEqual(db.prepare("SELECT id, ig_url FROM posts WHERE ig_url LIKE '%status/77%'").all().map((r) => ({ ...r })), [{ id: first, ig_url: 'https://x.com/i/status/77' }]);
  assert.equal(db.prepare("SELECT post_id FROM actions WHERE week = 'w'").get().post_id, first);
  assert.equal(insertPosts([{ ig_url: 'https://twitter.com/ana/status/77' }]).inserted, 0);
});

test('a new save is sorted before a backlog', () => {
  insertPosts([{ ig_url: 'https://www.instagram.com/p/OLD/', caption: 'old' }]);
  insertPosts([{ ig_url: 'https://www.instagram.com/p/NEW/', caption: 'new' }]);
  assert.equal(pendingPosts(1)[0].ig_url, 'https://www.instagram.com/p/NEW/');
});

test('the extension can tell a login, a list and everything else apart', () => {
  const ig = (p) => pageKind('instagram', p);
  assert.deepEqual(['/accounts/login/', '/accounts/login/two_factor', '/challenge/x/', '/accounts/onetap/', '/', '/ana/', '/ana/saved/', '/ana/saved/all-posts/', '/ana/saved/dinners/179/'].map(ig),
    ['login', 'login', 'login', 'other', 'other', 'other', 'collections', 'list', 'list']);
  const x = (p) => pageKind('x', p);
  assert.deepEqual(['/i/flow/login', '/i/jf/onboarding/web', '/home', '/i/bookmarks', '/i/bookmarks/all', '/i/bookmarks/123', '/i/history', '/i/history/likes'].map(x),
    ['login', 'login', 'other', 'list', 'list', 'other', 'list', 'other']);
  assert.equal(allPostsPath('/ana.cooks/saved/dinners/179/'), '/ana.cooks/saved/all-posts/');
  assert.equal(allPostsPath('/ana.cooks/'), null);
});

test('a page of only new saves means some were missed', () => {
  assert.equal(missedSome({ inserted: 12, deduped: 0 }), true);
  assert.equal(missedSome({ inserted: 11, deduped: 1 }), false);
  assert.equal(missedSome({ inserted: 0, deduped: 12 }), false);
});

test('the engine keeps only a well-formed report of the last check', () => {
  reportSync({ x: { on: true, status: 'signed-out', checkedAt: '2026-12-24T10:00:00Z', added: 3 }, instagram: { status: '<b>' }, other: { status: 'ok' } });
  const { x, ...rest } = syncState();
  assert.deepEqual(rest, {});
  assert.deepEqual([x.on, x.status, x.checkedAt, x.added], [true, 'signed-out', '2026-12-24T10:00:00.000Z', 3]);
  assert.doesNotThrow(() => reportSync(null));
});

test('the collection comes from the Saved address', () => {
  assert.equal(collectionFromPath('/ana/saved/'), null);
  assert.equal(collectionFromPath('/ana/saved/all-posts/'), null);
  assert.equal(collectionFromPath('/ana/saved/quick-dinners/17900000000000000/'), 'quick dinners');
});

test('saves sorted by words while Ollama is closed are sorted again when it opens, without being asked', { timeout: 40_000 }, async (t) => {
  const free = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
  const [port, model] = [await free(), await free()];
  const engine = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: port, STASH_DATA: path.join(dir, 'late'), STASH_INBOX: path.join(dir, 'none.txt'), OLLAMA_HOST: `http://127.0.0.1:${model}`, HOST: '127.0.0.1', STASH_TOKEN: '', STASH_MODEL: '' }, stdio: 'ignore',
  });
  let confidence = 0.9;
  const ollama = http.createServer((req, res) => {
    const item = { index: 0, category: 'RECIPE', confidence, title: 'Dal', summary: '', tags: [], actionable: true, next_step: '' };
    res.end(req.url === '/api/generate' ? JSON.stringify({ response: JSON.stringify({ results: [item] }) }) : JSON.stringify({ models: [{ name: 'qwen3:4b' }] }));
  });
  t.after(() => { engine.kill(); ollama.close(); ollama.closeAllConnections(); });
  const api = async (p, body) => (await fetch(`http://127.0.0.1:${port}${p}`, body && { method: 'POST', body: JSON.stringify(body) })).json();
  const until = async (check) => { for (;;) { try { const v = await check(); if (v) return v; } catch { /* not up yet */ } await new Promise((r) => { setTimeout(r, 100); }); } };

  await until(() => api('/api/session'));
  await api('/api/ingest', { posts: [{ ig_url: 'https://www.instagram.com/p/D1/', caption: 'Dal, four whistles' }] });
  await until(async () => (await api('/api/posts')).items[0].category !== 'PENDING');
  assert.deepEqual([(await api('/api/posts')).items[0].category, (await api('/api/stats')).byWords], ['UNCATEGORIZED', 1]);
  await new Promise((resolve) => { ollama.listen(model, '127.0.0.1', resolve); });
  assert.equal(await until(async () => { const [p] = (await api('/api/posts')).items; return p.title === 'Dal' && p.category; }), 'RECIPE');

  // A link whose page gave nothing can be tried again, even though the model answered.
  confidence = 0.2;
  await api('/api/save', { text: 'https://nothing.invalid/x' });
  await until(async () => (await api('/api/posts?category=UNCATEGORIZED')).items.length);
  assert.equal((await api('/api/reclassify', {})).requeued, 1);
});
