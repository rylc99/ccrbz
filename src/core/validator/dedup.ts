/**
 * Exact and near-duplicate detection for catalog entries.
 *
 * Exact duplicates share the same SHA-256 content checksum; near-duplicates
 * share the same normalized body fingerprint (ignoring timestamps, signatures
 * and decorative formatting). The lexicographically first id by canonical
 * code-unit order is always chosen as the canonical entry.
 */

import { compareStrings } from '../indexing/ordering.ts';

export interface DedupCandidate {
  id: string;
  checksum: string;
  fingerprint: string;
}

export interface DedupDecision {
  /** Canonical entry id for each input id. */
  canonicalById: Map<string, string>;
  /** Ids that are duplicates of another entry. */
  duplicateIds: Set<string>;
  /** Stable groups of ids sharing a checksum or fingerprint, sorted by id. */
  groups: string[][];
}

export function detectDuplicates(candidates: readonly DedupCandidate[]): DedupDecision {
  const ordered = [...candidates].sort((a, b) => compareStrings(a.id, b.id));
  const byChecksum = new Map<string, string>();
  const byFingerprint = new Map<string, string>();
  const canonicalById = new Map<string, string>();
  const duplicateIds = new Set<string>();
  const groupsByCanonical = new Map<string, string[]>();

  for (const candidate of ordered) {
    const canonical = byChecksum.get(candidate.checksum) ??
      byFingerprint.get(candidate.fingerprint) ??
      candidate.id;

    byChecksum.set(candidate.checksum, canonical);
    byFingerprint.set(candidate.fingerprint, canonical);
    canonicalById.set(candidate.id, canonical);
    if (canonical !== candidate.id) duplicateIds.add(candidate.id);

    const group = groupsByCanonical.get(canonical) ?? [];
    group.push(candidate.id);
    groupsByCanonical.set(canonical, group);
  }

  const groups = [...groupsByCanonical.values()]
    .filter((group) => group.length > 1)
    .sort((a, b) => compareStrings(a[0], b[0]));

  return { canonicalById, duplicateIds, groups };
}
