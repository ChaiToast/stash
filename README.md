# STASH

For everyone who saves things for later and then forgets them. Save any page, from any site, and
STASH sorts it, says what to do first, and brings back a few each week.

One Node process, one SQLite file and, if you want it, one local AI model. No account, no API key, no per-post cost.

**Only want to use it?** [Open STASH](https://chaitoast.github.io/stash/app/) and drag its button to your bookmarks bar.
There is nothing to install. The [Chrome extension](https://chaitoast.github.io/stash/install.html) does the same and also checks
for new saves by itself. Both keep your library in the browser and need nothing else.

The rest of this page is about the version that runs on your own computer, with a library you can open on your phone.

## Quick start

You need [Node 24+](https://nodejs.org) (for `node:sqlite`) and Chrome.

```bash
git clone https://github.com/ChaiToast/stash.git
cd stash
npm start
```

STASH sorts by the words in each save. For better sorting and a first step for each one, install
[Ollama](https://ollama.com) and run `ollama pull qwen3:4b`. It can be added at any time: the AI goes over
what the words sorted and leaves alone anything you moved yourself.

The library is at <http://127.0.0.1:3031>. The engine has no npm dependencies, so there is no
install step. Then add the extension:

1. In the `stash` folder, run `npm install` and `npm run extension:build`. The download in the v0.1.0 release is too old for this version.
2. `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/dist`.
3. STASH opens a page: turn on **Instagram**, **X** or both. The toolbar icon shows the same buttons. If you're signed out, sign in when the page
   opens. Leave that tab in front while it reads your old saves.

From then on, save or bookmark in either app as usual, on any device. While Chrome is open, STASH
checks every half hour in a background tab and sorts what is new. **Save this page** works on
any other site.

The extension is optional. The table under [Without a browser extension](#without-a-browser-extension)
shows what works on its own. It also starts in Opera and Comet, which are built on Chromium.

## On your phone

Everything is off until you turn it on in **Phone and settings** at <http://127.0.0.1:3031>.

| You want to | Use | Works |
|---|---|---|
| Save from an iPhone's share menu | The *Save to STASH* shortcut | Anywhere, even while the Mac is asleep. Needs a Mac and iCloud Drive |
| Browse, search and paste links on any phone | A one-time code or QR code | On the same Wi-Fi, while the computer is awake |
| All of that away from home, encrypted, plus Android's share menu and an offline copy | [Tailscale](https://tailscale.com) | Anywhere, while the computer is awake |

- **iPhone shortcut.** It adds each shared link to `stash-inbox.txt` in the Shortcuts folder of your
  iCloud Drive. The engine reads that file every 15 seconds and never writes to it. The file may be
  cleared at any time.
- **Phone page.** It uses port 3032. Codes last ten minutes and connect one phone. A connected phone
  can read, save, move and tick off saves; settings, imports and other phones stay on the computer.
- **Tailscale.** Turn on HTTPS certificates in your tailnet, then run `tailscale serve --bg 3032`.
  Tailscale's certificates are listed publicly, and that includes your computer's name on the network.
- **Links with no text.** The computer opens the public page once for its title or caption. Public
  Instagram and X posts give their text without a login. Private and deleted ones give
  nothing, so they stay unsorted unless you add a note or pick a kind yourself.

## Use it from Claude

With the engine running:

```bash
claude mcp add --scope user stash -- node "$(pwd)/apps/engine/mcp.mjs"
```

Then ask for "the video repo I saved" or "hooks from my stash". Any MCP client that can run a
local command works. The connection is read-only. Saves that Claude looks up are sent to Claude as
part of your conversation; everything else stays on your computer.

---

## What runs now

```
Instagram Saved, X Bookmarks,
any page ─► extension ────────────────────┐
                                          ├─► POST /api/ingest ─► SQLite (posts)
Instagram data export ─► Import box ──────┤         │
Phone page, iPhone inbox file ────────────┘         │
                                                    ▼
                                      background queue, batch of 4
                                                    │
                                      Ollama qwen3:4b, JSON schema
                                                    │
                                category · confidence · title · summary · tags
                                                    │
                     most-saved ── weekly plan ── checklist ── library UI
```

- **Receiving end:** `POST /api/ingest` returns **202 immediately**; classification continues in
  the background. The browser never waits for the model.
- **Classification:** `qwen3:4b` with a *JSON schema* (`format: <schema>`), not bare `"json"`.
  Qwen3 echoed its prompt under the loose format and returned reasoning under a plain prompt.
- **Batches:** four posts at a time, captions trimmed to 900 characters. A post missing from the
  answer is retried alone. Without Ollama or its model, `lib/words.mjs` sorts by the words
  in the save, the same rules the store extension uses. Those rows have `by: "words"` in `data`, and the AI goes over
  them within 15 seconds of appearing.
- **Deduplication:** a post is identified by its shortcode, so `/p/abc/`, `/reel/abc/`,
  `/user/p/abc/` and a trailing slash are one row. A startup pass cleans older duplicates.
- **Most saved:** SQL over the categories, with share percentages and top account/collection/tags.
- **Plan:** deterministic SQL, three actions: a job post from the last three weeks, a save untouched
  for two weeks or more, then your most-saved categories. Posts the model marked as not actionable, such as jokes,
  are skipped. The model never chooses a film or book that was never saved.
- **Checklist:** ticking an action also marks its source post `done`.

---

## Keep it running (macOS, optional)

`npm start` runs the engine in the foreground. To start it at login, create a launchd agent that
runs `node <path>/apps/engine/server.mjs`, then restart it after an update with:

```bash
launchctl kickstart -k gui/$(id -u)/<your.agent.label>
```

Health check:

```bash
curl -s http://127.0.0.1:3031/api/health
```

---

## Getting saves in

### Without a browser extension

| | Instagram | X |
|---|---|---|
| New saves | Share the post to *Save to STASH*, or paste its link | The same |
| Old saves | Instagram export | One at a time, or the extension |
| Text that arrives | The caption and account of a public post | The post and its author, cut short if long |
| Nothing arrives for | Private and deleted posts | Protected and deleted posts |

**Phone and settings** has a **Bring in old saves** section with two ways in:

1. **Instagram export.** Instagram → Settings → Your activity → *Download your information*,
   select **Saved**, download the JSON, and drop `saved_posts.json` into the file input. The
   importer walks the file and keeps only Instagram post/reel URLs.
2. **Paste links.** One URL per line, from any site.

```bash
curl -s -X POST http://127.0.0.1:3031/api/import \
  -H 'content-type: application/json' \
  -d '{"urls":["https://www.instagram.com/p/ABC123/"]}'
```

The account name and save date are kept when the export has them. Exports contain **no captions**, so
the engine opens each public page once, four at a time, as it sorts. If Instagram stops answering
partway, press **Try unsorted saves again** later.

### Automatic saves (the extension)

| | |
|---|---|
| First read | The whole list, in a tab you can see. It pauses if you switch away, because the sites stop loading. Each save goes to your library as it is found. If the tab closes, or you press Stop, what was found stays and **Finish reading** gets the rest. |
| Checks | Every 30 minutes while Chrome is open, and just after Chrome starts. One background tab per site, first page only, then it closes. |
| Needs you when | A site signs you out, or you saved more than one page between checks. The toolbar icon shows **!** and the popup says what to do. |
| Never does | Press anything on the site, call its API, or read cookies or passwords. |

A save removed on Instagram or X stays in the library, and one you put away stays put away. Only the
extension's own popup can start a first read. X access is asked for when you turn X on.

Both sites restrict automated reading in their terms. STASH reads your own list slowly, in your own
browser, but they could still limit an account for it.

Instagram's Saved grid often has only automatic picture text ("May be an image of..."), so the engine
reads the caption from the public page here too.

To build it from source:

```bash
npm install
npm run extension:build     # apps/extension/dist, for Load unpacked
npm run extension:package   # apps/extension/stash-extension.zip, for a release
npm run extension:store     # the version that needs no engine, for the Chrome Web Store
npm run web:build           # the version with nothing to install: docs/app
npm run extension:download  # the store version, for docs/install.html: docs/stash-for-chrome.zip
```

The engine URL defaults to `http://127.0.0.1:3031`; the user ID and token are only needed if you
set `STASH_TOKEN`. The first read scrolls one screen at a time and keeps posts as they appear. At the
bottom it scrolls up and down again to ask for what did not load, and stops after 20 seconds with nothing
new, or later on a slow connection. If a site is still showing a loader after 30, or the connection is
gone, the read counts as unfinished. It reads only the account that was signed in the first time.

Every few seconds, the extension sends what it found to the engine. The extension keeps no copy of your
saves. If the engine stops during the first read, the read waits. Start the engine within 10 minutes and
it goes on. After that, start the engine and press **Finish reading**.

After an update, restart the engine and reload the extension. An older engine still works, but it gets the
list only when the read reaches the end, so a read that stops early keeps nothing.

---

## API

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/ingest` | Receive posts, store, queue classification. 202. |
| `POST` | `/api/list` | Receive part of a saved list, newest first: `{"posts": [], "above": []}`. `above` holds the links just before it in the list, nearest first. 202. |
| `POST` | `/api/sync` | The extension reports how its last check went. Shown in `/api/stats`. |
| `POST` | `/api/import` | Import an Instagram export, or `{"urls": []}` from any site. |
| `GET` | `/api/health` | Engine, model, queue, categories. |
| `GET` | `/api/stats` | Totals, category shares, top account/collection/tags. |
| `GET` | `/api/most-saved` | The same breakdown, focused. |
| `GET` | `/api/posts?category=&q=&status=&limit=&offset=` | Library. |
| `GET`/`POST` | `/api/posts/:id` | Read, or set `status` (`new`, `done`, `archived`) or `category`. |
| `GET`/`POST` | `/api/plan` | Read this week's plan, or build it (`{"force":true}` to rebuild). |
| `GET` | `/api/actions` | Checklist for the current ISO week. |
| `POST` | `/api/actions/:id/toggle` | Tick / untick. |
| `POST` | `/api/reclassify` | Requeue rows that failed with an error. |
| `GET` | `/api/queue` | Queue state and pending count. |
| `POST` | `/api/queue/run` | Drain the queue synchronously (debug / manual). |
| `GET` | `/api/runs` | Last 30 ingest / import / plan runs. |
| `POST` | `/api/save` | Save shared text: `{"text", "title", "note"}`. |
| `GET`/`POST` | `/api/phone` | Phone settings: `{"door": bool, "inbox": bool}`. |
| `POST` | `/api/phone/code` | Make a one-time code. |
| `POST` | `/api/phone/devices/:id/remove` | Disconnect a phone. |

---

## Tested

On an M4 Mac with 16 GB RAM, using made-up captions and stand-in Instagram and X sites:

- **Sorting:** 20 of 22 labelled saves across all 13 categories landed in the right one, at about
  3.6 s each. Tutorials are sometimes filed as hooks.
- **Automatic saves:** in Chromium, for each site: signing in partway, 60 of 60 old saves, pausing when
  the tab is hidden, then 2 of 2 new saves from a background tab that never came to the front. Also a
  closed tab, a switched account, a sign-out, an empty page, and the engine being off.
- **Background tabs:** Instagram's real public profile grid loads in a hidden tab without a login.
- **Real public posts:** links to Instagram and X posts, sent through the inbox file, the import box and
  the phone page, arrived with their text and were sorted. The posts were public ones, not from a
  signed-in account.
- **Import and links:** `npm test` covers Instagram exports, pasted links and duplicate handling.

- **Phone:** `npm test` starts an engine and checks codes, what a phone may reach, saving, the inbox
  file, malformed requests and the block on private addresses. Offline use and Android sharing were
  checked in a simulated phone browser.

The script that reads the page has been run on a real signed-in Instagram account: 1,317 saves in five minutes, in
order, with 1,309 pictures.

Not yet tested: the whole extension on a real account, anything on a real X account, sharing from a real iPhone or Android phone, and the Tailscale route.

The store version read a real library of 1,312 saves, copied from the engine onto a stand-in Instagram page, in
about a minute. Its word rules now sort about three out of four. Where both chose a kind, the rules and the AI
agreed on 73% of the half that was not used for tuning. That leaves out the four newest groups (music, news, photos and
funny), which the AI did not have yet. With them it is 66%.

---

## Security

- The library listens on loopback only and refuses API calls from other websites.
- Phone access is a separate port, closed by default. On home Wi-Fi it is plain HTTP, so someone on
  that network with the right tools could read the traffic. Use Wi-Fi you trust, or Tailscale.
- Phone keys are stored as hashes. Disconnecting a phone takes effect at once.
- When the engine opens a saved page it refuses private and local addresses, also after redirects.
- The extension accepts no messages from web pages, and reads only pages you save
  and the lists you turn on.
- Saved text comes from strangers. A page written to trick the sorter can get itself a wrong title or
  category, so check the original before following a next step.

---

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3031` | HTTP port. |
| `HOST` | `127.0.0.1` | Loopback only. For phones, use the settings page instead of changing this. |
| `STASH_TOKEN` | empty | If set, every `/api/*` request needs `Authorization: Bearer <token>`. |
| `STASH_MODEL` | `qwen3:4b` | Ollama model used for classification. |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama endpoint. |
| `STASH_BATCH` | `4` | Posts per model call. Higher is not faster and risks cut-off answers. |
| `STASH_PHONE_PORT` | `3032` | Port for connected phones. |
| `STASH_INBOX` | iCloud Drive, Shortcuts folder | File the iPhone shortcut adds links to. |
| `STASH_DATA` | `apps/engine/data` | SQLite directory. |

---

## Troubleshooting

**`engine offline` in the UI.** The engine is not running. Start it with `npm start`.

**The AI does not sort.** `curl -s http://127.0.0.1:3031/api/queue`. `ai` is `false` when Ollama or the model is
missing: open Ollama and check `ollama list`. Until then saves are sorted by their words. Posts that failed on their own
are marked `UNCATEGORIZED` with the error; **Try unsorted saves again** puts them back.

**Everything is `UNCATEGORIZED`.** The saves have no caption (private or deleted posts) or the model
returned confidence below **0.6**. The category is deliberately not guessed.

**Duplicate rows.** Restart the engine; `dedupeByShortcode()` runs at startup and merges by
shortcode, moving checklist references to the surviving row.

**The phone page does not open.** Check that both are on the same Wi-Fi, not a guest network. If the
`.local` address fails, use the numbered one shown under the code. If the Mac firewall is on, allow
incoming connections for `node`.

**iPhone saves do not arrive.** Look for `stash-inbox.txt` in iCloud Drive, Shortcuts. If settings
says macOS blocked the file, allow `node` under Privacy & Security, Files & Folders.

**Port already in use.** `lsof -nP -iTCP:3031 -sTCP:LISTEN`.

---

## Legacy stack (not running)

`apps/web` (Next.js), `supabase/` (Edge Function + Anthropic) and the original quick start are
kept for reference. They require Docker, the Supabase CLI and an Anthropic key, and are **not**
part of the working path. Do not start them to debug the current engine. The old
dashboard's one-click "Connect extension" button no longer works; the extension now ignores messages
from web pages.

## File map

```
apps/engine/
  server.mjs          HTTP API + static UI
  lib/db.mjs          node:sqlite schema, ingest, dedupe, queue rows
  lib/classify.mjs    Ollama client, JSON schema, confidence floor, queue
  lib/words.mjs       sorting without an AI, shared with the extension
  mcp.mjs             read-only search for Claude and other MCP clients
  lib/import.mjs      Instagram export and link reader
  lib/url.mjs         link clean-up, one save per page
  lib/phone.mjs       codes, connected phones, iPhone inbox file
  lib/fetchpage.mjs   page titles for bare links, public addresses only
  lib/qr.mjs          QR codes, no dependency
  lib/insights.mjs    stats, most-saved, plan, actions
  public/             library UI (no framework, no build)
  data/stash.db       your library (WAL)
apps/extension/
  src/background.ts   scraper → /api/ingest (local mode + legacy Supabase mode)
  src/popup.ts        URL-only local connect
  dist/               load-unpacked build
```

## Licence

Copyright (C) 2026 ChaiToast. STASH is free software under the [GNU AGPL, version 3 only](LICENSE)
(`AGPL-3.0-only`), without any warranty. If you share a changed version, or let people use one over a network, you must
offer them its source code under the same licence. The licence does not cover the STASH name.

The fonts have their own licence, the [SIL Open Font License](docs/fonts/OFL.txt). The posts shown in the demo
and the store pictures belong to the people who made them and are not covered either.
