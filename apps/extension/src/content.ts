import type { ScrapedPost } from "@stash/types";

import {
  FIRST_PAGE_WAIT_MS,
  PERSON_WAIT_MS,
  SCROLL_DELAY_MS,
  SCROLL_JITTER_MS,
  SETTLE_MS,
  type Kept,
  type Message,
  type Picture,
  type ReadRequest,
} from "./lib/constants";
import { patience } from "./lib/patience";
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

/** The parts of a new post that are about it and not in it. */
const AROUND = ["author", "time", "reply", "social", "counts"].map((part) => `[id$="-${part}"]`).join() + ", [data-post-avatar], button";

/** The post's own words, or what its card says: an article and a bare link have no words of their own. */
function xWords(post: Element, name: string | null): string | null {
  const own = text(name ? document.getElementById(`${name}-text`) : post.querySelector('[data-testid="tweetText"]'));
  if (own || !name) return own;
  const lines = [...post.querySelectorAll("div")]
    .filter((one) => !one.querySelector("div") && !one.closest(AROUND))
    .map((one) => text(one) ?? "")
    // Not the length of a video.
    .filter((line) => /\p{L}/u.test(line));
  const isAddress = (line: string) => /^[\w.-]+\.[a-z]{2,}$/i.test(line);
  return [...new Set([...lines.filter((line) => !isAddress(line)), ...lines.filter(isAddress)])].join("\n") || null;
}

/** What X itself writes for a picture nobody described. */
const NO_ALT = /^(Image|Video thumbnail|Article cover image)$/;

