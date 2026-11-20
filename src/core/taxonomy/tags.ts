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

export const TAG_RULES: readonly TagRule[] = [
  { id: 'quick3', label: '快3', pattern: /快.?3/ },
  { id: 'dafa', label: '大发', pattern: /大发/ },
  { id: 'high-low', label: '大小单双', pattern: /大小单双|大小双单/ },
  { id: 'lottery', label: '彩票', pattern: /彩票|玩彩|购彩/ },
  { id: 'mentor', label: '导师', pattern: /导师|老师/ },
  { id: 'recovery', label: '回血上岸', pattern: /回血|上岸|回本/ },
  { id: 'guaranteed-profit', label: '稳赚必中', pattern: /稳赚|必中|包赔|包赚|稳赢/ },
  { id: 'plan', label: '精准计划', pattern: /计划/ },
  { id: 'martingale', label: '倍投', pattern: /倍投|三倍投/ },
  { id: 'trend', label: '走势规律', pattern: /走势|规律|口诀|公式|长龙|和值/ },
  { id: 'platform', label: '平台网址', pattern: /官网|网址|平台|网站|welcome/ },
  { id: 'download', label: '下载登录', pattern: /下载|登录|注册|开户|app/i },
  { id: 'bonus', label: '存款优惠', pattern: /首存|存款\d+送|返利|返佣/ },
  { id: 'contact', label: '联系方式', pattern: /QQ|微信|联系方式|微聊/i },
  { id: 'community', label: '社群代理', pattern: /群|代理|团队/ },
  { id: 'editorial', label: '资讯栏目', pattern: /榜单|速览|全览|要闻|科普|专栏|百科|秒懂/ },
  { id: 'obfuscated-link', label: '混淆链接', pattern: /[\u0300-\u036f\u2060-\u206f]/ },
];

const TAG_ID_SET = new Set(TAG_RULES.map((rule) => rule.id));

export function isKnownTag(value: string): boolean {
  return TAG_ID_SET.has(value);
}

/** Extract sorted, unique tag ids from the normalized title and body text. */
export function extractTags(title: string, body = ''): string[] {
  const text = `${typeof title === 'string' ? title : ''}\n${typeof body === 'string' ? body : ''}`;
  const tags: string[] = [];
  for (const rule of TAG_RULES) {
    if (rule.pattern.test(text)) tags.push(rule.id);
  }
  return tags.sort();
}

/** Human-readable labels for a list of tag ids (unknown ids pass through). */
export function tagLabels(tags: readonly string[]): string[] {
  const byId = new Map(TAG_RULES.map((rule) => [rule.id, rule.label]));
  return tags.map((tag) => byId.get(tag) ?? tag);
}
