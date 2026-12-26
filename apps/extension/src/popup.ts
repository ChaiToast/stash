import { DEFAULT_SUPABASE_URL, type ExtensionStorage, type Message } from "./lib/constants";
import { labelSvg } from "../../engine/public/labels.js";
import { SITE_IDS, SITES, type SiteId } from "./lib/sites";
import { goToReader } from "./lib/storage";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = <T = { ok: boolean; error?: string }>(message: Message) =>
  chrome.runtime.sendMessage(message) as Promise<T>;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function button(className: string, text: string, run: () => Promise<unknown>): HTMLButtonElement {
  const el = element("button", className, text);
  el.type = "button";
  el.addEventListener("click", () => {
    el.disabled = true;
    void run().finally(() => {
      el.disabled = false;
    });
  });
  return el;
}

/** Chrome only asks for access to a site from a press, so this runs in the popup. */
async function turnOn(site: SiteId): Promise<void> {
  if (await chrome.permissions.request({ origins: [SITES[site].origin] })) {
    await ask({ type: "TURN_ON", site });
  }
}

function ago(date: string | null): string {
  if (!date) return "";
  const minutes = Math.round((Date.now() - Date.parse(date)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
}

const posts = (n: number) => `${n} ${n === 1 ? "save" : "saves"}`;

function siteRow(site: SiteId, state: ExtensionStorage): HTMLElement {
  const { name, list } = SITES[site];
  const { on, status, checkedAt, added, error } = state.sites[site];
  const job = state.job?.site === site ? state.job : null;
  const row = element("div", "site", "");
  const top = element("div", "top", "");
  top.append(element("h3", "", name));
  row.append(top);
  const say = (text: string, problem = false) => {
    const line = element("p", problem ? "problem" : "small", text);
    line.setAttribute("role", "status");
    row.append(line);
  };

  if (job && job.mode !== "new") {
    top.append(button("link", "Stop", () => ask({ type: "STOP" })));
    if (job.waiting === "login") say(`Sign in to ${name} in the open tab. STASH carries on by itself.`, true);
    else if (job.waiting === "engine") say(`Waiting at ${posts(job.found)}. Start STASH, and reading goes on by itself.`, true);
    else if (job.waiting) say(`In the ${name} tab, open your profile and then ${list}.`, true);
    else if (job.paused) say(`Paused at ${posts(job.found)}. ${name} only loads more while its tab is in front.`, true);
    else say(job.found ? `Reading: ${posts(job.found)} so far. Keep that tab in front.` : `Opening your ${list} page.`);
    if (job.found || job.waiting) row.append(button("quiet", `Go to the ${name} tab`, () => goToReader(job)));
    return row;
  }
  // A second full read would end the one that is running.
  const busy = state.job?.mode === "all" ? SITES[state.job.site].name : null;
  if (!on) {
    if (busy) {
      say(`Turn this on when ${busy} has been read.`);
      return row;
    }
    // One clear place to begin. The second site waits until the first is on.
    const first = site === SITE_IDS[0] || SITE_IDS.some((id) => state.sites[id].on);
    if (first) {
      say(`Opens your ${list} page in a new tab and scrolls to the end by itself. Keep that tab in front until your library opens. A long list takes a few minutes.`);
      say("After that, it looks for new saves every half hour in a background tab.");
    } else say(`Reads your ${list} page in the same way.`);
    row.append(button(first ? "primary" : "quiet", STORE ? `Agree and turn on for ${name}` : `Turn on for ${name}`, () => turnOn(site)));
    return row;
  }

  top.append(button("link", "Turn off", () => ask({ type: "TURN_OFF", site })));
  const again = (text: string) => {
    if (!busy) row.append(button("quiet", text, () => turnOn(site)));
  };
  if (state.sites[site].who) say(`For @${state.sites[site].who}`);
  if (job) say("Checking now, in a background tab.");
  else if (status === "signed-out") {
    say(`You're signed out of ${name} in this browser, so new saves aren't coming in.`, true);
    again("Sign in");
  } else if (status === "unfinished") {
    // An older engine gets nothing until the end of the list.
    const kept = STORE || added > 0;
    say(`Reading stopped before the end. ${kept ? "What it found is in your library, and older" : "Older"} saves are missing.`, true);
    again("Finish reading");
  } else if (status === "gap") {
    say("You saved more than one page since the last check, so some may be missing.", true);
    again("Read them all");
  } else if (status === "empty") {
    say(`Nothing found on your ${list} page. If you do have saves there, ${name} may have changed its page.`, true);
    again("Try again");
  } else if (status === "other") {
    say(`${error ?? "Another account is signed in."} To change accounts, turn ${name} off and on again.`, true);
  } else if (status === "error") {
    say(error ?? "The last check failed.", true);
    again("Try again");
  } else {
    say(`Checked ${ago(checkedAt)}, ${added ? `${added} new` : "nothing new"}.${error ? ` ${error}` : ""}`);
    // A site can stop in the middle and look finished, and only its owner knows how long the list is.
    if (!busy) row.append(button("link", "Saves missing? Read the whole list again", () => turnOn(site)));
  }
  return row;
}

let drawn = "";
async function draw(): Promise<void> {
  const state = await ask<ExtensionStorage>({ type: "GET_STATE" });
  $("engine-down").hidden = !state.engineDown;
  // Only while there is nothing to manage yet, and only with room for it.
  $("welcome").hidden = !STORE || !document.body.classList.contains("page") || SITE_IDS.some((id) => state.sites[id].on);
  $("check").hidden = Boolean(state.job) || !SITE_IDS.some((id) => state.sites[id].on);

  // Rebuilding a row takes the keyboard focus with it, so only do it when something changed.
  const now = JSON.stringify([state.sites, state.job && { ...state.job, at: 0 }]);
  if (now === drawn) return;
  drawn = now;
  $("sites").replaceChildren(...SITE_IDS.map((id) => siteRow(id, state)));
  if (!STORE && !document.activeElement?.closest("details")) {
    $<HTMLInputElement>("engine-url").value = state.supabaseUrl ?? DEFAULT_SUPABASE_URL;
    $<HTMLInputElement>("user-id").value = state.userId ?? "";
    $<HTMLInputElement>("access-token").value = state.supabaseAccessToken ?? "";
  }
}

const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

$("save").addEventListener("click", async () => {
  const tab = await activeTab();
  if (!tab?.id) return;
  const save = $<HTMLButtonElement>("save");
  save.disabled = true;
  save.textContent = "Saving...";
  const result = await ask<{ ok: boolean; already?: boolean; error?: string }>({
    type: "SAVE_PAGE",
    tabId: tab.id,
  }).catch(() => null);
  save.disabled = false;
  save.textContent = "Save this page";
  const message = $("save-message");
  message.textContent = result?.ok
    ? result.already
      ? "Already in your library."
      : STORE
        ? "Saved in your library."
        : "Saved. It will be sorted in a few seconds."
    : (result?.error ?? "Could not save this page.");
  message.className = result?.ok ? "small" : "problem";
});

$("library").addEventListener("click", async () => {
  const state = await ask<ExtensionStorage>({ type: "GET_STATE" });
  await chrome.tabs.create({ url: STORE ? chrome.runtime.getURL("library.html") : state.dashboardUrl });
});

$("check").addEventListener("click", () => void ask({ type: "CHECK_NOW" }));

if (STORE) {
  document.querySelector("details")?.remove();
  $("disclosure").hidden = false;
} else $("save-auth").addEventListener("click", async () => {
  const supabaseUrl = $<HTMLInputElement>("engine-url").value.trim() || DEFAULT_SUPABASE_URL;
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(supabaseUrl);
  const userId = $<HTMLInputElement>("user-id").value.trim() || (local ? "local" : "");
  const token = $<HTMLInputElement>("access-token").value.trim() || (local ? "local" : "");
  const ready = Boolean(userId && token);
  if (ready) await ask({ type: "SAVE_AUTH", supabaseUrl, supabaseAccessToken: token, userId });
  $("auth-message").textContent = ready
    ? "Connection saved."
    : "A hosted engine needs a user ID and an access token.";
});

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") void draw();
});

// As a page of its own there is no other page to save.
void chrome.tabs.getCurrent().then((tab) => {
  $("save-section").hidden = Boolean(tab);
  document.body.classList.toggle("page", Boolean(tab));
  drawn = "";
  void draw();
});
if (STORE) {
  // Static drawings. Nothing from a save ever goes through innerHTML.
  $("labels").innerHTML = ["RECIPE", "TRAVEL", "TOOL", "LIFE_ADVICE", "AESTHETIC", "WORKOUT"].map((kind) => labelSvg(kind)).join("");
}
