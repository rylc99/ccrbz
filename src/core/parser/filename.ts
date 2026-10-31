/**
 * Parsing and validation helpers for corpus markdown filenames.
 *
 * Corpus filenames follow the shape: `<year><title>--<source>.md`.
 * Some filenames intentionally contain Unicode format characters such as
 * U+FEFF (BOM) inside the title; parsing preserves the raw name verbatim.
 */

export interface CorpusName {
  /** Original filename including extension, untouched. */
  rawName: string;
  /** Four-digit year prefix, e.g. "2026". */
  year: string;
  /** Title segment before the `--` separator. */
  title: string;
  /** Source/publication label after the `--` separator. */
  source: string;
}

export class CorpusNameError extends Error {
  readonly rawName: string;

  constructor(message: string, rawName: string) {
    super(message);
    this.name = 'CorpusNameError';
    this.rawName = rawName;
  }
}

const MARKDOWN_EXTENSION = '.md';
const YEAR_PATTERN = /^(\d{4})/;

/**
 * Validate a bare filename (no path separators) and parse its components.
 * Throws CorpusNameError on invalid input rather than silently guessing.
 */
export function parseCorpusFilename(rawName: string): CorpusName {
  if (typeof rawName !== 'string' || rawName.length === 0) {
    throw new CorpusNameError('Filename must be a non-empty string', String(rawName));
  }
  if (rawName !== rawName.trim()) {
    throw new CorpusNameError('Filename must not have leading or trailing whitespace', rawName);
  }
  if (/[\\/]/.test(rawName) || rawName === '.' || rawName === '..') {
    throw new CorpusNameError('Filename must not contain path separators', rawName);
  }
  if (!rawName.toLowerCase().endsWith(MARKDOWN_EXTENSION)) {
    throw new CorpusNameError('Filename must end with .md', rawName);
  }

  const stem = rawName.slice(0, -MARKDOWN_EXTENSION.length);
  const yearMatch = YEAR_PATTERN.exec(stem);
  if (!yearMatch) {
    throw new CorpusNameError('Filename must start with a four-digit year', rawName);
  }
  const year = yearMatch[1];
  const separatorIndex = stem.lastIndexOf('--');
  if (separatorIndex <= year.length || separatorIndex === stem.length - 2) {
    throw new CorpusNameError('Filename must contain a "--<source>" suffix', rawName);
  }

  const title = stem.slice(0, separatorIndex).trim();
  const source = stem.slice(separatorIndex + 2).trim();
  if (!title || !source) {
    throw new CorpusNameError('Both title and source segments must be non-empty', rawName);
  }

  return { rawName, year, title, source };
}

/**
 * Build a stable, filesystem-safe identifier from a raw corpus filename.
 * Uses FNV-1a over UTF-16 code units so names with format characters remain
 * distinguishable without embedding them in the identifier.
 */
export function corpusId(rawName: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < rawName.length; i += 1) {
    hash ^= rawName.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `doc-${hash.toString(16).padStart(8, '0')}`;
}
