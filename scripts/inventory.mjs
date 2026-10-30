#!/usr/bin/env node
/**
 * Scan the root corpus and print a JSON or human-readable inventory.
 * Usage: node scripts/inventory.mjs [--json] [--root <dir>] [--log-level <level>]
 */

import { runCli } from '../src/cli/run.ts';
import { ConfigError } from '../src/config/index.ts';

function parseArgs(argv) {
  const options = { json: false, root: '.' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') {
      options.json = true;
    } else if (argv[i] === '--root' && argv[i + 1]) {
      options.root = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await inventoryDirectory(options.root);
  if (options.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatInventorySummary(result)}\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`inventory failed: ${error.message}\n`);
  process.exitCode = 1;
});
