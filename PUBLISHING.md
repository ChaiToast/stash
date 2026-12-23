# Releasing STASH

The landing page (`docs/`) links to the `stash-extension.zip` asset on the latest GitHub release,
so publish the code and the release together.

1. Bump `version` in `apps/extension/manifest.json` and `apps/extension/package.json`.
2. `npm test && npm run extension:package`
3. Load `apps/extension/dist` in Chrome and sync a real Saved page.
4. Merge to `main` and push. GitHub Pages updates from `docs/`.
5. `gh release create v<version> apps/extension/stash-extension.zip --title "STASH v<version>"`
