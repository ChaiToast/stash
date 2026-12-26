/** The library of the store version: kept in this browser and sent nowhere. */

import type { ScrapedPost } from "@stash/types";

import { normalizeUrl } from "../../../engine/lib/url.mjs";
import type { Picture } from "./constants";
import { MAX_TEXT, toCsv } from "./copy";
import { picksFrom, thisWeek } from "./picks";
import { byPlace, inOrderOf, onTop, placeOf } from "./place";
import { kindOf, photoBy, plainText, titleOf, type Kind } from "./rules";

export type Save = {
  id: number;
  url: string;
  caption: string;
  account: string | null;
  category: Kind;
  title: string;
  status: "new" | "done" | "archived";
  /** Who chose the kind. A person's choice is never changed. */
  by: "words" | "person";
  /** Where it stands in the library. Saves from before 0.8 have none: see place.ts. */
  place?: number;
  created_at: string;
};

export type View = { category: string; q: string; status: string; limit: number };

const wait = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("stash", 1);
    request.onupgradeneeded = () => {
      request.result
        .createObjectStore("saves", { keyPath: "id", autoIncrement: true })
        .createIndex("url", "url", { unique: true });
      // Apart from the saves, so that searching thousands of them does not load every picture.
      request.result.createObjectStore("pictures", { keyPath: "url" });
    };
    request.onsuccess = () => {
      // A newer version of the extension must be able to open it.
      request.result.onversionchange = () => {
        request.result.close();
        opened = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      opened = null;
      reject(request.error);
    };
  });
  return opened;
}

/** Everything in `work` is written together or not at all. */
async function inStore<T>(
  mode: IDBTransactionMode,
  work: (saves: IDBObjectStore, pictures: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const transaction = (await open()).transaction(["saves", "pictures"], mode);
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("The save could not be kept."));
  });
  done.catch(() => {});
  const result = await work(transaction.objectStore("saves"), transaction.objectStore("pictures"));
  await done;
  return result;
}

/** The newest save first. */
const everything = async () => (await inStore("readonly", (store) => wait<Save[]>(store.getAll()))).sort(byPlace);

/**
 * Expects the newest first. New ones go on top of the library, unless they are a part of a list that is being
 * read from its start: then they go below the one before them, and `after` is the last post of the part before.
 */
export async function add(posts: ScrapedPost[], part?: { after: string | null }): Promise<{ inserted: number; deduped: number }> {
  return inStore("readwrite", async (store) => {
    const count = { inserted: 0, deduped: 0 };
    const find = (url: string) => wait<Save | undefined>(store.index("url").get(url));
    const start = part?.after && normalizeUrl(part.after);
    const above = start ? await find(start) : undefined;
    let last = above ? placeOf(above) : null;
    /** Just below the one before it in the list. */
    const next = async () =>
      last === null
        ? onTop((await wait<Save[]>(store.getAll())).reduce((most, save) => Math.max(most, placeOf(save)), 0))
        : last - 1;
    for (const post of posts) {
      const url = normalizeUrl(post.post_url);
      if (!url) continue;
      const written = post.caption?.slice(0, MAX_TEXT) ?? "";
      const caption = plainText(written);
      const byName = post.collection_name ? kindOf(post.post_url, `${caption}\n${post.collection_name}`) : "UNCATEGORIZED";
      const sorted = {
        caption,
        category: byName === "UNCATEGORIZED" ? kindOf(post.post_url, written) : byName,
        title: titleOf(post.post_url, written, post.account_name),
      };
      const known = await find(url);
      if (known) {
        count.deduped += 1;
        if (part) last = placeOf(known);
        // A tile can be read before its text has loaded. The next read brings it.
        const better = known.by === "words" && known.category === "UNCATEGORIZED" && sorted.category !== "UNCATEGORIZED";
        if (!known.caption && (caption || (photoBy(written) && better))) {
          await wait(store.put({ ...known, ...sorted, category: known.by === "person" ? known.category : sorted.category }));
        }
        continue;
      }
      count.inserted += 1;
      last = await next();
      await wait(
        store.add({
          ...sorted,
          url,
          account: post.account_name,
          status: "new",
          by: "words",
          place: last,
          created_at: new Date().toISOString(),
        } satisfies Omit<Save, "id">),
      );
    }
    return count;
  });
}

/** After an update that sorts better: another try for what was left unsorted. What a person chose stays. */
export async function sortAgain(): Promise<number> {
  return inStore("readwrite", async (store) => {
    let moved = 0;
    for (const save of await wait<Save[]>(store.getAll())) {
      if (save.by !== "words" || save.category !== "UNCATEGORIZED" || !save.caption) continue;
      const category = kindOf(save.url, save.caption);
      if (category === "UNCATEGORIZED") continue;
      await wait(store.put({ ...save, category }));
      moved += 1;
    }
    return moved;
  });
}

