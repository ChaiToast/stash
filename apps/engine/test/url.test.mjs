import test from 'node:test';
import assert from 'node:assert/strict';
import { githubRepo, instagramCode, normalizeUrl } from '../lib/url.mjs';

test('Instagram posts share one address', () => {
  for (const u of ['https://www.instagram.com/reel/AB/', 'https://instagram.com/me/p/AB?igsh=1']) {
    assert.equal(normalizeUrl(u), 'https://www.instagram.com/p/AB/');
  }
});

test('other sites keep their own address, without tracking', () => {
  assert.equal(normalizeUrl('https://youtube.com/watch?v=1&si=x&utm_source=y#t'), 'https://youtube.com/watch?v=1');
  assert.equal(normalizeUrl('https://example.com/p/AB/'), 'https://example.com/p/AB/');
  assert.equal(instagramCode('https://example.com/p/AB/'), null);
});

test('only web links are accepted', () => {
  for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'chrome://extensions', '', null]) assert.equal(normalizeUrl(u), null);
});

test('GitHub repositories are recognised, other GitHub pages are not', () => {
  assert.equal(githubRepo('https://github.com/a/b/tree/main'), 'a/b');
  assert.equal(githubRepo('https://github.com/topics/ai'), null);
  assert.equal(githubRepo('https://github.com/a'), null);
});
