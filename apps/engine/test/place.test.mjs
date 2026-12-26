import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-place-'));
process.env.STASH_DATA = dir;
const { db, insertPosts } = await import('../lib/db.mjs');
const { insertList } = await import('../lib/place.mjs');
after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const empty = () => db.exec("DELETE FROM posts; DELETE FROM sqlite_sequence WHERE name = 'posts'");
beforeEach(empty);

const url = (code) => `https://www.instagram.com/p/${code}/`;
const posts = (...codes) => codes.map((code) => ({ ig_url: url(code), caption: code }));
const run = (letter, n, from = 0) => Array.from({ length: n }, (_, i) => `${letter}${i + from}`);
const above = (...codes) => codes.map(url);
const library = () => db.prepare('SELECT ig_url FROM posts ORDER BY id DESC').all().map((r) => r.ig_url.match(/p\/(.+)\//)[1]);

test('parts of a list go under each other, the newest on top', () => {
  assert.deepEqual(insertList(posts(...run('A', 50))), { inserted: 50, seen: 50 });
  insertList(posts(...run('A', 50, 50)), above('A49'));
  assert.deepEqual(library(), run('A', 100));
  // The answer got lost, so the same part comes again.
  assert.deepEqual(insertList(posts(...run('A', 50, 50)), above('A49')), { inserted: 0, seen: 50 });
  assert.deepEqual(library(), run('A', 100));
});

test('the rest of a list goes under its first part, whatever came in between', () => {
  insertPosts(posts('old1', 'old2'));
  insertList(posts(...run('A', 30)));
  insertPosts(posts('page'));
  insertList(posts(...run('X', 30)));
  insertList(posts('new1', 'new2', ...run('A', 30)));
  insertList(posts(...run('A', 30, 30)), above('A29'));
  assert.deepEqual(library(), ['new1', 'new2', ...run('X', 30), 'page', ...run('A', 60), 'old2', 'old1']);
});

test('a save that a page skipped finds its place later', () => {
  insertList(posts('A0', 'A1', 'A4', 'A5'));
  insertList(posts(...run('A', 6)));
  assert.deepEqual(library(), run('A', 6));
});

test('after a gap between two checks, reading everything fills it', () => {
  insertPosts(posts(...run('A', 5, 40).reverse()));
  insertList(posts(...run('A', 5)));
  insertList(posts(...run('A', 45)));
  assert.deepEqual(library(), run('A', 45));
});

test('a save that was here long before does not take the rest of the list down with it', () => {
  insertPosts(posts('old1', 'A3', 'old2'));
  insertList(posts(...run('A', 60)));
  insertList(posts(...run('A', 5, 60)), above('A59'));
  assert.deepEqual(library(), [...run('A', 65).filter((c) => c !== 'A3'), 'old2', 'A3', 'old1']);
  // Also when the part before ended with it.
  empty();
  insertPosts(posts('A3', 'old'));
  insertList(posts(...run('A', 4)));
  insertList(posts(...run('A', 4, 4)), above('A3', 'A2', 'A1', 'A0'));
  assert.deepEqual(library(), ['A0', 'A1', 'A2', 'A4', 'A5', 'A6', 'A7', 'old', 'A3']);
});

test('nothing that is already here changes its number', () => {
  insertPosts(posts('A2', 'A9', 'A1'));
  const numbers = () => Object.fromEntries(db.prepare('SELECT ig_url, id FROM posts').all().map((r) => [r.ig_url, r.id]));
  const before = numbers();
  insertList(posts(...run('A', 12)));
  const now = numbers();
  for (const [address, id] of Object.entries(before)) assert.equal(now[address], id);
  assert.ok(Object.values(now).every((id) => Number.isSafeInteger(id) && id > 0));
});

test('without room it still keeps everything', () => {
  insertPosts(posts(...run('B', 20).reverse()));
  insertList(posts('B0', ...run('C', 5), 'B1'));
  assert.equal(library().length, 25);
  assert.deepEqual(library().slice(0, 5), run('C', 5));
});

test('broken parts change nothing', () => {
  assert.deepEqual(insertList([null, 'x', {}, { ig_url: 'javascript:alert(1)' }], [null, {}, 'x']), { inserted: 0, seen: 0 });
  insertList(posts('A0'));
  assert.throws(() => insertList([...posts('A1'), { ig_url: url('A2'), ig_saved_at: {} }], above('A0')));
  assert.deepEqual(library(), ['A0']);
});
