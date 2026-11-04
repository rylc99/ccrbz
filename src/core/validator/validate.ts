/**
 * Strict schema/domain validation for parsed corpus documents.
 *
 * Validators collect every issue for a single document so that diagnostics are
 * actionable, and optionally throw a typed error when the caller prefers
 * exception-based control flow. Cross-file checks (duplicate slugs) live in
 * `validateBatch` / `validateDirectory`.
 */

import {
  EmptyBodyError,
  InvalidDateError,
  MalformedLinkError,
  MissingFieldError,
  UnsupportedTitleError,
  ValidationBatchError,
  createIssue,
  type ValidationCode,
  type ValidationFailure,
  type ValidationIssue,
} from '../errors/types.ts';
import { parseCorpusFilename } from '../parser/filename.ts';
import { parseUpdatedAt } from '../parser/metadata.ts';
import { assertParsedContent, type ParsedContent } from '../models/content.ts';
import { normalizeField } from '../normalization/text.ts';
import { validateLineLinks } from './links.ts';
import {
  DEFAULT_VALIDATION_RULES,
  documentSlug,
  isSupportedYear,
  parseShanghaiTimestamp,
  type ValidationRules,
} from './rules.ts';

const UPDATE_LINE_PATTERN = /^更新时间[：:]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2})\s*时\s*(\d{1,2})\s*分\s*(\d{1,2})\s*秒/;
const SUPPORTED_TITLE_PATTERN = /\S/;

export interface ValidateOptions {
  rules?: ValidationRules;
  /** Throw a typed ValidationError (first issue) in addition to returning issues. */
  throwOnError?: boolean;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  /** Canonical slug when metadata required for it is present; otherwise null. */
  slug: string | null;
}

function add(issues: ValidationIssue[], issue: ValidationIssue): void {
  issues.push(issue);
}

/**
 * Validate a single `ParsedContent` object without throwing. All issues are
 * returned in deterministic order: required fields, title, date, body, links.
 */
