import type { ScrapedPost } from "@stash/types";

import {
  END_WAIT_MS,
  FIRST_PAGE_WAIT_MS,
  LOADING_WAIT_MS,
  PERSON_WAIT_MS,
  SCROLL_DELAY_MS,
  SCROLL_JITTER_MS,
  SETTLE_MS,
  type Message,
  type Picture,
  type ReadRequest,
} from "./lib/constants";
import { accountName, allPostsPath, collectionFromPath, pageKind, type SiteId } from "./lib/sites";
import { sleep } from "./lib/storage";

/** Reads what the page shows. It never presses anything, and never calls the site's own API. */

/** Thrown when the worker says there is nothing to read any more: stopped, turned off or deleted. */
class Stopped extends Error {}

async function tell<T = unknown>(message: Message): Promise<T | undefined> {
  // Without an id, the extension was updated or removed while this page stayed open.
  if (!chrome.runtime?.id) throw new Stopped();
  const answer = (await chrome.runtime.sendMessage(message).catch(() => null)) as { stop?: boolean; value?: T } | null;
  if (answer?.stop) throw new Stopped();
  return answer?.value;
}

/** No post is longer than this, so a page that says otherwise cannot fill the library. */
const MAX_TEXT = 5_000;
const cut = (words: string | null | undefined) => words?.slice(0, MAX_TEXT).trim() || null;

// ---------------------------------------------------------------------------
// Posts on the page
// ---------------------------------------------------------------------------

const text = (el: Element | null | undefined) =>
  (el instanceof HTMLElement ? el.innerText : el?.textContent)?.replace(/\s+/g, " ").trim() || null;

function instagramPosts(): ScrapedPost[] {
  const collection = collectionFromPath(location.pathname);
  const posts: ScrapedPost[] = [];
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href*="/p/"], a[href*="/reel/"]')) {
    const url = new URL(link.href);
    const match = url.pathname.match(/^\/(?:([^/]+)\/)?(?:p|reel)\/[^/]+/);
    if (!match || url.hostname !== location.hostname) continue;
    const image = link.querySelector("img");
    posts.push({
      post_url: `${url.origin}${match[0]}`,
      caption: cut(image?.alt),
      image_alt: cut(image?.alt),
      thumbnail_url: image?.src || null,
      account_name: match[1] ?? null,
      collection_name: collection,
      saved_at: null,
    });
  }
  return posts;
}

function xPosts(): ScrapedPost[] {
  const posts: ScrapedPost[] = [];
  for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
    // The post's own link holds its date. A quoted post has a date but comes later and has no link.
    const link = article.querySelector("time")?.closest("a");
    const match = link && new URL(link.href).pathname.match(/^\/([^/]+)\/status\/(\d+)/);
    if (!match) continue;
    const image = article.querySelector<HTMLImageElement>('[data-testid="tweetPhoto"] img');
    const words = text(article.querySelector('[data-testid="tweetText"]'));
    const alt = image?.alt && image.alt !== "Image" ? image.alt.trim() : null;
    posts.push({
      post_url: `https://x.com/i/status/${match[2]}`,
      caption: words ? `${cut(words)}\nBy ${match[1]}` : null,
      image_alt: cut(alt),
      thumbnail_url: image?.src || null,
      account_name: match[1] ?? null,
      collection_name: null,
      saved_at: null,
    });
  }
  return posts;
}

const READERS: Record<SiteId, () => ScrapedPost[]> = { instagram: instagramPosts, x: xPosts };

const isLoading = () =>
  Boolean(
    document.querySelector(
      'main [role="progressbar"], main [data-visualcompletion="loading-state"]',
    ),
  );

// ---------------------------------------------------------------------------
// Getting to the list
// ---------------------------------------------------------------------------

/** Whose account this is, from the site's own menu. Null when the page does not say, or says two things. */
function signedInAs(site: SiteId): string | null {
  if (site === "x") {
    const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
    return accountName("x", link?.getAttribute("href")?.slice(1));
  }
  const names = new Set<string>();
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    // The one picture link in the side menu.
    const name = link.getAttribute("href")?.match(/^\/([\w.]+)\/$/)?.[1];
    if (name && !link.closest("main, article") && link.querySelector("img")?.alt.includes(name)) {
      names.add(name);
    }
  }
  return names.size === 1 ? accountName("instagram", [...names][0]) : null;
}

