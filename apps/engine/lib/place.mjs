/**
 * Where the saves of a list go in the library, which shows the highest number first.
 *
 * The extension reads a list from the newest save down and sends it part by part, so the order in which saves
 * arrive is not their order. A new save gets a number between its neighbours. Numbers that are already given
 * never change: the sorting, the checklist and open pages all know a save by its number.
 */

import { db, insertPosts } from './db.mjs';
import { normalizeUrl } from './url.mjs';

/** Kept free below a list that starts on top, for everything of it that is still to come. */
const ROOM = 1_000_000;
/** Kept free between two saves of a list, for one that a page skipped. */
const STEP = 16;

/** `posts` newest first. `above` are the addresses of the posts just before them in the list, the nearest first. */
export function insertList(posts, above = []) {
  const find = db.prepare('SELECT id FROM posts WHERE ig_url = ?');
  const under = db.prepare('SELECT MAX(id) AS id FROM posts WHERE id < ?');
  const idOf = (url) => find.get(url)?.id;
  const list = new Map();
  for (const post of posts) {
    const url = normalizeUrl(post?.ig_url);
    if (url && !list.has(url)) list.set(url, post);
  }
  const anchors = above.map((url) => idOf(normalizeUrl(url) ?? '')).filter(Boolean);
  let inserted = 0;
  let run = [];

  /** Below the nearest save above that has room under it. On top when there is none. */
  const start = (next) => {
    for (const anchor of anchors) {
      const step = Math.min(STEP, Math.floor((anchor - (under.get(anchor).id ?? 0)) / (run.length + 1)));
      if (step > 0) return [anchor, step];
    }
    const highest = under.get(Number.MAX_SAFE_INTEGER).id ?? 0;
    // Nothing is missing between these and the save that was on top.
    return [highest + (next && next === highest ? STEP * (run.length + 1) : ROOM), STEP];
  };
  const put = (next) => {
    if (!run.length) return;
    const [from, step] = start(next);
    const places = new Map(run.map((url, i) => [url, from - step * (i + 1)]));
    inserted += insertPosts(run.map((url) => list.get(url)), (url) => places.get(url)).inserted;
    anchors.unshift(...[...places.values()].reverse());
    run = [];
  };

  db.exec('BEGIN');
  try {
    for (const [url, post] of list) {
      const known = idOf(url);
      if (!known) {
        run.push(url);
        continue;
      }
      put(known);
      insertPosts([post]);
      anchors.unshift(known);
    }
    put();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { inserted, seen: list.size };
}
