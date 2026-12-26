/**
 * STASH engine — storage.
 *
 * node:sqlite ships with Node 24, so there is no native module to compile and no
 * Supabase/Docker stack to keep alive. One file on disk, one process.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { normalizeUrl } from './url.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.STASH_DATA || path.join(__dirname, '..', 'data');
export const DB_FILE = path.join(DATA_DIR, 'stash.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS posts (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ig_url         TEXT NOT NULL UNIQUE,
    caption        TEXT,
    image_alt      TEXT,
    thumbnail_url  TEXT,
    source_account TEXT,
    collection_name TEXT,
    ig_saved_at    TEXT,
    category       TEXT NOT NULL DEFAULT 'PENDING',
    confidence     REAL NOT NULL DEFAULT 0,
    title          TEXT,
    summary        TEXT,
    tags           TEXT NOT NULL DEFAULT '[]',
    data           TEXT NOT NULL DEFAULT '{}',
    status         TEXT NOT NULL DEFAULT 'new',
    error          TEXT,
    classified_at  TEXT,
    created_at     TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category);
  CREATE INDEX IF NOT EXISTS idx_posts_status   ON posts(status);
  CREATE INDEX IF NOT EXISTS idx_posts_source   ON posts(source_account);
  CREATE INDEX IF NOT EXISTS idx_posts_created  ON posts(created_at);

  CREATE TABLE IF NOT EXISTS actions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    week       TEXT NOT NULL,
    post_id    INTEGER REFERENCES posts(id) ON DELETE SET NULL,
    kind       TEXT NOT NULL,
    text       TEXT NOT NULL,
    why        TEXT,
    done       INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    done_at    TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_actions_week ON actions(week);

  CREATE TABLE IF NOT EXISTS runs (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    at     TEXT NOT NULL,
    kind   TEXT NOT NULL,
    detail TEXT,
    ok     INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
  );
`);

export function nowIso() {
  return new Date().toISOString();
}

export function logRun(kind, detail, ok = 1) {
  try {
    db.prepare('INSERT INTO runs (at, kind, detail, ok) VALUES (?, ?, ?, ?)')
      .run(nowIso(), kind, String(detail || '').slice(0, 500), ok ? 1 : 0);
  } catch { /* logging must never break ingest */ }
}

export function meta(key, value) {
  if (value === undefined) {
    return db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? null;
  }
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
  return value;
}

/** Instagram's grid describes a picture by itself: "Video by Ana on May 2, 2026. May be an image of bread." */
const AUTO_ALT = /^(?:(?:photo|video)(?: shared)? by .{1,200}? on \w+ \d{1,2}, \d{4}\b|may be an? |no photo description available)/i;

const LEARNED = `posts.category = 'UNCATEGORIZED' AND COALESCE(posts.caption, '') = ''
        AND (excluded.caption IS NOT '' OR (excluded.image_alt IS NOT '' AND COALESCE(posts.image_alt, '') = ''))`;

/** `idOf` gives a new save its number. Without one, it goes on top of the library. */
export function insertPosts(posts, idOf = () => null) {
  const stmt = db.prepare(`
    INSERT INTO posts
      (id, ig_url, caption, image_alt, thumbnail_url, source_account, collection_name, ig_saved_at, created_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ig_url) DO UPDATE SET
      -- Saved as a bare link and unsorted, now with text: worth another look.
      category       = CASE WHEN ${LEARNED} THEN 'PENDING' ELSE posts.category END,
      data           = CASE WHEN ${LEARNED} THEN excluded.data ELSE posts.data END,
      image_alt      = CASE WHEN excluded.image_alt IS NOT '' THEN excluded.image_alt ELSE posts.image_alt END,
      -- What is here may include the person's own note, and a sync comes round every half hour.
      caption        = CASE WHEN COALESCE(posts.caption, '') = '' THEN excluded.caption ELSE posts.caption END,
      thumbnail_url  = CASE WHEN excluded.thumbnail_url IS NOT '' THEN excluded.thumbnail_url ELSE posts.thumbnail_url END,
      collection_name = CASE WHEN excluded.collection_name NOT IN ('', 'Imported') THEN excluded.collection_name ELSE posts.collection_name END,
      source_account = CASE WHEN excluded.source_account IS NOT '' THEN excluded.source_account ELSE posts.source_account END,
      ig_saved_at    = COALESCE(excluded.ig_saved_at, posts.ig_saved_at)
  `);

  let inserted = 0;
  let seen = 0;

  for (const post of posts || []) {
    const url = normalizeUrl(post.ig_url);
    if (!url) continue;
    seen += 1;
    const alt = String(post.image_alt || '').slice(0, 800);
    // The extension sends the picture's text as the caption too. When Instagram wrote it, the real
    // caption is on the public page, and it must not replace one that is already here.
    const auto = Boolean(alt) && post.caption === post.image_alt && AUTO_ALT.test(alt);
    const exists = db.prepare('SELECT id FROM posts WHERE ig_url = ?').get(url);
    stmt.run(
      idOf(url) ?? null,
      url,
      auto ? '' : String(post.caption || '').slice(0, 4000),
      alt,
      String(post.thumbnail_url || '').slice(0, 1200),
      String(post.source_account || '').slice(0, 200),
      String(post.collection_name || '').slice(0, 200),
      post.ig_saved_at || null,
      nowIso(),
      post.describe || auto ? '{"describe":true}' : '{}',
    );
    if (!exists) inserted += 1;
  }

  return { inserted, seen };
}

