/**
 * Everything a phone needs: pairing, the list of paired phones, and the iPhone inbox.
 *
 * A phone never gets the open loopback API. It uses a second port that is closed until
 * it is switched on, and there every request needs a token that only pairing hands out.
 */

import { createHash, randomBytes, randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { db, insertPosts, logRun, meta, nowIso } from './db.mjs';
import { extractPosts } from './import.mjs';
import { qrSvg } from './qr.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL, last_seen TEXT NOT NULL
)`);

export const PHONE_PORT = Number(process.env.STASH_PHONE_PORT || 3032);
const COOKIE = 'stash_phone';
const YEAR = 365 * 24 * 3600;
const hash = (token) => createHash('sha256').update(token).digest('hex');

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

/** The Bonjour name survives a new IP address, so it comes first. */
export function addresses() {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && !a.internal && a.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))
    .map((a) => a.address);
  let name = '';
  if (process.platform === 'darwin') {
    try { name = `${execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { timeout: 2000 }).toString().trim()}.local`; } catch { /* no name */ }
  }
  return [...(name && ips.length ? [name] : []), ...ips].map((h) => `http://${h}:${PHONE_PORT}`);
}

// ---------------------------------------------------------------------------
// Pairing: one code at a time, ten minutes, one use, ten wrong guesses
// ---------------------------------------------------------------------------

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LIFE = 10 * 60 * 1000;
let current = null;

export function newCode() {
  const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  current = { code, until: Date.now() + CODE_LIFE, misses: 0 };
  const links = addresses().map((base) => ({ base, qr: `data:image/svg+xml;base64,${Buffer.from(qrSvg(`${base}/#pair=${code}`)).toString('base64')}` }));
  return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: new Date(current.until).toISOString(), links };
}

export function cancelCode() { current = null; }

export function pair(input, name) {
  if (!current || Date.now() > current.until) {
    current = null;
    return { ok: false, error: 'That code has expired. Make a new one on your computer.' };
  }
  if (String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '') !== current.code) {
    current.misses += 1;
    if (current.misses >= 10) current = null;
    return { ok: false, error: 'That code does not match. Check it on your computer and try again.' };
  }
  current = null;
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO devices (name, token_hash, created_at, last_seen) VALUES (?, ?, ?, ?)')
    .run(String(name || 'Phone').slice(0, 40), hash(token), nowIso(), nowIso());
  logRun('phone', 'phone connected');
  return { ok: true, token };
}

export function cookieFor(token, secure) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export function deviceFrom(req) {
  const token = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`))?.[1];
  if (!token) return null;
  const device = db.prepare('SELECT * FROM devices WHERE token_hash = ?').get(hash(token));
  if (!device) return null;
  if (Date.now() - new Date(device.last_seen) > 60_000) db.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(nowIso(), device.id);
  return device;
}

export const devices = () => db.prepare('SELECT id, name, created_at, last_seen FROM devices ORDER BY last_seen DESC').all();
export const removeDevice = (id) => Number(db.prepare('DELETE FROM devices WHERE id = ?').run(id).changes) > 0;

// ---------------------------------------------------------------------------
// Saving from a phone
// ---------------------------------------------------------------------------

/** Shared text, a title and a note, in whatever mix the phone's share menu gives. */
export function saveShared({ text = '', title = '', note = '' }) {
  const urls = String(text).match(/https?:\/\/[^\s"'<>\\]+/gi)?.slice(0, 50) || [];
  const words = [note, title, String(text).replace(/https?:\/\/\S+/gi, ' ')].map((s) => String(s).replace(/\s+/g, ' ').trim());
  const caption = [...new Set(words.filter(Boolean))].join('\n').slice(0, 3000);
  const posts = extractPosts(urls, 'Phone', { anySite: true })
    .map((p) => ({ ...p, caption: urls.length === 1 ? caption : '', describe: true }));
  return insertPosts(posts);
}

// ---------------------------------------------------------------------------
// The iPhone inbox: a text file the share shortcut appends links to, synced by iCloud
// ---------------------------------------------------------------------------

export const INBOX = process.env.STASH_INBOX
  || path.join(os.homedir(), 'Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents/stash-inbox.txt');

let inbox = { state: 'off', lastSave: meta('inbox_last') };
export const inboxOn = () => meta('inbox') === 'on';
export const inboxState = () => ({ on: inboxOn(), ...inbox });

/** Reads the file and never writes it, so the phone and the Mac cannot overwrite each other. */
export async function readInbox() {
  if (!inboxOn()) { inbox.state = 'off'; return 0; }
  let raw;
  try {
    const { size } = await fs.stat(INBOX);
    if (size > 8 * 1024 * 1024) throw new Error('inbox file is too large');
    raw = await fs.readFile(INBOX, 'utf8');
  } catch (err) {
    inbox.state = err.code === 'ENOENT' ? 'waiting' : ['EPERM', 'EACCES'].includes(err.code) ? 'blocked' : 'error';
    return 0;
  }
  inbox.state = 'ready';
  const seen = Number(meta('inbox_seen')) || 0;
  const links = raw.match(/https?:\/\/[^\s"'<>\\]+/gi) || [];
  // A shorter list means the file was cleared on the phone, so start over; duplicates are ignored anyway.
  const fresh = links.slice(links.length < seen ? 0 : seen);
  if (!fresh.length) { if (links.length !== seen) meta('inbox_seen', links.length); return 0; }

  const posts = extractPosts(fresh, 'Phone', { anySite: true }).map((p) => ({ ...p, describe: true }));
  const { inserted } = insertPosts(posts);
  meta('inbox_seen', links.length);
  inbox.lastSave = meta('inbox_last', nowIso());
  logRun('inbox', `${fresh.length} from iPhone, ${inserted} new`);
  return inserted;
}
