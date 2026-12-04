/**
 * Unified CLI argument parsing for the workbench.
 *
 * Every command shares one option grammar, one configuration precedence chain
 * (`--flags` > `CORPUS_*` environment variables > defaults), and one help
 * surface. Options may appear before or after the command name so that both
 * `workbench parse --json <file>` and `workbench --json parse <file>` work.
 */

import { ConfigError, loadConfig, type WorkbenchConfig } from '../config/index.ts';
import { LOG_LEVELS, type LogLevel } from '../core/logging/logger.ts';

export const COMMANDS = ['parse', 'validate', 'index', 'report', 'inventory', 'migrate'] as const;
export type CommandName = (typeof COMMANDS)[number];

/** Legacy command aliases kept so existing scripts and muscle memory keep working. */
const COMMAND_ALIASES: Record<string, CommandName> = {
  scan: 'inventory',
  check: 'validate',
  catalog: 'index',
  summary: 'report',
};

export interface CliParseResult {
  command: CommandName;
  config: WorkbenchConfig;
  /** Positional arguments, e.g. the document filename for `parse`/`validate`. */
  positional: string[];
  /** True when `--help` / `-h` was requested; no config validation is attempted. */
  help: boolean;
}

const VALUE_FLAGS = new Set([
  '--root',
  '--content-root',
  '--manifest-path',
  '--year',
  '--log-level',
  '--generated-at',
  '--index-dir',
  '--source',
  '--file',
]);

const BOOLEAN_FLAGS = new Set(['--json', '--copy', '--verify', '--dry-run']);

export const COMMAND_DESCRIPTIONS: Record<CommandName, string> = {
  parse: 'Parse one corpus markdown document into normalized JSON',
  validate: 'Validate document structure, links and duplicate slugs',
  index: 'Build the deterministic catalog index and report',
  report: 'Print a summary of the catalog, manifest or migration state',
  inventory: 'Scan the root corpus and fingerprint valid markdown files',
  migrate: 'Move or copy root corpus files into content/raw/<year>',
};

export const COMMAND_EXAMPLES: Record<CommandName, string[]> = {
  parse: [
    'node scripts/workbench.mjs parse "2026百度创建：导师一对一单回血联系方式--旗舰财经.md" --json',
    'node scripts/workbench.mjs parse --file "2026标题--来源.md" --root ./corpus',
  ],
  validate: [
    'node scripts/workbench.mjs validate --json',
    'node scripts/workbench.mjs validate "2026标题--来源.md" --root ./corpus',
  ],
  index: [
    'node scripts/workbench.mjs index --dry-run --json',
    'node scripts/workbench.mjs index --source 财经 --index-dir index',
  ],
  report: [
    'node scripts/workbench.mjs report',
    'node scripts/workbench.mjs report --json --content-root ./content',
  ],
  inventory: [
    'node scripts/workbench.mjs inventory --root . --json',
  ],
  migrate: [
    'node scripts/workbench.mjs migrate --copy --dry-run',
    'node scripts/workbench.mjs migrate --verify --json',
  ],
};

export function isCommandName(value: string): value is CommandName {
  return (COMMANDS as readonly string[]).includes(value);
}

export function resolveCommand(value: string): CommandName | null {
  if (isCommandName(value)) return value;
  return COMMAND_ALIASES[value] ?? null;
}

export function commandHelp(command: CommandName, scriptName = 'scripts/workbench.mjs'): string {
  const lines = [
    `Usage: node ${scriptName} ${command} [options] [file]`,
    '',
    COMMAND_DESCRIPTIONS[command],
    '',
    'Examples:',
    ...COMMAND_EXAMPLES[command].map((example) => `  ${example}`),
    '',
    'Common options:',
    '  --root <dir>            Root directory containing corpus markdown files (default: .)',
    '  --content-root <dir>    Directory holding migrated content (default: content)',
    '  --manifest-path <file>  Manifest path (default: <content-root>/manifest.json)',
    '  --year <YYYY|all>       Migration year filter (default: 2026)',
    '  --file <name>           Single corpus filename to parse or validate',
    '  --index-dir <name>      Catalog directory under contentRoot (default: index)',
    '  --source <label|all>    Source partition filter for catalog indexing',
    '  --log-level <level>     One of: silent, error, warn, info, debug',
    '  --generated-at <iso>    ISO timestamp used in generated manifests and indexes',
    '  --json                  Emit machine-readable JSON',
    '  --dry-run               Compute results without writing, moving or deleting files',
    '  --copy                  Copy instead of moving originals during migration',
    '  --verify                Verify migrated files against the manifest',
    '  --help, -h              Show this help text',
  ];
  return lines.join('\n');
}

