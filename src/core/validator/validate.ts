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
export function validateParsedContent(
  content: unknown,
  options: ValidateOptions = {},
): ValidationResult {
  const rules = options.rules ?? DEFAULT_VALIDATION_RULES;
  const issues: ValidationIssue[] = [];
  const file = typeof content === 'object' && content !== null && 'sourceFile' in content
    ? String((content as { sourceFile?: unknown }).sourceFile ?? '')
    : null;
  const label = file || '<unknown>';

  let parsed: ParsedContent;
  try {
    assertParsedContent(content);
    parsed = content as ParsedContent;
  } catch (error) {
    add(issues, createIssue({
      code: 'SCHEMA_VIOLATION',
      message: (error as Error).message,
      file: label,
      field: null,
      line: null,
    }));
    return { ok: false, issues, slug: null };
  }

  const { metadata, sections, links } = parsed;

  // 1. Required fields.
  const required: Array<[string, unknown]> = [
    ['metadata.period', metadata.period],
    ['metadata.title.raw', metadata.title.raw],
    ['metadata.title.subject', metadata.title.subject],
    ['metadata.channel.label', metadata.channel.label],
    ['metadata.source.label', metadata.source.label],
    ['metadata.publication.updatedAtRaw', metadata.publication.updatedAtRaw],
  ];
  for (const [field, value] of required) {
    if (typeof value !== 'string' || normalizeField(value).length === 0) {
      add(issues, createIssue({
        code: 'MISSING_FIELD',
        message: `Required field "${field}" is missing or empty`,
        file: label,
        field,
        line: null,
      }));
    }
  }

  if (!isSupportedYear(metadata.period, rules)) {
    add(issues, createIssue({
      code: 'INVALID_DATE',
      message: `Unsupported period year "${metadata.period}"`,
      file: label,
      field: 'metadata.period',
      line: null,
    }));
  }

  // 2. Supported title check.
  const subject = normalizeField(metadata.title.subject);
  if (!SUPPORTED_TITLE_PATTERN.test(subject) || subject.length < rules.minTitleCharacters) {
    add(issues, createIssue({
      code: 'UNSUPPORTED_TITLE',
      message: `Unsupported title "${metadata.title.raw}": subject is too short or empty`,
      file: label,
      field: 'metadata.title.subject',
      line: null,
    }));
  } else if (/^[【\[(（]/.test(subject) || /\]\s*\[|\)\s*\(/.test(subject)) {
    add(issues, createIssue({
      code: 'UNSUPPORTED_TITLE',
      message: `Unsupported title "${metadata.title.raw}": unexpected decorative brackets`,
      file: label,
      field: 'metadata.title.subject',
      line: null,
    }));
  }

  // 3. Date validation: both the footer line and its derived ISO timestamp.
  const rawLine = metadata.publication.updatedAtRaw;
  if (rawLine !== null) {
    const match = UPDATE_LINE_PATTERN.exec(rawLine);
    if (!match) {
      add(issues, createIssue({
        code: 'INVALID_DATE',
        message: `Invalid date line "${rawLine}"`,
        file: label,
        field: 'metadata.publication.updatedAtRaw',
        line: null,
      }));
    } else {
      const parts = match.slice(1, 7).map(Number);
      const iso = parseShanghaiTimestamp(parts[0], parts[1], parts[2], parts[3], parts[4], parts[5], rules);
      if (iso === null) {
        add(issues, createIssue({
          code: 'INVALID_DATE',
          message: `Impossible date in "${rawLine}"`,
          file: label,
          field: 'metadata.publication.updatedAtRaw',
          line: null,
        }));
      }
    }
  }
  if (metadata.publication.updatedAt !== null && Number.isNaN(Date.parse(metadata.publication.updatedAt))) {
    add(issues, createIssue({
      code: 'INVALID_DATE',
      message: `Invalid ISO timestamp "${metadata.publication.updatedAt}"`,
      file: label,
      field: 'metadata.publication.updatedAt',
      line: null,
    }));
  }

  // 4. Non-empty visible body.
  const bodyLength = sections
    .filter((section) => section.kind === 'body' || section.kind === 'lead')
    .map((section) => normalizeField(section.text))
    .join('').length;
  if (bodyLength < rules.minBodyCharacters) {
    add(issues, createIssue({
      code: 'EMPTY_BODY',
      message: `Body has ${bodyLength} visible character(s); at least ${rules.minBodyCharacters} required`,
      file: label,
      field: 'sections',
      line: null,
    }));
  }

  // 5. Extracted links must be safe (links.ts already filtered malformed ones).
  for (const [index, link] of links.entries()) {
    const url = link.url.trim();
    if (!url || /^(javascript|data|vbscript|file):/i.test(url)) {
      add(issues, createIssue({
        code: 'UNSAFE_LINK',
        message: `Unsafe link URL "${url}"`,
        file: label,
        field: `links[${index}].url`,
        line: null,
      }));
    }
  }

  const slug = metadata.period && subject && metadata.source.label
    ? documentSlug(metadata.period, subject, metadata.source.label)
    : null;

  if (options.throwOnError === true && issues.length > 0) {
    throw issueToError(issues[0], label);
  }
  return { ok: issues.length === 0, issues, slug };
}

/** Map an issue code to its dedicated typed error class when available. */
export function issueToError(issue: ValidationIssue, file: string | null = issue.file): Error {
  const target = file ?? issue.file;
  switch (issue.code as ValidationCode) {
    case 'MISSING_FIELD':
      return new MissingFieldError(issue.field ?? 'unknown', target, issue.message);
    case 'UNSUPPORTED_TITLE':
      return new UnsupportedTitleError(issue.field ?? '', target);
    case 'INVALID_DATE':
      return new InvalidDateError(issue.field ?? '', target);
    case 'EMPTY_BODY':
      return new EmptyBodyError(target);
    case 'MALFORMED_LINK':
    case 'UNSAFE_LINK':
      return new MalformedLinkError(issue.message, target, issue.line, issue.code === 'UNSAFE_LINK');
    default:
      return new ValidationBatchError([{ file: target ?? '<unknown>', issues: [issue] }]);
  }
}

/**
 * Validate a single parsed document, including raw-line link syntax that the
 * permissive parser discards. `lines` should be normalized document lines.
 */
export function validateDocument(
  content: unknown,
  lines: readonly string[] | null = null,
  options: ValidateOptions = {},
): ValidationResult {
  const result = validateParsedContent(content, options);
  const file = result.issues[0]?.file ?? (
    typeof content === 'object' && content !== null && 'sourceFile' in content
      ? String((content as { sourceFile?: unknown }).sourceFile ?? '<unknown>')
      : '<unknown>'
  );
  if (lines !== null) {
    for (const [index, line] of lines.entries()) {
      for (const issue of validateLineLinks(line, file, index + 1)) {
        // Avoid duplicating unsafe-scheme diagnostics already reported for links[].
        if (issue.code === 'UNSAFE_LINK' && result.issues.some((existing) => existing.code === 'UNSAFE_LINK')) {
          continue;
        }
        add(result.issues, issue);
      }
    }
  }
  result.issues.sort(compareIssues);
  result.ok = result.issues.length === 0;
  if (options.throwOnError === true && result.issues.length > 0) {
    throw issueToError(result.issues[0], file);
  }
  return result;
}

export function compareIssues(a: ValidationIssue, b: ValidationIssue): number {
  const fileA = a.file ?? '';
  const fileB = b.file ?? '';
  if (fileA !== fileB) return fileA < fileB ? -1 : 1;
  const lineA = a.line ?? Number.MAX_SAFE_INTEGER;
  const lineB = b.line ?? Number.MAX_SAFE_INTEGER;
  if (lineA !== lineB) return lineA - lineB;
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  const fieldA = a.field ?? '';
  const fieldB = b.field ?? '';
  if (fieldA !== fieldB) return fieldA < fieldB ? -1 : 1;
  return a.message < b.message ? -1 : a.message > b.message ? 1 : 0;
}

export interface BatchValidationOptions extends ValidateOptions {
  /** Path prefix included in diagnostics and quarantine file names. */
  basePath?: string;
  /** Fail the entire batch when duplicate slugs are found (default: true). */
  detectDuplicates?: boolean;
}

export interface BatchValidationResult {
  ok: boolean;
  checked: number;
  passed: string[];
  failures: ValidationFailure[];
  issues: ValidationIssue[];
}

/** Validate a collection of `{ file, content, lines? }` entries plus duplicate slugs. */
