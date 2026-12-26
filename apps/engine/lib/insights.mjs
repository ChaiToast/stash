/**
 * The part the old STASH never had: telling you what you actually save, and turning
 * that into three things you can do this week.
 *
 * All of it is SQL and arithmetic. The model classifies; it does not decide the plan,
 * so the plan cannot invent a film you never saved.
 */

import { db, nowIso } from './db.mjs';
import { siteOf } from './url.mjs';

const VERB = {
  RECIPE: { kind: 'cook', verb: 'Cook' },
  WORKOUT: { kind: 'move', verb: 'Do' },
  BOOK: { kind: 'read', verb: 'Read' },
  MOVIE: { kind: 'watch', verb: 'Watch' },
  SHOW: { kind: 'watch', verb: 'Start' },
  LIFE_ADVICE: { kind: 'apply', verb: 'Apply' },
  HOOK: { kind: 'make', verb: 'Use' },
  TOOL: { kind: 'try', verb: 'Try' },
  REPO: { kind: 'try', verb: 'Try' },
  JOB: { kind: 'apply', verb: 'Apply for' },
  PRODUCT: { kind: 'try', verb: 'Try' },
  TRAVEL: { kind: 'plan', verb: 'Plan' },
  AESTHETIC: { kind: 'make', verb: 'Recreate' },
  MUSIC: { kind: 'listen', verb: 'Listen to' },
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
  if (status === 'ACTIVE') {
    where.push("status != 'archived'");
  } else if (status && status !== 'ALL') {
    where.push('status = ?');
    args.push(status);
  }
  if (q) {
    // Every word has to appear somewhere, in any order.
    for (const word of String(q).trim().split(/\s+/).slice(0, 8)) {
      where.push('(title LIKE ? OR caption LIKE ? OR summary LIKE ? OR source_account LIKE ? OR tags LIKE ? OR ig_url LIKE ?)');
      args.push(...Array(6).fill(`%${word}%`));
    }
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT * FROM posts ${clause}
    ORDER BY id DESC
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
    site: siteOf(row.ig_url),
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
           p.thumbnail_url AS post_thumbnail, p.data AS post_data
    FROM actions a
    LEFT JOIN posts p ON p.id = a.post_id
    WHERE a.week = ?
    ORDER BY a.id ASC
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
      site: siteOf(r.post_url),
      data: (() => { try { return JSON.parse(r.post_data); } catch { return {}; } })(),
    } : null,
  }));
}

/**
 * Build (or rebuild) this week's three actions.
 *
 * Deterministic on purpose: a recent job ad because
 * those expire, one save you have probably forgotten, then the categories you save most.
 */
export function buildPlan({ force = false } = {}) {
  const week = isoWeek();

  if (force) db.prepare('DELETE FROM actions WHERE week = ? AND done = 0').run(week);
  // Older versions added a "sort your queue" chore. Sorting runs by itself.
  db.prepare("DELETE FROM actions WHERE week = ? AND kind = 'sort' AND done = 0").run(week);

  const kept = actions(week);
  if (kept.length >= 3) return { ok: true, week, created: 0, actions: kept };

  const s = stats();
  const created = [];

  const DAY = 86400000;
  const picked = [];
  const pick = (extra, args, order, why) => {
    if (kept.length + picked.length >= 3) return;
    const skip = picked.map((p) => p.post.id);
    const post = db.prepare(`
      SELECT * FROM posts
      WHERE status = 'new' AND category NOT IN ('PENDING', 'UNCATEGORIZED', 'FUNNY', 'NEWS', 'PHOTO')
        AND COALESCE(json_extract(data, '$.actionable'), 1) = 1
        AND id NOT IN (SELECT COALESCE(post_id, -1) FROM actions WHERE week = ?)
        AND id NOT IN (${skip.map(() => '?').join(',') || '-1'})
        AND ${extra}
      ORDER BY ${order} LIMIT 1
    `).get(week, ...skip, ...args);
    if (post && VERB[post.category]) picked.push({ post, why: why(post) });
  };
  const saved = 'COALESCE(ig_saved_at, created_at)';
  const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

  pick(`category = 'JOB' AND ${saved} >= ?`, [ago(21)], `${saved} DESC`,
    () => 'Saved recently, and job posts close.');
  pick(`${saved} < ?`, [ago(14)], `${saved} ASC`, (post) => {
    const days = Math.floor((Date.now() - new Date(post.ig_saved_at || post.created_at)) / DAY);
    return `You saved this ${days} days ago and haven't come back to it.`;
  });
  for (const c of s.categories.filter((x) => VERB[x.category])) {
    if (picked.some((p) => p.post.category === c.category)) continue;
    pick('category = ?', [c.category], 'COALESCE(classified_at, created_at) DESC',
      () => `One of ${c.count} you saved like this.`);
  }

  for (const { post, why } of picked) {
    const { kind, verb } = VERB[post.category];
    const next = hydrate(post).data.next_step;
    db.prepare('INSERT INTO actions (week, post_id, kind, text, why, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(week, post.id, kind, `${verb} “${post.title || 'Untitled save'}”`,
        [next && `Start here: ${next.replace(/[.\s]+$/, '')}.`, why].filter(Boolean).join(' '), nowIso());
    created.push(kind);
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
