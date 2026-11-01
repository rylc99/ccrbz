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
