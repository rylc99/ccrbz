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
export const CATEGORY_DEFINITIONS: readonly CategoryDefinition[] = [
  {
    id: 'mentor-recovery',
    label: '导师回血与带赚',
    description: 'Mentor-led recovery, guaranteed-profit or one-on-one coaching claims.',
    titlePatterns: [
      /导师/, /老师/, /回血/, /上岸/, /带赚/, /带单/, /包赔/, /回本/, /单带/, /一对一/,
      /团队/, /指导/, /月入过万/,
    ],
    bodyPatterns: [/导师/, /回血/, /上岸/, /包赔/, /一对一为您服务/, /胜率\d+%/],
  },
  {
    id: 'gambling-promotion',
    label: '博彩与投注推广',
    description: 'Lottery, quick-3, high-low betting and wagering promotional content.',
    titlePatterns: [
      /快.?3/, /大小单双/, /大小双单/, /单双/, /彩票/, /投注/, /倍投/, /和值/, /长龙/,
      /飞艇/, /大发/, /棋牌/, /玩彩/, /购彩/, /必中/, /稳赚/, /赚.{0,3}钱/,
    ],
    bodyPatterns: [/大小单双/, /快3/, /彩票/, /投注/, /赔率/, /必中/, /稳赚/],
  },
  {
    id: 'platform-directory',
    label: '平台入口与下载',
    description: 'Site entry, official domain, download, registration and bonus listings.',
    titlePatterns: [
      /官网/, /网站/, /首页/, /入口/, /下载/, /登录/, /注册/, /app/, /welcome/, /开户/,
      /网址/, /平台/, /免费版/, /网页版/,
    ],
    bodyPatterns: [/官网[:：]/, /点击注册/, /点击开户/, /存款\d+送/, /首存/],
  },
  {
    id: 'strategy-guides',
    label: '技巧与规律解读',
    description: 'Trend, formula, pattern and how-to guides.',
    titlePatterns: [
      /技巧/, /规律/, /口诀/, /走势/, /预测/, /方法/, /公式/, /怎么玩/, /怎么看/,
      /如何判断/, /秘法/, /教学/, /破解/, /玩法/,
    ],
    bodyPatterns: [/技巧/, /规律/, /走势/, /公式/, /口诀/],
  },
  {
    id: 'community-recruitment',
    label: '社群与联系方式',
    description: 'QQ groups, WeChat contacts, chat rooms and agent recruitment.',
    titlePatterns: [/QQ/, /qq/, /微信/, /群/, /联系方式/, /交流/, /代理/, /聊天/],
    bodyPatterns: [/QQ群/, /微聊好友/, /微信/, /代理返佣/],
  },
  {
    id: 'general',
    label: '未分类',
    description: 'Fallback category when no taxonomy rule matches.',
    titlePatterns: [],
    bodyPatterns: [],
  },
];

const CATEGORY_SET = new Set<string>(CATEGORY_IDS);

export class TaxonomyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaxonomyError';
  }
}

export function assertCategoryId(value: unknown): asserts value is CategoryId {
  if (typeof value !== 'string' || !CATEGORY_SET.has(value)) {
    throw new TaxonomyError(`Unknown category id: ${String(value)}`);
  }
}

export function findCategoryDefinition(id: CategoryId): CategoryDefinition {
  const found = CATEGORY_DEFINITIONS.find((definition) => definition.id === id);
  if (!found) throw new TaxonomyError(`Missing category definition: ${id}`);
  return found;
}

export interface CategoryMatch {
  id: CategoryId;
  /** All matched category ids in priority order; empty when falling back to `general`. */
  matched: CategoryId[];
}

/**
 * Classify a document using title matches first, then body matches.
 * Returns the highest-priority matched category plus every matched id.
 */
export function classifyCategory(title: string, body = ''): CategoryMatch {
  const safeTitle = typeof title === 'string' ? title : '';
  const safeBody = typeof body === 'string' ? body : '';
  const matched: CategoryId[] = [];

  for (const definition of CATEGORY_DEFINITIONS) {
    if (definition.id === 'general') continue;
    const hit = definition.titlePatterns.some((pattern) => pattern.test(safeTitle)) ||
      definition.bodyPatterns.some((pattern) => pattern.test(safeBody));
    if (hit) matched.push(definition.id);
  }

  return { id: matched[0] ?? 'general', matched };
}
