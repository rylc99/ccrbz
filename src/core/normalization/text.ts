/**
 * Text normalization utilities for the markdown corpus.
 *
 * Corpus files originate from mixed publishing pipelines and contain UTF-8 BOMs,
 * zero-width format characters, non-breaking spaces, CRLF line endings and
 * repeated whitespace. Normalization is deterministic and preserves visible
 * text: only invisible format characters and whitespace runs are collapsed.
 */

/** Unicode format/control characters that carry no visible content. */
const ZERO_WIDTH_PATTERN = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]/g;

/** Any whitespace run, including NBSP, full-width space and line separators. */
const ANY_WHITESPACE_RUN = /\s+/g;

/** Horizontal whitespace run (all JS whitespace except CR and LF). */
const HORIZONTAL_WHITESPACE_RUN = /[^\S\r\n]+/g;

export interface NormalizationResult {
  /** Visible text with normalized line endings and collapsed whitespace. */
  text: string;
  /** True when a UTF-8 BOM was present at the start of the input. */
  hadBom: boolean;
  /** Number of invisible format characters removed. */
  removedFormatChars: number;
  /** Number of U+FFFD replacement characters present in the input. */
  replacementChars: number;
}

/**
 * Decode a Buffer or Uint8Array as strict UTF-8, stripping a leading BOM.
 * Throws on invalid byte sequences so mojibake is never silently accepted.
 */
export function decodeUtf8(input: Uint8Array, label = 'input'): string {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let decoded: string;
  try {
    decoded = decoder.decode(input);
  } catch (error) {
    throw new Error(`Invalid UTF-8 in ${label}: ${(error as Error).message}`);
  }
  return decoded.charCodeAt(0) === 0xFEFF ? decoded.slice(1) : decoded;
}

/**
 * Remove BOMs, zero-width characters and other invisible format controls while
 * preserving visible punctuation, emoji and CJK text.
 */
export function stripFormatCharacters(text: string): { text: string; removed: number } {
  let removed = 0;
  const cleaned = text.replace(ZERO_WIDTH_PATTERN, () => {
    removed += 1;
    return '';
  });
  return { text: cleaned, removed };
}

/** Collapse runs of horizontal whitespace to a single ASCII space. */
export function collapseWhitespace(text: string): string {
  return text.replace(HORIZONTAL_WHITESPACE_RUN, ' ').trim();
}

/**
 * Normalize a full markdown document:
 * 1. Strip BOMs and zero-width characters.
 * 2. Convert CRLF/CR/line separators to LF and trim each line.
 * 3. Collapse duplicate horizontal whitespace on each line.
 * 4. Collapse 3+ consecutive blank lines to a single blank line.
 */
export function normalizeMarkdown(raw: string): NormalizationResult {
  if (typeof raw !== 'string') {
    throw new TypeError('Expected a string for markdown normalization');
  }

  const hadBom = raw.charCodeAt(0) === 0xFEFF;
  const { text: stripped, removed } = stripFormatCharacters(raw);
  const replacementChars = (stripped.match(/\uFFFD/g) ?? []).length;

  const lines = stripped
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .split('\n')
    .map((line) => collapseWhitespace(line));

  const collapsed: string[] = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line === '') {
      blankRun += 1;
      if (blankRun <= 1) collapsed.push('');
    } else {
      blankRun = 0;
      collapsed.push(line);
    }
  }

  // Trim leading/trailing blank lines while keeping interior blank separators.
  while (collapsed.length > 0 && collapsed[0] === '') collapsed.shift();
  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === '') collapsed.pop();

  return {
    text: collapsed.join('\n'),
    hadBom,
    removedFormatChars: removed,
    replacementChars,
  };
}

/**
 * Normalize a short metadata field (filename segment, heading, signature).
 * Unlike `normalizeMarkdown`, line breaks are folded into spaces.
 */
export function normalizeField(raw: string): string {
  if (typeof raw !== 'string') {
    throw new TypeError('Expected a string for metadata normalization');
  }
  const { text } = stripFormatCharacters(raw);
  return text.replace(ANY_WHITESPACE_RUN, ' ').trim();
}
