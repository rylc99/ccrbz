/**
 * Exact and near-duplicate detection for catalog entries.
 *
 * Exact duplicates share the same SHA-256 content checksum; near-duplicates
 * share the same normalized body fingerprint (ignoring timestamps, signatures
 * and decorative formatting). The lexicographically first id by canonical
 * code-unit order is always chosen as the canonical entry.
 */

import { compareStrings } from '../indexing/ordering.ts';

