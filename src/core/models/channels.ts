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

const PREFIX_RULES: ReadonlyArray<{ category: ChannelCategory; patterns: RegExp[] }> = [
  {
    category: 'search',
    patterns: [
      /^百度/, /^抖音/, /^快手/, /^小红书/, /^微博/, /^知乎/, /^谷歌/, /^腾讯/,
      /^头条/, /^必应/, /^搜狗/, /^360/, /^B站/, /^哔哩/, /^贴吧/, /^论坛/,
    ],
  },
  {
    category: 'encyclopedia',
    patterns: [
      /^百科/, /^秒懂/, /^科普/, /^知识/, /^词条/, /^学堂/, /^课堂/, /^第一/,
      /^专题/, /^年度/, /^综合/, /^华录/, /^博评/, /^叙录/, /^札记/, /^溯源/,
      /^观物/, /^时志/, /^广闻/, /^臻品/, /^问答/, /^风览/, /^月度/, /^本周/, /^本月/,
      /^每日/, /^今日/, /^即时/, /^热点/, /^前沿/, /^专业/, /^权威/, /^核心/, /^深度/,
      /^独家/, /^实用/, /^精选/, /^系统/, /^经验/, /^进阶/, /^基础/, /^新手/, /^生活/,
      /^科学/, /^科技/, /^市场/, /^社会/, /^数据/, /^文化/, /^教育/, /^投资/, /^玩家/,
      /^自然/, /^生命/, /^物理/, /^舆情/, /^观点/, /^认知/, /^趋势/, /^通俗/, /^精要/,
      /^精品/, /^精准/, /^高效/, /^高端/, /^高阶/, /^稳健/, /^全面/, /^品质/, /^实力/,
      /^布局/, /^战略/, /^全局/, /^全民/, /^内容/, /^资料/, /^档案/, /^实录/, /^卷宗/,
      /^素材/, /^专栏/, /^主线/, /^智库/, /^标杆/, /^时代/, /^当下/, /^资讯/, /^速递/,
      /^要闻/, /^看点/, /^焦点/, /^简报/, /^速报/, /^追踪/, /^评测/, /^测评/, /^榜单/,
      /^排行/, /^一览/, /^速览/, /^全览/, /^总览/, /^概览/, /^必看/, /^指南/, /^手册/,
      /^方案/, /^路径/, /^方法/, /^技巧/, /^攻略/, /^导读/, /^解读/, /^解析/, /^辨析/,
      /^辨察/, /^审度/, /^甄断/, /^衡测/, /^衡估/, /^体察/, /^思辨/, /^情势/, /^事态/,
      /^格局/, /^境遇/, /^肌理/, /^远景/, /^圈层/, /^瞭望/, /^流变/, /^识见/, /^调研/,
      /^财富/, /^财经/, /^保险/, /^证券/, /^一分钟/, /^价值/, /^问答/,
    ],
  },
  {
    category: 'official',
    patterns: [/^官方/, /^重大/],
  },
];

const FALLBACK_CATEGORY: ChannelCategory = 'other';

/**
 * Split a normalized title segment into its leading channel token and the
 * remaining subject. Supports both `2027百度创建：标题` (colon delimiter) and
 * `2026 抖音动态速览标题` (space-delimited editorial prefix).
 */
export function extractChannel(rawTitle: string): { channel: ChannelInfo; subject: string } {
  const title = rawTitle.trim();
  const yearMatch = /^(\d{4})\s*/.exec(title);
  const afterYear = yearMatch ? title.slice(yearMatch[0].length) : title;

  const colonMatch = /^([^：:｜|]{1,24})[：:｜|]\s*(.*)$/.exec(afterYear);
  if (colonMatch) {
    const label = colonMatch[1].trim();
    const category = classifyChannel(label);
    return {
      channel: { label, category },
      subject: colonMatch[2].trim() || label,
    };
  }

  // Space-delimited prefixes such as "2026 抖音动态速览..." or "2026 专题科普榜单..."
  const spaceMatch = /^(\S+)\s+(.*)$/.exec(afterYear);
  if (spaceMatch) {
    const label = spaceMatch[1].trim();
    const category = classifyChannel(label);
    if (category !== FALLBACK_CATEGORY) {
      return {
        channel: { label, category },
        subject: spaceMatch[2].trim() || label,
      };
    }
  }

  return {
    channel: { label: '', category: FALLBACK_CATEGORY },
    subject: afterYear.trim(),
  };
}

/**
 * Map a channel token to a coarse category using ordered prefix rules.
 * Unknown tokens map to `other`.
 */
export function classifyChannel(label: string): ChannelCategory {
  const normalized = label.trim();
  if (!normalized) return FALLBACK_CATEGORY;
  for (const rule of PREFIX_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(normalized))) {
      return rule.category;
    }
  }
  return FALLBACK_CATEGORY;
}
