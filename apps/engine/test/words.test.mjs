import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-words-'));
let engine;
let home;
let ollama;
/** What the stand-in for Ollama does: null is "not installed". */
let mode = null;
let asked = 0;
let start;

const post = (code) => `https://www.instagram.com/p/${code.padEnd(11, 'x')}/`;
const api = async (address, body) => (await fetch(`http://127.0.0.1:${home}${address}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const all = async () => Object.fromEntries((await api('/api/posts?limit=100')).items.map((p) => [p.url, p]));
const until = async (fine, what) => {
  for (let i = 0; i < 100; i += 1) { if (await fine()) return; await new Promise((r) => { setTimeout(r, 50); }); }
  assert.fail(`waited too long: ${what}`);
};
const idle = () => until(async () => { const q = await api('/api/queue'); return !q.running && !q.pending; }, 'the queue to finish');
const run = async () => { await api('/api/queue/run', {}); await idle(); };
const save = async (...posts) => { await api('/api/ingest', { posts: posts.map(([code, caption]) => ({ ig_url: post(code), caption })) }); await idle(); };

before(async () => {
  home = await freePort();
  const [door, model] = [await freePort(), await freePort()];
  ollama = http.createServer(async (req, res) => {
    if (!mode) return req.socket.destroy();
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: mode === 'no model' ? [{ name: 'other:1b' }] : [{ name: 'qwen3:4b' }] }));
    let raw = '';
    for await (const chunk of req) raw += chunk;
    asked += 1;
    if (mode === 'broken') { res.statusCode = 500; return res.end('out of memory'); }
    if (mode === 'nonsense') return res.end(JSON.stringify({ response: 'sure, here you go' }));
    if (mode === 'slow') await new Promise((r) => { setTimeout(r, 700); });
    const posts = JSON.parse(JSON.parse(raw).prompt.split('\n').slice(1).join('\n'));
    return res.end(JSON.stringify({ response: JSON.stringify({ results: posts.map((p) => ({ index: p.index, category: 'BOOK', confidence: 0.95, title: 'By the AI', summary: 'S', tags: [], next_step: 'Read page one', actionable: true })) }) }));
  }).listen(model, '127.0.0.1');
  start = () => { engine = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: home, STASH_PHONE_PORT: door, STASH_DATA: dir, STASH_INBOX: path.join(dir, 'inbox.txt'), OLLAMA_HOST: `http://127.0.0.1:${model}`, HOST: '127.0.0.1', STASH_TOKEN: '', STASH_MODEL: '' },
    stdio: 'ignore',
  }); };
  start();
  await until(() => api('/api/health').then(() => true, () => false), 'the engine to start');
});
after(() => { engine.kill(); ollama.closeAllConnections(); ollama.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('without Ollama, saves are sorted by their words at once', async () => {
  await save(['soup', 'Red lentil soup\nIngredients: 1 onion, 1 tbsp cumin.'], ['moved', 'Rajma tacos recipe, 1 tbsp oil'], ['used', '3 dumbbell exercises, 3 sets of 10 reps'], ['cat', 'My cat has opinions']);
  const now = await all();
  assert.equal(now[post('soup')].category, 'RECIPE');
  assert.equal(now[post('soup')].title, 'Red lentil soup');
  assert.equal(now[post('used')].category, 'WORKOUT');
  assert.equal(now[post('cat')].category, 'UNCATEGORIZED');
  assert.equal(now[post('cat')].title, 'My cat has opinions');
  const stats = await api('/api/stats');
  assert.deepEqual([stats.pending, stats.byWords, stats.queue.ai], [0, 4, false]);
  assert.equal((await api('/api/plan', {})).actions.length > 0, true, 'the week has something in it');
});

test('Ollama without its model, or with one that fails, changes nothing', async () => {
  const before = await all();
  mode = 'no model';
  await run();
  assert.equal(asked, 0);
  mode = 'broken';
  await run();
  assert.deepEqual(await all(), before);
  await save(['late', 'Three days in Lisbon: a simple itinerary']);
  assert.equal((await all())[post('late')].category, 'TRAVEL');
});

test('when the AI is there it goes over them, but not over what a person changed', async () => {
  const was = await all();
  await api(`/api/posts/${was[post('moved')].id}`, { category: 'TOOL' });
  await api(`/api/posts/${was[post('used')].id}`, { status: 'done' });
  mode = 'slow';
  await api('/api/queue/run', {}).catch(() => {});
  await until(async () => (await all())[post('soup')].title === 'By the AI', 'the AI');
  await idle();
  const now = await all();
  assert.equal(now[post('soup')].data.next_step, 'Read page one');
  assert.deepEqual([now[post('moved')].category, now[post('moved')].title], ['TOOL', 'Rajma tacos recipe, 1 tbsp oil']);
  assert.deepEqual([now[post('used')].category, now[post('used')].status], ['BOOK', 'done']);
  const count = asked;
  await run();
  assert.equal(asked, count, 'nothing is asked twice');
  assert.equal((await api('/api/stats')).byWords, 0);
});

test('a move made while the AI is thinking wins', async () => {
  mode = null;
  await save(['race', 'Garlic noodles recipe']);
  mode = 'slow';
  const going = api('/api/queue/run', {});
  await until(async () => (await api('/api/queue')).running, 'it to start');
  await new Promise((r) => { setTimeout(r, 200); });
  await api(`/api/posts/${(await all())[post('race')].id}`, { category: 'JOB' });
  await going;
  await idle();
  assert.deepEqual([(await all())[post('race')].category, (await all())[post('race')].title], ['JOB', 'Garlic noodles recipe']);
});

test('an answer that makes no sense leaves the words standing, and ends', async () => {
  mode = null;
  await save(['odd', 'Lemon cake recipe']);
  mode = 'nonsense';
  await run();
  assert.equal((await all())[post('odd')].category, 'RECIPE');
  assert.equal((await api('/api/stats')).byWords, 0);
});

test('after an update that knows more kinds, what was unsorted gets another try, once', async () => {
  mode = null;
  await save(['song', 'New song out now, listen on Spotify'], ['kept', 'Brand new single, listen on Spotify']);
  const was = await all();
  await api(`/api/posts/${was[post('kept')].id}`, { category: 'UNCATEGORIZED' });
  const restart = async (change) => {
    engine.kill();
    await new Promise((r) => { engine.once('exit', r); });
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(dir, 'stash.db'));
    db.exec(change);
    db.close();
    start();
    await until(() => api('/api/health').then(() => true, () => false), 'the engine to start again');
  };
  const old = `UPDATE posts SET category = 'UNCATEGORIZED', confidence = 0.2 WHERE ig_url = '${post('song')}';`;
  await restart(`${old} DELETE FROM meta WHERE key = 'sorted_with';`);
  const now = await all();
  assert.equal(now[post('song')].category, 'MUSIC');
  assert.equal(now[post('kept')].category, 'UNCATEGORIZED', 'a person put it there');
  await restart(old);
  assert.equal((await all())[post('song')].category, 'UNCATEGORIZED', 'only once');
});
