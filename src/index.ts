/**
 * Public entry point for the corpus-workbench library.
 */

export { corpusId, CorpusNameError, parseCorpusFilename } from './lib/filename.ts';
export type { CorpusName } from './lib/filename.ts';
export { formatInventorySummary, inventoryDirectory, isWithin } from './lib/inventory.ts';
export type { CorpusEntry, InventoryResult } from './lib/inventory.ts';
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
