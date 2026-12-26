/**
 * STASH without an extension: the same library in an ordinary web page. The parts of Chrome that the
 * library uses are stood in for here. What they keep stays in this browser, like the saves.
 */

import type { ExtensionStorage, Message } from "../lib/constants";
import { thisWeek } from "../lib/picks";
import { erase } from "../lib/shelf";
import { listOf } from "../lib/sites";

const KEY = "stash";
type Listener = (changes: object, area: string) => void;
const listeners = new Set<Listener>();
const changed = () => listeners.forEach((listener) => listener({}, "local"));

const read = (): Partial<ExtensionStorage> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ExtensionStorage>;
  } catch {
    return {};
  }
};
const write = (patch: Partial<ExtensionStorage>) => {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
  changed();
};
// The reader is another window of the same site.
addEventListener("storage", (event) => {
  if (event.key === KEY) changed();
});

async function sendMessage(message: Message): Promise<unknown> {
  if (message.type === "SEEN") write({ seenWeek: thisWeek() });
  if (message.type === "READ_ALL") open(listOf(message.site, read().sites?.[message.site]?.who ?? null), "_blank", "noopener");
  if (message.type === "ERASE") {
    await erase();
    localStorage.removeItem(KEY);
    changed();
  }
  return { ok: true };
}

(globalThis as unknown as { stashChrome: unknown }).stashChrome = {
  storage: {
    local: { get: async () => read(), set: async (patch: Partial<ExtensionStorage>) => write(patch) },
    onChanged: { addListener: (listener: Listener) => listeners.add(listener) },
  },
  runtime: { id: "web", sendMessage },
  tabs: { create: async ({ url }: { url: string }) => void open(url, "_blank", "noopener") },
};
