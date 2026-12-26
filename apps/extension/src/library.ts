import { KINDS } from "../../engine/public/labels.js";
import { shelf, toast } from "../../engine/public/shelf.js";
import { siteOf } from "../../engine/lib/url.mjs";
import { COLOURS, copyCard, drawCard, HOME, saveCard, type Colour } from "./lib/card";
import { fromCsv } from "./lib/copy";
import type { Kind } from "./lib/rules";
import { SITE_IDS, SITES, type SiteId } from "./lib/sites";
import { getStorage, goToReader, patchStorage } from "./lib/storage";
import { asCsv, bringBack, change, library, sortAgain, tally, type Save, type View } from "./lib/shelf";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SITE_NAMES: Record<string, string> = { "instagram.com": "Instagram", "x.com": "X" };

// ---------------------------------------------------------------------------
// A list that is being read, or was left half read
// ---------------------------------------------------------------------------

type Notice = { says: string; button: string; press: () => Promise<unknown> };

async function notice(): Promise<Notice | null> {
  const { job, sites } = await getStorage();
  if (job?.mode === "all") {
    const { name } = SITES[job.site];
    return {
      says: job.waiting === "login"
        ? `Sign in to ${name} in its tab. Reading starts by itself.`
        : job.waiting
          ? `Open your ${SITES[job.site].list} page in the ${name} tab. Reading starts by itself.`
          : `Reading ${name}: ${job.found} ${job.found === 1 ? "save" : "saves"} so far. It only goes on while the ${name} tab is in front.`,
      button: `Go to the ${name} tab`,
      press: () => goToReader(job),
    };
  }
  const half = SITE_IDS.find((id: SiteId) => sites[id].on && sites[id].status === "unfinished");
  return half
    ? {
        says: WEB
          ? `Not every ${SITES[half].name} save is here yet. Open your ${SITES[half].list} page and press the STASH button until it says Done.`
          : `Reading ${SITES[half].name} stopped before the end. Older saves are missing.`,
        button: WEB ? `Open ${SITES[half].name}` : "Finish reading",
        press: () => chrome.runtime.sendMessage({ type: "READ_ALL", site: half }),
      }
    : null;
}

let press: Notice["press"] | null = null;
async function showNotice(): Promise<void> {
  const now = await notice();
  $("reading").hidden = !now;
  press = now?.press ?? null;
  // A screen reader says it again when it is written again.
  if (now && $("reading-says").textContent !== now.says) $("reading-says").textContent = now.says;
  if (now) $("reading-do").textContent = now.button;
}
$("reading-do").addEventListener("click", () => void press?.());
let again: ReturnType<typeof setTimeout> | undefined;
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area !== "local") return;
  void showNotice();
  // The page of the version without an extension is often open while its small window reads.
  if (WEB) {
    clearTimeout(again);
    again = setTimeout(() => void load(), 1000);
  }
});

/** Goes up when the rules learn new kinds, so that a library from before gets them too. */
const SORTER = 2;
if ((await getStorage()).sortedWith !== SORTER) {
  await sortAgain();
  await patchStorage({ sortedWith: SORTER });
}

let anyOn = false;
const { load } = shelf({
  source: {
    library: async (view: View) => {
      const [found, { sites }] = await Promise.all([library(view), getStorage()]);
      anyOn = SITE_IDS.some((id) => sites[id].on);
      $("share").hidden = !found.kinds.some((one) => one.category !== "UNCATEGORIZED");
      return { ...found, anyOn };
    },
    change: (id: number, to: Partial<Pick<Save, "status" | "category">>) => change(id, to),
    async erase() {
      const answer = (await chrome.runtime.sendMessage({ type: "ERASE" })) as { ok: boolean; error?: string };
      if (!answer?.ok) throw new Error(answer?.error ?? "That did not work. Try again.");
    },
  },
  words: {
    get empty() {
      return anyOn
        ? "Saves appear here as STASH reads them."
        : WEB ? "Press the STASH button on your Instagram or X page, and your saves appear here." : "Open Automatic saves above, turn on Instagram or X, and your saves come in by themselves.";
    },
    given: "What it says",
    open: (save: Save) => (SITE_NAMES[siteOf(save.url)] ? `Open on ${SITE_NAMES[siteOf(save.url)]}` : `Open ${siteOf(save.url)}`),
    where: (save: Save) => (save.caption ? "" : "This post came without any text. Open it to see what it is."),
  },
  onClosed(why: string) {
    $("closed-why").textContent = `${why} Restart ${WEB ? "the browser" : "Chrome"} and try again.`;
  },
  onErased() {
    toast("Everything is deleted.");
    void load();
  },
});

