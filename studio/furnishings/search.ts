import { FURNITURE_GROUPS, type FurnitureCatalogEntry, type FurnitureGroup } from "./catalog.ts";

const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "chairs" also finds "chair", "benches" finds "bench" and "bookshelves" finds "bookshelf". */
const found = (text: string, word: string) => text.includes(word) ||
  (word.length > 3 && [/s$/, /(?<=ch|sh|x|s)es$/].some((ending) => ending.test(word) && text.includes(word.replace(ending, "")))) ||
  (word.endsWith("ves") && text.includes(word.replace(/ves$/, "f")));

/** Entries that contain every word of the query somewhere in their name, group or other words. */
export function searchFurniture(entries: readonly FurnitureCatalogEntry[], query: string): FurnitureCatalogEntry[] {
  const wanted = wordsOf(query);
  if (!wanted.length && query.trim()) return [];
  return entries.filter(({ name, group, words }) => {
    const text = [name.toLowerCase(), group.toLowerCase(), ...words].join(" ");
    return wanted.every((word) => found(text, word));
  });
}

/**
 * The result a person most likely means: the start of a word of the name, then its end, then a whole other word, then any
 * part of the name, then the first one. So "stand" is a nightstand, but "ac" is an air conditioner and not a washing machine.
 */
export function bestMatch(results: readonly FurnitureCatalogEntry[], query: string): FurnitureCatalogEntry | undefined {
  const wanted = wordsOf(query);
  return results.find(({ name }) => wanted.every((word) => wordsOf(name).some((part) => part.startsWith(word))))
    ?? results.find(({ name }) => wanted.every((word) => wordsOf(name).some((part) => part.endsWith(word))))
    ?? results.find(({ words }) => wanted.every((word) => words.includes(word)))
    ?? results.find(({ name }) => wanted.every((word) => found(name.toLowerCase(), word)))
    ?? results[0];
}

export function groupFurniture(entries: readonly FurnitureCatalogEntry[]): { group: FurnitureGroup; entries: FurnitureCatalogEntry[] }[] {
  return FURNITURE_GROUPS.map((group) => ({ group, entries: entries.filter((entry) => entry.group === group) })).filter((group) => group.entries.length);
}

/**
 * Pixels per millimetre for a picture of at most 100 by 64 pixels.
 * One scale for all would shrink a stool to a dot beside a rug. The exponent keeps small objects smaller, but readable.
 * A wall light is so small that it is shown as large as a stool.
 */
export function pictureScale(width: number, height: number): number {
  const long = Math.max(width, height);
  return Math.min((100 * Math.min(1, Math.max(400, long) / 2400) ** 0.6) / long, 100 / width, 64 / height);
}
