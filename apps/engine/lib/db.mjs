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

import { instagramCode, normalizeUrl } from './url.mjs';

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

export function insertPosts(posts) {
  const stmt = db.prepare(`
    INSERT INTO posts
      (ig_url, caption, image_alt, thumbnail_url, source_account, collection_name, ig_saved_at, created_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ig_url) DO UPDATE SET
      -- Saved as a bare link and unsorted, now with text: worth another look.
      category       = CASE WHEN posts.category = 'UNCATEGORIZED' AND COALESCE(posts.caption, '') = '' AND excluded.caption IS NOT '' THEN 'PENDING' ELSE posts.category END,
      caption        = CASE WHEN excluded.caption IS NOT '' THEN excluded.caption ELSE posts.caption END,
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
    const exists = db.prepare('SELECT id FROM posts WHERE ig_url = ?').get(url);
    stmt.run(
      url,
      String(post.caption || '').slice(0, 4000),
      String(post.image_alt || '').slice(0, 800),
      String(post.thumbnail_url || '').slice(0, 1200),
      String(post.source_account || '').slice(0, 200),
      String(post.collection_name || '').slice(0, 200),
      post.ig_saved_at || null,
      nowIso(),
      post.describe ? '{"describe":true}' : '{}',
    );
    if (!exists) inserted += 1;
  }

  return { inserted, seen };
}

/**
 * One save can arrive as /p/<code>/ and /reel/<code>/ — normalising fixed new
 * writes, this cleans up anything written before that. Actions point at the
 * surviving row so a checklist item is never orphaned.
 */
export function dedupeByShortcode() {
  const rows = db.prepare('SELECT id, ig_url FROM posts ORDER BY id ASC').all();
  const keeper = new Map();
  const moveActions = db.prepare('UPDATE actions SET post_id = ? WHERE post_id = ?');
  const del = db.prepare('DELETE FROM posts WHERE id = ?');
  let removed = 0;

  for (const row of rows) {
    const key = instagramCode(row.ig_url) ?? row.ig_url;
    if (!keeper.has(key)) {
      keeper.set(key, row.id);
      continue;
    }
    moveActions.run(keeper.get(key), row.id);
    del.run(row.id);
    removed += 1;
  }

  return removed;
}

export const dedupedAtStartup = dedupeByShortcode();

export function pendingPosts(limit = 8) {
  return db.prepare(`
    SELECT * FROM posts
    WHERE category = 'PENDING'
    ORDER BY id ASC
    LIMIT ?
  `).all(limit);
}

/** Adds the page's own title and description to a save that arrived as a bare link. */
export function describePost(id, text) {
  db.prepare("UPDATE posts SET caption = trim(COALESCE(caption, '') || char(10) || ?, char(10)), data = '{}' WHERE id = ?").run(text.slice(0, 3000), id);
}

export function applyClassification(results) {
  const stmt = db.prepare(`
    UPDATE posts SET
      category = ?, confidence = ?, title = ?, summary = ?, tags = ?, data = ?,
      status = CASE WHEN status = 'archived' THEN status ELSE 'new' END,
      error = NULL, classified_at = ?
    WHERE id = ?
  `);

  const gate = db.prepare(`UPDATE posts SET category = 'UNCATEGORIZED', error = ?, classified_at = ? WHERE id = ?`);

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
