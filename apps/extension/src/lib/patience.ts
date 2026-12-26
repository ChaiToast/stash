/**
 * When a list has ended, seen from the outside: the bottom is in sight and nothing more comes. A slow
 * connection looks the same, so the wait grows with what this connection has needed so far.
 * No imports, so it can be tested on its own.
 */

/**
 * At the bottom with nothing new: how long to wait at least before calling it the end. Waiting too long costs
 * seconds. Not long enough once cost most of a list, and the site then counted as read.
 */
export const END_WAIT_MS = 20_000;
/** The same, while the site is visibly still loading, and the longest wait there is. */
export const LOADING_WAIT_MS = 30_000;
/** How often to move away from the bottom and back, which makes a site ask again for what never came. */
export const NUDGE_MS = 3_000;
/** A page that will not hold still after that is left alone, so the reading always ends. */
const MOST_NUDGES = 8;

export type Look = { now: number; isNew: boolean; height: number; atBottom: boolean; loading: boolean };

export function patience(start: number) {
  let tallest = 0;
  let quietSince = start;
  let slowest = 0;
  let nudgedAt = start;
  let nudges = 0;
  return {
    /** Out of sight, nothing loads, and that time does not count. */
    rest(now: number) {
      quietSince = now;
      nudgedAt = now;
    },
    look({ now, isNew, height, atBottom, loading }: Look): "go" | "nudge" | "end" {
      // Only growing counts: a page that unloads what is out of sight changes its height all the time.
      const grew = height > tallest;
      tallest = Math.max(tallest, height);
      if (isNew || grew || (!atBottom && nudges < MOST_NUDGES)) {
        if (isNew || grew) {
          slowest = Math.max(slowest, now - quietSince);
          nudges = 0;
        }
        quietSince = now;
        nudgedAt = now;
        return "go";
      }
      const wait = loading ? LOADING_WAIT_MS : Math.min(LOADING_WAIT_MS, Math.max(END_WAIT_MS, slowest * 4));
      if (now - quietSince > wait) return "end";
      if (now - nudgedAt < NUDGE_MS || nudges >= MOST_NUDGES) return "go";
      nudges += 1;
      nudgedAt = now;
      return "nudge";
    },
  };
}
