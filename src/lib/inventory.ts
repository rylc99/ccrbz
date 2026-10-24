/**
 * Read-only inventory of the root-level markdown corpus.
 */

import { createHash } from 'node:crypto';
import { readdir, readFile, lstat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  compareCorpusNames,
  sortedKeys,
} from '../core/indexing/ordering.ts';
import { silentLogger, type Logger } from '../core/logging/logger.ts';
import { corpusId, parseCorpusFilename, type CorpusName } from '../core/parser/filename.ts';
import { formatInventorySummary } from '../core/reporting/summary.ts';

export { formatInventorySummary } from '../core/reporting/summary.ts';

export interface CorpusEntry extends CorpusName {
  /** Stable identifier derived from the original filename. */
  id: string;
  /** Location before migration, relative to the inventory root. */
  sourcePath: string;
  /** Intended location after migration, relative to the content root. */
  targetPath: string;
  /** File size in bytes. */
  bytes: number;
  /** SHA-256 hex digest of the file contents. */
  sha256: string;
}

export interface InventoryResult {
  root: string;
  files: CorpusEntry[];
  countsByYear: Record<string, number>;
  totalBytes: number;
}

export interface InventoryOptions {
  logger?: Logger;
}

export function isWithin(parent: string, candidate: string): boolean {
  const rel = relative(resolve(parent), resolve(candidate));
  return rel !== '' && !rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel);
}

/**
 * List and fingerprint every corpus markdown file directly inside `root`.
 * Non-markdown files and directories are ignored; symlinks are rejected.
 * Results are always sorted by filename in deterministic code-unit order.
 */
export async function inventoryDirectory(
  root: string,
  options: InventoryOptions = {},
): Promise<InventoryResult> {
  const logger = options.logger ?? silentLogger;
  const absoluteRoot = resolve(root);
  const entries = await readdir(absoluteRoot, { withFileTypes: true });
  const files: CorpusEntry[] = [];
  const countsByYear: Record<string, number> = {};
  let totalBytes = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) {
      continue;
    }
    // Documentation markdown at the root is not part of the corpus.
    if (entry.name === 'README.md' || entry.name === 'CHANGELOG.md') {
      continue;
    }
    const absolutePath = join(absoluteRoot, entry.name);
    const stat = await lstat(absolutePath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Refusing non-regular corpus file: ${absolutePath}`);
    }
    const parsed = parseCorpusFilename(entry.name);
    const content = await readFile(absolutePath);
    const targetPath = `raw/${parsed.year}/${entry.name}`;
    files.push({
      ...parsed,
      id: corpusId(entry.name),
      sourcePath: relative(process.cwd(), absolutePath),
      targetPath,
      bytes: content.byteLength,
      sha256: createHash('sha256').update(content).digest('hex'),
    });
    countsByYear[parsed.year] = (countsByYear[parsed.year] ?? 0) + 1;
    totalBytes += content.byteLength;
    logger.debug('inventoried corpus file', { name: entry.name, bytes: content.byteLength });
  }

  files.sort((a, b) => (a.rawName < b.rawName ? -1 : a.rawName > b.rawName ? 1 : 0));
  return { root: absoluteRoot, files, countsByYear, totalBytes };
}

export function formatInventorySummary(result: InventoryResult): string {
  const lines = [
    `Corpus root: ${result.root}`,
    `Markdown files: ${result.files.length}`,
    `Total bytes: ${result.totalBytes}`,
  ];
  for (const year of Object.keys(result.countsByYear).sort()) {
    lines.push(`  ${year}: ${result.countsByYear[year]}`);
  }
  return lines.join('\n');
}
