import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { readDelivery, sign } from '../lib/messages.mjs';
import { SorterDown } from '../lib/sort.mjs';
import { start } from '../server.mjs';

const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const answer = (s) => ({ category: /paneer/i.test(s.caption) ? 'RECIPE' : /intern/i.test(s.caption) ? 'JOB' : 'TOOL', title: s.caption.slice(0, 20), summary: 'About it.', next_step: `Do ${s.caption.slice(0, 10)}` });
async function run(options = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-online-'));
  dirs.push(data);
  return start({ port: 0, data, sorter: async (s) => answer(s), readPage: async () => 'A page about a tool', retryMs: 40, ...options });
}
let n = 0;
const post = (id, title, type = 'ig_post') => ({ attachments: [{ type, payload: { [type === 'ig_reel' ? 'reel_video_id' : 'ig_post_media_id']: id, title, url: 'https://media.invalid/x' } }] });
const event = (sender, message) => ({ sender: { id: sender }, recipient: { id: 'stash' }, timestamp: 1, message: { mid: `m${++n}`, ...message } });
const body = (...messaging) => JSON.stringify({ object: 'instagram', entry: [{ id: 'stash', time: 1, messaging }] });
const deliver = (app, raw, signature = sign(raw, app.secret)) => fetch(`${app.base}/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature }, body: raw });
const send = (app, sender, message) => deliver(app, body(event(sender, message)));
const replies = (app, sender) => app.store.replies(sender).map((r) => r.text);
async function until(check, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end;) { const v = await check(); if (v) return v; await new Promise((r) => { setTimeout(r, 15); }); }
  throw new Error('waited too long');
}
async function open(app, sender) {
  const key = replies(app, sender).join(' ').match(/#open=([\w-]+)/)[1];
  const res = await fetch(`${app.base}/api/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const call = async (p, b) => { const r = await fetch(app.base + p, { method: b ? 'POST' : 'GET', headers: { cookie, ...(b ? { 'content-type': 'application/json' } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) }); return { status: r.status, ...(await r.json()) }; };
  return { cookie, call, library: () => call('/api/library') };
}
const settled = (app, sender, count) => until(() => { const p = app.store.person(sender); const l = p && app.store.list(p.id); return l && l.total === count && l.items.every((i) => i.category !== 'PENDING'); });

test('a first post becomes a sorted save, with a link back and no sign-up', async () => {
  const app = await run();
  assert.equal((await send(app, 'ana', post('1', 'Paneer bhurji', 'ig_reel'))).status, 200);
  await settled(app, 'ana', 1);
  const said = replies(app, 'ana');
  assert.match(said[0], /automated account.*#open=/s);
  assert.match(said[1], /^Recipes: Paneer bhurji\. Start here:/);
  const me = await open(app, 'ana');
  const lib = await me.library();
  assert.equal(lib.items[0].category, 'RECIPE');
  assert.equal(lib.picks.length, 1);
  await app.close();
});

test('only signed deliveries are taken, and the set-up check needs the right word', async () => {
  const app = await run();
  const raw = body(event('ana', post('1', 'Paneer')));
  assert.equal((await deliver(app, raw, 'sha256=00')).status, 401);
  assert.equal((await deliver(app, raw, sign(raw, 'another secret'))).status, 401);
  assert.equal((await deliver(app, raw.replace('Paneer', 'Changed'), sign(raw, app.secret))).status, 401);
  assert.equal(app.store.person('ana'), undefined);
  const check = (word) => fetch(`${app.base}/webhook?hub.mode=subscribe&hub.challenge=123&hub.verify_token=${word}`);
  assert.equal(await (await check(app.verify)).text(), '123');
  assert.equal((await check('wrong')).status, 403);
  await app.close();
});

test('repeats, the changeover format and our own replies do not make extra saves', async () => {
  const app = await run();
  const raw = body(event('ana', post('1', 'Paneer')));
  await deliver(app, raw); await deliver(app, raw);
  await settled(app, 'ana', 1);
  assert.equal(replies(app, 'ana').length, 2);
  const both = { attachments: [{ type: 'share', payload: { ig_post_media_id: '2', title: 'Tool' } }, { type: 'ig_post', payload: { ig_post_media_id: '2', title: 'Tool' } }] };
  await send(app, 'ana', both);
  await send(app, 'ana', { ...post('3', 'x'), is_echo: true });
  await settled(app, 'ana', 2);
  await send(app, 'ana', post('1', 'Paneer'));
  assert.match(replies(app, 'ana').at(-1), /already, under Recipes/);
  await settled(app, 'ana', 2);
  await app.close();
});

test('people never see or change each other\'s saves', async () => {
  const app = await run();
  await send(app, 'ana', post('1', 'Paneer')); await send(app, 'ben', post('1', 'Paneer'));
  await settled(app, 'ana', 1); await settled(app, 'ben', 1);
  const ana = await open(app, 'ana'); const ben = await open(app, 'ben');
  const hers = (await ana.library()).items[0].id;
  assert.notEqual(hers, (await ben.library()).items[0].id);
  assert.equal((await ben.call(`/api/posts/${hers}`, { status: 'archived' })).status, 404);
  assert.equal((await ana.library()).items[0].status, 'new');
  assert.equal((await fetch(`${app.base}/api/library`)).status, 401);
  await ben.call('/api/delete-everything', { sure: true });
  assert.equal((await ben.library()).status, 401);
  assert.equal((await ana.library()).total, 1);
  assert.equal(app.store.person('ben'), undefined);
  assert.equal(replies(app, 'ben').length, 0);
  await app.close();
});

test('unsending a message removes the save, even when the original arrives late', async () => {
  const app = await run();
  await send(app, 'ana', { mid: 'gone', ...post('1', 'Paneer') });
  await settled(app, 'ana', 1);
  await send(app, 'ben', { mid: 'gone', is_deleted: true });
  await settled(app, 'ana', 1);
  await send(app, 'ana', { mid: 'gone', is_deleted: true });
  await settled(app, 'ana', 0);
  await send(app, 'ana', { mid: 'late', is_deleted: true });
  await send(app, 'ana', { mid: 'late', ...post('2', 'Tool') });
  await settled(app, 'ana', 0);
  await app.close();
});

test('links are read and saved, and other messages get a useful answer', async () => {
  const app = await run();
  await send(app, 'ana', { text: 'hello' });
  assert.match(replies(app, 'ana')[0], /Send me a post, a reel or a link/);
  await send(app, 'ana', { text: 'try this https://example.com/a?utm_source=x.' });
  await settled(app, 'ana', 1);
  const me = await open(app, 'ana');
  const [item] = (await me.library()).items;
  assert.equal(item.url, 'https://example.com/a');
  assert.equal(item.caption, 'A page about a tool');
  await send(app, 'ana', { text: 'Library' });
  assert.match(replies(app, 'ana').at(-1), /7 days.*#open=/s);
  await send(app, 'ana', { attachments: [{ type: 'image', payload: { url: 'https://media.invalid/i' } }] });
  assert.match(replies(app, 'ana').at(-1), /I can read posts, reels and links/);
  await app.close();
});

test('nothing is lost when sorting is down, and a save the model cannot answer is still kept', async () => {
  let down = true;
  const app = await run({ sorter: async (s) => { if (down) throw new SorterDown('off'); if (/odd/.test(s.caption)) throw new SyntaxError('not JSON'); return answer(s); } });
  await send(app, 'ana', post('1', 'Paneer')); await send(app, 'ana', post('2', 'odd one'));
  await new Promise((r) => { setTimeout(r, 120); });
  assert.deepEqual(app.store.counts(app.store.person('ana').id), [{ category: 'PENDING', count: 2 }]);
  down = false;
  await settled(app, 'ana', 2);
  assert.deepEqual(app.store.list(app.store.person('ana').id).items.map((i) => [i.category, i.title]), [['UNCATEGORIZED', 'odd one'], ['RECIPE', 'Paneer']]);
  await app.close();
});

test('one person sending hundreds does not hold up the next', async () => {
  const order = [];
  const app = await run({ workers: 1, sorter: async (s) => { order.push(s.caption); await new Promise((r) => { setTimeout(r, 5); }); return answer(s); } });
  await deliver(app, body(...Array.from({ length: 200 }, (_, i) => event('ana', post(`a${i}`, `tool ${i}`)))));
  await send(app, 'ben', post('b', 'Paneer'));
  await settled(app, 'ben', 1);
  assert.ok(order.indexOf('Paneer') < 100, `waited behind ${order.indexOf('Paneer')}`);
  await app.close();
});

test('requests from other sites and other names are refused', async () => {
  const app = await run();
  const go = (p, headers, b = '{}') => fetch(app.base + p, { method: 'POST', headers, body: b });
  assert.equal((await go('/try/send', { 'content-type': 'application/json', origin: 'https://evil.example' })).status, 403);
  assert.equal((await go('/try/send', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await go('/try/send', { 'content-type': 'application/json' }, JSON.stringify({ sender: 'ana', sample: '9001' }))).status, 400);
  assert.equal((await fetch(`${app.base}/..%2fserver.mjs`)).status, 404);
  assert.equal((await go('/api/open', { 'content-type': 'application/json' }, '{"key":"nope"}')).status, 401);
  await app.close();
});

test('odd deliveries are ignored, not crashed on', () => {
  for (const odd of [null, 1, {}, [], { object: 'page', entry: [] }, { object: 'instagram', entry: [null, { messaging: [null, {}, { message: { mid: 'x' } }] }] }]) assert.deepEqual(readDelivery(odd), []);
  const [m] = readDelivery([JSON.parse(body(event('ana', { attachments: [null, { type: 'ig_post' }, { type: 'ig_reel', payload: { url: 'https://media.invalid/?asset_id=55=abc' } }] })))]);
  assert.deepEqual(m.saves.map((s) => [s.key, s.kind, s.caption]), [['ig:55', 'reel', '']]);
});
