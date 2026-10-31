/**
 * Section classification for normalized corpus document lines.
 */

import type { SectionKind } from '../models/content.ts';

const MARKDOWN_IMAGE_LINE = /^!\[([^\]]*)\]\([^)]+\)\s*(?:\[[^\]]*\]\([^)]+\))?$/;
const INLINE_HTML = /<[a-z][^>]*>/i;
const MARKDOWN_HEADING = /^#{1,6}\s/;

/**
 * Classify a line given its position and whether the footer update line has
 * already been seen. Pure image blocks carry an empty visible text so that
 * downstream reporting can count them without duplicating link labels.
 */
export function classifyLine(line: string, isFirst: boolean, afterUpdate: boolean): SectionKind {
  if (afterUpdate) return 'footer';
  if (isFirst) return 'lead';
  if (MARKDOWN_IMAGE_LINE.test(line)) return 'image';
  if (INLINE_HTML.test(line) && !MARKDOWN_HEADING.test(line)) return 'html';
  return 'body';
}

export function isPureImageLine(line: string): boolean {
  return MARKDOWN_IMAGE_LINE.test(line);
}
