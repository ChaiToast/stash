import type { ScrapedPost } from "@stash/types";

import type { SiteId } from "./sites";

/**
 * off         never turned on
 * reading     the first full read, or a check, is running
 * signed-out  the site asked for a login
 * unfinished  the full read was interrupted, so old saves may be missing
 * gap         more was saved between two checks than one page shows
 * empty       signed in, and nothing was found
 * other       a different account is signed in, so nothing was read
 */
export type SiteStatus =
  | "off"
  | "reading"
  | "ok"
  | "signed-out"
  | "unfinished"
  | "gap"
  | "empty"
  | "other"
  | "error";

export type SiteState = {
  on: boolean;
  status: SiteStatus;
  /** The whole list has been read at least once. */
  complete: boolean;
  checkedAt: string | null;
  /** New saves added by the last read. */
  added: number;
  error: string | null;
  /** The account this library belongs to. Nobody else's saves are ever read into it. */
  who: string | null;
};

/** all: the whole list, in front. new: the first page, in a background tab. */
export type ReadMode = "all" | "new";

export type Job = {
  site: SiteId;
  mode: ReadMode;
  tabId: number;
  found: number;
  /** New saves this read has put in the library so far. */
  added: number;
  /** Reading stops while the tab is out of sight, because the site stops loading. */
  paused: boolean;
  waiting: "login" | "saved-page" | "engine" | null;
  /** Each address is opened once per read, so a site that sends us back cannot cause a loop. */
  tried: string[];
  /** Last sign of life, so a job whose tab died does not block the next one. */
  at: number;
};

export type ExtensionStorage = {
  sites: Record<SiteId, SiteState>;
  job: Job | null;
  /** Sites still to be read. Only one tab is used at a time. */
  due: SiteId[];
  /** The last check could not reach the engine. */
  engineDown: boolean;
  /** Store version: the week whose three picks have been seen. */
  seenWeek: number | null;
  /** Store version: a card has been made, so the other colours are there, and the one in use. */
  cardColour?: string;
  /** The sorting rules this library was last gone over with. */
  sortedWith?: number;
  supabaseUrl?: string | null;
  supabaseAccessToken?: string | null;
  userId?: string | null;
  dashboardUrl: string;
};

/** Sent to the page being read. */
export type ReadRequest = { type: "READ"; site: SiteId; mode: ReadMode; who: string | null; tried: string[] };

/** A small copy of a post's picture, as a data address. */
export type Picture = { url: string; data: string };

/**
 * down  the engine is not running, so the reading waits for it
 * no    not now, or not by this engine: older ones only take a whole list, at the end
 */
export type Kept = "yes" | "no" | "down";

export type Message =
  | { type: "TURN_ON"; site: SiteId }
  | { type: "TURN_OFF"; site: SiteId }
  | { type: "READ_ALL"; site: SiteId }
  | { type: "CHECK_NOW" }
  | { type: "STOP" }
  | { type: "SAVE_PAGE"; tabId: number }
  | { type: "PAGE_WAITING"; for: "login" | "saved-page" }
  | { type: "PAGE_GOES"; path: string }
  | { type: "PAGE_OTHER"; who: string | null }
  | { type: "PAGE_PROGRESS"; found: number; paused: boolean }
  | { type: "PAGE_WANTS"; urls: string[] }
  | { type: "PAGE_PICTURES"; pictures: Picture[] }
  /** A part of the list, newest first, that goes below the posts `above`, the nearest first. Answers with a `Kept`. */
  | { type: "PAGE_FOUND"; posts: ScrapedPost[]; above: string[]; who: string }
  /** The end. `posts` is what is not kept yet, and `order` every post that was seen, newest first. */
  | { type: "PAGE_READ"; posts: ScrapedPost[]; above: string[]; order: string[]; stillLoading: boolean; who: string }
  | { type: "ERASE" }
  | { type: "SEEN" }
  | { type: "GET_STATE" }
  | { type: "SAVE_AUTH"; supabaseUrl: string; supabaseAccessToken: string; userId: string };

const NEW_SITE: SiteState = {
  on: false,
  status: "off",
  complete: false,
  checkedAt: null,
  added: 0,
  error: null,
  who: null,
};

export const DEFAULT_STORAGE: ExtensionStorage = {
  sites: { instagram: NEW_SITE, x: NEW_SITE },
  job: null,
  due: [],
  engineDown: false,
  seenWeek: null,
  dashboardUrl: STORE ? "" : "http://127.0.0.1:3031",
};

export const CHECK_MINUTES = 30;
/** A signed-out site is asked again this rarely. Turning it on in the popup asks at once. */
export const SIGNED_OUT_WAIT_MS = 12 * 60 * 60 * 1000;
/** A read with no sign of life for this long has died. */
export const STALE_JOB_MS = 90_000;
/** How long the login or Saved page may take a person. */
export const PERSON_WAIT_MS = 10 * 60 * 1000;

export const BATCH_SIZE = 50;
export const SCROLL_DELAY_MS = 300;
export const SCROLL_JITTER_MS = 100;
/** A background check: how long the first page may take, and how long it must hold still. */
export const FIRST_PAGE_WAIT_MS = 25_000;
export const SETTLE_MS = 2_500;

// The local STASH engine. Named `supabaseUrl` for backwards compatibility with the
// stored schema; it is now just "the engine base URL".
export const DEFAULT_SUPABASE_URL = STORE ? "" : "http://127.0.0.1:3031";