const signedOut = (site: SiteId) =>
  pageKind(site, location.pathname) === "login" ||
  Boolean(document.querySelector('input[type="password"]'));

function nextPath(site: SiteId, who: string | null): string | null {
  if (site === "x") {
    // With folders, the bookmarks page lists the folders first.
    const all = document.querySelector('a[href="/i/bookmarks/all"]');
    return all ? "/i/bookmarks/all" : pageKind("x", location.pathname) === "list" ? null : "/i/bookmarks";
  }
  if (location.pathname.startsWith("/accounts/onetap")) return "/";
  return who ? `/${who}/saved/all-posts/` : null;
}

/** The account, once its list is on screen. Null when it is not coming, or another page is being opened. */
async function reachList({ site, mode, who: owner, tried }: ReadRequest): Promise<string | null> {
  const started = Date.now();
  const limit = mode === "all" ? PERSON_WAIT_MS : FIRST_PAGE_WAIT_MS;
  let told = "";
  const waitingFor = async (what: "login" | "saved-page") => {
    if (told !== what) await tell({ type: "PAGE_WAITING", for: what });
    told = what;
  };

  while (Date.now() - started < limit) {
    if (signedOut(site)) {
      await waitingFor("login");
      if (mode !== "all") return null;
      tried = [];
    } else {
      const who = signedInAs(site);
      // Someone else on the same computer, or another account of the same person.
      if (who && owner && who !== owner) {
        await tell({ type: "PAGE_OTHER", who });
        return null;
      }
      const kind = pageKind(site, location.pathname);
      const path = allPostsPath(location.pathname);
      const mine = site === "x" ? kind === "list" : Boolean(who) && path === `/${who}/saved/all-posts/`;
      const exact = site === "x" || path === location.pathname;
      const found = READERS[site]().length > 0;
      const settled = Date.now() - started > FIRST_PAGE_WAIT_MS / 2;
      if (who && mine && exact && found) return who;

      const next = nextPath(site, who);
      if (next && next !== location.pathname && !tried.includes(next)) {
        await tell({ type: "PAGE_GOES", path: next });
        location.assign(next);
        return null;
      }
      // The right page with nothing on it is an answer too.
      if (who && mine && (found || settled)) return who;
      if (kind === "list" && !who && settled) {
        await tell({ type: "PAGE_OTHER", who: null });
        return null;
      }
      if (kind !== "list" && mode === "all" && Date.now() - started > 8_000) await waitingFor("saved-page");
    }
    await sleep(500);
  }
  await waitingFor("saved-page");
  return null;
}

// ---------------------------------------------------------------------------
// Pictures: a small copy of what is already on the page
// ---------------------------------------------------------------------------

const PICTURE_SIZE = 320;

/** Asks the site's picture server for the same picture in a form that may be copied. Null if it says no. */
function smallCopy(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(null), 8_000);
    image.crossOrigin = "anonymous";
    image.onerror = () => resolve(null);
    image.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = PICTURE_SIZE;
        const { naturalWidth: w, naturalHeight: h } = image;
        const side = Math.min(w, h);
        canvas.getContext("2d")!.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
        resolve(canvas.toDataURL("image/webp", 0.7));
      } catch {
        resolve(null);
      }
    };
    image.src = src;
  });
}

