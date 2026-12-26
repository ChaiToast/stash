import type { ScrapedPost } from "@stash/types";
import {
  BATCH_SIZE,
  CHECK_MINUTES,
  DEFAULT_STORAGE,
  DEFAULT_SUPABASE_URL,
  PERSON_WAIT_MS,
  SIGNED_OUT_WAIT_MS,
  STALE_JOB_MS,
  type Job,
  type Kept,
  type Message,
  type ReadRequest,
  type SiteState,
} from "./lib/constants";
import { accountName, listOf, missedSome, SITE_IDS, SITES, type SiteId } from "./lib/sites";
import { thisWeek } from "./lib/picks";
import { add, addPictures, arrange, erase, prunePictures, tally, withoutPicture } from "./lib/shelf";
import { getStorage, patchSite, patchStorage } from "./lib/storage";

/** Pages such as Instagram's, and the script STASH adds to them, cannot read what STASH remembers. */
// Older versions of Chrome do not have this. There, such a page could learn the account name it already shows.
void chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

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

/** The engine on this computer, unless someone set up a hosted one in the popup. */
async function engine() {
  const storage = await getStorage();
  const baseUrl = (storage.supabaseUrl ?? DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const token =
    storage.supabaseAccessToken && storage.supabaseAccessToken !== "local"
      ? storage.supabaseAccessToken
      : null;
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(baseUrl);
  const post = (path: string, body: unknown) =>
    fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  return { baseUrl, local, post, userId: storage.userId || "local" };
}

/** Runs inside the page, so it cannot use anything defined outside itself. */
function readPage() {
  // Cut first: a page can claim a title of any length.
  const clean = (text: string | null | undefined) =>
    (text ?? "").slice(0, 20_000).replace(/\s+/g, " ").trim();
  const meta = (name: string) =>
    clean(
      document.querySelector<HTMLMetaElement>(
        `meta[property="${name}"], meta[name="${name}"]`,
      )?.content,
    );
  const body = document.querySelector<HTMLElement>("article, main, [role=main]") ?? document.body;
  const parts = [
    clean(document.title).slice(0, 300),
    clean(window.getSelection()?.toString()).slice(0, 1500),
    (meta("description") || meta("og:description")).slice(0, 1000),
    clean(body?.innerText).slice(0, 1500),
  ];
  return {
    url: window.location.href,
    text: [...new Set(parts.filter(Boolean))].join("\n"),
    image: meta("og:image"),
  };
}

type PageSave = { ok: boolean; already?: boolean; error?: string };
type Page = ReturnType<typeof readPage>;

async function keepPage(page: Page): Promise<PageSave> {
  const { inserted, deduped } = await add([
    {
      post_url: page.url,
      caption: page.text,
      thumbnail_url: null,
      image_alt: null,
      collection_name: null,
      account_name: null,
      saved_at: null,
    },
  ]);
  if (!inserted && !deduped) return { ok: false, error: "This page can't be saved." };
  return { ok: true, already: inserted === 0 };
}

async function sendPage(page: Page): Promise<PageSave> {
  const { post } = await engine();
  let response: Response;
  try {
    response = await post("/api/ingest", {
      posts: [{ ig_url: page.url, caption: page.text, thumbnail_url: page.image }],
    });
  } catch {
    return { ok: false, error: "Could not reach the STASH engine. Check that it is running." };
  }
  if (!response.ok) return { ok: false, error: `The STASH engine answered ${response.status}.` };
  const result = (await response.json()) as { inserted: number; deduped: number };
  if (!result.inserted && !result.deduped) return { ok: false, error: "This page can't be saved." };
  return { ok: true, already: result.inserted === 0 };
}

/** Saves the open tab. Only ever runs when the user presses the button. */
async function savePage(tabId: number): Promise<PageSave> {
  let page: ReturnType<typeof readPage> | undefined;
  try {
    const [injected] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
    page = injected?.result ?? undefined;
  } catch {
    page = undefined;
  }
  if (!page) return { ok: false, error: "Chrome doesn't let extensions read this page." };

  return STORE ? keepPage(page) : sendPage(page);
}

// ---------------------------------------------------------------------------
// Automatic saves
//
// Chrome stops this worker whenever it is idle, so everything it must remember is in
// storage, and every step starts from an event: an alarm, a page load or a message.
// ---------------------------------------------------------------------------

/** One step at a time, so two events cannot both change the job. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(step: () => Promise<T>): Promise<T> {
  const next = last.then(step, step);
  last = next.catch(() => {});
  return next;
}

async function engineAnswers(): Promise<boolean> {
  try {
    const { baseUrl, local } = await engine();
    if (!local) return true;
    return (await fetch(`${baseUrl}/api/session`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

type Count = { inserted: number; deduped: number };

/** A part of a list, newest first, for the engine to put in its place. Null when it is too old to do that. */
async function sendPart(posts: ScrapedPost[], above: string[]): Promise<Count | null> {
  const { local, post } = await engine();
  if (!local) return null;
  const response = await post("/api/list", { posts: posts.map(mapPostForApi), above });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`STASH answered ${response.status}.`);
  return (await response.json()) as Count;
}

