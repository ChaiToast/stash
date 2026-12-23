import type { ScrapedPost } from "@stash/types";
import {
  END_WAIT_MS,
  LOADING_WAIT_MS,
  SCROLL_DELAY_MS,
  SCROLL_JITTER_MS,
  type Message,
} from "./lib/constants";
import {
  normalizePostUrl,
  setSyncStatus,
  sleep,
} from "./lib/storage";

function isSavedPage(): boolean {
  return /instagram\.com\/[^/]+\/saved/.test(window.location.href);
}

function getCollectionName(): string | null {
  const collectionMatch = window.location.pathname.match(
    /\/saved\/([^/]+)\/?$/,
  );
  if (collectionMatch?.[1]) {
    return decodeURIComponent(collectionMatch[1].replace(/-/g, " "));
  }

  const header = document.querySelector("header h1, main h1, h1");
  const text = header?.textContent?.trim();
  if (text && text.toLowerCase() !== "saved") {
    return text;
  }

  return null;
}

function isLoading(): boolean {
  return Boolean(
    document.querySelector(
      'main [role="progressbar"], main [data-visualcompletion="loading-state"]',
    ),
  );
}

/**
 * Walks down the page one screen at a time, keeping posts as they appear. Reading only
 * at the end would lose anything the page had already unloaded from the top.
 */
async function collectWhileScrolling(
  onProgress: (found: number, scrolls: number) => void,
): Promise<{ posts: ScrapedPost[]; stillLoading: boolean }> {
  const found = new Map<string, ScrapedPost>();
  let scrolls = 0;
  let lastHeight = 0;
  let lastNewAt = Date.now();
  let lastReportAt = 0;

  window.scrollTo({ top: 0, behavior: "instant" });

  for (;;) {
    const before = found.size;
    for (const post of extractPosts()) {
      if (!found.has(post.post_url)) {
        found.set(post.post_url, post);
      }
    }

    const height = document.documentElement.scrollHeight;
    const atBottom = window.scrollY + window.innerHeight >= height - 4;
    if (found.size > before || height !== lastHeight || !atBottom) {
      lastNewAt = Date.now();
    }
    lastHeight = height;

    // Report regularly even when nothing is new: it also keeps the worker awake.
    if (found.size > before || Date.now() - lastReportAt > 2000) {
      onProgress(found.size, scrolls);
      lastReportAt = Date.now();
    }

    const loading = isLoading();
    if (Date.now() - lastNewAt > (loading ? LOADING_WAIT_MS : END_WAIT_MS)) {
      return { posts: [...found.values()], stillLoading: loading };
    }

    window.scrollBy({ top: window.innerHeight * 0.8, behavior: "instant" });
    scrolls += 1;
    await sleep(SCROLL_DELAY_MS + Math.floor(Math.random() * SCROLL_JITTER_MS));
  }
}

function extractAccountName(link: HTMLAnchorElement): string | null {
  const href = link.getAttribute("href");
  if (!href) {
    return null;
  }

  const match = href.match(/^\/([^/]+)\/(p|reel)\//);
  if (match?.[1] && match[1] !== "p" && match[1] !== "reel") {
    return match[1];
  }

  const label = link.getAttribute("aria-label");
  if (label) {
    const accountMatch = label.match(/^([^'"]+)/);
    if (accountMatch?.[1]) {
      return accountMatch[1].trim();
    }
  }

  return null;
}

function extractSavedAt(container: Element | null): string | null {
  if (!container) {
    return null;
  }

  const timeElement = container.querySelector("time");
  const datetime = timeElement?.getAttribute("datetime");
  return datetime ?? null;
}

function extractPosts(): ScrapedPost[] {
  const collectionName = getCollectionName();
  const posts: ScrapedPost[] = [];
  const links = document.querySelectorAll<HTMLAnchorElement>(
    'a[href*="/p/"], a[href*="/reel/"]',
  );

  for (const link of Array.from(links)) {
    const href = link.getAttribute("href");
    if (!href) {
      continue;
    }

    const postUrl = normalizePostUrl(href);
    if (!postUrl) {
      continue;
    }

    const container =
      link.closest("article") ??
      link.closest('[role="presentation"]') ??
      link.parentElement;

    const image =
      link.querySelector("img") ??
      container?.querySelector("img") ??
      null;

    posts.push({
      post_url: postUrl,
      caption: image?.alt?.trim() || null,
      image_alt: image?.alt?.trim() || null,
      thumbnail_url: image?.src || null,
      account_name: extractAccountName(link),
      collection_name: collectionName,
      saved_at: extractSavedAt(container),
    });
  }

  return posts;
}

async function runScrape(): Promise<ScrapedPost[]> {
  if (!isSavedPage()) {
    throw new Error("Open an Instagram Saved page before syncing.");
  }

  await chrome.runtime.sendMessage({ type: "SYNC_STARTED" });

  const { posts, stillLoading } = await collectWhileScrolling((found, scrolls) => {
    void chrome.runtime.sendMessage({
      type: "SCRAPE_PROGRESS",
      found,
      scrolls,
    });
  });

  await chrome.runtime.sendMessage({
    type: "POSTS_SCRAPED",
    posts,
    stillLoading,
  });

  return posts;
}

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  if (message.type !== "START_SCRAPE") {
    return false;
  }

  runScrape()
    .then((posts) => {
      sendResponse({ ok: true, count: posts.length });
    })
    .catch((error: unknown) => {
      const errorMessage =
        error instanceof Error ? error.message : "Scrape failed.";
      void setSyncStatus("error", { syncError: errorMessage });
      sendResponse({ ok: false, error: errorMessage });
    });

  return true;
});

console.info("[STASH] content script ready on saved page");
