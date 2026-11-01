/**
 * Typed validation errors and structured diagnostics for the content
 * validation pipeline.
 *
 * Every validation issue carries a stable machine-readable `code`, a
 * human-readable `message`, the offending `file` (when known), and optional
 * `field`/`line` locations. This lets CLI consumers emit per-file diagnostics
 * and quarantine invalid documents without losing context.
 */

export const VALIDATION_CODES = [
  'MISSING_FIELD',
  'UNSUPPORTED_TITLE',
  'INVALID_DATE',
  'DUPLICATE_SLUG',
  'EMPTY_BODY',
  'MALFORMED_LINK',
  'UNSAFE_LINK',
  'INVALID_UTF8',
  'INVALID_FILENAME',
  'SCHEMA_VIOLATION',
] as const;

export type ValidationCode = (typeof VALIDATION_CODES)[number];

export type DiagnosticSeverity = 'error' | 'warning';

export interface ValidationIssue {
  /** Stable, machine-readable issue identifier. */
  code: ValidationCode;
  /** Human-readable explanation. */
  message: string;
  /** File name or relative path where the issue was found. */
  file: string | null;
  /** Structured field or section path, e.g. `metadata.period` or `links[3].url`. */
  field: string | null;
  /** One-based line number inside the normalized document, when applicable. */
  line: number | null;
  severity: DiagnosticSeverity;
}

export type ValidationIssueInput = Omit<ValidationIssue, 'severity'> & {
  severity?: DiagnosticSeverity;
};

export function createIssue(input: ValidationIssueInput): ValidationIssue {
  return { severity: 'error', ...input };
}

/** Format one diagnostic as a deterministic single-line string. */
export function formatIssue(issue: ValidationIssue): string {
  const locationParts = [issue.file ?? '<unknown>'];
  if (issue.line !== null) locationParts.push(`line ${issue.line}`);
  if (issue.field !== null) locationParts.push(issue.field);
  return `${locationParts.join(':')} [${issue.code}] ${issue.message}`;
}

/**
 * Base class for all validation failures raised by this workbench.
 * Retains the full list of issues so callers can present every diagnostic for
 * a file instead of only the first failure.
 */
export class ValidationError extends Error {
  readonly code: ValidationCode;
  readonly issues: readonly ValidationIssue[];
  readonly file: string | null;

  constructor(code: ValidationCode, message: string, issues: readonly ValidationIssue[], file: string | null = null) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.issues = issues;
    this.file = file;
  }
}

/** Raised when a required field is missing, blank, or of the wrong shape. */
export class MissingFieldError extends ValidationError {
  constructor(field: string, file: string | null = null, message = `Required field "${field}" is missing or empty`) {
    super('MISSING_FIELD', message, [createIssue({ code: 'MISSING_FIELD', message, file, field, line: null })], file);
    this.name = 'MissingFieldError';
  }
}

/** Raised when a document title is not recognized as a supported corpus title. */
export class UnsupportedTitleError extends ValidationError {
  constructor(title: string, file: string | null = null, reason = 'title does not match supported corpus title patterns') {
    const message = `Unsupported title "${title}": ${reason}`;
    super('UNSUPPORTED_TITLE', message, [createIssue({ code: 'UNSUPPORTED_TITLE', message, file, field: 'metadata.title.raw', line: null })], file);
    this.name = 'UnsupportedTitleError';
  }
}

/** Raised when a publication date/timestamp is malformed or impossible. */
export class InvalidDateError extends ValidationError {
  constructor(raw: string, file: string | null = null, field = 'metadata.publication.updatedAt') {
    const message = `Invalid date "${raw}"`;
    super('INVALID_DATE', message, [createIssue({ code: 'INVALID_DATE', message, file, field, line: null })], file);
    this.name = 'InvalidDateError';
  }
}

/** Raised when two documents resolve to the same canonical slug. */
export class DuplicateSlugError extends ValidationError {
  readonly slug: string;
  readonly files: readonly string[];

  constructor(slug: string, files: readonly string[]) {
    const message = `Duplicate slug "${slug}" across: ${files.join(', ')}`;
    const issues = files.map((file) => createIssue({
      code: 'DUPLICATE_SLUG',
      message,
      file,
      field: 'slug',
      line: null,
    }));
    super('DUPLICATE_SLUG', message, issues, files[0] ?? null);
    this.name = 'DuplicateSlugError';
    this.slug = slug;
    this.files = files;
  }
}

/** Raised when a document has no meaningful body content. */
export class EmptyBodyError extends ValidationError {
  constructor(file: string | null = null) {
    const message = 'Document body contains no visible content';
    super('EMPTY_BODY', message, [createIssue({ code: 'EMPTY_BODY', message, file, field: 'sections', line: null })], file);
    this.name = 'EmptyBodyError';
  }
}

/** Raised when a markdown/HTML link cannot be parsed or uses an unsafe scheme. */
export class MalformedLinkError extends ValidationError {
  constructor(raw: string, file: string | null = null, line: number | null = null, unsafe = false) {
    const code = unsafe ? 'UNSAFE_LINK' : 'MALFORMED_LINK';
    const message = unsafe
      ? `Unsafe link scheme in "${raw}"`
      : `Malformed markdown link "${raw}"`;
    super(code, message, [createIssue({ code, message, file, field: 'links', line })], file);
    this.name = 'MalformedLinkError';
  }
}

/**
 * Aggregated failure for a batch validation run. Individual per-file failures
 * are preserved in `issues` and `failures` so a CLI can report all of them and
 * still exit with a non-zero code.
 */
export class ValidationBatchError extends ValidationError {
  readonly failures: readonly ValidationFailure[];

  constructor(failures: readonly ValidationFailure[]) {
    const issues = failures.flatMap((failure) => failure.issues);
    const message = `Validation failed for ${failures.length} file(s) with ${issues.length} diagnostic(s)`;
    super('SCHEMA_VIOLATION', message, issues, failures[0]?.file ?? null);
    this.name = 'ValidationBatchError';
    this.failures = failures;
  }
}

export interface ValidationFailure {
  file: string;
  issues: readonly ValidationIssue[];
}
