/**
 * Storage for the online test. Its own file, never the library in apps/engine.
 *
 * Many people share this database, so every function that reads or changes saves takes
 * the person first, and every statement is limited to that person.
 */

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DAY = 86_400_000;
const LINK_DAYS = 7;
const SESSION_DAYS = 90;
const SEEN_DAYS = 3; // Instagram retries a failed delivery for 36 hours

const hash = (s) => createHash('sha256').update(s).digest('hex');

export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'online.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY, sender TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      key TEXT NOT NULL, mid TEXT NOT NULL, kind TEXT NOT NULL, url TEXT, caption TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'PENDING', title TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
      next_step TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', tries INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, sorted_at INTEGER,
      UNIQUE (person_id, key)
    );
    CREATE INDEX IF NOT EXISTS posts_waiting ON posts (category, id);
    CREATE INDEX IF NOT EXISTS posts_mid ON posts (person_id, mid);
    CREATE TABLE IF NOT EXISTS keys (
      hash TEXT PRIMARY KEY, person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      use TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS replies (
      id INTEGER PRIMARY KEY, sender TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seen (mid TEXT PRIMARY KEY, at INTEGER NOT NULL);
  `);
  const sql = (text) => db.prepare(text);
  const now = () => Date.now();

  const store = {
    close: () => db.close(),

    /** All of a delivery is kept, or none of it: a half-kept one would be skipped on the retry. */
    together(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = work();
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    /** True the first time a message is seen. */
    firstTime(mid) {
      sql('DELETE FROM seen WHERE at < ?').run(now() - SEEN_DAYS * DAY);
      return sql('INSERT OR IGNORE INTO seen (mid, at) VALUES (?, ?)').run(mid, now()).changes === 1;
    },

    person: (sender) => sql('SELECT * FROM people WHERE sender = ?').get(sender),
    addPerson(sender) {
      sql('INSERT OR IGNORE INTO people (sender, created_at) VALUES (?, ?)').run(sender, now());
      return store.person(sender);
    },
    /** Everything about them, including what STASH said to them. */
    forget(person) {
      store.together(() => {
        sql('DELETE FROM replies WHERE sender = (SELECT sender FROM people WHERE id = ?)').run(person);
        sql('DELETE FROM people WHERE id = ?').run(person);
      });
    },

    makeKey(person, use) {
      const key = randomBytes(24).toString('base64url');
      sql('DELETE FROM keys WHERE expires_at < ?').run(now());
      sql('INSERT INTO keys (hash, person_id, use, expires_at) VALUES (?, ?, ?, ?)')
        .run(hash(key), person, use, now() + (use === 'link' ? LINK_DAYS : SESSION_DAYS) * DAY);
      return key;
    },
    whoHas: (key, use) => (key
      ? sql('SELECT person_id FROM keys WHERE hash = ? AND use = ? AND expires_at > ?').get(hash(key), use, now())?.person_id ?? null
      : null),
    dropKey: (key) => sql('DELETE FROM keys WHERE hash = ?').run(hash(key)),

    addPost(person, p) {
      const { changes } = sql(`INSERT OR IGNORE INTO posts (person_id, key, mid, kind, url, caption, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(person, p.key, p.mid, p.kind, p.url, p.caption, now());
      return { added: changes === 1, post: sql('SELECT * FROM posts WHERE person_id = ? AND key = ?').get(person, p.key) };
    },
    unsend: (person, mid) => sql('DELETE FROM posts WHERE person_id = ? AND mid = ?').run(person, mid).changes,
    counts: (person) => sql('SELECT category, COUNT(*) AS count FROM posts WHERE person_id = ? AND status != ? GROUP BY category ORDER BY count DESC, category').all(person, 'archived').map((r) => ({ ...r })),
    list(person, { category = 'ALL', q = '', status = 'ACTIVE', limit = 40, offset = 0 } = {}) {
      const where = ['person_id = ?'];
      const args = [person];
      if (category !== 'ALL') { where.push('category = ?'); args.push(category); }
      if (status === 'ACTIVE') where.push("status != 'archived'"); else { where.push('status = ?'); args.push(status); }
      for (const word of q.split(/\s+/).filter(Boolean).slice(0, 8)) {
        where.push("(title || ' ' || summary || ' ' || next_step || ' ' || caption) LIKE ? ESCAPE '\\'");
        args.push(`%${word.replace(/[\\%_]/g, '\\$&')}%`);
      }
      const from = `FROM posts WHERE ${where.join(' AND ')}`;
      return {
        total: sql(`SELECT COUNT(*) AS n ${from}`).get(...args).n,
        items: sql(`SELECT id, kind, url, caption, category, title, summary, next_step, status, created_at ${from} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset),
      };
    },
    /** Three to start with: jobs first because they close, then one of each kind, newest first. */
    picks(person) {
      const ready = sql(`SELECT id, kind, url, caption, category, title, summary, next_step, status, created_at FROM posts
        WHERE person_id = ? AND status = 'new' AND next_step != '' AND category NOT IN ('PENDING', 'UNCATEGORIZED', 'FUNNY', 'NEWS', 'PHOTO')
        ORDER BY category = 'JOB' DESC, id DESC LIMIT 200`).all(person);
      const kinds = new Set();
      const varied = ready.filter((p) => !kinds.has(p.category) && kinds.add(p.category));
      return [...varied, ...ready.filter((p) => !varied.includes(p))].slice(0, 3);
    },
    change(person, id, { status, category }) {
      return sql('UPDATE posts SET status = COALESCE(?, status), category = COALESCE(?, category) WHERE id = ? AND person_id = ?')
        .run(status ?? null, category ?? null, id, person).changes === 1;
    },

    /** The next save to sort. People take turns, so one person sending hundreds does not hold up the rest. */
    nextWaiting(busy = []) {
      const skip = busy.length ? `AND p.id NOT IN (${busy.map(() => '?').join(',')})` : '';
      return sql(`SELECT p.*, w.sender,
          (SELECT MAX(sorted_at) FROM posts d WHERE d.person_id = p.person_id) AS last_turn
        FROM posts p JOIN people w ON w.id = p.person_id
        WHERE p.category = 'PENDING' ${skip} ORDER BY last_turn IS NOT NULL, last_turn, p.id LIMIT 1`).get(...busy);
    },
    /** False when the save was unsent, moved or deleted while it was being sorted. */
    sorted: (id, r) => sql(`UPDATE posts SET category = ?, title = ?, summary = ?, next_step = ?, caption = ?, sorted_at = ? WHERE id = ? AND category = 'PENDING'`)
      .run(r.category, r.title, r.summary, r.next_step, r.caption, now(), id).changes === 1,
    failed: (id) => sql('UPDATE posts SET tries = tries + 1 WHERE id = ? RETURNING tries').get(id)?.tries ?? 0,

    reply: (sender, text) => sql('INSERT INTO replies (sender, text, created_at) VALUES (?, ?, ?)').run(sender, text, now()),
    replies: (sender) => sql('SELECT id, text, created_at FROM replies WHERE sender = ? ORDER BY id').all(sender),
  };
  return store;
}
