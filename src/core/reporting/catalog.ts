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
