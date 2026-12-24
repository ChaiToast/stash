import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describePage, fetchPublic, isPublicAddress, readMeta } from '../lib/fetchpage.mjs';
import { qrMatrix } from '../lib/qr.mjs';

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-test-'));
const inbox = path.join(dir, 'inbox.txt');
let engine;
let home;
let door;

/** Raw request, so tests can send headers and addresses that fetch would refuse. */
function ask(port, method, address, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: address, headers }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => { let json = {}; try { json = JSON.parse(raw); } catch { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, raw, json }); });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const connect = async (name = 'iPhone') => {
  const { json } = await ask(home, 'POST', '/api/phone/code', { body: {} });
  const res = await ask(door, 'POST', '/api/pair', { body: { code: json.code, name } });
  return { code: json.code, res, cookie: res.headers['set-cookie']?.[0].split(';')[0] };
};

before(async () => {
  [home, door] = [await freePort(), await freePort()];
  engine = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    // Nothing listens on port 9, so no model is used.
    env: { ...process.env, PORT: home, STASH_PHONE_PORT: door, STASH_DATA: dir, STASH_INBOX: inbox, OLLAMA_HOST: 'http://127.0.0.1:9', HOST: '127.0.0.1', STASH_TOKEN: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 80; i += 1) {
    try { await ask(home, 'GET', '/api/session'); return; } catch { await new Promise((r) => { setTimeout(r, 50); }); }
  }
  throw new Error('engine did not start');
});
after(() => { engine.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('phone access is closed until it is switched on', async () => {
  await assert.rejects(ask(door, 'GET', '/'));
  assert.equal((await ask(home, 'POST', '/api/phone/code', { body: {} })).status, 409);
  assert.equal((await ask(home, 'POST', '/api/phone', { body: { door: true } })).json.door, true);
});

test('an unconnected phone sees the page and none of the library', async () => {
  assert.equal((await ask(door, 'GET', '/')).status, 200);
  assert.deepEqual((await ask(door, 'GET', '/api/session')).json, { ok: true, phone: true, connected: false });
  for (const r of ['/api/posts', '/api/stats', '/api/plan', '/api/phone', '/api/runs', '/api/health']) assert.equal((await ask(door, 'GET', r)).status, 401, r);
  assert.equal((await ask(door, 'POST', '/api/save', { body: { text: 'https://example.com' } })).status, 401);
  assert.equal((await ask(door, 'GET', '/api/posts', { headers: { cookie: `stash_phone=${'a'.repeat(43)}` } })).status, 401);
});

test('a code connects one phone, once, and settings stay on the computer', async () => {
  const { code, res, cookie } = await connect();
  assert.equal(res.status, 200);
  assert.match(res.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  assert.equal((await ask(door, 'POST', '/api/pair', { body: { code } })).status, 403);

  const headers = { cookie };
  assert.equal((await ask(door, 'GET', '/api/posts', { headers })).status, 200);
  for (const [m, r] of [['GET', '/api/phone'], ['POST', '/api/phone'], ['POST', '/api/phone/code'], ['POST', '/api/import'], ['POST', '/api/ingest'], ['POST', '/api/reclassify'], ['GET', '/api/runs']]) {
    assert.equal((await ask(door, m, r, { headers, body: m === 'POST' ? {} : undefined })).status, 403, `${m} ${r}`);
  }
  assert.equal((await ask(door, 'GET', '/api/posts', { headers: { ...headers, origin: 'https://evil.example' } })).status, 403);

  const { devices } = (await ask(home, 'GET', '/api/phone')).json;
  await ask(home, 'POST', `/api/phone/devices/${devices[0].id}/remove`, { body: {} });
  assert.equal((await ask(door, 'GET', '/api/posts', { headers })).status, 401);
});

test('ten wrong guesses cancel the code', async () => {
  const { json } = await ask(home, 'POST', '/api/phone/code', { body: {} });
  for (let i = 0; i < 10; i += 1) assert.equal((await ask(door, 'POST', '/api/pair', { body: { code: 'AAAA-AAAA' } })).status, 403);
  assert.equal((await ask(door, 'POST', '/api/pair', { body: { code: json.code } })).status, 403);
});

test('a phone can save a link once, with its note', async () => {
  const { cookie } = await connect('Android phone');
  const save = (text, note) => ask(door, 'POST', '/api/save', { headers: { cookie }, body: { text, note } });
  assert.deepEqual((await save('https://example.com/a?utm_source=x', 'try on Sunday')).json, { ok: true, inserted: 1, deduped: 0 });
  assert.equal((await save('https://example.com/a')).json.deduped, 1);
  assert.equal((await save('no link here')).status, 400);
  const { items } = (await ask(door, 'GET', '/api/posts?q=Sunday', { headers: { cookie } })).json;
  assert.equal(items.length, 1);
});

test('iPhone saves are read once from the inbox file', async () => {
  const on = () => ask(home, 'POST', '/api/phone', { body: { inbox: true } });
  assert.equal((await on()).json.inbox.state, 'waiting');
  const total = async () => (await ask(home, 'GET', '/api/posts')).json.total;
  const start = await total();
  fs.writeFileSync(inbox, 'https://example.com/one\n');
  assert.equal((await on()).json.inbox.state, 'ready');
  fs.appendFileSync(inbox, 'https://example.com/two\nhttps://example.com/one\n');
  await on(); await on();
  assert.equal(await total(), start + 2);
  fs.writeFileSync(inbox, 'https://example.com/three\n');
  await on();
  assert.equal(await total(), start + 3);
});

test('malformed requests get an answer and the engine keeps running', async () => {
  for (const [port, address, host] of [[door, '/', '['], [door, '//', 'x'], [door, '/../data/stash.db', 'x'], [door, '/%2e%2e/data/stash.db', 'x'], [door, '/..%2fserver.mjs', 'x'], [home, '//', '127.0.0.1']]) {
    const res = await ask(port, 'GET', address, { headers: { host } });
    assert.ok(!res.raw.includes('SQLite format') && !res.raw.includes('createServer'), address);
  }
  assert.equal((await ask(home, 'GET', '/api/session')).status, 200);
});

test('a website pointing its own name at this computer is refused', async () => {
  assert.equal((await ask(home, 'GET', '/api/posts', { headers: { host: 'evil.example' } })).status, 403);
});

test('page fetching never reaches the home network or this computer', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
  for (const url of [`http://127.0.0.1:${home}/`, 'http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://2130706433/', 'http://0x7f.1/', 'file:///etc/passwd']) await assert.rejects(async () => fetchPublic(url), undefined, url);
});

test('page text comes from share tags, and login walls give nothing', async () => {
  assert.deepEqual(readMeta('<meta content="Dal &amp; rice" property="og:title"><meta name="description" content="Four whistles">'), { title: 'Dal & rice', description: 'Four whistles' });
  assert.equal(await describePage('https://www.instagram.com/p/x/', async () => '<title>Instagram</title>'), '');
  const post = '<meta property="og:title" content="Ana on Instagram: &quot;Dal, four whistles&quot;"><meta property="og:description" content="1,204 likes, 8 comments - ana.cooks on May 2, 2026: &quot;Dal, four whistles&quot;. ">';
  assert.equal(await describePage('https://www.instagram.com/p/x/', async () => post), 'Dal, four whistles\nBy ana.cooks');
  const tweet = JSON.stringify({ author_name: 'Ana', html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">Ship it &amp; rest<br>then <a href="https://x.com/hashtag/sleep">#sleep</a></p>&mdash; Ana (@ana) <a href="https://x.com/ana/status/42">May 2, 2026</a></blockquote>' });
  assert.equal(await describePage('https://x.com/i/status/42', async (u) => { assert.match(u, /^https:\/\/publish\.x\.com\/oembed\?.*url=https%3A%2F%2Fx\.com%2Fi%2Fstatus%2F42$/); return tweet; }), 'Ship it & rest then #sleep\nBy Ana');
  assert.equal(await describePage('https://youtu.be/x', async () => '{"title":"Edit faster","author_name":"Ana"}'), 'Edit faster\nBy Ana');
});

test('QR codes have the right size and corner marks', () => {
  const m = qrMatrix('http://192.168.1.20:3032/#pair=ABCDEFGH');
  assert.equal((m.length - 17) % 4, 0);
  const last = m.length - 7;
  for (const [y, x] of [[0, 0], [0, last], [last, 0]]) {
    assert.ok([...Array(7).keys()].every((i) => m[y][x + i] && m[y + 6][x + i] && m[y + i][x]) && !m[y + 1][x + 1] && m[y + 3][x + 3]);
  }
});
