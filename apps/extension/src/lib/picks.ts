/** The three saves the library puts forward. */

import { byPlace } from "./place.ts";
import type { Save } from "./shelf";

/** Weeks since 1970, starting on Monday, where the person is. */
export function thisWeek(now = new Date()): number {
  const days = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return Math.floor((days + 3) / 7);
}

/** The same order all week, another one the next. */
function mix(id: number, week: number): number {
  let n = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(week, 0xc2b2ae35);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return (n ^ (n >>> 13)) >>> 0;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Instagram and X both write the moment of posting into a post's own link. */
export function postedAt(url: string): number | null {
  const status = url.match(/^https:\/\/x\.com\/.*\/status\/(\d{16,20})/)?.[1];
  if (status) return Number(BigInt(status) >> 22n) + 1_288_834_974_657;
  const code = url.match(/^https:\/\/www\.instagram\.com\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]{11})(?:\/|$)/)?.[1];
  if (!code) return null;
  let id = 0n;
  for (const letter of code) id = id * 64n + BigInt(ALPHABET.indexOf(letter));
  return Number(id >> 23n) + 1_314_220_021_721;
}

/** An old job post is a closed one. */
const JOB_OPEN = 60 * 86_400_000;
const closed = (save: Save, now: number) => save.category === "JOB" && now - (postedAt(save.url) ?? now) > JOB_OPEN;

/** Nothing to do with these but look at them again. */
const NOT_A_PICK = ["UNCATEGORIZED", "FUNNY", "NEWS", "PHOTO"];

/** One from the older half, which is what people forget, then different kinds. */
export function picksFrom(saves: Save[], week: number, now = Date.now()): Save[] {
  const ready = saves
    .filter((save) => save.status === "new" && !NOT_A_PICK.includes(save.category) && save.caption && !closed(save, now))
    .sort((a, b) => byPlace(b, a));
  const older = new Set(ready.slice(0, Math.floor(ready.length / 2)).map((save) => save.id));
  const mixed = [...ready].sort((a, b) => mix(a.id, week) - mix(b.id, week));
  const picks: Save[] = [];
  const take = (from: Save[]) => {
    const next = from.find((save) => !picks.includes(save) && !picks.some((pick) => pick.category === save.category));
    const chosen = next ?? from.find((save) => !picks.includes(save));
    if (chosen) picks.push(chosen);
  };
  take(mixed.filter((save) => older.has(save.id)));
  while (picks.length < Math.min(3, ready.length)) take(mixed);
  return picks;
}
