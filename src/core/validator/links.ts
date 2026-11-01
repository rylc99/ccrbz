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
