/**
 * Where a save stands in the library, the highest first. A list is read from the newest save down and kept
 * bit by bit, so the order in which saves arrive is not their order. No imports, so it can be tested on its own.
 */

type Placed = { id: number; place?: number };

/** Saves from before 0.8 have no place of their own. They were numbered in the right order. */
export const placeOf = (save: Placed): number => save.place ?? save.id;

/** The newest save first. */
export const byPlace = (a: Placed, b: Placed): number => placeOf(b) - placeOf(a) || b.id - a.id;

/** Room for everything that may still come in below a save that starts on top. */
const ROOM = 100_000;
export const onTop = (highest: number): number => highest + ROOM;

/**
 * Once a list has been read to its end, its order is known. The places its saves already hold are handed out
 * again in that order, so saves from anywhere else stay where they are. Answers with the ones that move.
 */
export function inOrderOf<T extends Placed>(list: T[]): { save: T; place: number }[] {
  const places = list.map(placeOf).sort((a, b) => b - a);
  for (let i = 1; i < places.length; i += 1) places[i] = Math.min(places[i]!, places[i - 1]! - 0.001);
  return list.map((save, i) => ({ save, place: places[i]! })).filter(({ save, place }) => placeOf(save) !== place);
}