/** Puts the saves of a list that was read to its end in the order of that list. */
export async function arrange(addresses: string[]): Promise<void> {
  await inStore("readwrite", async (store) => {
    const list = new Map<number, Save>();
    for (const address of addresses) {
      const url = normalizeUrl(address);
      const save = url ? await wait<Save | undefined>(store.index("url").get(url)) : undefined;
      if (save) list.set(save.id, save);
    }
    for (const { save, place } of inOrderOf([...list.values()])) await wait(store.put({ ...save, place }));
  });
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

/** A small picture and nothing else: no address to load, no drawing that could hold a script. */
const PICTURE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const MAX_PICTURE = 120_000;

/** Which of these posts still need a picture. Answers with the addresses as they were asked. */
export async function withoutPicture(addresses: string[]): Promise<string[]> {
  return inStore("readonly", async (_saves, pictures) => {
    const missing: string[] = [];
    for (const address of addresses.slice(0, 100)) {
      const url = normalizeUrl(address);
      if (url && !(await wait(pictures.getKey(url)))) missing.push(address);
    }
    return missing;
  });
}

export async function addPictures(found: Picture[]): Promise<void> {
  await inStore("readwrite", async (_saves, pictures) => {
    for (const { url: address, data } of found.slice(0, 100)) {
      const url = normalizeUrl(address);
      if (url && data.length <= MAX_PICTURE && PICTURE.test(data)) await wait(pictures.put({ url, data }));
    }
  });
}

/** A read that was stopped leaves pictures of posts it never kept. */
export async function prunePictures(): Promise<void> {
  await inStore("readwrite", async (saves, pictures) => {
    for (const url of (await wait(pictures.getAllKeys())) as string[]) {
      if (!(await wait(saves.index("url").getKey(url)))) await wait(pictures.delete(url));
    }
  });
}

/** Numbers only, for the picture people can share. */
export async function tally() {
  const all = await everything();
  const kinds = new Map<Kind, number>();
  for (const { category } of all) kinds.set(category, (kinds.get(category) ?? 0) + 1);
  return {
    total: all.length,
    used: all.filter((save) => save.status === "done").length,
    unused: all.filter((save) => save.status === "new" && save.category !== "UNCATEGORIZED").length,
    kinds: [...kinds].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
  };
}

const withPictures = (saves: Save[]) =>
  inStore("readonly", (_saves, pictures) =>
    Promise.all(
      saves.map(async (save) => ({
        ...save,
        picture: (await wait<Picture | undefined>(pictures.get(save.url)))?.data ?? null,
      })),
    ),
  );

export async function library({ category, q, status, limit }: View) {
  const all = await everything();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((save) => {
    if (status === "ACTIVE" ? save.status === "archived" : save.status !== status) return false;
    const text = `${save.title}\n${save.caption}\n${save.account ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const counts = new Map<string, number>();
  for (const save of found) counts.set(save.category, (counts.get(save.category) ?? 0) + 1);
  const shown = category === "ALL" ? found : found.filter((save) => save.category === category);
  return {
    kinds: [...counts]
      .map(([kind, count]) => ({ category: kind, count }))
      // The unsorted ones are usually the most, and the least use.
      .sort((a, b) => Number(a.category === "UNCATEGORIZED") - Number(b.category === "UNCATEGORIZED") || b.count - a.count),
    items: await withPictures(shown.slice(0, limit)),
    total: shown.length,
    picks: await withPictures(picksFrom(all, thisWeek())),
  };
}

export async function change(id: number, to: { status?: Save["status"]; category?: Kind }): Promise<void> {
  await inStore("readwrite", async (store) => {
    const save = await wait<Save | undefined>(store.get(id));
    if (!save) throw new Error("That save is gone.");
    await wait(store.put({ ...save, ...to, by: to.category ? "person" : save.by }));
  });
}

/** The whole database, not only what is in it. */
export async function erase(): Promise<void> {
  (await open()).close();
  opened = null;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("stash");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// ---------------------------------------------------------------------------
// A copy to keep, and back again
// ---------------------------------------------------------------------------

export const asCsv = async () => toCsv(await everything());

/** Adds what the library does not have. What it has stays as it is. */
export async function bringBack(saves: Omit<Save, "id">[]): Promise<number> {
  return inStore("readwrite", async (store) => {
    let added = 0;
    for (const save of [...saves].reverse()) {
      if (await wait(store.index("url").getKey(save.url))) continue;
      await wait(store.add(save));
      added += 1;
    }
    return added;
  });
}
