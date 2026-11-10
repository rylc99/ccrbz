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
export async function buildCatalog(
  manifest: CorpusManifest,
  contentRoot: string,
  options: IndexOptions = {},
): Promise<{ index: CatalogIndex; report: CatalogReport }> {
  const logger = options.logger ?? silentLogger;
  const absoluteContentRoot = resolve(contentRoot);
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const sourceFilter = options.source;
  const selected = sourceFilter
    ? manifest.files.filter((entry) => entry.source === sourceFilter)
    : manifest.files;

  const parsedDocuments: {
    manifestEntry: CorpusManifest['files'][number];
    content: ReturnType<typeof parseMarkdownDocument>;
    checksum: string;
    fingerprint: string;
  }[] = [];

  for (const manifestEntry of selected) {
    const absolute = join(absoluteContentRoot, manifestEntry.path);
    let raw: Buffer;
    try {
      raw = await readFile(absolute);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        throw new Error(`Missing corpus document referenced by manifest: ${manifestEntry.path}`);
      }
      throw error;
    }
    const checksum = contentSha256(raw);
    if (checksum !== manifestEntry.sha256 || raw.byteLength !== manifestEntry.bytes) {
      throw new Error(`Checksum mismatch for ${manifestEntry.path}: manifest ${manifestEntry.sha256}, actual ${checksum}`);
    }
    const filename = manifestEntry.path.split('/').pop() ?? manifestEntry.path;
    const content = parseMarkdownDocument(raw, filename, { path: manifestEntry.path });
    assertParsedContent(content);
    const body = visibleBodyText(content);
    parsedDocuments.push({
      manifestEntry,
      content,
      checksum,
      fingerprint: bodyFingerprint(body),
    });
    logger.debug('parsed corpus document', { id: content.id, path: manifestEntry.path });
  }

  const dedup = detectDuplicates(parsedDocuments.map((doc) => ({
    id: doc.content.id,
    checksum: doc.checksum,
    fingerprint: doc.fingerprint,
  })));

  const slugs = assignUniqueSlugs(parsedDocuments.map((doc) => ({
    id: doc.content.id,
    title: doc.content.metadata.title.subject,
    source: doc.content.metadata.source.label,
    year: doc.content.metadata.period,
  })));

  const entries: CatalogEntry[] = parsedDocuments.map((doc) => {
    const { content, manifestEntry, checksum, fingerprint } = doc;
    const body = visibleBodyText(content);
    const title = content.metadata.title.subject;
    const category = classifyCategory(title, body);
    const tags = extractTags(title, body);
    const canonicalId = dedup.canonicalById.get(content.id) ?? content.id;
    const duplicateOf = canonicalId === content.id ? null : canonicalId;
    const quality = assessQuality(content, {
      ...options.quality,
      checksum,
      duplicateOf,
    });
    const channelInfo = classifyChannel(content.metadata.channel.label);

    return {
      id: content.id,
      slug: slugs.get(content.id) ?? content.id,
      path: manifestEntry.path,
      sourceFile: content.sourceFile,
      source: content.metadata.source.label,
      year: content.metadata.period,
      title,
      channel: content.metadata.channel.label,
      channelCategory: channelInfo.category,
      category: category.id,
      matchedCategories: category.matched,
      tags,
      checksum,
      fingerprint,
      duplicateOf,
      riskLevel: quality.riskLevel,
      flags: quality.flags,
      validationStatus: quality.validationStatus,
      eligible: quality.eligible,
      qualityScore: quality.qualityScore,
      characters: content.stats.characters,
      linkCount: content.stats.linkCount,
    };
  });

  // Canonical ordering: year, source, path, then id.
  entries.sort((a, b) =>
    compareStrings(a.year, b.year) ||
    compareStrings(a.source, b.source) ||
    compareStrings(a.path, b.path) ||
    compareStrings(a.id, b.id),
  );

  const summary = buildCatalogSummary(entries);
  const index: CatalogIndex = {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    generatedAt,
    contentRoot: 'content',
    entries,
    summary,
  };
  assertCatalog(index);

  const report = buildCatalogReport(entries, dedup.groups, generatedAt, 'content');
  logger.info('catalog built', { total: entries.length, eligible: summary.eligible, duplicates: summary.duplicates });
  return { index, report };
}

/** Build, validate and persist the catalog index and report under `<contentRoot>/index/`. */
export async function runIndexer(
  contentRoot: string,
  manifestPath: string,
  options: IndexOptions = {},
): Promise<IndexResult> {
  const manifest = await readManifest(manifestPath);
  const { index, report } = await buildCatalog(manifest, contentRoot, options);
  const indexDir = join(resolve(contentRoot), DEFAULT_CATALOG_DIR);
  const catalogPath = join(indexDir, 'catalog.json');
  const reportPath = join(indexDir, 'report.json');
  await writeCatalogIndex(index, catalogPath);
  await writeCatalogReport(report, reportPath);
  return { index, report, catalogPath, reportPath };
}

/** Verify a persisted catalog against its manifest and entries. */
export async function verifyCatalog(
  contentRoot: string,
  manifestPath: string,
  options: IndexOptions = {},
): Promise<{ ok: boolean; checked: number; errors: string[] }> {
  const errors: string[] = [];
  const manifest = await readManifest(manifestPath);
  const catalogPath = join(resolve(contentRoot), DEFAULT_CATALOG_DIR, 'catalog.json');
  const existing = await readCatalog(catalogPath);
  const expected = await buildCatalog(manifest, contentRoot, {
    generatedAt: existing.generatedAt,
    ...options,
  });

  if (existing.entries.length !== expected.index.entries.length) {
    errors.push(`Entry count mismatch: ${existing.entries.length} != ${expected.index.entries.length}`);
  }
  const byId = new Map(existing.entries.map((entry) => [entry.id, entry]));
  for (const want of expected.index.entries) {
    const got = byId.get(want.id);
    if (!got) {
      errors.push(`Missing catalog entry: ${want.id}`);
      continue;
    }
    if (got.checksum !== want.checksum || got.slug !== want.slug || got.category !== want.category ||
        got.validationStatus !== want.validationStatus || got.duplicateOf !== want.duplicateOf ||
        got.riskLevel !== want.riskLevel || got.tags.join(',') !== want.tags.join(',')) {
      errors.push(`Catalog entry drift: ${want.id}`);
    }
  }
  const expectedSources = sortedKeys(expected.index.summary.bySource);
  for (const source of expectedSources) {
    if (!(source in existing.summary.bySource)) errors.push(`Missing source partition in summary: ${source}`);
  }
  return { ok: errors.length === 0, checked: expected.index.entries.length, errors: errors.sort(compareStrings) };
}
