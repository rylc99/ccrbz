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
export function documentSlug(
  period: string,
  subject: string,
  sourceLabel: string,
): string {
  const parts = [period, normalizeField(subject), normalizeField(sourceLabel)]
    .map((part) => part.toLowerCase().replace(/\s+/g, '-'))
    .filter(Boolean);
  return parts.join('/');
}

/** Check a four-digit year against the configured valid range. */
export function isSupportedYear(year: string, rules: ValidationRules = DEFAULT_VALIDATION_RULES): boolean {
  if (!/^\d{4}$/.test(year)) return false;
  const value = Number(year);
  return value >= rules.minYear && value <= rules.maxYear;
}

/**
 * Validate a calendar date in Asia/Shanghai (UTC+08:00, no DST) and return its
 * ISO-8601 UTC timestamp, or null for impossible dates/times.
 *
 * Unlike `Date.parse`, this rejects rollovers such as 2026-02-30 or 25时.
 */
