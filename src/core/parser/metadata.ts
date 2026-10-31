/**
 * Extraction of title, channel, outlet and publication metadata from corpus
 * filenames and document lines.
 *
 * Channel classification lives in `../models/channels.ts`; this module handles
 * the date/footer parsing and title assembly.
 */

import { extractChannel } from '../models/channels.ts';
import type { NormalizedTitle } from '../models/content.ts';
import { normalizeField } from '../normalization/text.ts';

const UPDATE_LINE_PATTERN = /^更新时间[：:]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2})\s*时\s*(\d{1,2})\s*分\s*(\d{1,2})\s*秒(.*)$/;
const SIGNATURE_PATTERN = /【([^【】]+)】/;

export interface PublicationInfo {
  updatedAt: string | null;
  updatedAtRaw: string | null;
  signature: string | null;
}

/**
 * Parse a `YYYY年MM月DD日HH时MM分SS秒` timestamp in Asia/Shanghai into ISO UTC.
 * Returns null for impossible dates/times rather than silently rolling over.
 */
export function parseUpdatedAt(match: RegExpExecArray): string | null {
  const [, year, month, day, hour, minute, second] = match;
  const parts = [year, month, day, hour, minute, second].map(Number);
  if (parts[1] < 1 || parts[1] > 12 || parts[2] < 1 || parts[2] > 31 ||
      parts[3] > 23 || parts[4] > 59 || parts[5] > 59) {
    return null;
  }
  // Asia/Shanghai is UTC+08:00 with no DST; subtract 8 hours to obtain UTC.
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3] - 8, parts[4], parts[5]);
  const date = new Date(utc);
  if (Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== parts[0] ||
      date.getUTCMonth() !== parts[1] - 1 ||
      date.getUTCDate() !== parts[2] ||
      date.getUTCHours() !== (parts[3] + 16) % 24) {
    return null;
  }
  return date.toISOString();
}

/** Parse the `更新时间：...` footer line, including its decorative signature. */
export function parsePublicationLine(line: string): PublicationInfo | null {
  const match = UPDATE_LINE_PATTERN.exec(line);
  if (!match) return null;
  const signatureMatch = SIGNATURE_PATTERN.exec(match[7]);
  return {
    updatedAt: parseUpdatedAt(match),
    updatedAtRaw: line,
    signature: signatureMatch ? normalizeField(signatureMatch[1]) : null,
  };
}

/** Build structured title metadata from a normalized filename title segment. */
export function buildTitle(rawTitle: string): { title: NormalizedTitle; descriptor: string | null } {
  const normalized = normalizeField(rawTitle);
  const { channel, subject } = extractChannel(normalized);
  return {
    title: { raw: normalized, subject, descriptor: channel.label || null },
    descriptor: channel.label || null,
  };
}
