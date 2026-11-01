/**
 * Single execution path for CLI commands. Both `scripts/inventory.mjs` and
 * `scripts/migrate.mjs` delegate here, so config loading, logging and
 * deterministic ordering cannot diverge between entry points.
 */

import { createLogger, type Logger } from '../core/logging/logger.ts';
import { parseCliArgs } from './args.ts';
import { inventoryDirectory } from '../lib/inventory.ts';
import { runMigration, verifyMigration } from '../lib/migrate.ts';
import { formatInventorySummary, formatMigrationReport, formatVerificationReport } from '../core/reporting/summary.ts';
import type { WorkbenchConfig } from '../config/index.ts';

export interface CommandResult {
  output: string;
  exitCode: number;
}

export type CommandName = 'inventory' | 'migrate';

export interface CommandDeps {
  logger?: Logger;
  stdout?: (text: string) => void;
}

function writeOutput(text: string, stdout?: (text: string) => void): void {
  if (stdout) stdout(text);
  else process.stdout.write(text);
}

/**
 * Run a command with an already-validated configuration.
 * Returns the formatted output rather than writing it directly, which makes
 * commands straightforward to unit-test.
 */
export async function executeCommand(
  command: CommandName,
  config: WorkbenchConfig,
  deps: CommandDeps = {},
): Promise<CommandResult> {
  const logger = deps.logger ?? createLogger({ level: config.logLevel });

  if (command === 'inventory') {
    const result = await inventoryDirectory(config.root, { logger });
    const output = config.json
      ? `${JSON.stringify(result, null, 2)}\n`
      : `${formatInventorySummary(result)}\n`;
    return { output, exitCode: 0 };
  }

  if (config.verify) {
    const report = await verifyMigration(config.contentRoot, config.manifestPath, { logger });
    const output = config.json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${formatVerificationReport(report)}\n`;
    return { output, exitCode: report.ok ? 0 : 1 };
  }

  const inventory = await inventoryDirectory(config.root, { logger });
  const targetEntries = config.migrationYear === null
    ? inventory.files
    : inventory.files.filter((file) => file.year === config.migrationYear);
  if (targetEntries.length === 0) {
    const message = `No ${config.migrationYear ?? ''} markdown files found at root; nothing to migrate.`.replace('No  markdown', 'No markdown');
    return { output: `${message}\n`, exitCode: 0 };
  }

  const report = await runMigration(targetEntries, config.contentRoot, config.manifestPath, {
    copy: config.copy,
    generatedAt: config.generatedAt ?? undefined,
    logger,
  });
  const output = config.json
    ? `${JSON.stringify(report, null, 2)}\n`
    : `${formatMigrationReport(report)}\n`;
  return { output, exitCode: 0 };
}

/** Parse argv and execute a command, writing results to stdout/stderr. */
export async function runCli(
  command: CommandName,
  argv: readonly string[],
  deps: CommandDeps = {},
): Promise<CommandResult> {
  const parsed = parseCliArgs(argv);
  if (parsed.help) {
    const { usageText } = await import('./args.ts');
    writeOutput(`${usageText(`scripts/${command}.mjs`)}\n`, deps.stdout);
    return { output: '', exitCode: 0 };
  }
  const result = await executeCommand(command, parsed.config, deps);
  writeOutput(result.output, deps.stdout);
  return result;
}
