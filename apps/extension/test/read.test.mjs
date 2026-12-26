import assert from 'node:assert/strict';
import { test } from 'node:test';
import { patience } from '../src/lib/patience.ts';
import { byPlace, inOrderOf, onTop, placeOf } from '../src/lib/place.ts';
import { browser, database, list } from './stand-in.mjs';

const TURN_ON = { type: 'TURN_ON', site: 'instagram' };
const urls = (posts) => posts.map((post) => post.url);

test('a list is read to its end, in its own order', async () => {
  const posts = list(200);
  const b = await browser({ posts });
  await b.ask(TURN_ON);
  assert.ok(await b.idle());
  assert.deepEqual(b.library(), urls(posts));
  assert.equal(b.stored.sites.instagram.status, 'ok');
  assert.equal(b.stored.sites.instagram.added, 200);
  assert.ok(await b.until(() => b.badge.text === ''));
});

for (const [how, end] of [
  ['the tab is closed', async (b) => b.close(b.stored.job.tabId)],
  ['Stop is pressed', (b) => b.ask({ type: 'STOP' })],
  ['Chrome is closed', async (b) => b.events.startup.fire()],
]) {
  test(`${how} in the middle: what was found stays, and the rest comes in under it`, async () => {
    const posts = list(300);
    const b = await browser({ posts });
    await b.ask(TURN_ON);
    assert.ok(await b.until(() => b.stored.job?.found >= 150));
    const { found } = b.stored.job;
    await end(b);
    assert.ok(await b.idle());
    const kept = b.library();
    assert.ok(kept.length >= found - 50, `kept ${kept.length} of the ${found} it had found`);
    assert.deepEqual(kept, urls(posts).slice(0, kept.length));
    assert.equal(b.stored.sites.instagram.status, 'unfinished');
    assert.ok(await b.until(() => b.badge.text === '!'));

    posts.unshift(...list(20, 5000));
    await b.ask({ type: 'READ_ALL', site: 'instagram' });
    assert.ok(await b.idle());
    assert.deepEqual(b.library(), urls(posts));
    assert.equal(b.stored.sites.instagram.status, 'ok');
  });
}

test('one load that takes 15 seconds, or never comes, does not pass for the end', async () => {
  for (const answer of [15_000, null]) {
    const posts = list(200);
    const b = await browser({ posts, answers: (n) => (n === 6 ? answer : 200) });
    await b.ask(TURN_ON);
    assert.ok(await b.idle());
    assert.equal(b.library().length, 200, `with ${answer}`);
  }
});

test('text that comes late is still kept, and does not mix up the order', async () => {
  let looks = 0;
  const posts = list(120).map((post, i) => (i % 5 ? post : { url: post.url, get text() { looks += 1; return looks > 60 + i ? post.text : ''; } }));
  const b = await browser({ posts });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.library().length >= 60));
  await b.ask({ type: 'STOP' });
  assert.ok(await b.idle());
  assert.deepEqual(b.library(), urls(posts).slice(0, b.library().length));
  await b.ask({ type: 'READ_ALL', site: 'instagram' });
  assert.ok(await b.idle());
  assert.deepEqual(b.library(), urls(posts));
  assert.ok([...b.data.saves.values()].every((save) => save.caption.startsWith('Recipe number') && save.category === 'RECIPE'));
});

test('looking away: the library has everything so far, and the button says that it waits', async () => {
  const b = await browser({ posts: list(200) });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.stored.job?.found >= 60));
  assert.match(b.badge.text, /^\d+$/);
  b.reader().hidden = true;
  assert.ok(await b.until(() => b.stored.job.paused && b.library().length === b.stored.job.found));
  assert.equal(b.badge.text, '!');
  b.reader().hidden = false;
  assert.ok(await b.idle());
  assert.equal(b.library().length, 200);
});

test('another account in the middle of a read: nothing of it is kept, and what was there stays', async () => {
  const b = await browser({ posts: list(300) });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.library().length >= 50));
  const tab = b.reader();
  const answer = await b.fromPage({ type: 'PAGE_FOUND', posts: [{ post_url: 'https://www.instagram.com/p/BOB/', caption: 'Bob' }], after: null, who: 'bob' }, tab);
  assert.equal(answer.stop, true);
  assert.ok(await b.idle());
  assert.equal(b.stored.sites.instagram.status, 'other');
  assert.equal(b.stored.sites.instagram.who, 'alice');
  assert.ok(b.library().length >= 50 && !b.library().some((url) => /BOB/.test(url)));
});

