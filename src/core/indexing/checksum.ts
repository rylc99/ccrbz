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
