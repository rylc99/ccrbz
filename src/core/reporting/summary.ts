/**
 * Deterministic human-readable report formatting.
 *
 * All count maps and diagnostic lists are emitted in sorted code-unit order so
 * reports are byte-for-byte reproducible across runs and locales.
 */

import { compareStrings, sortedKeys } from '../indexing/ordering.ts';
import type {
  InventorySummaryInput,
  MigrationReportInput,
  VerificationReportInput,
} from '../models/reports.ts';

export function formatInventorySummary(result: InventorySummaryInput): string {
  const lines = [
    `Corpus root: ${result.root}`,
    `Markdown files: ${result.files.length}`,
    `Total bytes: ${result.totalBytes}`,
  ];
  for (const year of sortedKeys(result.countsByYear)) {
    lines.push(`  ${year}: ${result.countsByYear[year]}`);
  }
  return lines.join('\n');
}

export function formatMigrationReport(report: MigrationReportInput): string {
  return [
    `migration (${report.mode}): ${report.moved} transferred, ${report.skipped} already present`,
    `manifest: ${report.manifestPath}`,
  ].join('\n');
}

export function formatVerificationReport(report: VerificationReportInput): string {
  const lines = [`verified ${report.checked} files: ${report.ok ? 'OK' : 'FAILED'}`];
  if (!report.ok) {
    const diagnostics = [...report.missing, ...report.mismatched, ...report.extra].sort(compareStrings);
    for (const line of diagnostics) lines.push(`  ${line}`);
  }
  return lines.join('\n');
}
