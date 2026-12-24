/** What the browser extension last reported about each site it reads. */

import { meta, nowIso } from './db.mjs';

const SITES = ['instagram', 'x'];
const STATUSES = ['off', 'reading', 'ok', 'signed-out', 'unfinished', 'gap', 'empty', 'error'];

export function syncState() {
  try { return JSON.parse(meta('sync')) ?? {}; } catch { return {}; }
}

export function reportSync(sites) {
  const next = syncState();
  for (const id of SITES) {
    const s = sites?.[id];
    if (!s || !STATUSES.includes(s.status)) continue;
    const at = Date.parse(s.checkedAt);
    next[id] = {
      on: s.on === true,
      status: s.status,
      checkedAt: Number.isNaN(at) ? null : new Date(at).toISOString(),
      added: Math.max(0, Math.floor(Number(s.added)) || 0),
      reportedAt: nowIso(),
    };
  }
  meta('sync', JSON.stringify(next));
  return next;
}