/** X changed its pages in December 2026. Both kinds are read, since not everyone may have the new ones. */
function xPosts(): ScrapedPost[] {
  // Likes are one press away from the bookmarks, on a page that looks the same.
  if (pageKind("x", location.pathname) !== "list") return [];
  const posts: ScrapedPost[] = [];
  for (const post of document.querySelectorAll<HTMLElement>('article[data-testid="tweet"], main [role="article"][data-href]')) {
    // The parts of a new post are named after it: "_r_1_-author _r_1_-time". A quoted post has no such names.
    const name = post.getAttribute("aria-labelledby")?.match(/(\S+)-time(?:\s|$)/)?.[1] ?? null;
    // On an old page, the post's own link holds its date. A quoted post has a date but comes later and has no link.
    const address = post.dataset.href ?? post.querySelector("time")?.closest("a")?.getAttribute("href");
    const match = address?.match(/^(?:https:\/\/x\.com)?\/([^/]+)\/status\/(\d+)/);
    if (!match) continue;
    const image = [...post.querySelectorAll<HTMLImageElement>(post.dataset.href ? "img" : '[data-testid="tweetPhoto"] img')]
      // Not a face, and not an emoji in the text.
      .find((one) => !one.src.includes("/profile_images/") && !one.closest(`${AROUND}, [id$="-text"], div[lang]`));
    const words = xWords(post, post.dataset.href ? name : null);
    const alt = image?.alt && !NO_ALT.test(image.alt) ? image.alt.trim() : null;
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

const isLoading = (site: SiteId) =>
  // Someone who opened another page of X in this tab has not reached the end of the list.
  (site === "x" && pageKind(site, location.pathname) !== "list") ||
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
    if (link) return accountName("x", link.getAttribute("href")?.slice(1));
    // The picture on the account button, when the menu links to that account too.
    const linked = new Set([...document.querySelectorAll("nav a[href]")].map((one) => one.getAttribute("href")!.toLowerCase()));
    const shown = new Set(
      [...document.querySelectorAll<HTMLImageElement>('button img[alt^="@"]')]
        .filter((one) => !one.closest("main, article"))
        .map((one) => accountName("x", one.alt.slice(1)))
        .filter((one) => one && linked.has(`/${one}`)),
    );
    return shown.size === 1 ? [...shown][0]! : null;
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

/** A part goes to the library at least this often, and never bigger than this. */
const KEEP_MS = 3_000;
const KEEP_POSTS = 100;
/** How many of the posts above a part are named, so that it finds its place even if one of them has moved. */
const ABOVE = 20;

function collector(site: SiteId, who: string) {
  const found = new Map<string, ScrapedPost>();
  /** Not in the library yet, or only without its text. */
  const waiting = new Map<string, ScrapedPost>();
  const kept = new Set<string>();
  /** Text that came late belongs to posts that already have their place, so it goes last. */
  const inTurn = () => {
    const posts = [...waiting.values()];
    return [...posts.filter((post) => !kept.has(post.post_url)), ...posts.filter((post) => kept.has(post.post_url))];
  };
  const above = () => [...kept].slice(-ABOVE).reverse();
  let keptAt = Date.now();
  const pictures = copier();
  const pictured = new Set<string>();
  return {
    found,
    pictures,
    look() {
      const before = found.size;
      for (const post of READERS[site]()) {
        // A tile can appear before its picture and text do.
        const known = found.get(post.post_url);
        if (!known || (!known.caption && post.caption)) {
          found.set(post.post_url, post);
          waiting.set(post.post_url, post);
        }
        if (post.thumbnail_url && !pictured.has(post.post_url)) {
          pictured.add(post.post_url);
          pictures.add(post);
        }
      }
      return found.size > before;
    },
    /**
     * Gives the library what was found so far. A long list takes minutes, and whatever ends the reading
     * early, a closed tab or a full battery, must not cost the saves that were already seen.
     */
    async keep(now = false): Promise<Kept | undefined> {
      if (!waiting.size || (!now && waiting.size < KEEP_POSTS / 2 && Date.now() - keptAt < KEEP_MS)) return;
      // Another account ends the reading when it asks who is there. A menu that is being redrawn only has to wait.
      if (signedInAs(site) !== who) return;
      const posts = inTurn().slice(0, KEEP_POSTS);
      keptAt = Date.now();
      const answer = await tell<Kept>({ type: "PAGE_FOUND", posts, above: above(), who });
      if (answer !== "yes") return answer;
      for (const post of posts) {
        if (waiting.get(post.post_url) === post) waiting.delete(post.post_url);
        kept.add(post.post_url);
      }
      return answer;
    },
    /** What the last message of a read has to say. */
    end: (stillLoading: boolean): Found => ({
      posts: inTurn(),
      above: above(),
      order: [...found.keys()],
      stillLoading,
    }),
  };
}

type Found = { posts: ScrapedPost[]; above: string[]; order: string[]; stillLoading: boolean };

/** The first page only. Sites do not load more in a tab that is out of sight. */
async function readFirstPage(site: SiteId, who: string): Promise<Found> {
  const { look, pictures, end } = collector(site, who);
  const started = Date.now();
  let lastNewAt = started;
  while (Date.now() - lastNewAt < SETTLE_MS && Date.now() - started < FIRST_PAGE_WAIT_MS) {
    if (look()) lastNewAt = Date.now();
    await sleep(500);
  }
  await pictures.done();
  return end(false);
}

/**
 * Walks down the page one screen at a time, keeping posts as they appear. Reading only
 * at the end would lose anything the page had already unloaded from the top.
 */
async function readWholeList(site: SiteId, who: string): Promise<Found> {
  const { found, look, pictures, keep, end } = collector(site, who);
  const wait = patience(Date.now());
  let lastReportAt = 0;

  window.scrollTo({ top: 0, behavior: "instant" });

  for (;;) {
    // Without its engine there is nowhere to put the saves. Reading on would only lose more of them.
    if ((await keep(document.hidden)) === "down") {
      await sleep(KEEP_MS + 100);
      wait.rest(Date.now());
      continue;
    }

    // Out of sight, the site stops loading, which would look like the end of the list.
    if (document.hidden) {
      await tell({ type: "PAGE_PROGRESS", found: found.size, paused: true });
      await sleep(1000);
      wait.rest(Date.now());
      continue;
    }

    const isNew = look();
    const height = document.documentElement.scrollHeight;
    const atBottom = window.scrollY + window.innerHeight >= height - 4;
    // Without a connection, a list looks finished too.
    const loading = isLoading(site) || !navigator.onLine;
    const next = wait.look({ now: Date.now(), isNew, height, atBottom, loading });

    // Report regularly even when nothing is new: it also keeps the worker awake.
    if (Date.now() - lastReportAt > 1000) {
      await tell({ type: "PAGE_PROGRESS", found: found.size, paused: false });
      lastReportAt = Date.now();
    }

    if (next === "end") {
      await pictures.done();
      while ((await keep(true)) === "down") await sleep(KEEP_MS);
      return end(loading);
    }
    if (next === "nudge") {
      window.scrollBy({ top: -1.5 * window.innerHeight, behavior: "instant" });
      await sleep(SCROLL_DELAY_MS);
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      await sleep(SCROLL_DELAY_MS);
      continue;
    }

    window.scrollBy({ top: window.innerHeight * 0.8, behavior: "instant" });
    await sleep(SCROLL_DELAY_MS + Math.floor(Math.random() * SCROLL_JITTER_MS));
  }
}

async function read(request: ReadRequest): Promise<void> {
  const { site, mode } = request;
  const who = await reachList(request);
  if (!who) return;
  const found = await (mode === "new" ? readFirstPage(site, who) : readWholeList(site, who));
  // Switching accounts normally loads a new page, which ends this script. Checked again all the same.
  const now = signedInAs(site);
  if (now !== who) await tell({ type: "PAGE_OTHER", who: now });
  else await tell({ type: "PAGE_READ", ...found, who });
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
