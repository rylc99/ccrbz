/**
 * Strict markdown/HTML link validation.
 *
 * Unlike `extractLinks`, which quietly skips unsafe URLs, this validator
 * reports malformed syntax and unsafe schemes with line numbers so that
 * invalid documents can be diagnosed and quarantined.
 */

import { ALLOWED_LINK_PROTOCOLS } from './rules.ts';
import type { ValidationIssue } from '../errors/types.ts';
import { createIssue } from '../errors/types.ts';

const MARKDOWN_LINK_TOKEN = /(!?)\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
const MARKDOWN_LINK_OPEN = /(!?)\[[^\]]*\]\(/g;
const HTML_ANCHOR = /<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>/gi;
const UNSAFE_SCHEME = /^(javascript|data|vbscript|file):/i;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Validate a URL's syntax and protocol against the allow-list. */
export function inspectUrl(url: string): { ok: true } | { ok: false; reason: 'unsafe' | 'malformed' } {
  const trimmed = url.replace(/^<|>$/g, '').trim();
  if (!trimmed || /[\s<>]/.test(trimmed)) return { ok: false, reason: 'malformed' };
  if (UNSAFE_SCHEME.test(trimmed)) return { ok: false, reason: 'unsafe' };

  const schemeMatch = SCHEME.exec(trimmed);
  if (schemeMatch) {
    if (!ALLOWED_LINK_PROTOCOLS.has(schemeMatch[1].toLowerCase())) {
      return { ok: false, reason: 'unsafe' };
    }
    try {
      const parsed = new URL(trimmed);
      if (!parsed.hostname) return { ok: false, reason: 'malformed' };
    } catch {
      return { ok: false, reason: 'malformed' };
    }
    return { ok: true };
  }

  // Relative URLs are permitted only when they are clean path references.
  if (trimmed.startsWith('//') || trimmed.includes('..')) return { ok: false, reason: 'malformed' };
  return { ok: true };
}

/** Collect all link diagnostics for one normalized line. */
export function validateLineLinks(line: string, file: string | null, lineNumber: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const validSpans: Array<[number, number]> = [];

  for (const match of line.matchAll(MARKDOWN_LINK_TOKEN)) {
    const start = match.index ?? 0;
    validSpans.push([start, start + match[0].length]);
    const url = match[3].replace(/^<|>$/g, '').trim();
    const result = inspectUrl(url);
    if (!result.ok) {
      issues.push(createIssue({
        code: result.reason === 'unsafe' ? 'UNSAFE_LINK' : 'MALFORMED_LINK',
        message: result.reason === 'unsafe'
          ? `Unsafe link scheme in "${url}"`
          : `Malformed markdown link URL "${url}"`,
        file,
        field: 'links',
        line: lineNumber,
      }));
    }
  }

  // Report markdown link openings that never formed a complete link.
  for (const match of line.matchAll(MARKDOWN_LINK_OPEN)) {
    const start = match.index ?? 0;
    if (validSpans.some(([from, to]) => start >= from && start < to)) continue;
    issues.push(createIssue({
      code: 'MALFORMED_LINK',
      message: `Unclosed or malformed markdown link near "${line.slice(start, start + 24)}"`,
      file,
      field: 'links',
      line: lineNumber,
    }));
  }

  for (const match of line.matchAll(HTML_ANCHOR)) {
    const url = match[1].trim();
    const result = inspectUrl(url);
    if (!result.ok) {
      issues.push(createIssue({
        code: result.reason === 'unsafe' ? 'UNSAFE_LINK' : 'MALFORMED_LINK',
        message: result.reason === 'unsafe'
          ? `Unsafe HTML anchor href "${url}"`
          : `Malformed HTML anchor href "${url}"`,
        file,
        field: 'links',
        line: lineNumber,
      }));
    }
  }

  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.code.localeCompare(b.code));
  return issues;
}
