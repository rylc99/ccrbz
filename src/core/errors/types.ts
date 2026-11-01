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

