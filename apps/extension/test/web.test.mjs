// The version with nothing to install, as it is built for the website.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const live = path.join(here, '../../docs/app');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-web-'));
execFileSync(process.execPath, ['build.mjs', '--web'], { cwd: here, env: { ...process.env, STASH_OUT: out }, stdio: 'ignore' });
const read = (name) => fs.readFileSync(path.join(out, name), 'utf8');

test('the website has the version that this code builds', () => {
  for (const name of fs.readdirSync(out)) {
    if (fs.statSync(path.join(out, name)).isDirectory()) continue;
    assert.equal(fs.readFileSync(path.join(live, name), 'utf8'), read(name), `${name}: run npm run web:build`);
  }
});

test('no request can leave its pages', () => {
  for (const name of ['index.html', 'read.html']) {
    assert.match(read(name), /default-src 'none'; script-src 'self';[^"]*connect-src 'none'; base-uri 'none'; form-action 'none'/);
    assert.doesNotMatch(read(name), /<script(?![^>]*src=)/, 'no script in the page itself');
  }
});

test('the button is one piece, and talks to nobody but the STASH page', () => {
  const href = read('index.html').match(/id="button"[^>]*href="javascript:([^"]+)"/)[1];
  const code = decodeURIComponent(href);
  assert.doesNotThrow(() => new Function(code));
  const addresses = new Set(code.match(/https:\/\/[\w.]+/g));
  assert.deepEqual([...addresses].sort(), ['https://chaitoast.github.io', 'https://x.com']);
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|document\.cookie|localStorage/);
});

test.after(() => fs.rmSync(out, { recursive: true, force: true }));
