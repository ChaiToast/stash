// The version people install from the website, before STASH is in the Chrome Web Store.
// npm run package:download → docs/stash-for-chrome.zip, with one folder in it called STASH.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const zip = join(root, "docs/stash-for-chrome.zip");
const box = mkdtempSync(join(tmpdir(), "stash-"));
const folder = join(box, "STASH");

cpSync(join(here, "dist-store"), folder, { recursive: true });
cpSync(join(root, "LICENSE"), join(folder, "LICENSE.txt"));

const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
// Chrome names a loaded folder after its place on the disk, and ties the library to that name. With a key the
// name is always the same, so a newer folder somewhere else keeps the library. This is a public key: nobody
// holds the private half, and nothing is signed with it. The store does not accept it, so it is only here.
manifest.key =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr0KNZACisWxEMzzR30MZsOYJX1VwamE5N+RQfzlXx2Ez/mvNTXi6F1XA8Yl/hAV2/+Vy8AwmAPmnEJ+u1sicwZnJdk+kwg1QtgMK5LDSnA+xrX+nU0SG+MLjA254aV3NKVNcIVqRjmOGHEiS+i9NTKLX+/xWDZg1L88U+Ij9+rRiCmYBVfyOJLFva37lsj7Ol1QNOgc1XDEFibvlaFqBHJeHycKdn/WprqooGRCPcVt+J/mEWA28QgGLwGYLreeSTNar/f5Y0nj0JjF+gOiS8W0eseTOjHA0oG7vTODy+RHfwFm7A0DFIFjUpjgl6cKDv5l7ueCwEWybUy/ibzvEdQIDAQAB";
writeFileSync(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2));

writeFileSync(
  join(folder, "KEEP THIS FOLDER.txt"),
  `Chrome reads STASH from this folder, so keep it. If you delete it, STASH stops working.

How to put it in Chrome, with a short film for every step:
https://chaitoast.github.io/stash/install.html

The code: https://github.com/ChaiToast/stash (version ${manifest.version}, GNU AGPL v3, see LICENSE.txt)
`,
);

rmSync(zip, { force: true });
execFileSync("zip", ["-qrX", zip, "STASH"], { cwd: box });
rmSync(box, { recursive: true });
console.log(`${zip}, version ${manifest.version}`);
