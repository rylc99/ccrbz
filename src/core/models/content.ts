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