function download(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

$("copy").addEventListener("click", async () => {
  // The first character tells Excel that the file is UTF-8.
  download(new Blob(["\uFEFF", await asCsv()], { type: "text/csv" }), "stash-library.csv");
});

$("back").addEventListener("click", () => $("back-file").click());
$<HTMLInputElement>("back-file").addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const added = await bringBack(fromCsv(await file.text(), Object.keys(KINDS)));
    toast(added ? `${added} ${added === 1 ? "save is" : "saves are"} back.` : "Everything in that copy is already here.");
    await load();
  } catch (error: unknown) {
    toast(error instanceof Error ? error.message : "That file could not be read.");
  }
});

// ---------------------------------------------------------------------------
// The picture to share: numbers only, and never without being seen first
// ---------------------------------------------------------------------------

/** What someone is looking for at work or for their health is nobody's business unless they say so. */
const PRIVATE_FIRST: Kind[] = ["JOB", "LIFE_ADVICE"];
const hidden = new Set<Kind>(PRIVATE_FIRST);

async function showCard(): Promise<void> {
  const [numbers, { cardColour }] = await Promise.all([tally(), getStorage()]);
  const colour = cardColour && cardColour in COLOURS ? (cardColour as Colour) : "red";
  $("card-colours").hidden = !cardColour;
  const kinds = numbers.kinds.filter((one) => one.kind !== "UNCATEGORIZED");
  await drawCard($<HTMLCanvasElement>("card"), {
    total: numbers.total,
    used: numbers.used,
    kinds: kinds.filter((one) => !hidden.has(one.kind)).slice(0, 8),
  }, colour);
  $("card-swatches").replaceChildren(
    ...(Object.keys(COLOURS) as Colour[]).map((id) => {
      const { name, ground, line } = COLOURS[id];
      const row = document.createElement("label");
      const dot = document.createElement("input");
      dot.type = "radio";
      dot.name = "card-colour";
      dot.value = id;
      dot.checked = id === colour;
      dot.style.setProperty("--swatch", ground);
      dot.style.setProperty("--swatch-line", line);
      dot.addEventListener("change", async () => {
        await patchStorage({ cardColour: id });
        await showCard();
        $("card-swatches").querySelector<HTMLInputElement>(`[value="${id}"]`)?.focus();
      });
      row.append(dot, name);
      return row;
    }),
  );
  $("card-kinds").replaceChildren(
    ...kinds.map(({ kind }) => {
      const row = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !hidden.has(kind);
      box.addEventListener("change", () => {
        if (box.checked) hidden.delete(kind);
        else hidden.add(kind);
        void showCard().then(() => ($("card-kinds").querySelector<HTMLInputElement>(`[value="${kind}"]`))?.focus());
      });
      box.value = kind;
      row.append(box, KINDS[kind].name);
      return row;
    }),
  );
}

/**
 * The first card brings the other colours with it. It does not ask whether the card was posted: Instagram and X
 * do not allow giving people something for a post, and STASH could not know.
 */
async function made(what: string): Promise<void> {
  const first = !(await getStorage()).cardColour;
  if (first) await patchStorage({ cardColour: "red" });
  await showCard();
  $("card-done").textContent = first ? `${what} Thank you for making one. Here are three more colours for it.` : what;
}

$("share").addEventListener("click", async () => {
  $("card-done").textContent = "";
  await showCard();
  $<HTMLDialogElement>("card-ask").showModal();
});
$("card-close").addEventListener("click", () => $<HTMLDialogElement>("card-ask").close());
const card = () => $<HTMLCanvasElement>("card");
const savePicture = async () => download(await saveCard(card()), "what-i-saved.png");
const copyPicture = () => copyCard(card()).then(() => true, () => false);

$("card-save").addEventListener("click", async () => {
  await savePicture();
  await made("Saved in your Downloads. For Instagram, send it to your phone and add it to your story.");
});
$("card-copy").addEventListener("click", async () => {
  if (await copyPicture()) await made("Copied. Paste it into a post.");
  else $("card-done").textContent = "Chrome didn't allow copying. Save the picture instead.";
});
$("card-x").addEventListener("click", async () => {
  // X takes no picture from a link, so the picture travels by the clipboard, or by a file if that is not allowed.
  const copied = await copyPicture();
  if (!copied) await savePicture();
  await made(copied ? "The picture is copied. Paste it into the post on X." : "The picture is in your Downloads. Add it to the post on X.");
  const text = "I counted everything I've saved. What did you save?";
  await chrome.tabs.create({ url: `https://x.com/intent/post?${new URLSearchParams({ text, url: `https://${HOME}/chrome.html` })}` });
});

await showNotice();
await load();
void chrome.runtime.sendMessage({ type: "SEEN" });
