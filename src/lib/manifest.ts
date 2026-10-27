/**
 * Machine-readable manifest schema and validation for the migrated corpus.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { comparePaths, sortedKeys } from '../core/indexing/ordering.ts';
import { CorpusNameError, parseCorpusFilename } from '../core/parser/filename.ts';
import type { CorpusEntry } from './inventory.ts';

export const MANIFEST_SCHEMA_VERSION = 1 as const;

export interface ManifestEntry {
  id: string;
  year: string;
  title: string;
  source: string;
  path: string;
  bytes: number;
  sha256: string;
}

export interface CorpusManifest {
  schemaVersion: typeof MANIFEST_SCHEMA_VERSION;
  generatedAt: string;
  contentRoot: string;
  countsByYear: Record<string, number>;
  totalBytes: number;
  files: ManifestEntry[];
}

export class ManifestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ManifestError';
  }
}

export function buildManifest(
  files: CorpusEntry[],
  generatedAt: string = new Date().toISOString(),
  contentRoot = 'content',
): CorpusManifest {
  const countsByYear: Record<string, number> = {};
  let totalBytes = 0;
  const entries: ManifestEntry[] = [];

  for (const file of files) {
    const parsed = parseCorpusFilename(file.rawName);
    const entry: ManifestEntry = {
      id: file.id,
      year: parsed.year,
      title: parsed.title,
      source: parsed.source,
      path: file.targetPath,
      bytes: file.bytes,
      sha256: file.sha256,
    };
    entries.push(entry);
    countsByYear[parsed.year] = (countsByYear[parsed.year] ?? 0) + 1;
    totalBytes += file.bytes;
  }

  entries.sort(comparePaths);
  const orderedCounts: Record<string, number> = {};
  for (const year of sortedKeys(countsByYear)) {
    orderedCounts[year] = countsByYear[year];
  }
  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    generatedAt,
    contentRoot,
    countsByYear: orderedCounts,
    totalBytes,
    files: entries,
  };
}

export function assertManifest(value: unknown): CorpusManifest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ManifestError('Manifest must be a JSON object');
  }
  const obj = value as Record<string, unknown>;
  if (obj.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    throw new ManifestError(`Unsupported manifest schemaVersion: ${String(obj.schemaVersion)}`);
  }
  if (typeof obj.generatedAt !== 'string' || Number.isNaN(Date.parse(obj.generatedAt))) {
    throw new ManifestError('Manifest generatedAt must be an ISO date string');
  }
  if (typeof obj.contentRoot !== 'string' || !obj.contentRoot) {
    throw new ManifestError('Manifest contentRoot must be a non-empty string');
  }
  if (typeof obj.totalBytes !== 'number' || !Number.isFinite(obj.totalBytes) || obj.totalBytes < 0) {
    throw new ManifestError('Manifest totalBytes must be a non-negative number');
  }
  if (typeof obj.countsByYear !== 'object' || obj.countsByYear === null || Array.isArray(obj.countsByYear)) {
    throw new ManifestError('Manifest countsByYear must be an object');
  }
  if (!Array.isArray(obj.files)) {
    throw new ManifestError('Manifest files must be an array');
  }

  const seenPaths = new Set<string>();
  const seenIds = new Set<string>();
  let byteSum = 0;
  const counts: Record<string, number> = {};

  for (const item of obj.files) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new ManifestError('Each manifest file entry must be an object');
    }
    const entry = item as Record<string, unknown>;
    for (const key of ['id', 'year', 'title', 'source', 'path', 'sha256']) {
      if (typeof entry[key] !== 'string' || !(entry[key] as string).length) {
        throw new ManifestError(`Manifest entry field "${key}" must be a non-empty string`);
      }
    }
    if (typeof entry.bytes !== 'number' || !Number.isInteger(entry.bytes) || entry.bytes < 0) {
      throw new ManifestError('Manifest entry bytes must be a non-negative integer');
    }
    if (!/^[0-9a-f]{64}$/.test(entry.sha256 as string)) {
      throw new ManifestError(`Invalid sha256 digest for ${String(entry.path)}`);
    }
    const path = entry.path as string;
    const id = entry.id as string;
    if (seenPaths.has(path) || seenIds.has(id)) {
      throw new ManifestError(`Duplicate manifest path or id: ${path}`);
    }
    seenPaths.add(path);
    seenIds.add(id);

    const rawName = path.split('/').pop() ?? '';
    try {
      const parsed = parseCorpusFilename(rawName);
      if (parsed.year !== entry.year || parsed.title !== entry.title || parsed.source !== entry.source) {
        throw new ManifestError(`Manifest metadata mismatch for ${path}`);
      }
      if (path !== `raw/${parsed.year}/${rawName}`) {
        throw new ManifestError(`Manifest path does not match year layout: ${path}`);
      }
    } catch (error) {
      if (error instanceof CorpusNameError) {
        throw new ManifestError(`Invalid corpus path in manifest: ${path}`);
      }
      throw error;
    }

    byteSum += entry.bytes;
    counts[entry.year as string] = (counts[entry.year as string] ?? 0) + 1;
  }

  if (byteSum !== obj.totalBytes) {
    throw new ManifestError('Manifest totalBytes does not match the sum of entry bytes');
  }
  for (const [year, count] of Object.entries(counts)) {
    if (obj.countsByYear[year] !== count) {
      throw new ManifestError(`Manifest countsByYear mismatch for ${year}`);
    }
  }
  for (const year of Object.keys(obj.countsByYear)) {
    if (counts[year] === undefined) {
      throw new ManifestError(`Manifest countsByYear contains unused year ${year}`);
    }
  }

  return obj as unknown as CorpusManifest;
}

export async function writeManifest(manifest: CorpusManifest, manifestPath: string): Promise<void> {
  const absolute = resolve(manifestPath);
  await mkdir(dirname(absolute), { recursive: true });
  const payload = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFile(absolute, payload, 'utf8');
}

export async function readManifest(manifestPath: string): Promise<CorpusManifest> {
  const raw = await readFile(resolve(manifestPath), 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ManifestError(`Invalid manifest JSON: ${(error as Error).message}`);
  }
  return assertManifest(parsed);
}
