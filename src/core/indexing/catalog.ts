/**
 * Catalog schema and validation for the deterministic document index.
 */

import { assertCategoryId, CATEGORY_IDS, TAXONOMY_VERSION, type CategoryId } from '../taxonomy/categories.ts';
import { isSha256Hex } from './checksum.ts';
import { compareStrings, sortedKeys } from './ordering.ts';
import { RISK_LEVELS, VALIDATION_STATUSES, type QualityFlag, type RiskLevel, type ValidationStatus } from '../validator/quality.ts';

export const CATALOG_SCHEMA_VERSION = 1 as const;

export interface CatalogEntry {
  /** Stable corpus id derived from the raw filename. */
  id: string;
  /** Deterministic ASCII slug, unique across the catalog. */
  slug: string;
  /** Relative path under contentRoot, e.g. raw/2026/... */
  path: string;
  /** Original filename, untouched. */
  sourceFile: string;
  /** Source partition label from the filename `--<source>` suffix. */
  source: string;
  /** Four-digit publication year. */
  year: string;
  /** Normalized subject title. */
  title: string;
  /** Channel token and coarse group. */
  channel: string;
  channelCategory: string;
  /** Taxonomy category assigned by ordered rules. */
  category: CategoryId;
  /** All taxonomy categories matched, in priority order. */
  matchedCategories: CategoryId[];
  /** Sorted, unique tag ids. */
  tags: string[];
  /** SHA-256 of the raw markdown bytes. */
  checksum: string;
  /** Normalized body fingerprint used for deduplication. */
  fingerprint: string;
  /** Id of the canonical entry when this entry is a duplicate. */
  duplicateOf: string | null;
  /** Risk level derived from compliance and quality flags. */
  riskLevel: RiskLevel;
  /** Machine-readable quality/compliance flags. */
  flags: QualityFlag[];
  /** Validation status controlling promotion eligibility. */
  validationStatus: ValidationStatus;
  /** Whether the entry may be promoted downstream. */
  eligible: boolean;
  /** Numeric quality score in [0, 100]. */
  qualityScore: number;
  /** Visible character count. */
  characters: number;
  /** Number of extracted links. */
  linkCount: number;
}
