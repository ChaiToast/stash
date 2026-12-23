import type { ScrapedPost } from "@stash/types";

export type SyncStatus =
  | "idle"
  | "scraping"
  | "uploading"
  | "classifying"
  | "complete"
  | "error";

export type ExtensionStorage = {
  lastSyncCount: number;
  lastSyncDate: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  scrapeProgress: {
    found: number;
    scrolls: number;
  };
  uploadProgress: {
    sent: number;
    total: number;
  };
  supabaseUrl: string | null;
  supabaseAccessToken: string | null;
  userId: string | null;
  dashboardUrl: string;
  /** When state last changed, so a sync whose tab was closed does not look busy forever. */
  updatedAt: number;
};

export type Message =
  | { type: "START_SYNC"; tabId: number }
  | { type: "SAVE_PAGE"; tabId: number }
  | { type: "START_SCRAPE" }
  | { type: "SYNC_STARTED" }
  | { type: "SCRAPE_PROGRESS"; found: number; scrolls: number }
  | { type: "POSTS_SCRAPED"; posts: ScrapedPost[]; stillLoading: boolean }
  | { type: "GET_SYNC_STATE" }
  | { type: "SAVE_AUTH"; supabaseUrl: string; supabaseAccessToken: string; userId: string }
  | { type: "RESET_SYNC" };

export type MessageResponse =
  | { ok: true; state?: ExtensionStorage }
  | { ok: false; error: string };

export const DEFAULT_STORAGE: ExtensionStorage = {
  lastSyncCount: 0,
  lastSyncDate: null,
  syncStatus: "idle",
  syncError: null,
  scrapeProgress: { found: 0, scrolls: 0 },
  uploadProgress: { sent: 0, total: 0 },
  supabaseUrl: null,
  supabaseAccessToken: null,
  userId: null,
  dashboardUrl: "http://127.0.0.1:3031",
  updatedAt: 0,
};

export const BATCH_SIZE = 15;
export const SCROLL_DELAY_MS = 300;
export const SCROLL_JITTER_MS = 100;
/** At the bottom with nothing new: how long to wait before calling it the end. */
export const END_WAIT_MS = 10_000;
/** The same, while Instagram is visibly still loading. */
export const LOADING_WAIT_MS = 30_000;
/** A sync with no progress for this long has died, usually because its tab was closed. */
export const STALE_SYNC_MS = 60_000;

// The local STASH engine. Named `supabaseUrl` for backwards compatibility with the
// stored schema; it is now just "the engine base URL".
export const DEFAULT_SUPABASE_URL = "http://127.0.0.1:3031";
