import type { AppConfig } from './config'
import type { DanmakuPayload } from './types'

export const CHAT_HIGHLIGHT_TEXT_LIMIT = 4096
export const CHAT_HIGHLIGHT_RULE_LIMIT = 64
const RULE_DELIMITER = /[,，\r\n]/

/** 文本规则不执行正则表达式；超长规则整体丢弃，避免截断后扩大匹配范围。 */
export function normalizeChatHighlightRules(value: unknown, kind: 'users' | 'keywords'): string {
  if (typeof value !== 'string') return ''
  const pieces = value.slice(0, CHAT_HIGHLIGHT_TEXT_LIMIT).split(RULE_DELIMITER)
  if (value.length > CHAT_HIGHLIGHT_TEXT_LIMIT) pieces.pop()
  const seen = new Set<string>()
  const rules: string[] = []
  for (const piece of pieces) {
    const rule = piece.trim()
    if (!rule || (kind === 'users' ? !/^\d{1,32}$/.test(rule) : rule.length > 80)) continue
    const key = kind === 'keywords' ? rule.toLowerCase() : rule
    if (seen.has(key)) continue
    seen.add(key)
    rules.push(rule)
    if (rules.length === CHAT_HIGHLIGHT_RULE_LIMIT) break
  }
  return rules.join('\n')
}

export interface ChatHighlight {
  kind: 'energy' | 'moderator' | 'user' | 'keyword'
  label: string
}

type ChatHighlightConfig = Pick<AppConfig,
  'chatHighlightEnabled' | 'chatHighlightHighEnergy' | 'chatHighlightModerators' |
  'chatHighlightUsers' | 'chatHighlightKeywords'>

/** 仅改变普通弹幕的展示；选定用户 > 房管 > 高能 > 关键词，不参与消息过滤或统计。 */
export function resolveChatHighlight(payload: DanmakuPayload, config: ChatHighlightConfig): ChatHighlight | undefined {
  if (!config.chatHighlightEnabled || (payload.kind !== undefined && payload.kind !== 'danmaku')) return undefined
  if (payload.userId && normalizeChatHighlightRules(config.chatHighlightUsers, 'users').split('\n').includes(payload.userId)) {
    return { kind: 'user', label: '关注用户' }
  }
  if (config.chatHighlightModerators && (payload.isRoomAdmin || payload.isSuper)) {
    return { kind: 'moderator', label: payload.isSuper ? '超管' : '房管' }
  }
  if (config.chatHighlightHighEnergy && payload.isHighEnergy) return { kind: 'energy', label: '高能' }
  const text = payload.text.toLowerCase()
  const keywords = normalizeChatHighlightRules(config.chatHighlightKeywords, 'keywords').split('\n').filter(Boolean)
  if (keywords.some(keyword => text.includes(keyword.toLowerCase()))) return { kind: 'keyword', label: '关键词' }
  return undefined
}
