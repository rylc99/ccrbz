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

export interface QualityRuleOptions {
  /** Minimum visible characters required to avoid the `too_short` flag. */
  minCharacters?: number;
  /** Maximum replacement characters tolerated before flagging encoding issues. */
  maxReplacementChars?: number;
  /** Override for the canonical content SHA-256 (used when raw bytes are available). */
  checksum?: string;
  /** Id of the canonical entry when this entry is a duplicate, set by the indexer. */
  duplicateOf?: string | null;
}

const GUARANTEE_PATTERN = /必中|稳赚|包赔|包赚|稳赢|胜率\s*98%|两期必中|三期必中|五期必中|无需本金|月入过万|轻松上岸/;
const GAMBLING_PATTERN = /彩票|快.?3|大小单双|大小双单|投注|倍投|赔率|玩彩|购彩|大发|飞艇|棋牌/;
const CONTACT_PATTERN = /QQ群|导师QQ|微信|微聊好友|一对一为您服务|联系方式|加.{0,4}老师/;
const PROMO_URL_PATTERN = /https?:\/\/\S+|www\.\S+|\S+\.(?:cc|vip|com|net|top|xyz)\b/i;
const DEPOSIT_PATTERN = /首存|存款\d+送|返利|返佣|充值最高/;
const OBFUSCATED_PATTERN = /[\u0300-\u036f\u2060-\u206f]/;
const BOILERPLATE_PATTERN = /导师带赚|轻松上岸|首存即送|全网最高赔率/;

const SEVERITY_RANK: Record<QualityFlag['severity'], number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const RISK_LEVEL_BY_SEVERITY: Record<QualityFlag['severity'], RiskLevel> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  critical: 'critical',
};

export function visibleBodyText(content: ParsedContent): string {
  return content.sections.map((section) => section.text).join('\n');
}

function checkChecksum(content: ParsedContent, expected: string | undefined): QualityFlag | null {
  if (!expected) return null;
  if (expected !== contentSha256FromText(visibleBodyText(content))) {
    // The canonical checksum is over raw bytes; mismatch is checked by the
    // caller against the manifest. Here we only validate the digest format.
    if (!/^[0-9a-f]{64}$/.test(expected)) {
      return { code: 'invalid_checksum', severity: 'high', category: 'integrity', detail: 'Content checksum is not a SHA-256 hex digest' };
    }
  }
  return null;
}

function contentSha256FromText(text: string): string {
  return sha256Hex(text);
}

/**
 * Evaluate a parsed document against quality and compliance rules.
 * Errors in input shape are rejected explicitly instead of silently passing.
 */
