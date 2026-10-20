/**
 * Channel classification for corpus title prefixes.
 *
 * Filenames use a variety of editorial prefixes (e.g. `2027百度创建：...`,
 * `2026 抖音动态速览...`, `2026官方公告...`) that identify the publishing
 * channel or column. Classification is heuristics-based and deterministic;
 * unknown prefixes fall back to `other` rather than throwing.
 */

import type { ChannelCategory } from './content.ts';

export interface ChannelInfo {
  /** Normalized channel token as it appeared in the title. */
  label: string;
  /** Coarse channel group. */
  category: ChannelCategory;
}

