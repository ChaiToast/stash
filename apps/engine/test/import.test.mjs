import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPosts } from '../lib/import.mjs';

test('saved_posts.json keeps the account and the save date', () => {
  const [post] = extractPosts({ export: { saved_saved_media: [{
    title: 'chef_aldo',
    string_map_data: { 'Saved on': { href: 'https://www.instagram.com/reel/ABC/', timestamp: 1760000000 } },
  }] } });
  assert.equal(post.source_account, 'chef_aldo');
  assert.equal(post.ig_saved_at, '2025-10-09T08:53:20.000Z');
});

test('accounts and dates do not leak between neighbours', () => {
  const posts = extractPosts([
    { title: 'one', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/p/A/', timestamp: 1760000000 } } },
    { string_map_data: { 'Saved on': { href: 'https://www.instagram.com/p/B/' } } },
  ]);
  assert.deepEqual(posts.map((p) => [p.source_account, p.ig_saved_at]), [['one', '2025-10-09T08:53:20.000Z'], ['', null]]);
});

test('saved_collections.json reads the account beside the link', () => {
  const [post] = extractPosts({ title: 'Collection', string_map_data: {
    Name: { href: 'https://www.instagram.com/p/C/', value: 'readmore' }, 'Added Time': { timestamp: 1760000000 },
  } });
  assert.equal(post.source_account, 'readmore');
  assert.equal(post.ig_saved_at, '2025-10-09T08:53:20.000Z');
});

test('an export only yields Instagram posts, other URLs and repeats are ignored', () => {
  const posts = extractPosts({ urls: ['https://www.instagram.com/p/X/', 'https://www.instagram.com/p/X/', 'https://example.com/p/Y/', 'https://www.instagram.com/someone/'] });
  assert.equal(posts.length, 1);
});

test('pasted links can come from any site', () => {
  const posts = extractPosts(['https://github.com/a/b', 'https://example.com/job', 'not a link'], 'Imported', { anySite: true });
  assert.deepEqual(posts.map((p) => p.ig_url), ['https://github.com/a/b', 'https://example.com/job']);
});
