/**
 * Backward-compatible facade over the core filename parser.
 */

export {
  corpusId,
  CorpusNameError,
  parseCorpusFilename,
} from '../core/parser/filename.ts';
export type { CorpusName } from '../core/parser/filename.ts';
