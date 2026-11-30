import type { DanmakuPayload } from './types'

export interface GiftComboOptions { mode: 'platform' | 'custom'; fallbackMs: number }
export const DEFAULT_GIFT_COMBO: GiftComboOptions = { mode: 'platform', fallbackMs: 5_000 }

export function normalizeComboWindow(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'string' && !value.trim()) return undefined
  const milliseconds = Number(value)
  return Number.isFinite(milliseconds) && milliseconds >= 0 && milliseconds <= 600_000 ? Math.round(milliseconds) : undefined
}

export function giftComboWindow(payload: DanmakuPayload, options: GiftComboOptions = DEFAULT_GIFT_COMBO): number {
  const fallback = Math.max(1_000, Math.min(120_000, Number(options.fallbackMs) || 5_000))
  return options.mode === 'platform' ? normalizeComboWindow(payload.giftComboWindowMs) ?? fallback : fallback
}

/** hits 仅判断新一轮，数量始终累计每次广播 gfcnt，绝不乘累计 hits。 */
export function canAppendGift(previous: DanmakuPayload, next: DanmakuPayload, gapMs: number, options?: GiftComboOptions): boolean {
  const window = giftComboWindow(next, options)
  if (window <= 0 || gapMs < 0 || gapMs >= window) return false
  const before = previous.giftHits, after = next.giftHits
  if (before != null && after != null && before > 0 && after > 0 && after < before) return false
  return true
}
