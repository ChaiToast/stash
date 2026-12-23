/**
 * The part the old STASH never had: telling you what you actually save, and turning
 * that into three things you can do this week.
 *
 * All of it is SQL and arithmetic. The model classifies; it does not decide the plan,
 * so the plan cannot invent a film you never saved.
 */

import { db, nowIso } from './db.mjs';

const VERB = {
  RECIPE: { kind: 'cook', verb: 'Cook' },
  WORKOUT: { kind: 'move', verb: 'Do' },
  BOOK: { kind: 'read', verb: 'Read' },
  MOVIE: { kind: 'watch', verb: 'Watch' },
  SHOW: { kind: 'watch', verb: 'Start' },
  LIFE_ADVICE: { kind: 'apply', verb: 'Apply' },
  PRODUCT: { kind: 'try', verb: 'Try' },
  TRAVEL: { kind: 'plan', verb: 'Plan' },
  AESTHETIC: { kind: 'make', verb: 'Recreate' },
};

export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function stats() {
  const one = (sql, ...args) => db.prepare(sql).get(...args)?.n || 0;

  const total = one('SELECT COUNT(*) AS n FROM posts');
  const pending = one("SELECT COUNT(*) AS n FROM posts WHERE category = 'PENDING'");
  const unclassified = one("SELECT COUNT(*) AS n FROM posts WHERE category = 'UNCATEGORIZED'");
  const done = one("SELECT COUNT(*) AS n FROM posts WHERE status = 'done'");
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const last7 = one('SELECT COUNT(*) AS n FROM posts WHERE created_at >= ?', weekAgo);

  const categories = db.prepare(`
    SELECT category, COUNT(*) AS count
    FROM posts
    WHERE category NOT IN ('PENDING')
    GROUP BY category
    ORDER BY count DESC, category ASC
  `).all().map((r) => ({
    category: r.category,
    count: r.count,
    share: total ? Math.round((r.count / total) * 100) : 0,
  }));

  const accounts = db.prepare(`
    SELECT source_account AS name, COUNT(*) AS count
    FROM posts
    WHERE source_account IS NOT NULL AND source_account != ''
    GROUP BY source_account
    ORDER BY count DESC
    LIMIT 5
  `).all();

  const collections = db.prepare(`
    SELECT collection_name AS name, COUNT(*) AS count
    FROM posts
    WHERE collection_name IS NOT NULL AND collection_name != ''
    GROUP BY collection_name
    ORDER BY count DESC
    LIMIT 5
  `).all();

  const tags = new Map();
  for (const row of db.prepare("SELECT tags FROM posts WHERE tags != '[]' ORDER BY id DESC LIMIT 500").all()) {
    try {
      for (const t of JSON.parse(row.tags)) tags.set(t, (tags.get(t) || 0) + 1);
    } catch { /* ignore a broken row */ }
  }
  const topTags = [...tags.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const lastRun = db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 1').get() || null;

  return {
    ok: true,
    total,
    pending,
    unclassified,
    done,
    last7,
    categories,
    topCategory: categories[0] || null,
    topAccount: accounts[0] || null,
    topCollection: collections[0] || null,
    accounts,
    collections,
    topTags,
    lastRun,
    db: 'sqlite · apps/engine/data/stash.db',
  };
}

export function listPosts({ category, q, limit = 60, offset = 0, status } = {}) {
  const where = [];
  const args = [];

  if (category && category !== 'ALL') {
    where.push('category = ?');
    args.push(category);
  }
  if (status && status !== 'ALL') {
    where.push('status = ?');
    args.push(status);
  }
  if (q) {
    where.push("(title LIKE ? OR caption LIKE ? OR summary LIKE ? OR source_account LIKE ? OR tags LIKE ?)");
    const like = `%${q}%`;
    args.push(like, like, like, like, like);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT * FROM posts ${clause}
    ORDER BY COALESCE(classified_at, created_at) DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...args, Math.min(200, Number(limit) || 60), Math.max(0, Number(offset) || 0));

  const count = db.prepare(`SELECT COUNT(*) AS n FROM posts ${clause}`).get(...args)?.n || 0;

  return {
    ok: true,
    total: count,
    items: rows.map(hydrate),
  };
}

export function hydrate(row) {
  if (!row) return null;
  return {
    id: row.id,
    url: row.ig_url,
    caption: row.caption,
    thumbnail: row.thumbnail_url,
    account: row.source_account,
    collection: row.collection_name,
    savedAt: row.ig_saved_at,
    category: row.category,
    confidence: row.confidence,
    title: row.title || 'Untitled save',
    summary: row.summary || (row.caption ? String(row.caption).slice(0, 200) : ''),
    tags: (() => { try { return JSON.parse(row.tags); } catch { return []; } })(),
    data: (() => { try { return JSON.parse(row.data); } catch { return {}; } })(),
    status: row.status,
    error: row.error,
    classifiedAt: row.classified_at,
    createdAt: row.created_at,
  };
}

export function actions(week = isoWeek()) {
  return db.prepare(`
    SELECT a.*, p.title AS post_title, p.category AS post_category, p.ig_url AS post_url,
           p.thumbnail_url AS post_thumbnail
    FROM actions a
    LEFT JOIN posts p ON p.id = a.post_id
    WHERE a.week = ?
    ORDER BY a.done ASC, a.id ASC
  `).all(week).map((r) => ({
    id: r.id,
    kind: r.kind,
    text: r.text,
    why: r.why,
    done: Boolean(r.done),
    post: r.post_id ? {
      id: r.post_id,
      title: r.post_title,
      category: r.post_category,
      url: r.post_url,
      thumbnail: r.post_thumbnail,
    } : null,
  }));
}

/**
 * Build (or rebuild) this week's three actions.
 *
 * Deterministic on purpose: one sorting job if the queue is dirty, then the three
 * categories you save most, each with the newest untouched post in it.
 */
export function buildPlan({ force = false } = {}) {
  const week = isoWeek();
  const existing = actions(week);

  if (existing.length && !force) {
    return { ok: true, week, created: 0, actions: existing };
  }

  if (force) db.prepare('DELETE FROM actions WHERE week = ? AND done = 0').run(week);

  const s = stats();
  const created = [];

  if (s.pending > 0) {
    db.prepare('INSERT INTO actions (week, post_id, kind, text, why, created_at) VALUES (?, NULL, ?, ?, ?, ?)')
      .run(week, 'sort', `Sort ${s.pending} unclassified save${s.pending === 1 ? '' : 's'}`,
        'Nothing else is trustworthy until the queue is empty.', nowIso());
    created.push('sort');
  }

  const ranked = s.categories
    .filter((c) => c.category !== 'UNCATEGORIZED' && VERB[c.category]);

  for (const c of ranked) {
    if (created.length >= 3) break;

    const post = db.prepare(`
      SELECT * FROM posts
      WHERE category = ? AND status = 'new'
        AND COALESCE(json_extract(data, '$.actionable'), 1) = 1
        AND id NOT IN (SELECT COALESCE(post_id, -1) FROM actions WHERE week = ?)
      ORDER BY COALESCE(classified_at, created_at) DESC
      LIMIT 1
    `).get(c.category, week);

    if (!post) continue;

    const map = VERB[c.category];
    const title = post.title || 'Untitled save';
    const label = c.category.toLowerCase().replace('_', ' ');
    db.prepare('INSERT INTO actions (week, post_id, kind, text, why, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        week, post.id, map.kind, `${map.verb} “${title}”`,
        `${c.count} ${label} ${c.count === 1 ? 'save' : 'saves'} — among your most-saved categories. This is the newest you have not opened.`,
        nowIso(),
      );
    created.push(map.kind);
  }

  return { ok: true, week, created: created.length, actions: actions(week) };
}

export function toggleAction(id) {
  const row = db.prepare('SELECT * FROM actions WHERE id = ?').get(Number(id));
  if (!row) return { ok: false, error: 'action not found' };

  const next = row.done ? 0 : 1;
  db.prepare('UPDATE actions SET done = ?, done_at = ? WHERE id = ?')
    .run(next, next ? nowIso() : null, row.id);

  // Marking a plan item done also marks the source save done — that is what "done"
  // means for a saved recipe or a saved book.
  if (next && row.post_id) {
    db.prepare("UPDATE posts SET status = 'done' WHERE id = ?").run(row.post_id);
  } else if (!next && row.post_id) {
    db.prepare("UPDATE posts SET status = 'new' WHERE id = ?").run(row.post_id);
  }

  return { ok: true, id: row.id, done: Boolean(next) };
}

export function mostSaved() {
  const s = stats();
  return {
    ok: true,
    total: s.total,
    top: s.topCategory,
    categories: s.categories.slice(0, 5),
    topAccount: s.topAccount,
    topCollection: s.topCollection,
    topTags: s.topTags,
  };
}
