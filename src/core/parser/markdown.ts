/**
 * Markdown parser for corpus documents into the normalized `ParsedContent` schema.
 *
 * The corpus documents are not conventional markdown articles: they combine a
 * plain-text lead line, inline HTML headings, markdown links/images, promotional
 * paragraphs and an `更新时间：...` footer with a decorative signature. This
 * module orchestrates the pure helpers in `./links.ts`, `./sections.ts`,
 * `./metadata.ts` and `../models/channels.ts`, plus normalization in
 * `../normalization/text.ts` and filename parsing in `./filename.ts`.
 */

import { corpusId, parseCorpusFilename } from './filename.ts';
import { extractLinks, visibleText } from './links.ts';
import { buildTitle, parsePublicationLine } from './metadata.ts';
import { classifyLine, isPureImageLine } from './sections.ts';
import { extractChannel } from '../models/channels.ts';
import {
  CONTENT_SCHEMA_VERSION,
  type ContentLink,
  type ContentSection,
  type ParsedContent,
} from '../models/content.ts';
import { decodeUtf8, normalizeField, normalizeMarkdown } from '../normalization/text.ts';

export interface ParseOptions {
  /** Relative path recorded in `ParsedContent.path`; defaults to null. */
  path?: string | null;
  /** Original filename when the caller has it; otherwise derived from `path`. */
  sourceFile?: string;
}

/**
 * Parse raw markdown text into a normalized `ParsedContent` object.
 * Throws on invalid filename, non-string input, or invalid UTF-8 bytes.
 */
export function parseMarkdownDocument(
  raw: string | Uint8Array,
  filename: string,
  options: ParseOptions = {},
): ParsedContent {
  const parsedName = parseCorpusFilename(filename);
  const text = typeof raw === 'string' ? raw : decodeUtf8(raw, filename);
  const { text: normalized, hadBom, removedFormatChars, replacementChars } = normalizeMarkdown(text);
  const lines = normalized.split('\n');

  const sections: ContentSection[] = [];
  const links: ContentLink[] = [];
  let updatedAt: string | null = null;
  let updatedAtRaw: string | null = null;
  let signature: string | null = null;
  let afterUpdate = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    extractLinks(line, links);

    const updateMatch = UPDATE_LINE_PATTERN.exec(line);
    if (updateMatch && !afterUpdate) {
      updatedAtRaw = line;
      updatedAt = parseUpdatedAt(updateMatch);
      const sigMatch = SIGNATURE_PATTERN.exec(updateMatch[7]);
      if (sigMatch) signature = normalizeField(sigMatch[1]);
      afterUpdate = true;
      sections.push({ index: sections.length, kind: 'footer', text: line });
      continue;
    }

    const kind = classifyLine(line, sections.length === 0, afterUpdate);
    const textContent = kind === 'image' ? '' : visibleText(line);
    // Do not push empty blocks; blank lines separate paragraphs.
    if (!textContent && kind !== 'image') continue;
    sections.push({ index: sections.length, kind, text: textContent });
  }

  const { channel, subject } = extractChannel(normalizeField(parsedName.title));
  const title = buildTitle(parsedName.title);
  // Prefer the filename's channel prefix when the body has no stronger signal.
  if (channel.label && channel.category !== 'other') {
    title.descriptor = channel.label;
  }

  const metadata: ParsedContent['metadata'] = {
    period: parsedName.year,
    title,
    channel,
    source: { label: normalizeField(parsedName.source), origin: 'filename' },
    publication: { updatedAt, updatedAtRaw, signature },
  };

  return {
    id: corpusId(filename),
    schemaVersion: CONTENT_SCHEMA_VERSION,
    sourceFile: filename,
    path: options.path ?? null,
    metadata,
    sections,
    links,
    stats: {
      characters: normalized.length,
      lineCount: lines.length,
      sectionCount: sections.length,
      linkCount: links.length,
      removedFormatChars,
      hadBom,
      replacementChars,
    },
  };
}

/**
 * Load and parse a corpus markdown file from disk.
 */
export async function parseMarkdownFile(
  absolutePath: string,
  filename: string,
  options: ParseOptions = {},
): Promise<ParsedContent> {
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile(absolutePath);
  return parseMarkdownDocument(bytes, filename, options);
}