export function usageText(scriptName = 'scripts/workbench.mjs'): string {
  return [
    `Usage: node ${scriptName} <command> [options] [file]`,
    '',
    'Commands:',
    ...COMMANDS.map((name) => `  ${name.padEnd(10)} ${COMMAND_DESCRIPTIONS[name]}`),
    '',
    'Aliases: check -> validate, scan -> inventory, catalog -> index, summary -> report',
    '',
    'Run `node scripts/workbench.mjs <command> --help` for command-specific examples.',
    '',
    'Options:',
    '  --root <dir>            Root directory containing corpus markdown files (default: .)',
    '  --content-root <dir>    Directory holding migrated content (default: content)',
    '  --manifest-path <file>  Manifest path (default: <content-root>/manifest.json)',
    '  --year <YYYY|all>       Migration year filter (default: 2026; "all" for every year)',
    '  --file <name>           Single corpus filename to parse or validate',
    '  --index-dir <name>      Catalog directory under contentRoot (default: index)',
    '  --source <label|all>    Source partition filter for catalog indexing',
    '  --log-level <level>     One of: silent, error, warn, info, debug',
    '  --generated-at <iso>    ISO timestamp used in the manifest and catalog',
    '  --json                  Emit machine-readable JSON',
    '  --dry-run               Preview actions without writing or moving files',
    '  --copy                  Copy instead of moving originals',
    '  --verify                Verify migrated files against the manifest',
    '  --help, -h              Show this help text',
    '',
    'Environment variables: CORPUS_ROOT, CORPUS_CONTENT_ROOT, CORPUS_MANIFEST_PATH,',
    '  CORPUS_MIGRATION_YEAR, CORPUS_LOG_LEVEL, CORPUS_GENERATED_AT,',
    '  CORPUS_JSON, CORPUS_COPY, CORPUS_VERIFY',
  ].join('\n');
}

/**
 * Parse argv (without `node` and script path) into a validated configuration.
 * Throws ConfigError for unknown flags, missing flag values or invalid values.
 */
export function parseCliArgs(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): CliParseResult {
  if (argv.includes('--help') || argv.includes('-h')) {
    return { config: loadConfig(env), help: true };
  }

  const overrides: Record<string, string | boolean | null> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (VALUE_FLAGS.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new ConfigError(`Missing value for ${arg}`, arg);
      }
      i += 1;
      switch (arg) {
        case '--root': overrides.root = value; break;
        case '--content-root': overrides.contentRoot = value; break;
        case '--manifest-path': overrides.manifestPath = value; break;
        case '--year': overrides.migrationYear = value === 'all' ? null : value; break;
        case '--log-level': overrides.logLevel = value as LogLevel; break;
        case '--generated-at': overrides.generatedAt = value; break;
      }
    } else if (BOOLEAN_FLAGS.has(arg)) {
      overrides[arg.slice(2)] = true;
    } else {
      throw new ConfigError(`Unknown argument: ${arg}`, arg);
    }
  }

  // `--log-level` is validated here so the CLI reports the offending flag name.
  if (typeof overrides.logLevel === 'string' &&
      !(LOG_LEVELS as readonly string[]).includes(overrides.logLevel)) {
    throw new ConfigError(
      `Invalid --log-level: "${overrides.logLevel}" (expected one of ${LOG_LEVELS.join(', ')})`,
      '--log-level',
    );
  }

  return { config: loadConfig(env, overrides), help: false };
}
