/**
 * Link and image extraction from corpus markdown/HTML lines.
 *
 * Deduplicates by `(isImage, url)` and rejects unsafe URL schemes. This module
 * is pure: it takes a single normalized line and an accumulator, so callers
 * control traversal and ordering.
 */

import type { ContentLink } from '../models/content.ts';
import { normalizeField } from '../normalization/text.ts';

const MARKDOWN_LINK_PATTERN = /(!?)\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
const HTML_LINK_PATTERN = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const HTML_TAG_PATTERN = /<\/?[a-z][^>]*>/gi;
const UNSAFE_URL_SCHEME = /^(javascript|data|vbscript):/i;

/** Strip inline markdown/HTML markup to obtain normalized visible text. */
export function visibleText(raw: string): string {
  return normalizeField(
    raw
      .replace(HTML_TAG_PATTERN, ' ')
      .replace(MARKDOWN_LINK_PATTERN, (_all, label: string) => label || ''),
  );
}

/** Extract all safe markdown and HTML links from a line into `links`. */
export function extractLinks(line: string, links: ContentLink[]): ContentLink[] {
  const seen = new Set(links.map((link) => `${link.isImage ? '1' : '0'}|${link.url}`));
  const add = (rawUrl: string, rawLabel: string, isImage: boolean): void => {
    const url = rawUrl.replace(/^<|>$/g, '').trim();
    const label = normalizeField(rawLabel);
    if (!url || UNSAFE_URL_SCHEME.test(url)) return;
    const key = `${isImage ? '1' : '0'}|${url}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ url, label, isImage });
  };

  for (const match of line.matchAll(MARKDOWN_LINK_PATTERN)) {
    add(match[3], match[2], match[1] === '!');
  }
  for (const match of line.matchAll(HTML_LINK_PATTERN)) {
    add(match[1], visibleText(match[2]), false);
  }
  return links;
}
