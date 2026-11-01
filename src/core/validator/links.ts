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