/** Copies pictures alongside the reading, a few at a time, and only those the library does not have. */
function copier() {
  const queue: { url: string; src: string }[] = [];
  let working: Promise<void> | null = null;
  async function work(): Promise<void> {
    while (queue.length) {
      const batch = queue.splice(0, 12);
      const wanted = new Set(await tell<string[]>({ type: "PAGE_WANTS", urls: batch.map((one) => one.url) }));
      const pictures: Picture[] = [];
      await Promise.all(
        batch
          .filter((one) => wanted.has(one.url))
          .map(async ({ url, src }) => {
            const data = await smallCopy(src);
            if (data) pictures.push({ url, data });
          }),
      );
      if (pictures.length) await tell({ type: "PAGE_PICTURES", pictures });
    }
  }
  return {
    add(post: ScrapedPost) {
      if (!STORE || !post.thumbnail_url?.startsWith("https:")) return;
      queue.push({ url: post.post_url, src: post.thumbnail_url });
      // Being stopped is noticed by the reading itself.
      working ??= work().catch(() => {}).finally(() => {
        working = null;
      });
    },
    /** The text matters more: a slow picture server does not hold it up for long. */
    done: () => Promise.race([working ?? Promise.resolve(), sleep(15_000)]),
  };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

type Found = { posts: ScrapedPost[]; stillLoading: boolean };

function collector(site: SiteId) {
  const found = new Map<string, ScrapedPost>();
  const pictures = copier();
  const pictured = new Set<string>();
  return {
    found,
    pictures,
    look() {
      const before = found.size;
      for (const post of READERS[site]()) {
        // A tile can appear before its picture and text do.
        if (!found.get(post.post_url)?.caption) found.set(post.post_url, post);
        if (post.thumbnail_url && !pictured.has(post.post_url)) {
          pictured.add(post.post_url);
          pictures.add(post);
        }
      }
      return found.size > before;
    },
  };
}

/** The first page only. Sites do not load more in a tab that is out of sight. */
async function readFirstPage(site: SiteId): Promise<Found> {
  const { found, look, pictures } = collector(site);
  const started = Date.now();
  let lastNewAt = started;
  while (Date.now() - lastNewAt < SETTLE_MS && Date.now() - started < FIRST_PAGE_WAIT_MS) {
    if (look()) lastNewAt = Date.now();
    await sleep(500);
  }
  await pictures.done();
  return { posts: [...found.values()], stillLoading: false };
}

/**
 * Walks down the page one screen at a time, keeping posts as they appear. Reading only
 * at the end would lose anything the page had already unloaded from the top.
 */
async function readWholeList(site: SiteId): Promise<Found> {
  const { found, look, pictures } = collector(site);
  let lastHeight = 0;
  let lastNewAt = Date.now();
  let lastReportAt = 0;

  window.scrollTo({ top: 0, behavior: "instant" });

  for (;;) {
    // Out of sight, the site stops loading, which would look like the end of the list.
    if (document.hidden) {
      await tell({ type: "PAGE_PROGRESS", found: found.size, paused: true });
      await sleep(1000);
      lastNewAt = Date.now();
      continue;
    }

    const isNew = look();
    const height = document.documentElement.scrollHeight;
    const atBottom = window.scrollY + window.innerHeight >= height - 4;
    if (isNew || height !== lastHeight || !atBottom) lastNewAt = Date.now();
    lastHeight = height;

    // Report regularly even when nothing is new: it also keeps the worker awake.
    if (Date.now() - lastReportAt > 1000) {
      await tell({ type: "PAGE_PROGRESS", found: found.size, paused: false });
      lastReportAt = Date.now();
    }

    const loading = isLoading();
    if (Date.now() - lastNewAt > (loading ? LOADING_WAIT_MS : END_WAIT_MS)) {
      await pictures.done();
      return { posts: [...found.values()], stillLoading: loading };
    }

    window.scrollBy({ top: window.innerHeight * 0.8, behavior: "instant" });
    await sleep(SCROLL_DELAY_MS + Math.floor(Math.random() * SCROLL_JITTER_MS));
  }
}

async function read(request: ReadRequest): Promise<void> {
  const { site, mode } = request;
  const who = await reachList(request);
  if (!who) return;
  const { posts, stillLoading } = await (mode === "new" ? readFirstPage(site) : readWholeList(site));
  // Switching accounts normally loads a new page, which ends this script. Checked again all the same.
  const now = signedInAs(site);
  if (now !== who) await tell({ type: "PAGE_OTHER", who: now });
  else await tell({ type: "PAGE_READ", posts, stillLoading, who });
}

// The worker adds this script again after every page load, and sometimes twice for one page.
const page = window as unknown as { stashReading?: boolean; stashReady?: boolean };
if (!page.stashReady) {
  page.stashReady = true;
  chrome.runtime.onMessage.addListener((message: ReadRequest, _sender, sendResponse) => {
    if (message.type !== "READ") return false;
    if (!page.stashReading) {
      page.stashReading = true;
      void read(message)
        .catch((error: unknown) => {
          if (!(error instanceof Stopped)) throw error;
        })
        .finally(() => {
          page.stashReading = false;
        });
    }
    sendResponse({ ok: true });
    return false;
  });
}
