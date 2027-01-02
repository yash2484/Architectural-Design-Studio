/** One thing as it is in both plans, or in one of them. */
export interface Link<T> { readonly a: T | undefined; readonly b: T | undefined }
export type Score<T> = (a: T, b: T) => number;

/**
 * Finds partners, one rule after another, and within a rule the best ones first. Zero means no partners. `key` settles ties
 * by what the things are and not by their order, so that two plans give the same partners whichever comes first.
 */
export function match<T>(as: readonly T[], bs: readonly T[], keyA: (one: T) => string, keyB: (one: T) => string, rules: readonly Score<T>[]): Link<T>[] {
  const left = new Set(as), right = new Set(bs), links: Link<T>[] = [];
  for (const rule of rules) {
    const found: { a: T; b: T; score: number; tie: string }[] = [];
    for (const a of left) for (const b of right) {
      const score = rule(a, b);
      if (score > 0) found.push({ a, b, score, tie: [keyA(a), keyB(b)].sort().join("|") });
    }
    for (const { a, b } of found.sort((one, two) => two.score - one.score || (one.tie < two.tie ? -1 : Number(one.tie > two.tie)))) if (left.has(a) && right.has(b)) { left.delete(a); right.delete(b); links.push({ a, b }); }
  }
  return [...links, ...[...left].map(a => ({ a, b: undefined })), ...[...right].map(b => ({ a: undefined, b }))];
}
