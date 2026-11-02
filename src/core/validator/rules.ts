/**
 * Validation limits, date helpers and canonical slug construction.
 */

import { normalizeField } from '../normalization/text.ts';

export interface ValidationRules {
  /** Earliest four-digit publication year accepted in filenames and dates. */
  minYear: number;
  /** Latest four-digit publication year accepted in filenames and dates. */
  maxYear: number;
  /** Minimum visible body characters required for a non-empty document. */
  minBodyCharacters: number;
  /** Minimum visible title characters after removing the year prefix. */
  minTitleCharacters: number;
}
