/**
 * Public entry point for the corpus-workbench library.
 */

// Configuration & logging
export { ConfigError, loadConfig, LOG_LEVELS as CONFIG_LOG_LEVELS } from './config/index.ts';
export type { ConfigOverrides, ConfigSource, WorkbenchConfig } from './config/index.ts';
export { createLogger, formatLogLine, isLogLevel, silentLogger } from './core/logging/logger.ts';
export type { Logger, LoggerOptions, LogLevel, LogRecord, LogSink } from './core/logging/logger.ts';

// Deterministic ordering
export {
  compareCorpusNames,
  comparePaths,
  compareStrings,
  sortByKey,
  sortedKeys,
} from './core/indexing/ordering.ts';

// Core parsing & normalization
export { corpusId, CorpusNameError, parseCorpusFilename } from './core/parser/filename.ts';
export type { CorpusName } from './core/parser/filename.ts';
export { classifyChannel, extractChannel } from './core/models/channels.ts';
export type { ChannelInfo } from './core/models/channels.ts';
export { assertParsedContent, ContentSchemaError, CONTENT_SCHEMA_VERSION } from './core/models/content.ts';
export type {
  ChannelCategory,
  ContentLink,
  ContentMetadata,
  ContentSection,
  ContentStats,
  NormalizedTitle,
  ParsedContent,
  SectionKind,
} from './core/models/content.ts';
export { decodeUtf8, collapseWhitespace, normalizeField, normalizeMarkdown, stripFormatCharacters } from './core/normalization/text.ts';
export type { NormalizationResult } from './core/normalization/text.ts';
export { extractLinks, visibleText } from './core/parser/links.ts';
export { buildTitle, parsePublicationLine, parseUpdatedAt } from './core/parser/metadata.ts';
export type { PublicationInfo } from './core/parser/metadata.ts';
export { isPureImageLine, classifyLine } from './core/parser/sections.ts';
export { parseMarkdownDocument, parseMarkdownFile } from './core/parser/markdown.ts';
export type { ParseOptions } from './core/parser/markdown.ts';

// Reporting
export { formatInventorySummary, formatMigrationReport, formatVerificationReport } from './core/reporting/summary.ts';
export type {
  InventorySummaryInput,
  MigrationReportInput,
  VerificationReportInput,
} from './core/models/reports.ts';

// CLI
export { parseCliArgs, usageText } from './cli/args.ts';
export type { CliParseResult } from './cli/args.ts';
export { executeCommand, runCli } from './cli/run.ts';
export type { CommandDeps, CommandName, CommandResult } from './cli/run.ts';

// Inventory, manifest & migration
export { inventoryDirectory, isWithin } from './lib/inventory.ts';
export type { CorpusEntry, InventoryOptions, InventoryResult } from './lib/inventory.ts';
export {
  assertManifest,
  buildManifest,
  MANIFEST_SCHEMA_VERSION,
  readManifest,
  writeManifest,
  ManifestError,
} from './lib/manifest.ts';
export type { CorpusManifest, ManifestEntry } from './lib/manifest.ts';
export { runMigration, verifyMigration } from './lib/migrate.ts';
export type { MigrationOptions, MigrationReport, VerificationReport } from './lib/migrate.ts';
