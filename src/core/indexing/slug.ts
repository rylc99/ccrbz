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

