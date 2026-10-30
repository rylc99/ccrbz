/**
 * Deterministic ordering primitives shared by inventory, manifest, and reports.
 *
 * Never use `localeCompare` or `Array.prototype.sort()` without a comparator:
 * collation depends on the host locale and can reorder filenames with CJK
 * characters or zero-width format characters. Code-unit comparison is stable
 * across platforms and Node versions.
 */

/** Compare two strings by UTF-16 code units (locale-independent). */
export function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Sort a copy of `items` by a string key using deterministic code-unit order. */
export function sortByKey<T>(items: readonly T[], key: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareStrings(key(a), key(b)));
}

/** Canonical comparator for corpus filenames. */
export function compareCorpusNames(a: { rawName: string }, b: { rawName: string }): number {
  return compareStrings(a.rawName, b.rawName);
}

/** Canonical comparator for manifest/inventory target paths. */
export function comparePaths(a: { path: string }, b: { path: string }): number {
  return compareStrings(a.path, b.path);
}

/** Deterministic sorted keys for year/category count maps. */
export function sortedKeys(counts: Record<string, number>): string[] {
  return Object.keys(counts).sort(compareStrings);
}
