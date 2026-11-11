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

export interface CatalogSummary {
  total: number;
  eligible: number;
  rejected: number;
  quarantined: number;
  duplicates: number;
  byCategory: Record<string, number>;
  byRiskLevel: Record<string, number>;
  bySource: Record<string, number>;
  byYear: Record<string, number>;
  byChannelCategory: Record<string, number>;
  topTags: { tag: string; count: number }[];
}

export interface CatalogReport {
  schemaVersion: typeof CATALOG_SCHEMA_VERSION;
  taxonomyVersion: typeof TAXONOMY_VERSION;
  generatedAt: string;
  contentRoot: string;
  counts: CatalogSummary;
  promotedIds: string[];
  duplicateGroups: string[][];
  flagsByCode: Record<string, number>;
}

export interface CatalogIndex {
  schemaVersion: typeof CATALOG_SCHEMA_VERSION;
  taxonomyVersion: typeof TAXONOMY_VERSION;
  generatedAt: string;
  contentRoot: string;
  entries: CatalogEntry[];
  summary: CatalogSummary;
}

export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countMap(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  const ordered: Record<string, number> = {};
  for (const key of sortedKeys(counts)) ordered[key] = counts[key];
  return ordered;
}

export function buildCatalogSummary(entries: readonly CatalogEntry[]): CatalogSummary {
  const tagCounts: Record<string, number> = {};
  for (const entry of entries) {
    for (const tag of entry.tags) tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
  }
  const topTags = sortedKeys(tagCounts)
    .map((tag) => ({ tag, count: tagCounts[tag] }))
    .sort((a, b) => b.count - a.count || compareStrings(a.tag, b.tag))
    .slice(0, 20);

  return {
    total: entries.length,
    eligible: entries.filter((entry) => entry.eligible).length,
    rejected: entries.filter((entry) => entry.validationStatus === 'rejected').length,
    quarantined: entries.filter((entry) => entry.validationStatus === 'quarantined').length,
    duplicates: entries.filter((entry) => entry.duplicateOf !== null).length,
    byCategory: countMap(entries.map((entry) => entry.category)),
    byRiskLevel: countMap(entries.map((entry) => entry.riskLevel)),
    bySource: countMap(entries.map((entry) => entry.source)),
    byYear: countMap(entries.map((entry) => entry.year)),
    byChannelCategory: countMap(entries.map((entry) => entry.channelCategory)),
    topTags,
  };
}

export function buildCatalogReport(
  entries: readonly CatalogEntry[],
  duplicateGroups: string[][] = [],
  generatedAt: string = new Date().toISOString(),
  contentRoot = 'content',
): CatalogReport {
  const flagCounts: Record<string, number> = {};
  for (const entry of entries) {
    for (const flag of entry.flags) flagCounts[flag.code] = (flagCounts[flag.code] ?? 0) + 1;
  }
  const flagsByCode: Record<string, number> = {};
  for (const code of sortedKeys(flagCounts)) flagsByCode[code] = flagCounts[code];

  return {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    generatedAt,
    contentRoot,
    counts: buildCatalogSummary(entries),
    promotedIds: entries.filter((entry) => entry.eligible).map((entry) => entry.id).sort(compareStrings),
    duplicateGroups: duplicateGroups.map((group) => [...group].sort(compareStrings)),
    flagsByCode,
  };
}

