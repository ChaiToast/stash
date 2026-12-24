/** A copy of the library as a spreadsheet file, and back again. */

import { normalizeUrl } from "../../../engine/lib/url.mjs";
import type { Save } from "./shelf";

const STATUSES: Save["status"][] = ["new", "done", "archived"];
export const MAX_TEXT = 5_000;

const COLUMNS = ["Title", "Kind", "Status", "Link", "Text", "Account", "Added", "Sorted by"];

/**
 * Opens in any spreadsheet. A cell that starts with = + - or @ would be run as a formula, and some
 * spreadsheets also start a cell after ; or a new line, so an apostrophe goes in front of those.
 */
const FORMULA = /(^|[;,\t\r\n][ \t]*)(?=[=+\-@])/g;
const UNDO_FORMULA = /(^|[;,\t\r\n][ \t]*)'(?=[=+\-@])/g;

export function toCsv(saves: Save[]): string {
  const cell = (value: string) => `"${value.replace(FORMULA, "$1'").replace(/"/g, '""')}"`;
  const rows = saves.map((save) =>
    [save.title, save.category, save.status, save.url, save.caption, save.account ?? "", save.created_at, save.by],
  );
  return [COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

/** Only a file made by "Save a copy" is taken, and nothing in it is trusted. Newest first, as it was written. */
export function fromCsv(file: string, kinds: readonly string[]): Omit<Save, "id">[] {
  const rows: string[][] = [[]];
  const cells = /"((?:[^"]|"")*)"(,|\r?\n|$)/gy;
  const text = file.replace(/^\uFEFF/, "").trimEnd();
  for (let match = cells.exec(text); match; match = cells.exec(text)) {
    rows.at(-1)!.push(match[1]!.replace(/""/g, '"').replace(UNDO_FORMULA, "$1"));
    if (!match[2]) break;
    if (match[2] !== ",") rows.push([]);
  }
  if (rows[0]?.join() !== COLUMNS.join()) throw new Error("This isn't a copy that STASH made.");
  return rows.slice(1).flatMap(([title = "", kind = "", status = "", link = "", caption = "", account = "", added = "", by]) => {
    const url = normalizeUrl(link);
    if (!url) return [];
    const at = new Date(added);
    return [{
      url,
      title: title.slice(0, 300),
      caption: caption.slice(0, MAX_TEXT),
      account: account.slice(0, 100) || null,
      category: (kinds.includes(kind) ? kind : "UNCATEGORIZED") as Save["category"],
      status: STATUSES.find((known) => known === status) ?? "new",
      by: by === "person" ? "person" as const : "words" as const,
      created_at: Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString(),
    }];
  });
}
