# Releasing STASH

The landing page (`docs/`) links to the `stash-extension.zip` asset on the latest GitHub release,
so publish the code and the release together.

1. Bump `version` in `apps/extension/manifest.json`, `apps/extension/package.json` and `apps/engine/mcp.mjs`.
   If you change `apps/engine/public/labels.js`, copy it to `docs/labels.js`.
2. `npm test && npm run extension:package`
3. Load `apps/extension/dist` in Chrome and turn on a real Instagram and X account.
4. Merge to `main` and push. GitHub Pages updates from `docs/`.
5. `gh release create v<version> apps/extension/stash-extension.zip --title "STASH v<version>"`

## Chrome Web Store

The store version is the same extension built with its own library, so it needs neither the engine
nor Ollama. It is built apart from the other one, into `apps/extension/dist-store`.

1. Raise `version` in `apps/extension/manifest.json`. The store refuses a version it has seen.
2. `npm test && npm run extension:store`
3. Load `apps/extension/dist-store` in Chrome and turn on a real Instagram and X account.
4. Push `docs/chrome.html`, `docs/privacy.html` and the files they show first: the listing links to both.
5. Upload `apps/extension/stash-chrome-web-store.zip` in the
   [developer dashboard](https://chrome.google.com/webstore/devconsole) and fill in the fields from
   `apps/extension/store/LISTING.md`.
6. Once it is approved, put the store link in `docs/chrome.html`. A comment marks the place.

The privacy policy, the listing, `docs/chrome.html` and the text above the "Turn on" buttons must say
the same thing. Change all of them when the extension starts to read or keep something new.

The iPhone shortcut (`apps/engine/public/save-to-stash.shortcut`) is signed by Apple until
19 January 2028. To renew it, open it in Shortcuts on a Mac and export it with **Anyone** selected.