async function sendToEngine(posts: ScrapedPost[], above: string[]): Promise<Count> {
  const { local, post, userId } = await engine();
  const total = { inserted: 0, deduped: 0 };
  let next = 0;
  for (; next < posts.length; next += BATCH_SIZE) {
    const batch = posts.slice(next, next + BATCH_SIZE);
    const result = await sendPart(batch, above);
    if (!result) break;
    total.inserted += result.inserted;
    total.deduped += result.deduped;
    above = batch.map((one) => one.post_url).reverse();
  }
  posts = posts.slice(next);
  // An older engine puts what it gets last on top of the library, so it gets the oldest first.
  const queue = [...posts].reverse();
  for (let index = 0; index < queue.length; index += BATCH_SIZE) {
    const batch = queue.slice(index, index + BATCH_SIZE).map(mapPostForApi);
    const response = local
      ? await post("/api/ingest", { posts: batch })
      : await post("/functions/v1/classify-posts", { user_id: userId, posts: batch });
    if (!response.ok) throw new Error(`STASH answered ${response.status}.`);
    const result = (await response.json()) as { inserted?: number; deduped?: number };
    total.inserted += result.inserted ?? 0;
    total.deduped += result.deduped ?? 0;
  }
  return total;
}

/** Shows on the toolbar when a site needs a person. */
async function announce(): Promise<void> {
  const { sites } = await getStorage();
  const stuck = SITE_IDS.filter(
    (id) => sites[id].on && !["ok", "reading"].includes(sites[id].status),
  );
  await chrome.action.setTitle({ title: "STASH" });
  await chrome.action.setBadgeText({ text: stuck.length ? "!" : (await newPicks()) ? "3" : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#c91f2c" });
  if (!STORE) await report();
}

/** Someone who looked away from the tab being read sees here that it waits, or how far it is. */
async function showProgress({ site, found, paused, waiting }: Job): Promise<void> {
  const name = waiting === "engine" ? "STASH isn't running" : `STASH waits for the ${SITES[site].name} tab`;
  const stands = paused || waiting;
  await chrome.action.setBadgeText({ text: stands ? "!" : found ? String(found) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: stands ? "#c91f2c" : "#06282a" });
  await chrome.action.setTitle({ title: stands ? name : `STASH: ${found} saves read so far` });
}

/** Once a week, the button says that there are three new picks. Opening the library clears it. */
async function newPicks(): Promise<boolean> {
  if (!STORE) return false;
  const { seenWeek } = await getStorage();
  return seenWeek !== null && seenWeek !== thisWeek() && (await tally()).unused >= 3;
}

/** Tells the library page on this computer how each site is doing. */
async function report(): Promise<void> {
  const { sites } = await getStorage();
  try {
    const { local, post } = await engine();
    if (!local) return;
    const states = SITE_IDS.map((id) => {
      const { on, status, checkedAt, added } = sites[id];
      return [id, { on, status: status === "other" ? "error" : status, checkedAt, added }];
    });
    await post("/api/sync", { sites: Object.fromEntries(states) });
  } catch {
    // The next check reports again.
  }
}

/** Ends the running job, records how it went, and moves on to the next site. */
async function finish(job: Job, result: Partial<SiteState>, keepTab = false): Promise<void> {
  await patchStorage({ job: null });
  await patchSite(job.site, { error: null, checkedAt: new Date().toISOString(), ...result });
  if (job.mode === "new" && !keepTab) await closeTab(job.tabId);
  if (STORE) await prunePictures();
  await announce();
  await startNext();
}

/** A background tab someone has clicked into is theirs now. */
async function closeTab(tabId: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab && !tab.active) await chrome.tabs.remove(tabId).catch(() => {});
}

/** What a site goes back to when a read ends without an answer. A warning it had stays, and so do the saves it found. */
const interrupted = (state: SiteState, job: Job): Partial<SiteState> => ({
  added: job.added ?? 0,
  status: state.status !== "reading" ? state.status : state.complete ? "gap" : "unfinished",
});

async function startNext(): Promise<void> {
  const { job, due, sites } = await getStorage();
  const [site, ...rest] = due;
  if (job || !site) return;
  await patchStorage({ due: rest });
  if (!sites[site].on) return startNext();
  await openReader(site, "new");
}

async function openReader(site: SiteId, mode: "all" | "new"): Promise<void> {
  const { sites } = await getStorage();
  const url = listOf(site, sites[site].who);
  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.create({ url, active: mode === "all" });
  } catch {
    return; // Chrome is running without a window. The next check tries again.
  }
  await begin(site, mode, tab.id!);
}

