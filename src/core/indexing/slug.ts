/**
 * Deterministic, collision-resistant slug generation for corpus documents.
 *
 * Slugs are ASCII-only and bounded in length so they can be used as filenames
 * or URL segments. CJK titles produce a stable FNV-1a digest suffix derived
 * from the normalized title + source, guaranteeing uniqueness in practice.
 */

import { compareStrings } from './ordering.ts';

const MAX_SLUG_LENGTH = 64;
const HASH_HEX_LENGTH = 10;

/** FNV-1a over UTF-16 code units, matching `corpusId` semantics. */
export function slugHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0').slice(0, HASH_HEX_LENGTH - 2);
}

export function slugify(title: string, source = '', year = ''): string {
  const safeTitle = typeof title === 'string' ? title : '';
  const safeSource = typeof source === 'string' ? source : '';
  const safeYear = typeof year === 'string' ? year : '';

  const ascii = safeTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .filter(Boolean)
    .slice(0, 4)
    .join('-');

  const digest = slugHash(`${safeYear}\u0000${safeTitle}\u0000${safeSource}`);
  const prefix = ascii ? `${ascii.slice(0, MAX_SLUG_LENGTH - HASH_HEX_LENGTH - 1)}-` : '';
  return `${prefix}${digest}`;
}

/**
 * Resolve slug collisions deterministically by appending `-2`, `-3`, ...
 * in ascending input order. The first occurrence keeps the base slug.
 */
export function assignUniqueSlugs(
  items: readonly { id: string; title: string; source: string; year: string }[],
): Map<string, string> {
  const ordered = [...items].sort((a, b) => compareStrings(a.id, b.id));
  const used = new Set<string>();
  const result = new Map<string, string>();

  for (const item of ordered) {
    const base = slugify(item.title, item.source, item.year);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    result.set(item.id, candidate);
  }
  return result;
}
