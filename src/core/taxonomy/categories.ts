/**
 * Deterministic category taxonomy for corpus documents.
 *
 * Categories are assigned by ordered, priority-based keyword rules over the
 * normalized title and visible body text. The taxonomy is deliberately
 * conservative: unknown documents fall back to `general` rather than
 * guessing, and every rule is pure UTF-8 regex matching with no locale-
 * dependent collation.
 */

export const TAXONOMY_VERSION = 1 as const;

export const CATEGORY_IDS = [
  'mentor-recovery',
  'gambling-promotion',
  'platform-directory',
  'strategy-guides',
  'community-recruitment',
  'general',
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export interface CategoryDefinition {
  id: CategoryId;
  label: string;
  description: string;
  /** Match against the normalized title (highest signal). */
  titlePatterns: readonly RegExp[];
  /** Match against the normalized visible body text. */
  bodyPatterns: readonly RegExp[];
}

/**
 * Ordered by descending specificity: a document promising guaranteed returns
 * through a mentor is classified as `mentor-recovery` before a generic
 * gambling keyword can claim it.
 */
