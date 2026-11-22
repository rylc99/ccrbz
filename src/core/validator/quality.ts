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
export function assessQuality(content: ParsedContent, options: QualityRuleOptions = {}): QualityAssessment {
  if (!content || typeof content !== 'object' || !content.stats || !Array.isArray(content.sections)) {
    throw new TypeError('assessQuality requires a parsed content object');
  }
  const minCharacters = options.minCharacters ?? 120;
  const maxReplacementChars = options.maxReplacementChars ?? 0;
  const title = `${content.metadata.title.raw} ${content.metadata.title.subject}`;
  const body = visibleBodyText(content);
  const combined = `${title}\n${body}`;
  const flags: QualityFlag[] = [];

  const add = (code: string, severity: QualityFlag['severity'], category: QualityFlag['category'], detail: string) => {
    flags.push({ code, severity, category, detail });
  };

  if (GAMBLING_PATTERN.test(combined)) {
    add('gambling_content', 'critical', 'compliance', 'Document promotes lottery or betting topics');
  }
  if (GUARANTEE_PATTERN.test(combined)) {
    add('guaranteed_returns', 'critical', 'compliance', 'Document claims guaranteed wins or risk-free returns');
  }
  if (CONTACT_PATTERN.test(combined)) {
    add('mentor_solicitation', 'high', 'compliance', 'Document solicits contact with mentors or agents');
  }
  if (DEPOSIT_PATTERN.test(combined)) {
    add('deposit_incentive', 'high', 'compliance', 'Document advertises deposit bonuses or rebates');
  }
  if (PROMO_URL_PATTERN.test(combined)) {
    add('promotional_url', 'high', 'compliance', 'Document contains promotional links or domains');
  }
  if (OBFUSCATED_PATTERN.test(combined) || content.stats.removedFormatChars > 0) {
    add('obfuscated_text', 'medium', 'compliance', 'Document uses Unicode combining or format characters to evade filters');
  }
  if (classifyChannel(content.metadata.channel.label).category === 'other' && !content.metadata.channel.label) {
    add('unknown_channel', 'low', 'quality', 'No channel prefix could be parsed from the title');
  }
  if (content.stats.characters < minCharacters) {
    add('too_short', 'medium', 'quality', `Visible text is shorter than ${minCharacters} characters`);
  }
  if (content.stats.replacementChars > maxReplacementChars) {
    add('encoding_replacement', 'medium', 'integrity', 'UTF-8 decoding produced replacement characters');
  }
  if (BOILERPLATE_PATTERN.test(body)) {
    add('boilerplate', 'low', 'quality', 'Body repeats common promotional boilerplate');
  }
  const checksumFlag = checkChecksum(content, options.checksum);
  if (checksumFlag) flags.push(checksumFlag);
  if (options.duplicateOf) {
    add('duplicate', 'medium', 'quality', `Near-duplicate of ${options.duplicateOf}`);
  }

  flags.sort((a, b) =>
    (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );

  const riskLevel: RiskLevel = flags.reduce<RiskLevel>((worst, flag) => {
    const current = SEVERITY_RANK[flag.severity];
    const best = worst === 'none' ? 0 : SEVERITY_RANK[worst];
    return current > best ? RISK_LEVEL_BY_SEVERITY[flag.severity] : worst;
  }, 'none');

  const penalty = flags.reduce((sum, flag) => sum + SEVERITY_RANK[flag.severity] * 10, 0);
  const qualityScore = Math.max(0, 100 - penalty);

  const blocked = flags.some((flag) => flag.category === 'compliance' && flag.severity === 'critical') ||
    flags.some((flag) => flag.code === 'duplicate' || flag.code === 'invalid_checksum' || flag.code === 'encoding_replacement');
  const eligible = !blocked;
  const validationStatus: ValidationStatus = blocked
    ? (flags.some((flag) => flag.category === 'compliance' && flag.severity === 'critical') ? 'rejected' : 'quarantined')
    : 'approved';

  return {
    riskLevel,
    flags,
    eligible,
    validationStatus,
    qualityScore,
    duplicateOf: options.duplicateOf ?? null,
    fingerprint: sha256Hex(combined),
  };
}
