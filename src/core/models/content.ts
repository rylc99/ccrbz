/**
 * Normalized content schema for parsed corpus documents.
 *
 * The schema is intentionally storage-neutral: every parsed document is a
 * plain JSON-serializable `ParsedContent` object. See docs/CONTENT_SCHEMA.md
 * for field-level documentation and invariants.
 */

export const CONTENT_SCHEMA_VERSION = 1 as const;

export type ChannelCategory = 'search' | 'encyclopedia' | 'editorial' | 'official' | 'other';

export type SectionKind = 'lead' | 'body' | 'html' | 'image' | 'footer';

export interface ContentSection {
  /** Zero-based order within the document. */
  index: number;
  /** Coarse block classification. */
  kind: SectionKind;
  /** Normalized visible text of the block (empty for pure image blocks). */
  text: string;
}

export interface ContentLink {
  /** Original URL found in the markdown or HTML anchor. */
  url: string;
  /** Link text, normalized; empty when absent. */
  label: string;
  /** True when the link came from a markdown image construct. */
  isImage: boolean;
}

export interface NormalizedTitle {
  /** Complete title segment from the filename, normalized. */
  raw: string;
  /** Title with the leading publication-year prefix removed. */
  subject: string;
  /** Optional descriptor between the year prefix and the subject (e.g. "百科海策"). */
  descriptor: string | null;
}

export interface ContentMetadata {
  /** Four-digit publication period (year) derived from the filename. */
  period: string;
  /** Structured title metadata. */
  title: NormalizedTitle;
  /** Publishing channel parsed from the filename title prefix. */
  channel: {
    /** Original channel token, e.g. "百度创建"; empty when no prefix was found. */
    label: string;
    /** Coarse channel group. */
    category: ChannelCategory;
  };
  /** Publication/outlet label parsed from the filename `--<source>` suffix. */
  source: {
    label: string;
    /** Location of the source label. */
    origin: 'filename' | 'body';
  };
  /** Timestamp and decorative signature extracted from the document footer. */
  publication: {
    /** ISO-8601 UTC timestamp when parseable, otherwise null. */
    updatedAt: string | null;
    /** Raw `更新时间：...` line, normalized; null when absent. */
    updatedAtRaw: string | null;
    /** Decorative footer signature inside 【...】, when present. */
    signature: string | null;
  };
}

export interface ContentStats {
  /** Visible character count of the normalized document. */
  characters: number;
  /** Number of lines in the normalized document. */
  lineCount: number;
  /** Number of extracted sections. */
  sectionCount: number;
  /** Number of extracted links/images. */
  linkCount: number;
  /** Number of invisible format characters stripped during normalization. */
  removedFormatChars: number;
  /** True when a UTF-8 BOM was present at the start of the input. */
  hadBom: boolean;
  /** Number of U+FFFD replacement characters detected in the input. */
  replacementChars: number;
}

export interface ParsedContent {
  /** Stable identifier derived from the raw filename (see corpusId). */
  id: string;
  schemaVersion: typeof CONTENT_SCHEMA_VERSION;
  /** Original filename, untouched. */
  sourceFile: string;
  /** Relative path to the document, when known. */
  path: string | null;
  metadata: ContentMetadata;
  sections: ContentSection[];
  links: ContentLink[];
  stats: ContentStats;
}

export class ContentSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentSchemaError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, field: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ContentSchemaError(`Field "${field}" must be a non-empty string`);
  }
}

function assertNullableString(value: unknown, field: string): void {
  if (value !== null && typeof value !== 'string') {
    throw new ContentSchemaError(`Field "${field}" must be a string or null`);
  }
}

/**
 * Validate a parsed content object (or decoded JSON) against the schema.
 * Throws ContentSchemaError with a descriptive message on the first violation.
 */
