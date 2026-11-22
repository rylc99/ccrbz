/**
 * Quality and compliance/risk assessment for parsed corpus documents.
 *
 * The corpus consists of gambling/promotional spam. The goal of this layer is
 * to flag unsafe or low-quality entries deterministically so that catalog
 * consumers can filter them out, never to promote them. All flags carry a
 * stable severity and machine-readable reason code.
 */

import { sha256Hex } from '../indexing/checksum.ts';
import { classifyChannel } from '../models/channels.ts';
import type { ParsedContent } from '../models/content.ts';

export const RISK_LEVELS = ['critical', 'high', 'medium', 'low', 'none'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const VALIDATION_STATUSES = ['approved', 'quarantined', 'rejected'] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

export interface QualityFlag {
  code: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: 'compliance' | 'quality' | 'integrity';
  detail: string;
}

export interface QualityAssessment {
  /** Highest severity across `flags`, or `none`. */
  riskLevel: RiskLevel;
  /** Compliance and quality flags in deterministic code order. */
  flags: QualityFlag[];
  /** Whether the entry is eligible to be promoted in downstream indexes. */
  eligible: boolean;
  validationStatus: ValidationStatus;
  /** Numeric quality score in [0, 100]. */
  qualityScore: number;
  /** Duplicate grouping key when a near-duplicate body is detected. */
  duplicateOf: string | null;
  /** Normalized content digest used for deduplication. */
  fingerprint: string;
}
