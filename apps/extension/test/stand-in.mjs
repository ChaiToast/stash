// Stand-ins for Chrome, its database and a saved page that loads more at the bottom, so that the real worker and the
// real page script can run together in a test. Only what STASH uses is here. Time runs fifty times faster.
import * as esbuild from 'esbuild';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SPEED = 50;
const built = {};
async function script(name, store) {
  built[name + store] ??= esbuild.build({
    entryPoints: [fileURLToPath(new URL(`../src/${name}.ts`, import.meta.url))],
    bundle: true, write: false, format: 'iife', target: 'chrome120', define: { STORE: String(store), WEB: 'false', APP: '""', BUTTON: '1' }, logLevel: 'silent',
  }).then((result) => result.outputFiles[0].text);
  return built[name + store];
}

const event = () => { const all = []; return { addListener: (f) => all.push(f), fire: (...args) => all.map((f) => f(...args)) }; };
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** One database that outlives the worker, as the real one does. */
export function database() {
  const saves = new Map();
  const pictures = new Map();
  const next = () => Math.max(0, ...saves.keys()) + 1;
  const answer = (work) => { const r = {}; queueMicrotask(() => { r.result = copy(work()); r.onsuccess?.(); }); return r; };
  const byUrl = (url) => [...saves.values()].find((save) => save.url === url);
  const stores = {
    saves: {
      getAll: () => answer(() => [...saves.values()]), get: (id) => answer(() => saves.get(id)),
      put: (save) => answer(() => { saves.set(save.id, copy(save)); }),
      add: (save) => answer(() => { const id = next(); saves.set(id, { ...copy(save), id }); return id; }),
      index: () => ({ get: (url) => answer(() => byUrl(url)), getKey: (url) => answer(() => byUrl(url)?.id) }),
    },
    pictures: {
      get: (url) => answer(() => pictures.get(url)), getKey: (url) => answer(() => (pictures.has(url) ? url : undefined)),
      getAllKeys: () => answer(() => [...pictures.keys()]), put: (one) => answer(() => { pictures.set(one.url, one); }),
      delete: (url) => answer(() => { pictures.delete(url); }),
    },
  };
  const db = { close() {}, transaction() { const t = { objectStore: (name) => stores[name] }; setTimeout(() => t.oncomplete?.(), 2); return t; } };
  return { saves, pictures, indexedDB: { open: () => { const r = {}; queueMicrotask(() => { r.result = db; r.onsuccess(); }); return r; } } };
}