export function assertParsedContent(value: unknown): asserts value is ParsedContent {
  if (!isRecord(value)) {
    throw new ContentSchemaError('Content must be an object');
  }
  if (value.schemaVersion !== CONTENT_SCHEMA_VERSION) {
    throw new ContentSchemaError(`Unsupported content schemaVersion: ${String(value.schemaVersion)}`);
  }
  assertString(value.id, 'id');
  assertString(value.sourceFile, 'sourceFile');
  assertNullableString(value.path, 'path');

  const metadata = value.metadata;
  if (!isRecord(metadata)) {
    throw new ContentSchemaError('Field "metadata" must be an object');
  }
  assertString(metadata.period, 'metadata.period');
  if (!/^\d{4}$/.test(metadata.period as string)) {
    throw new ContentSchemaError('metadata.period must be a four-digit year');
  }

  if (!isRecord(metadata.title)) {
    throw new ContentSchemaError('Field "metadata.title" must be an object');
  }
  assertString(metadata.title.raw, 'metadata.title.raw');
  assertString(metadata.title.subject, 'metadata.title.subject');
  assertNullableString(metadata.title.descriptor, 'metadata.title.descriptor');

  if (!isRecord(metadata.channel)) {
    throw new ContentSchemaError('Field "metadata.channel" must be an object');
  }
  if (typeof metadata.channel.label !== 'string') {
    throw new ContentSchemaError('metadata.channel.label must be a string');
  }
  if (!['search', 'encyclopedia', 'editorial', 'official', 'other'].includes(String(metadata.channel.category))) {
    throw new ContentSchemaError('metadata.channel.category is invalid');
  }

  if (!isRecord(metadata.source)) {
    throw new ContentSchemaError('Field "metadata.source" must be an object');
  }
  assertString(metadata.source.label, 'metadata.source.label');
  if (metadata.source.origin !== 'filename' && metadata.source.origin !== 'body') {
    throw new ContentSchemaError('metadata.source.origin must be "filename" or "body"');
  }

  if (!isRecord(metadata.publication)) {
    throw new ContentSchemaError('Field "metadata.publication" must be an object');
  }
  assertNullableString(metadata.publication.updatedAt, 'metadata.publication.updatedAt');
  assertNullableString(metadata.publication.updatedAtRaw, 'metadata.publication.updatedAtRaw');
  assertNullableString(metadata.publication.signature, 'metadata.publication.signature');
  if (typeof metadata.publication.updatedAt === 'string' && Number.isNaN(Date.parse(metadata.publication.updatedAt))) {
    throw new ContentSchemaError('metadata.publication.updatedAt must be an ISO date string');
  }

  if (!Array.isArray(value.sections)) {
    throw new ContentSchemaError('Field "sections" must be an array');
  }
  const kinds = new Set(['lead', 'body', 'html', 'image', 'footer']);
  value.sections.forEach((section, index) => {
    if (!isRecord(section)) {
      throw new ContentSchemaError(`sections[${index}] must be an object`);
    }
    if (section.index !== index) {
      throw new ContentSchemaError(`sections[${index}].index must equal ${index}`);
    }
    if (!kinds.has(String(section.kind))) {
      throw new ContentSchemaError(`sections[${index}].kind is invalid`);
    }
    if (typeof section.text !== 'string') {
      throw new ContentSchemaError(`sections[${index}].text must be a string`);
    }
  });

  if (!Array.isArray(value.links)) {
    throw new ContentSchemaError('Field "links" must be an array');
  }
  value.links.forEach((link, index) => {
    if (!isRecord(link) || typeof link.url !== 'string' || !link.url) {
      throw new ContentSchemaError(`links[${index}].url must be a non-empty string`);
    }
    if (typeof link.label !== 'string' || typeof link.isImage !== 'boolean') {
      throw new ContentSchemaError(`links[${index}] has invalid label or isImage`);
    }
  });

  if (!isRecord(value.stats)) {
    throw new ContentSchemaError('Field "stats" must be an object');
  }
  for (const key of ['characters', 'lineCount', 'sectionCount', 'linkCount', 'removedFormatChars', 'replacementChars']) {
    const num = value.stats[key];
    if (typeof num !== 'number' || !Number.isInteger(num) || num < 0) {
      throw new ContentSchemaError(`stats.${key} must be a non-negative integer`);
    }
  }
  if (typeof value.stats.hadBom !== 'boolean') {
    throw new ContentSchemaError('stats.hadBom must be a boolean');
  }
  if (value.stats.sectionCount !== value.sections.length) {
    throw new ContentSchemaError('stats.sectionCount does not match sections.length');
  }
  if (value.stats.linkCount !== value.links.length) {
    throw new ContentSchemaError('stats.linkCount does not match links.length');
  }
}
