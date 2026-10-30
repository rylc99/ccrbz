#!/usr/bin/env node
/**
 * Migrate root-level markdown files into content/raw/<year> and write
 * content/manifest.json. Supports --copy, --verify, --root, --content-root,
 * --year, --generated-at, --json and --log-level.
 */

import { runCli } from '../src/cli/run.ts';
import { ConfigError } from '../src/config/index.ts';

runCli('migrate', process.argv.slice(2)).catch((error) => {
  const prefix = error instanceof ConfigError ? 'invalid configuration' : 'migrate failed';
  process.stderr.write(`${prefix}: ${error.message}\n`);
  process.exitCode = 1;
});