/** `posts` newest first. `answers(n)` is how long the n-th load of the page takes, or null when it never comes. */
export async function browser({ posts, who = 'alice', data = database(), stored = {}, answers = () => 200, store = true, fetch }) {
  const real = Date.now();
  const time = {
    Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(time.Date.now()); } static now() { return real + (Date.now() - real) * SPEED; } },
    setTimeout: (f, ms) => setTimeout(f, ms / SPEED), clearTimeout,
  };
  // The errors that `fetch` throws are Node's own, and the worker looks at their kind.
  const shared = { console, fetch, TypeError, URL, AbortSignal, structuredClone, queueMicrotask, BigInt, ...time };
  const events = Object.fromEntries(['message', 'alarm', 'updated', 'removed', 'startup', 'installed'].map((name) => [name, event()]));
  const tabs = new Map();
  const badge = { text: '' };
  let ids = 0;
  const own = 'chrome-extension://stash/';

  const send = (message, sender) => new Promise((resolve) => {
    const waits = events.message.fire(copy(message), { id: 'stash', ...sender }, (value) => resolve(copy(value)));
    if (!waits.includes(true)) resolve(undefined);
  });

  function close(id) {
    if (!tabs.delete(id)) return;
    events.removed.fire(id);
  }
  const chrome = {
    runtime: { id: 'stash', getURL: (path) => own + path, onMessage: events.message, onStartup: events.startup, onInstalled: events.installed },
    storage: { local: { get: async () => copy(stored), set: async (patch) => { Object.assign(stored, copy(patch)); }, clear: async () => { for (const key of Object.keys(stored)) delete stored[key]; } } },
    alarms: { create: async () => {}, clear: async () => {}, clearAll: async () => {}, onAlarm: events.alarm },
    action: { setBadgeText: async ({ text }) => { badge.text = text; }, setBadgeBackgroundColor: async () => {}, setTitle: async () => {} },
    permissions: { remove: async () => true },
    tabs: {
      onUpdated: events.updated, onRemoved: events.removed,
      create: async ({ url, active }) => { const tab = { id: ++ids, url, active, status: 'complete' }; tabs.set(tab.id, tab); return tab; },
      get: async (id) => { if (!tabs.has(id)) throw new Error('No tab'); return tabs.get(id); },
      update: async (id, to) => Object.assign(tabs.get(id), to), remove: async (id) => close(id),
      sendMessage: async (id, message) => { if (!tabs.get(id)?.page) throw new Error('No page'); tabs.get(id).page.fire(message, {}, () => {}); },
    },
    scripting: { executeScript: async ({ target }) => { const tab = tabs.get(target.tabId); if (!tab.page) await openPage(tab); } },
  };

  /** Four posts a row, 300 high, 12 more whenever the bottom comes into sight. */
  async function openPage(tab) {
    tab.page = event();
    let shown = 12;
    let loads = 0;
    let busy = false;
    let near = false;
    let top = 0;
    const height = () => Math.max(700, Math.ceil(shown / 4) * 300);
    const scrollTo = ({ top: to }) => {
      top = Math.min(Math.max(0, to), height() - 700);
      const was = near;
      near = top + 700 > height() - 200;
      if (!near || was || busy || shown >= posts.length) return;
      const ms = answers(++loads);
      if (ms === null) return;
      busy = true;
      time.setTimeout(() => { busy = false; near = false; shown += 12; }, ms);
    };
    const image = (alt) => ({ alt, src: '' });
    const menu = { getAttribute: () => `/${tab.who ?? who}/`, closest: () => null, querySelector: () => image(`${tab.who ?? who}'s profile picture`) };
    const document = {
      get hidden() { return Boolean(tab.hidden); },
      documentElement: { get scrollHeight() { return height(); } },
      querySelector: () => null,
      querySelectorAll: (what) => (what === 'a[href]' ? [menu] : posts.slice(0, shown).map((post) => ({ href: post.url, querySelector: () => image(post.text) }))),
    };
    const page = {
      ...shared, document, navigator: { onLine: true }, location: { pathname: `/${who}/saved/all-posts/`, hostname: 'www.instagram.com' },
      innerHeight: 700, scrollTo, scrollBy: ({ top: by }) => scrollTo({ top: top + by }), get scrollY() { return top; },
      chrome: { runtime: { get id() { return tabs.has(tab.id) ? 'stash' : undefined; }, onMessage: tab.page,
        sendMessage: async (message) => (tabs.has(tab.id) ? send(message, { origin: 'https://www.instagram.com', url: tab.url, frameId: 0, tab }) : null) } },
    };
    page.window = page;
    vm.runInNewContext(await script('content', store), page);
  }

  vm.runInNewContext(await script('background', store), { ...shared, chrome, indexedDB: data.indexedDB, crypto: { randomUUID } });
  const until = async (f) => { for (let i = 0; i < 1500; i += 1) { if (await f()) return true; await new Promise((r) => setTimeout(r, 5)); } return false; };
  return {
    data, stored, badge, tabs, close, until, events,
    ask: (message) => send(message, { url: `${own}popup.html` }),
    fromPage: (message, tab) => send(message, { origin: 'https://www.instagram.com', url: tab.url, frameId: 0, tab }),
    reader: () => tabs.get(stored.job?.tabId),
    idle: () => until(() => stored.sites && !stored.job),
    /** The addresses of the library, from the top. */
    library: () => [...data.saves.values()].sort((a, b) => (b.place ?? b.id) - (a.place ?? a.id) || b.id - a.id).map((save) => save.url),
  };
}

export const list = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ url: `https://www.instagram.com/p/A${String(i + from).padStart(4, '0')}/`, text: `Recipe number ${i + from}` }));
