import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromCsv, toCsv } from '../src/lib/copy.ts';
import { picksFrom, postedAt, thisWeek } from '../src/lib/picks.ts';

const KINDS = ['RECIPE', 'JOB', 'TRAVEL', 'BOOK', 'UNCATEGORIZED'];
const save = (id, more = {}) => ({
  id, url: `https://www.instagram.com/p/P${id}/`, caption: `Text ${id}`, account: 'a.b', category: KINDS[id % 4], title: `Title ${id}`,
  status: 'new', by: 'words', created_at: '2026-12-24T01:00:00.000Z', ...more,
});

test('a copy comes back as it was, whatever is in the text', () => {
  const texts = ['Plain', 'He said "yes", twice', 'Line\r\nbreak\n- list\n+1 more', '=HYPERLINK("https://evil.example")', 'a;=1+1;@x', "it's\t-5", '', '🔥 ünï', ',",",', "'=quoted"];
  const saves = texts.map((caption, i) => save(i, { caption, title: caption || 'None', account: i % 2 ? null : 'a.b', status: ['new', 'done', 'archived'][i % 3], by: i % 2 ? 'person' : 'words' }));
  const back = fromCsv(`\uFEFF${toCsv(saves)}`, KINDS);
  // The one thing that changes: an apostrophe that was already in front of a formula.
  assert.deepEqual(back.slice(0, -1), saves.slice(0, -1).map(({ id, ...rest }) => rest));
});

test('no cell can start a formula, also where ; or a new line starts a cell', () => {
  const csv = toCsv([save(1, { caption: '=1+1', title: 'x;=cmd()\n@SUM(1)\t+2, -3', account: '-x' })]);
  assert.doesNotMatch(csv, /(^|[";,\t\r\n])[ \t]*[=+\-@]/m);
});

test('a file from somewhere else is refused, and a changed copy cannot smuggle anything in', () => {
  assert.throws(() => fromCsv('"a","b"\n"1","2"', KINDS), /copy that STASH made/);
  assert.throws(() => fromCsv('', KINDS), /copy that STASH made/);
  const head = toCsv([]);
  assert.deepEqual(fromCsv(`${head}\r\n"T","JOB","new","javascript:alert(1)","x","","",""`, KINDS), []);
  const [odd] = fromCsv(`${head}\r\n"T","<b>","gone","https://example.com/a","${'x'.repeat(9000)}","","never","ai"`, KINDS);
  assert.equal(odd.category, 'UNCATEGORIZED');
  assert.equal(odd.status, 'new');
  assert.equal(odd.by, 'words');
  assert.equal(odd.caption.length, 5000);
});

test('three picks: the same all week, others the next, one of them old, never one already used', () => {
  const saves = Array.from({ length: 60 }, (_, i) => save(i + 1, i % 5 === 0 ? { status: 'done' } : i % 7 === 0 ? { category: 'UNCATEGORIZED' } : {}));
  const ids = (week) => picksFrom(saves, week).map((one) => one.id);
  assert.deepEqual(ids(2900), ids(2900));
  const seen = new Set();
  for (let week = 2900; week < 2920; week += 1) {
    const picks = picksFrom(saves, week);
    assert.equal(picks.length, 3);
    assert.equal(new Set(picks.map((one) => one.category)).size, 3);
    assert.ok(picks.some((one) => one.id <= 32), 'one from the older half');
    assert.ok(picks.every((one) => one.status === 'new' && one.category !== 'UNCATEGORIZED'));
    picks.forEach((one) => seen.add(one.id));
  }
  assert.ok(seen.size > 25, `20 weeks bring up different saves (${seen.size})`);
  assert.equal(picksFrom(saves.slice(1, 2), 1).length, 1);
  assert.deepEqual(picksFrom([], 1), []);
});

test('jokes, news and photos of moments are not put forward', () => {
  const saves = ['FUNNY', 'NEWS', 'PHOTO', 'RECIPE'].map((category, i) => save(i + 1, { category }));
  assert.deepEqual(picksFrom(saves, 1).map((one) => one.category), ['RECIPE']);
});

test('a week starts on Monday', () => {
  assert.equal(thisWeek(new Date(2026, 11, 21, 0, 5)), thisWeek(new Date(2026, 11, 27, 23, 55)));
  assert.equal(thisWeek(new Date(2026, 11, 28, 0, 5)), thisWeek(new Date(2026, 11, 27, 23, 55)) + 1);
});

test('the link says when a post was made, and an old job is never put forward', () => {
  const posted = (url) => new Date(postedAt(url)).toISOString().slice(0, 10);
  assert.equal(posted('https://x.com/jack/status/1300000000000000000'), '2020-08-30');
  assert.equal(postedAt('https://example.com/p/ABCDEFGHIJK/'), null);
  assert.equal(postedAt('https://www.instagram.com/p/short/'), null);
  const job = save(1, { category: 'JOB', url: 'https://www.instagram.com/reel/CZt9wW8JABC/' });
  assert.equal(posted(job.url).slice(0, 7), '2022-02');
  assert.deepEqual(picksFrom([job], 1), []);
  assert.equal(picksFrom([job], 1, postedAt(job.url) + 86_400_000).length, 1);
  assert.equal(picksFrom([{ ...job, category: 'RECIPE' }], 1).length, 1);
});
