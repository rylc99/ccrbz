/**
 * Human-readable formatting for catalog indexes and quality reports.
 */

import { compareStrings, sortedKeys } from '../indexing/ordering.ts';
import type { CatalogIndex, CatalogReport, CatalogSummary } from '../indexing/catalog.ts';

function formatCountMap(label: string, counts: Record<string, number>): string[] {
  const lines = [`${label}:`];
  for (const key of sortedKeys(counts)) lines.push(`  ${key}: ${counts[key]}`);
  return lines;
}

export function formatCatalogSummary(summary: CatalogSummary): string {
  const lines = [
    `Catalog entries: ${summary.total}`,
    `  eligible: ${summary.eligible}`,
    `  rejected: ${summary.rejected}`,
    `  quarantined: ${summary.quarantined}`,
    `  duplicates: ${summary.duplicates}`,
    ...formatCountMap('By category', summary.byCategory),
    ...formatCountMap('By risk level', summary.byRiskLevel),
    ...formatCountMap('By year', summary.byYear),
    'Top tags:',
    ...summary.topTags.map(({ tag, count }) => `  ${tag}: ${count}`),
  ];
  return lines.join('\n');
}

export function formatCatalogReport(report: CatalogReport): string {
  const lines = [
    `Catalog report (${report.generatedAt}): ${report.counts.total} entries, ${report.counts.eligible} promoted`,
    ...formatCountMap('Flags by code', report.flagsByCode),
    `Duplicate groups: ${report.duplicateGroups.length}`,
  ];
  for (const group of report.duplicateGroups) {
    lines.push(`  ${[...group].sort(compareStrings).join(', ')}`);
  }
  return lines.join('\n');
}

export function formatCatalogIndex(index: CatalogIndex): string {
  return [
    `Catalog index (schema ${index.schemaVersion}, taxonomy ${index.taxonomyVersion})`,
    `Generated at: ${index.generatedAt}`,
    formatCatalogSummary(index.summary),
  ].join('\n');
}