async function begin(site: SiteId, mode: Job["mode"], tabId: number): Promise<void> {
  await patchStorage({
    job: { site, mode, tabId, found: 0, added: 0, paused: false, waiting: null, tried: [], at: Date.now() },
  });
  if (mode === "all") await patchSite(site, { on: true, status: "reading", error: null });
  await chrome.alarms.create("watch", { periodInMinutes: 0.5 });
  // The page may have finished loading before the job was written down.
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.status === "complete") await askPage();
}

async function askPage(): Promise<void> {
  const { job, sites } = await getStorage();
  if (!job) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: job.tabId }, files: ["content.js"] });
    const { site, mode, tried } = job;
    const request: ReadRequest = { type: "READ", site, mode, tried, who: sites[site].who };
    await chrome.tabs.sendMessage(job.tabId, request);
  } catch {
    // Between two pages, or on one STASH may not read. The next page load or the watch settles it.
  }
}

async function turnOn(site: SiteId): Promise<void> {
  if (!STORE) {
    // A long list takes minutes, so it is not read when there is nowhere to put it.
    const up = await engineAnswers();
    await patchStorage({ engineDown: !up });
    if (!up) return;
  }
  const { job } = await getStorage();
  if (job?.mode === "new") {
    await patchStorage({ job: null });
    await closeTab(job.tabId);
  } else if (job) {
    await stop();
  }
  await chrome.alarms.create("check", { periodInMinutes: CHECK_MINUTES });
  await openReader(site, "all");
}

async function stop(): Promise<void> {
  const { job, sites } = await getStorage();
  if (job) await finish(job, interrupted(sites[job.site], job));
}

/** Every half hour, after Chrome starts, and when asked from the popup. */
async function check(now = false): Promise<void> {
  const { sites, job } = await getStorage();
  if (job) return;
  const due = SITE_IDS.filter((id) => {
    const { on, status, checkedAt } = sites[id];
    const waited = Date.now() - Date.parse(checkedAt ?? "0") > SIGNED_OUT_WAIT_MS;
    return on && (now || status !== "signed-out" || waited);
  });
  if (!due.length) return;
  // Opening a tab is only worth it when there is somewhere to put the saves.
  const up = STORE || (await engineAnswers());
  await patchStorage({ engineDown: !up, due: up ? due : [] });
  if (up) await startNext();
}

async function watch(): Promise<void> {
  const { job, sites } = await getStorage();
  if (!job) {
    await chrome.alarms.clear("watch");
    return;
  }
  if (Date.now() - job.at < (job.waiting || job.paused ? PERSON_WAIT_MS : STALE_JOB_MS)) return;
  await finish(job, {
    ...interrupted(sites[job.site], job),
    ...(job.waiting === "login" ? { status: "signed-out" } : {}),
    error: job.waiting || job.paused ? null : `${SITES[job.site].name} did not finish loading.`,
  });
}

/** True when the saves on the page belong to the owner of this library. Otherwise the read is over. */
async function isOwner(job: Job, name: string): Promise<boolean> {
  const { sites } = await getStorage();
  const owner = sites[job.site].who;
  const who = accountName(job.site, name);
  if (!who || (owner && owner !== who)) {
    await otherAccount(job, who);
    return false;
  }
  // Decided by the first read, even an empty one.
  if (!owner) await patchSite(job.site, { who });
  return true;
}

