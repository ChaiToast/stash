import * as esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
// The store version works on its own. The other one sends saves to the STASH engine on this computer.
const store = process.argv.includes("--store");
const distDir = join(__dirname, store ? "dist-store" : "dist");
const watch = process.argv.includes("--watch");

// The version with nothing to install: a web page, and a button for the bookmarks bar that has the reader in it.
const web = process.argv.includes("--web");
const APP = process.env.STASH_APP || "https://chaitoast.github.io/stash/app/";
const define = { STORE: String(store || web), WEB: String(web), APP: JSON.stringify(APP), BUTTON: "2" };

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

/** npm run build:web → docs/app/, which GitHub Pages serves as it is. */
async function buildWeb() {
  const out = process.env.STASH_OUT || join(__dirname, "../../docs/app");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "fonts"), { recursive: true });
  const options = { bundle: true, format: "esm", target: "chrome120", minifySyntax: true, logLevel: "info", define: { ...define, chrome: "stashChrome" } };
  await esbuild.build({ ...options, outdir: out, entryPoints: { library: join(__dirname, "src/web/library.ts"), read: join(__dirname, "src/web/read.ts") } });
  const button = await esbuild.build({ ...options, format: "iife", minify: true, write: false, entryPoints: [join(__dirname, "src/web/button.ts")] });
  const href = `javascript:${encodeURIComponent(button.outputFiles[0].text.trim())}`;

  // The same promise as in the extension, held up by the browser: no request can leave these pages.
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'" />
    <meta name="referrer" content="no-referrer" />`;
  let page = readFileSync(join(__dirname, "src/library.html"), "utf8");
  const put = (from, to) => {
    if (!page.includes(from)) throw new Error(`library.html no longer has: ${from}`);
    page = page.replace(from, () => to);
  };
  put('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${policy}`);
  put('href="icons/icon48.png"', 'href="../icon.png"');
  put('<link rel="stylesheet" href="library.css" />', '<link rel="stylesheet" href="library.css" />\n    <link rel="stylesheet" href="web.css" />');
  put('href="popup.html">Automatic saves', 'href="#add">Add saves');
  put('<div id="app" hidden>', `${readFileSync(join(__dirname, "src/web/add.html"), "utf8").replace("BUTTON_HREF", () => href)}      <div id="app" hidden>`);
  put("Removing STASH from Chrome deletes it, so save a copy first if you want to keep it.", "Clearing your browsing data deletes it, so save a copy now and then.");
  put("automatic saves are turned off, and STASH gives up its access to Instagram and X.", "and STASH forgets which accounts it read.");
  writeFileSync(join(out, "index.html"), page);
  writeFileSync(join(out, "read.html"), readFileSync(join(__dirname, "src/web/read.html"), "utf8").replace("POLICY", () => policy));
  cpSync(join(__dirname, "src/library.css"), join(out, "library.css"));
  cpSync(join(__dirname, "src/web/web.css"), join(out, "web.css"));
  cpSync(join(__dirname, "../engine/public/style.css"), join(out, "style.css"));
  cpSync(join(__dirname, "../online/public/online.css"), join(out, "online.css"));
  for (const file of ["anek-latin-latin.woff2", "anek-latin-latin-ext.woff2"]) cpSync(join(__dirname, "../engine/public/fonts", file), join(out, "fonts", file));
  for (const file of ["shrikhand-400-latin.woff2", "OFL.txt"]) cpSync(join(__dirname, "../../docs/fonts", file), join(out, "fonts", file));
  console.log(`Web version built to ${out}. The button is ${href.length} characters.`);
}

async function build() {
  if (web) return buildWeb();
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