export function assertCatalog(value: unknown): CatalogIndex {
  if (!isRecord(value)) throw new CatalogError('Catalog must be a JSON object');
  if (value.schemaVersion !== CATALOG_SCHEMA_VERSION) {
    throw new CatalogError(`Unsupported catalog schemaVersion: ${String(value.schemaVersion)}`);
  }
  if (value.taxonomyVersion !== TAXONOMY_VERSION) {
    throw new CatalogError(`Unsupported taxonomyVersion: ${String(value.taxonomyVersion)}`);
  }
  if (typeof value.generatedAt !== 'string' || Number.isNaN(Date.parse(value.generatedAt))) {
    throw new CatalogError('Catalog generatedAt must be an ISO date string');
  }
  if (typeof value.contentRoot !== 'string' || !value.contentRoot) {
    throw new CatalogError('Catalog contentRoot must be a non-empty string');
  }
  if (!Array.isArray(value.entries)) throw new CatalogError('Catalog entries must be an array');

  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const seenPaths = new Set<string>();
  const categories = new Set<string>(CATEGORY_IDS);
  const risks = new Set<string>(RISK_LEVELS);
  const statuses = new Set<string>(VALIDATION_STATUSES);

  for (const [index, raw] of value.entries.entries()) {
    if (!isRecord(raw)) throw new CatalogError(`entries[${index}] must be an object`);
    for (const key of [
      'id', 'slug', 'path', 'sourceFile', 'source', 'year', 'title', 'channel',
      'channelCategory', 'fingerprint', 'riskLevel', 'validationStatus',
    ]) {
      if (typeof raw[key] !== 'string' || !(raw[key] as string).length) {
        throw new CatalogError(`entries[${index}].${key} must be a non-empty string`);
      }
    }
    if (seenIds.has(raw.id as string) || seenSlugs.has(raw.slug as string) || seenPaths.has(raw.path as string)) {
      throw new CatalogError(`Duplicate catalog id, slug or path: ${String(raw.id)}`);
    }
    seenIds.add(raw.id as string);
    seenSlugs.add(raw.slug as string);
    seenPaths.add(raw.path as string);

    if (!/^\d{4}$/.test(raw.year as string)) throw new CatalogError(`entries[${index}].year must be a four-digit year`);
    if (!/^[a-z0-9-]+$/.test(raw.slug as string)) throw new CatalogError(`entries[${index}].slug must be an ASCII slug`);
    if (!isSha256Hex(raw.checksum)) throw new CatalogError(`entries[${index}].checksum must be a SHA-256 hex digest`);
    if (!/^[0-9a-f]{16}$/.test(raw.fingerprint as string)) {
      throw new CatalogError(`entries[${index}].fingerprint must be a 16-hex digest`);
    }
    assertCategoryId(raw.category);
    if (!categories.has(raw.category)) throw new CatalogError(`entries[${index}].category is invalid`);
    if (!Array.isArray(raw.matchedCategories) || !raw.matchedCategories.every((c) => typeof c === 'string' && categories.has(c))) {
      throw new CatalogError(`entries[${index}].matchedCategories is invalid`);
    }
    if (!Array.isArray(raw.tags) || !raw.tags.every((t) => typeof t === 'string' && /^[a-z0-9-]+$/.test(t))) {
      throw new CatalogError(`entries[${index}].tags is invalid`);
    }
    if (!risks.has(raw.riskLevel as string)) throw new CatalogError(`entries[${index}].riskLevel is invalid`);
    if (!statuses.has(raw.validationStatus as string)) throw new CatalogError(`entries[${index}].validationStatus is invalid`);
    if (typeof raw.eligible !== 'boolean') throw new CatalogError(`entries[${index}].eligible must be a boolean`);
    if (typeof raw.qualityScore !== 'number' || raw.qualityScore < 0 || raw.qualityScore > 100) {
      throw new CatalogError(`entries[${index}].qualityScore must be within [0, 100]`);
    }
    if (raw.duplicateOf !== null && typeof raw.duplicateOf !== 'string') {
      throw new CatalogError(`entries[${index}].duplicateOf must be a string or null`);
    }
    if (!Array.isArray(raw.flags) || !raw.flags.every((flag) =>
      isRecord(flag) && typeof flag.code === 'string' && typeof flag.detail === 'string' &&
      typeof flag.severity === 'string' && typeof flag.category === 'string')) {
      throw new CatalogError(`entries[${index}].flags is invalid`);
    }
    for (const key of ['characters', 'linkCount']) {
      if (typeof raw[key] !== 'number' || !Number.isInteger(raw[key]) || (raw[key] as number) < 0) {
        throw new CatalogError(`entries[${index}].${key} must be a non-negative integer`);
      }
    }
  }

  if (!isRecord(value.summary)) throw new CatalogError('Catalog summary must be an object');
  if (value.summary.total !== value.entries.length) {
    throw new CatalogError('Catalog summary.total does not match entries.length');
  }
  return value as unknown as CatalogIndex;
}
