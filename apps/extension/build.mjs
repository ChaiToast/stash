import * as esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
// The store version works on its own. The other one sends saves to the STASH engine on this computer.
const store = process.argv.includes("--store");
const distDir = join(__dirname, store ? "dist-store" : "dist");
const watch = process.argv.includes("--watch");

const define = { STORE: String(store) };

function copyStaticAssets() {
  if (store) rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });
  mkdirSync(join(distDir, "icons"), { recursive: true });

  const manifest = JSON.parse(readFileSync(join(__dirname, "manifest.json"), "utf8"));
  if (store) {
    manifest.name = "STASH: your saves, sorted";
    manifest.description = "Your Instagram saves and X bookmarks, sorted into a library you can search. Kept in your browser.";
    // Nothing is asked for when installing: each site is allowed when it is turned on.
    delete manifest.host_permissions;
    manifest.optional_host_permissions = ["https://www.instagram.com/*", "https://x.com/*"];
    // The library exists only in this browser, so Chrome must not clear it when the disk fills up.
    manifest.permissions.push("unlimitedStorage");
    // "It sends them to nobody" is held up by Chrome: no request can leave these pages.
    manifest.content_security_policy = {
      extension_pages:
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'",
    };
  }
  writeFileSync(join(distDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  cpSync(join(__dirname, "src/popup.html"), join(distDir, "popup.html"));
  cpSync(join(__dirname, "src/popup.css"), join(distDir, "popup.css"));
  cpSync(join(__dirname, "icons"), join(distDir, "icons"), { recursive: true });
  // One copy of the font in the repository: the library's, with its licence.
  mkdirSync(join(distDir, "fonts"), { recursive: true });
  for (const file of ["anek-latin-latin.woff2", "OFL.txt", ...(store ? ["anek-latin-latin-ext.woff2"] : [])]) {
    cpSync(join(__dirname, "../engine/public/fonts", file), join(distDir, "fonts", file));
  }

  if (store) {
    cpSync(join(__dirname, "src/library.html"), join(distDir, "library.html"));
    cpSync(join(__dirname, "src/library.css"), join(distDir, "library.css"));
    cpSync(join(__dirname, "../engine/public/style.css"), join(distDir, "style.css"));
    cpSync(join(__dirname, "../online/public/online.css"), join(distDir, "online.css"));
    // The headline type of the card people share, with the licence that names both fonts.
    cpSync(join(__dirname, "../../docs/fonts/shrikhand-400-latin.woff2"), join(distDir, "fonts/shrikhand-400-latin.woff2"));
    cpSync(join(__dirname, "../../docs/fonts/OFL.txt"), join(distDir, "fonts/OFL.txt"));
  }

  let popupHtml = readFileSync(join(distDir, "popup.html"), "utf8");
  // The store version has no engine to connect to, so it ships without that form.
  if (store) popupHtml = popupHtml.replace(/\s*<details>[\s\S]*?<\/details>/, "");
  writeFileSync(
    join(distDir, "popup.html"),
    popupHtml.replace('src="popup.ts"', 'src="popup.js"'),
  );
}

const buildOptions = {
  entryPoints: {
    background: join(__dirname, "src/background.ts"),
    content: join(__dirname, "src/content.ts"),
    popup: join(__dirname, "src/popup.ts"),
    ...(store ? { library: join(__dirname, "src/library.ts") } : {}),
  },
  bundle: true,
  outdir: distDir,
  format: "esm",
  target: "chrome120",
  // Leaves out the code of the other version. Names stay readable for the store's reviewers.
  minifySyntax: store,
  sourcemap: watch,
  logLevel: "info",
  define,
};

async function build() {
  copyStaticAssets();

  if (watch) {
    const context = await esbuild.context(buildOptions);
    await context.watch();
    console.log("Watching extension sources...");
    return;
  }

  await esbuild.build(buildOptions);
  console.log(`Extension built to ${distDir}`);
}

build().catch((error) => {
  console.error(error);
  process.exit(1);
});