/**
 * One page can have been saved under several addresses before normalizeUrl learned about them.
 * This moves old rows to today's address, or the next sync would add them a second time. The oldest
 * row stays, and checklist items are pointed at it so none is orphaned.
 */
export function dedupeByAddress() {
  const rows = db.prepare('SELECT id, ig_url FROM posts ORDER BY id ASC').all();
  const keeper = new Map();
  const moveActions = db.prepare('UPDATE actions SET post_id = ? WHERE post_id = ?');
  const del = db.prepare('DELETE FROM posts WHERE id = ?');
  const rename = db.prepare('UPDATE posts SET ig_url = ? WHERE id = ?');
  let removed = 0;

  for (const row of rows) {
    const url = normalizeUrl(row.ig_url) ?? row.ig_url;
    if (!keeper.has(url)) {
      keeper.set(url, row);
      continue;
    }
    moveActions.run(keeper.get(url).id, row.id);
    del.run(row.id);
    removed += 1;
  }
  for (const [url, row] of keeper) if (url !== row.ig_url) rename.run(url, row.id);

  return removed;
}

export const dedupedAtStartup = dedupeByAddress();

/** Newest first, so a save made today does not wait behind years of old ones. */
export function pendingPosts(limit = 8) {
  return db.prepare(`
    SELECT * FROM posts
    WHERE category = 'PENDING'
    ORDER BY id DESC
    LIMIT ?
  `).all(limit);
}

const BY_WORDS = "json_extract(data, '$.by') = 'words'";

/** Sorted by their words because there was no AI. Once there is, it goes over them. */
export function wordSorted(limit) {
  return db.prepare(`SELECT * FROM posts WHERE category != 'PENDING' AND ${BY_WORDS} ORDER BY id DESC LIMIT ?`).all(limit);
}

export function countWordSorted() {
  return db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE category != 'PENDING' AND ${BY_WORDS}`).get().n;
}

/** The same posts again, with whatever was added to them since. */
export function rereadPosts(posts) {
  const read = db.prepare('SELECT * FROM posts WHERE id = ?');
  return posts.map((p) => read.get(p.id)).filter(Boolean);
}

/** Adds the page's own title and description to a save that arrived as a bare link. */
export function describePost(id, text) {
  db.prepare("UPDATE posts SET caption = trim(COALESCE(caption, '') || char(10) || ?, char(10)), data = '{}' WHERE id = ?").run(text.slice(0, 3000), id);
}

/** With `again`, only saves that are still as the words left them: a person may have moved one meanwhile. */
export function applyClassification(results, { again = false } = {}) {
  const stmt = db.prepare(`
    UPDATE posts SET
      category = ?, confidence = ?, title = ?, summary = ?, tags = ?, data = ?,
      error = NULL, classified_at = ?
    WHERE id = ?${again ? ` AND ${BY_WORDS}` : ''}
  `);

  const gate = db.prepare(again
    // No answer the second time: what the words said stays, and it is not asked again.
    ? `UPDATE posts SET data = json_remove(data, '$.by'), error = ?, classified_at = ? WHERE id = ? AND ${BY_WORDS}`
    : `UPDATE posts SET category = 'UNCATEGORIZED', error = ?, classified_at = ? WHERE id = ?`);

  for (const row of results) {
    if (!row?.id) continue;
    if (row.failed) {
      gate.run(String(row.error || 'classification failed').slice(0, 300), nowIso(), row.id);
      continue;
    }
    stmt.run(
      row.category,
      row.confidence,
      row.title,
      row.summary,
      JSON.stringify(row.tags || []),
      JSON.stringify(row.data || {}),
      nowIso(),
      row.id,
    );
  }
}
