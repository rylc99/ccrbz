/**
 * Deterministic tag extraction rules for corpus documents.
 *
 * Tags are normalized lowercase ASCII identifiers sorted in code-unit order.
 * Matching operates on the combined title + visible body so short titles
 * still receive meaningful topic labels.
 */

export interface TagRule {
  id: string;
  label: string;
  pattern: RegExp;
}