test('a part of a list cannot bring in other sites, and a broken one changes nothing', async () => {
  const b = await browser({ posts: list(300) });
  await b.ask(TURN_ON);
  assert.ok(await b.until(() => b.library().length >= 50));
  const tab = b.reader();
  const post = (post_url) => ({ post_url, caption: 'x' });
  await b.fromPage({ type: 'PAGE_FOUND', who: 'alice', after: 'javascript:alert(1)', posts: [post('https://evil.example/p/A/'), post('javascript:alert(1)//p/A')] }, tab);
  for (const posts of [null, [null], 'x']) await b.fromPage({ type: 'PAGE_FOUND', who: 'alice', after: {}, posts }, tab);
  assert.ok(await b.idle());
  assert.equal(b.library().length, 300);
  assert.ok(b.library().every((url) => url.startsWith('https://www.instagram.com/p/A')));
});

test('a library from before 0.8 keeps its order, and new saves go on top of it', async () => {
  const data = database();
  // As 0.7 left it: the oldest has the lowest number, and nothing has a place.
  const old = list(30);
  [...old].reverse().forEach(({ url, text }, i) => data.saves.set(i + 1, { id: i + 1, url, caption: text, title: text, category: i === 3 ? 'BOOK' : 'RECIPE', by: i === 3 ? 'person' : 'words', status: 'new', account: null, created_at: '2026-12-24T01:00:00.000Z' }));
  const posts = [...list(2, 9000), ...list(100)];
  const b = await browser({ posts, data, stored: { sites: { instagram: { on: true, status: 'ok', complete: true, who: 'alice', added: 0, checkedAt: null, error: null } } } });
  assert.deepEqual(b.library(), urls(old));
  await b.ask({ type: 'CHECK_NOW' });
  assert.ok(await b.until(() => b.library().length === 32 && !b.stored.job));
  assert.deepEqual(b.library(), [...urls(list(2, 9000)), ...urls(old)]);
  await b.ask({ type: 'READ_ALL', site: 'instagram' });
  assert.ok(await b.idle());
  assert.deepEqual(b.library(), urls(posts));
  assert.equal(data.saves.get(4).category, 'BOOK');
});

test('a save someone saved again does not take the new ones down with it', async () => {
  const posts = list(12);
  const b = await browser({ posts });
  await b.ask(TURN_ON);
  assert.ok(await b.idle());
  posts.unshift(posts.pop(), ...list(3, 9000));
  await b.ask({ type: 'CHECK_NOW' });
  assert.ok(await b.until(() => b.library().length === 15 && !b.stored.job));
  assert.deepEqual(b.library().slice(0, 3), urls(list(3, 9000)));
});

test('the version with an engine gets the whole list, the oldest first', async () => {
  const posts = list(120);
  const got = [];
  const fetch = async (url, { body } = {}) => {
    const sent = /ingest/.test(url) ? JSON.parse(body).posts : [];
    got.push(...sent.map((post) => post.ig_url));
    return { ok: true, status: 200, json: async () => ({ inserted: sent.length, deduped: 0 }) };
  };
  const b = await browser({ posts, store: false, fetch, answers: (n) => (n === 4 ? null : 200) });
  await b.ask(TURN_ON);
  assert.ok(await b.idle());
  assert.deepEqual(got.map((url) => `${url}/`), urls(posts).reverse());
  assert.equal(b.stored.sites.instagram.status, 'ok');
});

test('the order of a list is given to its own saves and to nobody else', () => {
  const x = { id: 9, place: 150 };
  const saves = [{ id: 1, place: 100 }, { id: 2, place: 200 }, { id: 3, place: 200 }, { id: 4 }];
  for (const { save, place } of inOrderOf(saves)) save.place = place;
  assert.deepEqual([...saves, x].sort(byPlace).map((save) => save.id), [1, 2, 9, 3, 4]);
  assert.equal(new Set(saves.map(placeOf)).size, 4);
  assert.deepEqual(inOrderOf(saves), []);
  assert.deepEqual(inOrderOf([]), []);
  assert.ok(onTop(placeOf(saves[0])) > placeOf(saves[0]));
});

test('waiting for the end always ends, also on a page that never holds still', () => {
  const run = (look) => {
    const wait = patience(0);
    for (let now = 0; now < 600_000; now += 350) if (wait.look({ now, isNew: false, height: 1000, atBottom: true, loading: false, ...look(now) }) === 'end') return now;
    return null;
  };
  assert.ok(run(() => ({})) <= 21_000);
  assert.ok(run(() => ({ loading: true })) >= 30_000);
  // What a page that unloads things does: its height goes up and down.
  assert.ok(run((now) => ({ height: 1000 - (now % 700) })) < 60_000);
  assert.ok(run((now) => ({ atBottom: now % 1050 !== 0 })) < 600_000);
  // A connection that needed 6 seconds once gets four times that.
  const slow = run((now) => ({ height: now < 6000 ? 1000 : 2000 }));
  assert.ok(slow >= 29_000 && slow <= 33_000, String(slow));
});
