/** The rules live with the engine, so both versions of STASH sort the same way. */

import { kindOf as sort } from "../../../engine/lib/words.mjs";

export { photoBy, plainText, titleOf } from "../../../engine/lib/words.mjs";

export type Kind =
  | "RECIPE" | "WORKOUT" | "BOOK" | "MOVIE" | "SHOW" | "LIFE_ADVICE" | "HOOK" | "TOOL"
  | "REPO" | "JOB" | "PRODUCT" | "TRAVEL" | "AESTHETIC"
  | "MUSIC" | "NEWS" | "PHOTO" | "FUNNY" | "UNCATEGORIZED";

export const kindOf = (url: string, words: string) => sort(url, words) as Kind;
