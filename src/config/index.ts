/**
 * Shared configuration loading for scripts and library entry points.
 *
 * Configuration is resolved in one place with an explicit precedence order:
 *   1. Explicit overrides passed by the caller (e.g. CLI flags)
 *   2. Environment variables (`CORPUS_*`)
 *   3. Built-in defaults
 *
 * This module has no dependencies on `core`, `lib`, or `cli` so that every
 * layer may consume the same validated configuration object.
 */

import { resolve } from 'node:path';
import type { LogLevel } from '../core/logging/logger.ts';

export const LOG_LEVELS = ['silent', 'error', 'warn', 'info', 'debug'] as const;

export interface WorkbenchConfig {
  /** Directory containing root-level corpus markdown files. */
  root: string;
  /** Directory holding migrated content (`raw/<year>/...` and `manifest.json`). */
  contentRoot: string;
  /** Absolute path to the manifest file. */
  manifestPath: string;
  /** Year prefix selected for migration; `null` means "all years". */
  migrationYear: string | null;
  /** Logging verbosity. */
  logLevel: LogLevel;
  /** Emit JSON instead of human-readable text in CLI reports. */
  json: boolean;
  /** Copy originals instead of moving them during migration. */
  copy: boolean;
  /** Verify migrated files instead of performing a migration. */
  verify: boolean;
  /** Optional ISO timestamp for deterministic manifest generation. */
  generatedAt: string | null;
  /** Directory under contentRoot holding catalog index files. */
  indexDir: string;
  /** Optional source partition filter for catalog indexing. */
  source: string | null;
  /** Preview state-changing operations without writing files. */
  dryRun: boolean;
}

export type ConfigOverrides = Partial<Omit<WorkbenchConfig, 'manifestPath'>> & {
  manifestPath?: string;
};

export type ConfigSource = Record<string, string | undefined>;

export class ConfigError extends Error {
  readonly field: string;

  constructor(message: string, field: string) {
    super(message);
    this.name = 'ConfigError';
    this.field = field;
  }
}

const DEFAULT_CONFIG: Omit<WorkbenchConfig, 'root' | 'contentRoot' | 'manifestPath'> = {
  migrationYear: '2026',
  logLevel: 'info',
  json: false,
  copy: false,
  verify: false,
  generatedAt: null,
  indexDir: 'index',
  source: null,
  dryRun: false,
};

function readBoolean(value: string, field: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') return false;
  throw new ConfigError(`Expected a boolean for ${field}, got "${value}"`, field);
}

function readYear(value: string, field: string): string {
  const normalized = value.trim();
  if (!/^\d{4}$/.test(normalized)) {
    throw new ConfigError(`Expected a four-digit year for ${field}, got "${value}"`, field);
  }
  return normalized;
}

function readLogLevel(value: string, field: string): LogLevel {
  const normalized = value.trim().toLowerCase();
  if (!(LOG_LEVELS as readonly string[]).includes(normalized)) {
    throw new ConfigError(
      `Invalid ${field}: "${value}" (expected one of ${LOG_LEVELS.join(', ')})`,
      field,
    );
  }
  return normalized as LogLevel;
}

function readIsoDate(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized || Number.isNaN(Date.parse(normalized))) {
    throw new ConfigError(`Invalid ISO date for ${field}: "${value}"`, field);
  }
  return normalized;
}

/**
 * Resolve and validate a workbench configuration. Invalid values throw
 * ConfigError with the offending field name so callers can report them cleanly.
 */
export function loadConfig(
  env: ConfigSource = process.env,
  overrides: ConfigOverrides = {},
): WorkbenchConfig {
  const root = resolve(overrides.root ?? env.CORPUS_ROOT ?? '.');
  const contentRoot = resolve(overrides.contentRoot ?? env.CORPUS_CONTENT_ROOT ?? 'content');
  const manifestPath = resolve(
    overrides.manifestPath ?? (overrides.contentRoot ? undefined : env.CORPUS_MANIFEST_PATH) ?? `${contentRoot}/manifest.json`,
  );

  const migrationYearRaw = overrides.migrationYear !== undefined
    ? overrides.migrationYear
    : env.CORPUS_MIGRATION_YEAR === 'all' || env.CORPUS_MIGRATION_YEAR === ''
      ? null
      : env.CORPUS_MIGRATION_YEAR;
  const migrationYear = migrationYearRaw === null || migrationYearRaw === ''
    ? null
    : readYear(String(migrationYearRaw), 'migrationYear');

  const logLevelRaw = overrides.logLevel ?? env.CORPUS_LOG_LEVEL ?? DEFAULT_CONFIG.logLevel;
  const logLevel = typeof logLevelRaw === 'string'
    ? readLogLevel(logLevelRaw, 'logLevel')
    : logLevelRaw;

  const generatedAtRaw = overrides.generatedAt !== undefined
    ? overrides.generatedAt
    : env.CORPUS_GENERATED_AT;
  const generatedAt = generatedAtRaw === null || generatedAtRaw === undefined || generatedAtRaw === ''
    ? null
    : readIsoDate(String(generatedAtRaw), 'generatedAt');

  const jsonRaw = overrides.json !== undefined
    ? overrides.json
    : env.CORPUS_JSON !== undefined
      ? readBoolean(env.CORPUS_JSON, 'json')
      : DEFAULT_CONFIG.json;
  const copyRaw = overrides.copy !== undefined
    ? overrides.copy
    : env.CORPUS_COPY !== undefined
      ? readBoolean(env.CORPUS_COPY, 'copy')
      : DEFAULT_CONFIG.copy;
  const verifyRaw = overrides.verify !== undefined
    ? overrides.verify
    : env.CORPUS_VERIFY !== undefined
      ? readBoolean(env.CORPUS_VERIFY, 'verify')
      : DEFAULT_CONFIG.verify;

  const indexDirRaw = overrides.indexDir ?? env.CORPUS_INDEX_DIR ?? DEFAULT_CONFIG.indexDir;
  const indexDir = typeof indexDirRaw === 'string' && indexDirRaw.trim()
    ? indexDirRaw.trim()
    : (() => { throw new ConfigError('indexDir must be a non-empty string', 'indexDir'); })();
  if (indexDir === '.' || indexDir === '..' || /[\\/]/.test(indexDir)) {
    throw new ConfigError('indexDir must be a single directory name', 'indexDir');
  }
  const source = overrides.source ?? env.CORPUS_SOURCE ?? null;
  const sourceFilter = source === null || source === '' || source === 'all' ? null : source.trim();

  const dryRunRaw = overrides.dryRun !== undefined
    ? overrides.dryRun
    : env.CORPUS_DRY_RUN !== undefined
      ? readBoolean(env.CORPUS_DRY_RUN, 'dryRun')
      : DEFAULT_CONFIG.dryRun;

  return {
    root,
    contentRoot,
    manifestPath,
    migrationYear,
    logLevel,
    json: jsonRaw,
    copy: copyRaw,
    verify: verifyRaw,
    generatedAt,
    indexDir,
    source: sourceFilter,
    dryRun: dryRunRaw,
  };
}
