/**
 * Validation limits, date helpers and canonical slug construction.
 */

import { normalizeField } from '../normalization/text.ts';

export interface ValidationRules {
  /** Earliest four-digit publication year accepted in filenames and dates. */
  minYear: number;
  /** Latest four-digit publication year accepted in filenames and dates. */
  maxYear: number;
  /** Minimum visible body characters required for a non-empty document. */
  minBodyCharacters: number;
  /** Minimum visible title characters after removing the year prefix. */
  minTitleCharacters: number;
}

export const DEFAULT_VALIDATION_RULES: Readonly<ValidationRules> = Object.freeze({
  minYear: 2000,
  maxYear: 2099,
  minBodyCharacters: 40,
  minTitleCharacters: 4,
});

/** Allowed protocols for corpus links and images. */
export const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Build a canonical slug from period, normalized subject and source label.
 * IDs intentionally are not used: two files with identical metadata should
 * collide so that duplicate content is detected regardless of hash.
 */
