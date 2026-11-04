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
export function parseShanghaiTimestamp(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  rules: ValidationRules = DEFAULT_VALIDATION_RULES,
): string | null {
  if (!Number.isInteger(year) || year < rules.minYear || year > rules.maxYear) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;

  // Days in month including Gregorian leap-year rule.
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > daysInMonth[month - 1]) return null;

  const utc = Date.UTC(year, month - 1, day, hour - 8, minute, second);
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  if (date.getUTCHours() !== (hour + 16) % 24) return null;
  return date.toISOString();
}
