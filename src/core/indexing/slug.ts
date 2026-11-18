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
