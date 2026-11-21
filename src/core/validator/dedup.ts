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