/** Keeps a part of a long list while the rest is still being read. */
async function pageFound({ posts, above, who }: Extract<Message, { type: "PAGE_FOUND" }>, job: Job): Promise<{ stop: boolean; value?: Kept }> {
  if (job.mode !== "all") return { stop: false };
  if (!(await isOwner(job, who))) return { stop: true };
  const part = posts.filter((post) => isPostOf(job.site, post.post_url));
  let count: Count | null;
  try {
    count = await (STORE ? add(part, { after: above[0] ?? null }) : sendPart(part, above));
  } catch (error: unknown) {
    // A refusal is told at the end, if the engine still refuses then.
    if (STORE || !(error instanceof TypeError)) return { stop: false, value: "no" };
    // The time stays as it is, so the read ends when nobody starts the engine.
    const now: Job = { ...job, waiting: "engine", at: job.waiting === "engine" ? job.at : Date.now() };
    await patchStorage({ job: now, engineDown: true });
    await showProgress(now);
    return { stop: false, value: "down" };
  }
  if (!count) return { stop: false, value: "no" };
  await patchStorage({ job: { ...job, waiting: null, added: job.added + count.inserted, at: Date.now() }, engineDown: false });
  return { stop: false, value: "yes" };
}

async function pageRead(message: Extract<Message, { type: "PAGE_READ" }>, job: Job): Promise<void> {
  const { posts, above, order, stillLoading } = message;
  if (!(await isOwner(job, message.who))) return;
  const state = (await getStorage()).sites[job.site];
  if (!order.length) {
    await finish(job, { status: "empty", added: 0 });
    return;
  }
  const whole = job.mode === "all" && !stillLoading;
  let result: Count;
  try {
    const rest = posts.filter((post) => isPostOf(job.site, post.post_url));
    const last = await (STORE ? add(rest, job.mode === "all" ? { after: above[0] ?? null } : undefined) : sendToEngine(rest, above));
    // Together with the parts that were kept on the way.
    const inserted = job.added + last.inserted;
    result = { inserted, deduped: job.mode === "new" ? last.deduped : order.length - inserted };
    if (STORE && whole) await arrange(order);
  } catch (error: unknown) {
    const down = error instanceof TypeError;
    await patchStorage({ engineDown: down });
    await finish(job, {
      ...interrupted(state, job),
      error: down ? null : error instanceof Error ? error.message : "The saves could not be sent.",
    });
    return;
  }

  await patchStorage({ engineDown: false });
  const complete = state.complete || whole;
  await finish(job, {
    complete,
    added: result.inserted,
    status: whole
      ? "ok"
      : !complete
        ? "unfinished"
        : state.status === "gap" || missedSome(result)
          ? "gap"
          : "ok",
  });
  if (job.mode === "all") {
    const { dashboardUrl } = await getStorage();
    const url = STORE ? chrome.runtime.getURL("library.html") : `${dashboardUrl}/#library`;
    await chrome.tabs.update(job.tabId, { url }).catch(() => {});
  }
}

/** Only posts of the site being read are taken from its page. */
function isPostOf(site: SiteId, address: string): boolean {
  try {
    const { origin, pathname } = new URL(address);
    return origin === new URL(SITES[site].home).origin && /\/(p|reel|status)\/[\w-]+/.test(pathname);
  } catch {
    return false;
  }
}

/** Another person's saves are private to them, so nothing is read and nothing is kept. */
const otherAccount = (job: Job, who: string | null) =>
  finish(job, {
    status: "other",
    added: 0,
    error: who
      ? `@${who} is signed in to ${SITES[job.site].name}, and this library belongs to someone else. Nothing was read.`
      : `STASH couldn't tell which ${SITES[job.site].name} account is signed in, so it read nothing.`,
  });

/** What a page being read says. `stop` ends the reading there: it was stopped, turned off or deleted. */
async function fromPage(message: Message, sender: chrome.runtime.MessageSender): Promise<{ stop: boolean; value?: unknown }> {
  const { job, sites } = await getStorage();
  const from = sender.origin ?? new URL(sender.url ?? "about:blank").origin;
  if (!job || job.tabId !== sender.tab?.id || sender.frameId !== 0) return { stop: true };
  if (from !== new URL(SITES[job.site].home).origin) return { stop: true };
  const go = { stop: false };
  if (message.type === "PAGE_WANTS") return { ...go, value: await withoutPicture(message.urls) };
  if (message.type === "PAGE_PICTURES") {
    await addPictures(message.pictures.filter((picture) => isPostOf(job.site, picture.url)));
  } else if (message.type === "PAGE_GOES") {
    await patchStorage({ job: { ...job, tried: [...job.tried, message.path], at: Date.now() } });
  } else if (message.type === "PAGE_OTHER") {
    await otherAccount(job, accountName(job.site, message.who));
  } else if (message.type === "PAGE_PROGRESS") {
    const { found, paused } = message;
    const now = { ...job, found, paused, waiting: null, at: Date.now() };
    await patchStorage({ job: now });
    if (job.mode === "all") await showProgress(now);
  } else if (message.type === "PAGE_FOUND") {
    return pageFound(message, job);
  } else if (message.type === "PAGE_READ") {
    await pageRead(message, job);
  } else if (message.type === "PAGE_WAITING") {
    if (job.mode === "all") {
      const tried = message.for === "login" ? [] : job.tried;
      const now = { ...job, tried, waiting: message.for, at: Date.now() };
      await patchStorage({ job: now });
      await showProgress(now);
    } else if (message.for === "login") {
      await finish(job, { status: "signed-out" });
    } else {
      await finish(job, {
        ...interrupted(sites[job.site], job),
        status: "error",
        error: `STASH could not find your ${SITES[job.site].name} ${SITES[job.site].list} page.`,
      });
    }
  }
  return go;
}

