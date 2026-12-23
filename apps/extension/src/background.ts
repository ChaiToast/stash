import type { ScrapedPost } from "@stash/types";
import {
  BATCH_SIZE,
  DEFAULT_SUPABASE_URL,
  type Message,
} from "./lib/constants";
import { getStorage, patchStorage, setSyncStatus } from "./lib/storage";

function mapPostForApi(post: ScrapedPost) {
  return {
    ig_url: post.post_url,
    caption: post.caption,
    image_alt: post.image_alt,
    thumbnail_url: post.thumbnail_url,
    source_account: post.account_name,
    collection_name: post.collection_name,
    ig_saved_at: post.saved_at,
  };
}

/**
 * Local mode posts straight to the STASH engine (`/api/ingest`), which stores the
 * saves immediately and classifies them in the background. The old Supabase path is
 * kept for anyone pointing at a hosted deployment.
 */
function engineFrom(storage: Awaited<ReturnType<typeof getStorage>>) {
  const baseUrl = (storage.supabaseUrl ?? DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const token =
    storage.supabaseAccessToken && storage.supabaseAccessToken !== "local"
      ? storage.supabaseAccessToken
      : null;
  return { baseUrl, token };
}

/** Runs inside the page, so it cannot use anything defined outside itself. */
function readPage() {
  const clean = (text: string | null | undefined) =>
    (text ?? "").replace(/\s+/g, " ").trim();
  const meta = (name: string) =>
    clean(
      document.querySelector<HTMLMetaElement>(
        `meta[property="${name}"], meta[name="${name}"]`,
      )?.content,
    );
  const body = document.querySelector<HTMLElement>("article, main, [role=main]") ?? document.body;
  const parts = [
    clean(document.title),
    clean(window.getSelection()?.toString()).slice(0, 1500),
    meta("description") || meta("og:description"),
    clean(body?.innerText).slice(0, 1500),
  ];
  return {
    url: window.location.href,
    text: [...new Set(parts.filter(Boolean))].join("\n"),
    image: meta("og:image"),
  };
}

/** Saves the open tab. Only ever runs when the user presses the button. */
async function savePage(tabId: number): Promise<{ ok: boolean; already?: boolean; error?: string }> {
  let page: ReturnType<typeof readPage> | undefined;
  try {
    const [injected] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
    page = injected?.result ?? undefined;
  } catch {
    page = undefined;
  }
  if (!page) return { ok: false, error: "Chrome doesn't let extensions read this page." };

  const { baseUrl, token } = engineFrom(await getStorage());
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        posts: [{ ig_url: page.url, caption: page.text, thumbnail_url: page.image }],
      }),
    });
  } catch {
    return { ok: false, error: "Could not reach the STASH engine. Check that it is running." };
  }
  if (!response.ok) return { ok: false, error: `The STASH engine answered ${response.status}.` };
  const result = (await response.json()) as { inserted: number; deduped: number };
  if (!result.inserted && !result.deduped) return { ok: false, error: "This page can't be saved." };
  return { ok: true, already: result.inserted === 0 };
}

async function uploadPosts(posts: ScrapedPost[], stillLoading: boolean): Promise<void> {
  const storage = await getStorage();
  const { baseUrl, token } = engineFrom(storage);
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(baseUrl);
  const userId = storage.userId || "local";

  if (!local && !token) {
    throw new Error(
      "Connect your STASH account in the popup before uploading.",
    );
  }

  await setSyncStatus("uploading", {
    syncError: null,
    uploadProgress: { sent: 0, total: posts.length },
  });

  for (let index = 0; index < posts.length; index += BATCH_SIZE) {
    const batch = posts.slice(index, index + BATCH_SIZE);

    const endpoint = local
      ? `${baseUrl}/api/ingest`
      : `${baseUrl}/functions/v1/classify-posts`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(
        local
          ? { posts: batch.map(mapPostForApi) }
          : { user_id: userId, posts: batch.map(mapPostForApi) },
      ),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(body || `Upload failed with status ${response.status}`);
    }

    await patchStorage({
      uploadProgress: {
        sent: Math.min(index + batch.length, posts.length),
        total: posts.length,
      },
    });
  }

  await setSyncStatus("classifying");

  await patchStorage({
    syncStatus: "complete",
    lastSyncCount: posts.length,
    lastSyncDate: new Date().toISOString(),
    syncError: stillLoading
      ? "Instagram was still loading when the sync stopped, so some saves may be missing. Run it again to pick them up."
      : null,
    uploadProgress: { sent: posts.length, total: posts.length },
  });
}

async function handlePostsScraped(posts: ScrapedPost[], stillLoading: boolean): Promise<void> {
  if (posts.length === 0) {
    await setSyncStatus("error", {
      syncError: "No saved posts found on this page.",
    });
    return;
  }

  try {
    await uploadPosts(posts, stillLoading);
  } catch (error: unknown) {
    const errorMessage =
      error instanceof TypeError
        ? "Could not reach the STASH engine. Check that it is running, then sync again."
        : error instanceof Error
          ? error.message
          : "Upload failed.";
    await setSyncStatus("error", { syncError: errorMessage });
  }
}

/**
 * Chrome only adds the content script when a page loads. Instagram opens Saved without
 * a page load, so the script may be missing: add it, then ask again.
 */
async function startSync(tabId: number): Promise<{ ok: boolean; error?: string }> {
  const start = () =>
    chrome.tabs.sendMessage(tabId, { type: "START_SCRAPE" } satisfies Message);

  try {
    return await start();
  } catch (error: unknown) {
    const text = error instanceof Error ? error.message : "";
    if (!text.includes("Receiving end does not exist")) {
      throw error;
    }
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    return start();
  }
}

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  switch (message.type) {
    case "START_SYNC":
      startSync(message.tabId).then(sendResponse, (error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Could not start the sync.",
        });
      });
      return true;

    case "SAVE_PAGE":
      void savePage(message.tabId).then(sendResponse);
      return true;

    case "SYNC_STARTED":
      void setSyncStatus("scraping", {
        syncError: null,
        scrapeProgress: { found: 0, scrolls: 0 },
        uploadProgress: { sent: 0, total: 0 },
      });
      sendResponse({ ok: true });
      return false;

    case "SCRAPE_PROGRESS":
      void patchStorage({
        scrapeProgress: {
          found: message.found,
          scrolls: message.scrolls,
        },
      });
      sendResponse({ ok: true });
      return false;

    case "POSTS_SCRAPED":
      void handlePostsScraped(message.posts, message.stillLoading);
      sendResponse({ ok: true });
      return false;

    case "GET_SYNC_STATE":
      void getStorage().then((state) => {
        sendResponse({ ok: true, state });
      });
      return true;

    case "SAVE_AUTH":
      void patchStorage({
        supabaseUrl: message.supabaseUrl,
        supabaseAccessToken: message.supabaseAccessToken,
        userId: message.userId,
        syncError: null,
      }).then((state) => {
        sendResponse({ ok: true, state });
      });
      return true;

    case "RESET_SYNC":
      void patchStorage({
        syncStatus: "idle",
        syncError: null,
        scrapeProgress: { found: 0, scrolls: 0 },
        uploadProgress: { sent: 0, total: 0 },
      }).then((state) => {
        sendResponse({ ok: true, state });
      });
      return true;

    default:
      return false;
  }
});

console.info("[STASH] background service worker ready");
