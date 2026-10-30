/**
 * Safe, idempotent migration of root markdown files into content/raw/<year>/.
 */

import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { compareStrings } from '../core/indexing/ordering.ts';
import { silentLogger, type Logger } from '../core/logging/logger.ts';
import type { CorpusEntry } from './inventory.ts';
import { buildManifest, readManifest, writeManifest, type CorpusManifest } from './manifest.ts';

export interface MigrationOptions {
  /** Preserve originals in the root instead of moving them. Default: false. */
  copy?: boolean;
  /** ISO timestamp used for manifest.generatedAt (injectable for tests). */
  generatedAt?: string;
  /** Logger used to report progress; defaults to silentLogger. */
  logger?: Logger;
}

export interface MigrationReport {
  mode: 'move' | 'copy';
  moved: number;
  skipped: number;
  manifestPath: string;
  manifest: CorpusManifest;
}

export interface VerificationReport {
  ok: boolean;
  checked: number;
  missing: string[];
  mismatched: string[];
  extra: string[];
}

function assertDigest(content: Buffer, expected: string, path: string): void {
  const actual = createHash('sha256').update(content).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${path}: expected ${expected}, got ${actual}`);
  }
}

async function transferFile(source: string, target: string, copy: boolean): Promise<boolean> {
  await mkdir(dirname(target), { recursive: true });
  try {
    const existing = await stat(target);
    if (!existing.isFile()) {
      throw new Error(`Target path is not a regular file: ${target}`);
    }
    const targetContent = await readFile(target);
    const sourceContent = await readFile(source);
    if (!targetContent.equals(sourceContent)) {
      throw new Error(`Target already exists with different content: ${target}`);
    }
    if (!copy) {
      await rm(source, { force: true });
    }
    return false; // already present, nothing transferred
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw error;
    }
  }

  if (copy) {
    await copyFile(source, target);
  } else {
    try {
      await rename(source, target);
    } catch (error) {
      // Cross-device rename (EXDEV): copy then remove the original.
      if ((error as NodeJS.ErrnoException).code === 'EXDEV') {
        await copyFile(source, target);
        await rm(source, { force: true });
      } else {
        throw error;
      }
    }
  }
  return true;
}

export async function runMigration(
  files: CorpusEntry[],
  contentRoot: string,
  manifestPath: string,
  options: MigrationOptions = {},
): Promise<MigrationReport> {
  const copy = options.copy === true;
  const logger = options.logger ?? silentLogger;
  const absoluteContentRoot = resolve(contentRoot);
  let moved = 0;
  let skipped = 0;

  for (const file of files) {
    const source = resolve(file.sourcePath);
    const target = join(absoluteContentRoot, file.targetPath);
    const transferred = await transferFile(source, target, copy);
    if (transferred) moved += 1;
    else skipped += 1;
    logger.debug(transferred ? 'transferred corpus file' : 'skipped existing corpus file', {
      path: file.targetPath,
    });
  }

  const manifest = buildManifest(files, options.generatedAt, 'content');
  await writeManifest(manifest, manifestPath);
  const resolvedManifestPath = resolve(manifestPath);
  logger.info('migration complete', { mode: copy ? 'copy' : 'move', moved, skipped });
  return { mode: copy ? 'copy' : 'move', moved, skipped, manifestPath: resolvedManifestPath, manifest };
}

/**
 * Verify migrated files against the manifest: presence, size and SHA-256.
 * Diagnostic lists are sorted deterministically.
 */
export async function verifyMigration(
  contentRoot: string,
  manifestPath: string,
  options: { logger?: Logger } = {},
): Promise<VerificationReport> {
  const logger = options.logger ?? silentLogger;
  const manifest = await readManifest(manifestPath);
  const absoluteContentRoot = resolve(contentRoot);
  const missing: string[] = [];
  const mismatched: string[] = [];
  const expectedPaths = new Set<string>();

  for (const entry of manifest.files) {
    expectedPaths.add(entry.path);
    const absolute = join(absoluteContentRoot, entry.path);
    let content: Buffer;
    try {
      content = await readFile(absolute);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        missing.push(entry.path);
        continue;
      }
      throw error;
    }
    if (content.byteLength !== entry.bytes) {
      mismatched.push(`${entry.path}: size ${content.byteLength} != ${entry.bytes}`);
      continue;
    }
    try {
      assertDigest(content, entry.sha256, entry.path);
    } catch (error) {
      mismatched.push((error as Error).message);
    }
  }

  const extra: string[] = [];
  async function collect(dir: string, prefix: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const item of entries) {
      const rel = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) {
        await collect(join(dir, item.name), rel);
      } else if (item.isFile() && item.name.endsWith('.md')) {
        if (!expectedPaths.has(rel)) extra.push(rel);
      }
    }
  }
  try {
    await collect(join(absoluteContentRoot, 'raw'), 'raw');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  missing.sort(compareStrings);
  mismatched.sort(compareStrings);
  extra.sort(compareStrings);
  const ok = missing.length === 0 && mismatched.length === 0 && extra.length === 0;
  logger.info('verification complete', { checked: manifest.files.length, ok });
  return {
    ok: missing.length === 0 && mismatched.length === 0 && extra.length === 0,
    checked: manifest.files.length,
    missing,
    mismatched,
    extra,
  };
}
