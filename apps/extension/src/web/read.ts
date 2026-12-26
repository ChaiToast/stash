/** The small window beside Instagram or X while a list is read. It puts what it is given in the library. */

import "./chrome";

import type { Message, ReadRequest, SiteState } from "../lib/constants";
import { accountName, isPostOf, missedSome, SITES, type SiteId } from "../lib/sites";
import { add, addPictures, arrange, prunePictures, withoutPicture } from "../lib/shelf";
import { getStorage, patchSite } from "../lib/storage";

const FROM: Record<string, SiteId> = { "https://www.instagram.com": "instagram", "https://x.com": "x" };
const $ = (id: string) => document.getElementById(id)!;

function say(title: string, text: string, { count = null as number | null, done = false } = {}): void {
  if ($("title").textContent !== title) $("title").textContent = title;
  if ($("says").textContent !== text) $("says").textContent = text;
  $("count").textContent = count === null ? "" : count.toLocaleString("en");
  $("count").hidden = count === null;
  $("see").hidden = !done;
}

function start(site: SiteId, port: MessagePort): void {
  const { name, list } = SITES[site];
  let mode: ReadRequest["mode"] = "all";
  let added = 0;
  let over = false;
  let owner: string | null = null;
  const end = async (title: string, text: string, state: Partial<SiteState> | null, more = {}) => {
    over = true;
    if (state) await patchSite(site, { error: null, checkedAt: new Date().toISOString(), added, ...state });
    await prunePictures();
    say(title, text, more);
  };
  const ask = async (how: ReadRequest["mode"]) => {
    mode = how;
    const { sites } = await getStorage();
    owner = sites[site].who;
    if (how === "all") await patchSite(site, { status: "unfinished" });
    port.postMessage({ read: { type: "READ", site, mode, who: owner, tried: [] } satisfies ReadRequest });
  };
  /** The first read decides whose library this is. Nobody else's saves are ever put into it. */
  const isOwner = async (said: string): Promise<boolean> => {
    const who = accountName(site, said);
    if (!who || (owner && owner !== who)) {
      await other(who);
      return false;
    }
    if (!owner) await patchSite(site, { on: true, who: (owner = who) });
    return true;
  };
  const other = (who: string | null) =>
    end("Nothing was read", who
      ? `@${who} is signed in to ${name}. This library belongs to another account.`
      : `STASH can't tell which ${name} account is signed in.`, null);

  async function take(message: Message): Promise<{ stop?: boolean; value?: unknown }> {
    if (over) return { stop: true };
    switch (message.type) {
      case "PAGE_WANTS":
        return { value: await withoutPicture(message.urls) };
      case "PAGE_PICTURES":
        await addPictures(message.pictures.filter((picture) => isPostOf(site, picture.url)));
        return {};
      case "PAGE_PROGRESS":
        if (message.paused) say(`Go back to ${name}`, `Reading only goes on while the ${name} page is in sight.`, { count: message.found });
        else say(`Reading ${name}`, `Keep the ${name} page in sight. 1,000 saves take about 4 minutes.`, { count: message.found });
        return {};
      case "PAGE_WAITING":
        if (message.for === "login") say(`Sign in to ${name}`, "Then press the STASH button again.");
        else say(`Open your ${list} page`, `Go to your ${list} page on ${name}, then press the STASH button again.`);
        return {};
      case "PAGE_GOES":
        await end("One more press", `Your ${list} page is opening. When you see your posts, press the STASH button again.`, null);
        return {};
      case "PAGE_OTHER":
        await other(accountName(site, message.who));
        return { stop: true };
      case "PAGE_FOUND": {
        if (!(await isOwner(message.who))) return { stop: true };
        const posts = message.posts.filter((post) => isPostOf(site, post.post_url));
        added += (await add(posts, { after: message.above[0] ?? null })).inserted;
        return { value: "yes" };
      }
      case "PAGE_READ": {
        if (!(await isOwner(message.who))) return { stop: true };
        const { posts, above, order, stillLoading } = message;
        if (!order.length) {
          await end("No saves yet", `Your ${list} page on ${name} is empty.`, { status: "empty" });
          return {};
        }
        const rest = posts.filter((post) => isPostOf(site, post.post_url));
        const last = await add(rest, mode === "all" ? { after: above[0] ?? null } : undefined);
        added += last.inserted;
        // More was saved since the last time than the first page shows.
        if (mode === "new" && missedSome({ inserted: added, deduped: last.deduped })) {
          setTimeout(() => void ask("all"), 0);
          return {};
        }
        const whole = mode === "all" && !stillLoading;
        if (whole) await arrange(order);
        const { sites } = await getStorage();
        const complete = sites[site].complete || whole;
        await end(
          complete ? "Done" : "Not finished",
          !complete
            ? `${name} stopped loading. Press the STASH button again to read the rest.`
            : added ? `${added.toLocaleString("en")} new ${added === 1 ? "save is" : "saves are"} in your library.` : "There is nothing new. Your library is up to date.",
          { complete, status: complete ? "ok" : "unfinished" },
          { done: true },
        );
        return {};
      }
      default:
        return {};
    }
  }

  // One at a time, so that two parts of a list cannot change places.
  let turn: Promise<unknown> = Promise.resolve();
  port.onmessage = ({ data }: MessageEvent<{ id: number; message: Message }>) => {
    turn = turn.then(() => take(data.message)).then(
      (answer) => port.postMessage({ id: data.id, answer }),
      async (error: unknown) => {
        port.postMessage({ id: data.id, answer: { stop: true } });
        await end("That didn't work", error instanceof Error ? error.message : "The saves could not be kept.", null);
      },
    );
  };
  say(`Reading ${name}`, `Looking for your ${list} page.`);
  void getStorage().then(({ sites }) => ask(sites[site].complete ? "new" : "all"));
}

// Without this, a browser may clear the library when the disk is full.
void navigator.storage?.persist?.();

const opener = window.opener as Window | null;
if (Number(location.hash.slice(1)) < BUTTON) {
  say("Get the new button", "This STASH button is out of date. Remove it from the bookmarks bar, then open STASH and drag the new one there.", { done: true });
} else if (opener && top === self) {
  addEventListener("message", (event) => {
    const site = FROM[event.origin];
    if (event.source !== opener || event.data !== "stash-port" || !site || !event.ports[0]) return;
    start(site, event.ports[0]);
  });
  // Says nothing but that it is there. The page it answers to is checked above.
  opener.postMessage("stash-ready", "*");
}
