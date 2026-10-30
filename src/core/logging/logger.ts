/**
 * Reusable, dependency-free logging for the corpus workbench.
 *
 * Log lines are deterministic by default (no wall-clock timestamps) so that
 * CLI output and test snapshots remain reproducible. Callers may inject a
 * custom sink and a level threshold.
 */

export const LOG_LEVELS = ['silent', 'error', 'warn', 'info', 'debug'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface LogRecord {
  level: Exclude<LogLevel, 'silent'>;
  message: string;
  /** Optional structured context rendered as `key=value` pairs. */
  context?: Record<string, string | number | boolean | null | undefined>;
}

export type LogSink = (line: string, record: LogRecord) => void;

export interface Logger {
  readonly level: LogLevel;
  error(message: string, context?: LogRecord['context']): void;
  warn(message: string, context?: LogRecord['context']): void;
  info(message: string, context?: LogRecord['context']): void;
  debug(message: string, context?: LogRecord['context']): void;
  /** Emit a record only when the configured level allows it. */
  log(record: LogRecord): void;
}

const LEVEL_RANK: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

export function formatLogLine(record: LogRecord): string {
  const context = record.context ?? {};
  const keys = Object.keys(context).sort();
  const suffix = keys
    .filter((key) => context[key] !== undefined)
    .map((key) => `${key}=${String(context[key])}`)
    .join(' ');
  return suffix ? `[${record.level}] ${record.message} ${suffix}` : `[${record.level}] ${record.message}`;
}

export interface LoggerOptions {
  level?: LogLevel;
  sink?: LogSink;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const level = options.level ?? 'info';
  if (!isLogLevel(level)) {
    throw new TypeError(`Invalid log level: ${String(level)}`);
  }
  const sink: LogSink = options.sink ?? ((line) => process.stderr.write(`${line}\n`));

  const log = (record: LogRecord): void => {
    if (LEVEL_RANK[record.level] > LEVEL_RANK[level]) return;
    if (record.level === 'silent') return;
    sink(formatLogLine(record), record);
  };

  return {
    level,
    log,
    error: (message, context) => log({ level: 'error', message, context }),
    warn: (message, context) => log({ level: 'warn', message, context }),
    info: (message, context) => log({ level: 'info', message, context }),
    debug: (message, context) => log({ level: 'debug', message, context }),
  };
}

/** Logger that discards all records; useful for pure library operations. */
export const silentLogger: Logger = createLogger({ level: 'silent', sink: () => {} });
