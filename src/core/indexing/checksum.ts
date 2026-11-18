/**
 * Content checksum and near-duplicate fingerprinting helpers.
 *
 * `contentSha256` is the canonical integrity digest of the raw markdown bytes.
 * `bodyFingerprint` is a normalized signature used only to detect near-
 * duplicates (e.g. boilerplate spam with a different footer signature).
 */

import { createHash } from 'node:crypto';

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function contentSha256(input: string | Uint8Array): string {
  return sha256Hex(input);
}

/**
 * Normalize visible text before fingerprinting: strip format characters,
 * collapse whitespace, discard timestamps and decorative signatures, and
 * lowercase ASCII letters. Returns a 16-hex-character digest.
 */
export function bodyFingerprint(text: string): string {
  const normalized = text
    .replace(/[\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\uffa0]/g, '')
    .replace(/更新时间[：:].*$/gm, '')
    .replace(/【[^【】]*】/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, '')
    .toLowerCase();
  return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}
