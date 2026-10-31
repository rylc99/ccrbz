/**
 * Structural report contracts used by the reporting layer.
 *
 * These interfaces intentionally avoid importing `src/lib/*` so that
 * `src/core/reporting` never depends on higher-level orchestration modules.
 */

export interface InventorySummaryInput {
  root: string;
  files: readonly unknown[];
  countsByYear: Record<string, number>;
  totalBytes: number;
}

export interface MigrationReportInput {
  mode: 'move' | 'copy';
  moved: number;
  skipped: number;
  manifestPath: string;
}

export interface VerificationReportInput {
  ok: boolean;
  checked: number;
  missing: readonly string[];
  mismatched: readonly string[];
  extra: readonly string[];
}
