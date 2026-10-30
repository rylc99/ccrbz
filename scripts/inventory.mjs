#!/usr/bin/env node
/**
 * Scan the root corpus and print a JSON or human-readable inventory.
 * Usage: node scripts/inventory.mjs [--json] [--root <dir>] [--log-level <level>]
 */

import { runCli } from '../src/cli/run.ts';
import { ConfigError } from '../src/config/index.ts';

runCli('inventory', process.argv.slice(2)).catch((error) => {
  const prefix = error instanceof ConfigError ? 'invalid configuration' : 'inventory failed';
  process.stderr.write(`${prefix}: ${error.message}\n`);
  process.exitCode = 1;
});
