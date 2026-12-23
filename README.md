# STASH

For everyone who saves things for later and then forgets them. Save any page, from any site, and
STASH sorts it, says what to do first, and brings back a few each week.

One Node process, one SQLite file, one local AI model. No account, no API key, no per-post cost.

## Quick start

You need [Node 24+](https://nodejs.org) (for `node:sqlite`), [Ollama](https://ollama.com) and Chrome.

```bash
ollama pull qwen3:4b
git clone https://github.com/ChaiToast/stash.git
cd stash
npm start
```

The library is at <http://127.0.0.1:3031>. The engine has no npm dependencies, so there is no
install step. Then add the extension:

1. Download `stash-extension.zip` from the [latest release](https://github.com/ChaiToast/stash/releases/latest) and unzip it, or build it (below).
2. `chrome://extensions` → Developer mode → **Load unpacked** → the unzipped folder.
3. On any page, click STASH and press **Save this page**.
4. For old Instagram saves, open `instagram.com/<you>/saved`, click STASH and press
   **Sync Instagram saves**. Keep the tab in front.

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
Any page, Instagram Saved ─► extension ───┐
                                          ├─► POST /api/ingest ─► SQLite (posts)
Instagram data export ─► Import box ──────┘         │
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
  answer is retried alone. If Ollama is down, posts stay queued instead of being marked failed.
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

### No Chrome: import

The engine UI has an **Import saves** panel with two doors:

1. **Instagram export.** Instagram → Settings → Your activity → *Download your information*,
   select **Saved**, download the JSON, and drop `saved_posts.json` into the file input. The
   importer walks the file and keeps only Instagram post/reel URLs.
2. **Paste links.** One URL per line, from any site.

```bash
curl -s -X POST http://127.0.0.1:3031/api/import \
  -H 'content-type: application/json' \
  -d '{"urls":["https://www.instagram.com/p/ABC123/"]}'
```

The account name and save date are kept when the export has them. Exports contain **no captions**,
so expect many `UNCATEGORIZED` rows on this path. The extension sends captions and is the better
door when Chrome is available.

### Chrome extension

To build it from source:

```bash
npm install
npm run extension:build     # apps/extension/dist, for Load unpacked
npm run extension:package   # apps/extension/stash-extension.zip, for a release
```

The engine URL defaults to `http://127.0.0.1:3031`; the user ID and token are only needed if you
set `STASH_TOKEN`. The sync scrolls one screen at a time and keeps posts as they appear. It stops
after 10 seconds at the bottom with nothing new, or 30 if Instagram is still showing a loader, and
says so if it had to give up while loading.

---

## API

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/ingest` | Receive posts, store, queue classification. 202. |
| `POST` | `/api/import` | Import an Instagram export, or `{"urls": []}` from any site. |
| `GET` | `/api/health` | Engine, model, queue, categories. |
| `GET` | `/api/stats` | Totals, category shares, top account/collection/tags. |
| `GET` | `/api/most-saved` | The same breakdown, focused. |
| `GET` | `/api/posts?category=&q=&status=&limit=&offset=` | Library. |
| `GET`/`POST` | `/api/posts/:id` | Read, or set `status` to `new|done|archived`. |
| `GET`/`POST` | `/api/plan` | Read this week's plan, or build it (`{"force":true}` to rebuild). |
| `GET` | `/api/actions` | Checklist for the current ISO week. |
| `POST` | `/api/actions/:id/toggle` | Tick / untick. |
| `POST` | `/api/reclassify` | Requeue rows that failed with an error. |
| `GET` | `/api/queue` | Queue state and pending count. |
| `POST` | `/api/queue/run` | Drain the queue synchronously (debug / manual). |
| `GET` | `/api/runs` | Last 30 ingest / import / plan runs. |

---

## Tested

On an M4 Mac with 16 GB RAM, using made-up captions and a mock Saved page:

- **Sorting:** 20 of 22 labelled saves across all 13 categories landed in the right one, at about
  3.6 s each. Tutorials are sometimes filed as hooks.
- **Sync:** 120 of 120 posts collected on a normal page, with a 4 s stall, with a 12 s stall behind
  a loader, on a page that unloads old posts, and when Saved is opened from inside Instagram.
- **Import and links:** `npm test` covers Instagram exports, pasted links and duplicate handling.

It has not yet been measured on a large real library.

---

## Security

- The engine listens on loopback only and refuses API calls from other websites.
- The extension accepts no messages from web pages, and reads a page only when you press a button.
- Saved text comes from strangers. A page written to trick the sorter can get itself a wrong title or
  category, so check the original before following a next step.

---

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3031` | HTTP port. |
| `HOST` | `127.0.0.1` | Loopback only. Use `0.0.0.0` + `STASH_TOKEN` if a phone must post. |
| `STASH_TOKEN` | empty | If set, every `/api/*` request needs `Authorization: Bearer <token>`. |
| `STASH_MODEL` | `qwen3:4b` | Ollama model used for classification. |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama endpoint. |
| `STASH_BATCH` | `4` | Posts per model call. Higher is not faster and risks cut-off answers. |
| `STASH_DATA` | `apps/engine/data` | SQLite directory. |

---

## Troubleshooting

**`engine offline` in the UI.** The engine is not running. Start it with `npm start`.

**Rows stay `PENDING`.** `curl -s http://127.0.0.1:3031/api/queue`. If `lastError` mentions
Ollama, check `ollama list`, then press **Run classification now**. Posts that failed on their own
are marked `UNCATEGORIZED` with the error; **Reclassify** puts them back.

**Everything is `UNCATEGORIZED`.** The saves have no caption (common with imports) or the model
returned confidence below **0.6**. The category is deliberately not guessed.

**Duplicate rows.** Restart the engine; `dedupeByShortcode()` runs at startup and merges by
shortcode, moving checklist references to the surviving row.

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
  mcp.mjs             read-only search for Claude and other MCP clients
  lib/import.mjs      Instagram export and link reader
  lib/url.mjs         link clean-up, one save per page
  lib/insights.mjs    stats, most-saved, plan, actions
  public/             library UI (no framework, no build)
  data/stash.db       your library (WAL)
apps/extension/
  src/background.ts   scraper → /api/ingest (local mode + legacy Supabase mode)
  src/popup.ts        URL-only local connect
  dist/               load-unpacked build
```
