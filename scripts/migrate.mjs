#!/usr/bin/env node
/**
 * Migrate root-level markdown files into content/raw/<year> and write
 * content/manifest.json. Supports --copy, --verify, --root, --content-root,
 * --year, --generated-at, --json and --log-level.
 */

import { resolve } from 'node:path';
import { inventoryDirectory } from '../src/lib/inventory.ts';
import { runMigration, verifyMigration } from '../src/lib/migrate.ts';

function parseArgs(argv) {
  const options = {
    copy: false,
    verify: false,
    root: '.',
    contentRoot: 'content',
    generatedAt: undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--copy') options.copy = true;
    else if (arg === '--verify') options.verify = true;
    else if (arg === '--root' && argv[i + 1]) {
      options.root = argv[i + 1];
      i += 1;
    } else if (arg === '--content-root' && argv[i + 1]) {
      options.contentRoot = argv[i + 1];
      i += 1;
    } else if (arg === '--generated-at' && argv[i + 1]) {
      options.generatedAt = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (options.generatedAt && Number.isNaN(Date.parse(options.generatedAt))) {
    throw new Error(`Invalid --generated-at date: ${options.generatedAt}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const root = resolve(options.root);
  const contentRoot = resolve(options.contentRoot);
  const manifestPath = resolve(contentRoot, 'manifest.json');

  if (options.verify) {
    const report = await verifyMigration(contentRoot, manifestPath);
    process.stdout.write(
      `verified ${report.checked} files: ${report.ok ? 'OK' : 'FAILED'}\n`,
    );
    if (!report.ok) {
      for (const line of [...report.missing, ...report.mismatched, ...report.extra]) {
        process.stdout.write(`  ${line}\n`);
      }
      process.exitCode = 1;
    }
    return;
  }

  const inventory = await inventoryDirectory(root);
  const targetEntries = inventory.files.filter((file) => file.year === '2026');
  if (targetEntries.length === 0) {
    process.stdout.write('No 2026 markdown files found at root; nothing to migrate.\n');
    return;
  }
  const report = await runMigration(targetEntries, contentRoot, manifestPath, {
    copy: options.copy,
    generatedAt: options.generatedAt,
  });
  process.stdout.write(
    `migration (${report.mode}): ${report.moved} transferred, ${report.skipped} already present\n`,
  );
  process.stdout.write(`manifest: ${report.manifestPath}\n`);
}

main().catch((error) => {
  process.stderr.write(`migrate failed: ${error.message}\n`);
  process.exitCode = 1;
});
