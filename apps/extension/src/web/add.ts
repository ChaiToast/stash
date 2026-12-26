/** How to get the STASH button. In front until the first save is there. */
import { getStorage } from "../lib/storage";
import { tally } from "../lib/shelf";

const $ = (id: string) => document.getElementById(id)!;
let asked = location.hash === "#add";

async function show(): Promise<void> {
  const [{ total }, { sites }] = await Promise.all([tally(), getStorage()]);
  const fresh = !total && !sites.instagram.on && !sites.x.on;
  $("add").hidden = !fresh && !asked;
  $("app").classList.toggle("fresh", fresh);
}

$("set-up").addEventListener("click", (event) => {
  event.preventDefault();
  asked = $("add").hidden || !asked;
  void show().then(() => $("add").hidden || $("add").scrollIntoView());
});
// Pressed here, it would do nothing. It belongs in the bookmarks bar.
$("button").addEventListener("click", (event) => {
  event.preventDefault();
  $("button-says").textContent = "Don't click it here. Hold the mouse button down and drag it to the bookmarks bar.";
});
if (/Windows|Linux|CrOS/.test(navigator.userAgent)) $("bar-keys").textContent = "Ctrl + Shift + B";
if (/Android|iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) document.body.classList.add("on-phone");
chrome.storage.onChanged.addListener(() => void show());
await show();
