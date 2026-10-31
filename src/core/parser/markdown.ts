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
  type NormalizedTitle,
  type ParsedContent,
  type SectionKind,
} from '../models/content.ts';
import { decodeUtf8, normalizeField, normalizeMarkdown } from '../normalization/text.ts';

export interface ParseOptions {
  /** Relative path recorded in `ParsedContent.path`; defaults to null. */
  path?: string | null;
  /** Original filename when the caller has it; otherwise derived from `path`. */
  sourceFile?: string;
}

const UPDATE_LINE_PATTERN = /^更新时间[：:]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2})\s*时\s*(\d{1,2})\s*分\s*(\d{1,2})\s*秒(.*)$/;
const SIGNATURE_PATTERN = /【([^【】]+)】/;
const MARKDOWN_LINK_PATTERN = /(!?)\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
const HTML_LINK_PATTERN = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const HTML_TAG_PATTERN = /<\/?[a-z][^>]*>/gi;
const MARKDOWN_IMAGE_LINE = /^!\[([^\]]*)\]\([^)]+\)\s*(?:\[[^\]]*\]\([^)]+\))?$/;

/** Parse a `YYYY年MM月DD日HH时MM分SS秒` timestamp in Asia/Shanghai into ISO UTC. */
function parseUpdatedAt(match: RegExpExecArray): string | null {
  const [, year, month, day, hour, minute, second] = match;
  const parts = [year, month, day, hour, minute, second].map(Number);
  if (parts[1] < 1 || parts[1] > 12 || parts[2] < 1 || parts[2] > 31 ||
      parts[3] > 23 || parts[4] > 59 || parts[5] > 59) {
    return null;
  }
  // Asia/Shanghai is UTC+08:00 with no DST; subtract 8 hours to obtain UTC.
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3] - 8, parts[4], parts[5]);
  const date = new Date(utc);
  if (Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== parts[0] ||
      date.getUTCMonth() !== parts[1] - 1 ||
      date.getUTCDate() !== parts[2] ||
      date.getUTCHours() !== (parts[3] + 16) % 24) {
    return null;
  }
  return date.toISOString();
}

/** Strip inline markdown/HTML markup to obtain normalized visible text. */
function visibleText(raw: string): string {
  return normalizeField(
    raw
      .replace(HTML_TAG_PATTERN, ' ')
      .replace(MARKDOWN_LINK_PATTERN, (_all, label: string) => label || ''),
  );
}

function extractLinks(line: string, links: ContentLink[]): void {
  const seen = new Set(links.map((link) => `${link.isImage ? '1' : '0'}|${link.url}`));
  const add = (rawUrl: string, rawLabel: string, isImage: boolean): void => {
    const url = rawUrl.replace(/^<|>$/g, '').trim();
    const label = normalizeField(rawLabel);
    if (!url || /^(javascript|data|vbscript):/i.test(url)) return;
    const key = `${isImage ? '1' : '0'}|${url}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ url, label, isImage });
  };

  for (const match of line.matchAll(MARKDOWN_LINK_PATTERN)) {
    add(match[2], match[1], match[0].startsWith('!'));
  }
  for (const match of line.matchAll(HTML_LINK_PATTERN)) {
    add(match[1], visibleText(match[2]), false);
  }
}

function classifyLine(line: string, isFirst: boolean, afterUpdate: boolean): SectionKind {
  if (afterUpdate) return 'footer';
  if (isFirst) return 'lead';
  if (MARKDOWN_IMAGE_LINE.test(line)) return 'image';
  if (/<[a-z][^>]*>/i.test(line) && !/^#{1,6}\s/.test(line)) return 'html';
  return 'body';
}

function buildTitle(rawTitle: string): NormalizedTitle {
  const normalized = normalizeField(rawTitle);
  const { channel, subject } = extractChannel(normalized);
  const yearPrefix = /^(\d{4})\s*/.exec(normalized);
  const descriptor = channel.label || null;
  return { raw: normalized, subject, descriptor };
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
