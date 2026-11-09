/**
 * Deterministic catalog index builder for the migrated corpus.
 *
 * Reads `content/manifest.json` and each referenced markdown document, parses
 * it via `parseMarkdownDocument`, assigns taxonomy/tags/slugs, detects exact
 * and near-duplicates, evaluates quality & compliance rules, and writes
 * `content/index/catalog.json` plus `content/index/report.json`.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { contentSha256, bodyFingerprint } from '../core/indexing/checksum.ts';
import {
  assertCatalog,
  buildCatalogReport,
  buildCatalogSummary,
  CATALOG_SCHEMA_VERSION,
  type CatalogEntry,
  type CatalogIndex,
  type CatalogReport,
} from '../core/indexing/catalog.ts';
import { compareStrings, sortedKeys } from '../core/indexing/ordering.ts';
import { assignUniqueSlugs } from '../core/indexing/slug.ts';
import { silentLogger, type Logger } from '../core/logging/logger.ts';
import { classifyChannel } from '../core/models/channels.ts';
import { assertParsedContent } from '../core/models/content.ts';
import { parseMarkdownDocument } from '../core/parser/markdown.ts';
import { classifyCategory, TAXONOMY_VERSION } from '../core/taxonomy/categories.ts';
import { extractTags } from '../core/taxonomy/tags.ts';
import { detectDuplicates } from '../core/validator/dedup.ts';
import { assessQuality, visibleBodyText, type QualityRuleOptions } from '../core/validator/quality.ts';
import { readManifest, type CorpusManifest } from './manifest.ts';

export interface IndexOptions {
  /** ISO timestamp for deterministic index output; defaults to now. */
  generatedAt?: string;
  /** Logger used to report progress; defaults to silentLogger. */
  logger?: Logger;
  /** Override quality rule thresholds (mainly for tests). */
  quality?: QualityRuleOptions;
  /** Restrict indexing to a single source partition. */
  source?: string;
}

export interface IndexResult {
  index: CatalogIndex;
  report: CatalogReport;
  catalogPath: string;
  reportPath: string;
}

export const DEFAULT_CATALOG_DIR = 'index';

export async function readCatalog(catalogPath: string): Promise<CatalogIndex> {
  const raw = await readFile(resolve(catalogPath), 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid catalog JSON: ${(error as Error).message}`);
  }
  return assertCatalog(parsed);
}

export async function writeCatalogIndex(index: CatalogIndex, catalogPath: string): Promise<void> {
  const absolute = resolve(catalogPath);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
}

export async function writeCatalogReport(report: CatalogReport, reportPath: string): Promise<void> {
  const absolute = resolve(reportPath);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

/**
 * Build the catalog index and report from a manifest and its markdown files.
 * Throws when a manifest file is missing, unreadable, or fails content schema
 * validation; never silently skips corrupt documents.
 */