/** Forgets the site: its account, its state, and Chrome's permission to open it. */
async function turnOff(site: SiteId): Promise<void> {
  const { job, due } = await getStorage();
  if (job?.site === site) {
    await patchStorage({ job: null });
    if (job.mode === "new") await closeTab(job.tabId);
  }
  await patchStorage({ due: due.filter((id) => id !== site) });
  await patchSite(site, DEFAULT_STORAGE.sites[site]);
  if (STORE) await chrome.permissions.remove({ origins: [SITES[site].origin] }).catch(() => {});
  await announce();
}

async function eraseAll(): Promise<void> {
  for (const site of SITE_IDS) await turnOff(site);
  await chrome.alarms.clearAll();
  await erase();
  await chrome.storage.local.clear();
}

async function makeSureOfAlarm(): Promise<void> {
  const { sites, job } = await getStorage();
  // A job cannot survive a restart of Chrome or of the extension: its tab has a new number.
  if (job) {
    await patchStorage({ job: null });
    await patchSite(job.site, interrupted(sites[job.site], job));
    if (STORE) await prunePictures();
    await announce();
  }
  if (!SITE_IDS.some((id) => sites[id].on)) return;
  await chrome.alarms.create("check", { delayInMinutes: 1, periodInMinutes: CHECK_MINUTES });
}

chrome.runtime.onStartup.addListener(() => void inTurn(makeSureOfAlarm));
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void inTurn(async () => {
    await makeSureOfAlarm();
    if (STORE && reason !== "install") return;
    // Nothing comes in until a site is turned on, so that is the first thing to show.
    const { sites } = await getStorage();
    if (!SITE_IDS.some((id) => sites[id].on)) {
      await chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") }).catch(() => {});
    }
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "check") void inTurn(() => check());
  if (alarm.name === "watch") void inTurn(watch);
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== "complete") return;
  void inTurn(async () => {
    if ((await getStorage()).job?.tabId === tabId) await askPage();
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void inTurn(async () => {
    const { job, sites } = await getStorage();
    if (job?.tabId === tabId) await finish(job, interrupted(sites[job.site], job), true);
  });
});

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  const answer = (work: Promise<unknown>) => {
    work.then(
      (value) => sendResponse(value ?? { ok: true }),
      (error: unknown) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : "That did not work." }),
    );
    return true;
  };

  if (sender.id !== chrome.runtime.id) return false;
  if (message.type.startsWith("PAGE_")) return answer(inTurn(() => fromPage(message, sender)));
  // Everything else is asked by STASH's own pages, never by the script inside a website.
  if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;

  switch (message.type) {
    case "SAVE_PAGE":
      return answer(savePage(message.tabId));
    case "GET_STATE":
      return answer(getStorage());
    case "TURN_ON":
    case "READ_ALL":
      return answer(inTurn(() => turnOn(message.site)));
    case "TURN_OFF":
      return answer(inTurn(() => turnOff(message.site)));
    case "ERASE":
      return answer(inTurn(eraseAll));
    case "SEEN":
      return answer(
        inTurn(async () => {
          await patchStorage({ seenWeek: thisWeek() });
          await announce();
        }),
      );
    case "STOP":
      return answer(inTurn(stop));
    case "CHECK_NOW":
      return answer(inTurn(() => check(true)));
    case "SAVE_AUTH":
      if (STORE) return false;
      return answer(
        patchStorage({
          supabaseUrl: message.supabaseUrl,
          supabaseAccessToken: message.supabaseAccessToken,
          userId: message.userId,
        }),
      );
    default:
      return false;
  }
});
