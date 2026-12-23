# Releasing STASH

The landing page (`docs/`) links to the `stash-extension.zip` asset on the latest GitHub release,
so publish the code and the release together.

1. Bump `version` in `apps/extension/manifest.json`, `apps/extension/package.json` and `apps/engine/mcp.mjs`.
   If you change `apps/engine/public/labels.js`, copy it to `docs/labels.js`.
2. `npm test && npm run extension:package`
3. Load `apps/extension/dist` in Chrome and sync a real Saved page.
4. Merge to `main` and push. GitHub Pages updates from `docs/`.
5. `gh release create v<version> apps/extension/stash-extension.zip --title "STASH v<version>"`

The iPhone shortcut (`apps/engine/public/save-to-stash.shortcut`) is signed by Apple until
19 January 2028. To renew it, open it in Shortcuts on a Mac and export it with **Anyone** selected.
