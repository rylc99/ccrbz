/**
 * Markdown parser for corpus documents into the normalized `ParsedContent` schema.
 *
 * The corpus documents are not conventional markdown articles: they combine a
 * plain-text lead line, inline HTML headings, markdown links/images, promotional
 * paragraphs and an `更新时间：...` footer with a decorative signature. The
 * parser extracts structured metadata from the filename and body, classifies
 * visible blocks into sections, and collects links/images without attempting to
 * interpret the promotional content itself.
 */

import { corpusId, parseCorpusFilename } from '../../lib/filename.ts';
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
