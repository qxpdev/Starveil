export const EDGE_ENTER_MS = 280
export const EDGE_EXIT_MS = 180
export const EDGE_ENTER_EASING = 'cubic-bezier(.22, 1, .36, 1)'
export const EDGE_EXIT_EASING = 'cubic-bezier(.4, 0, 1, 1)'
export const EDGE_GAP = 8
export const EDGE_REPLACE_MS = 120

export interface EdgeSlot { top: number; height: number }

/** 按消息顺序紧密排列，最新一条始终贴底；数组间距对应各项前方空隙，首项为 0。 */
export function edgeFlowSlots(heights: readonly number[], available: number, gap: number | readonly number[] = EDGE_GAP): EdgeSlot[] {
  if (!Number.isFinite(available) || available <= 0 || typeof gap === 'number' && (!Number.isFinite(gap) || gap < 0) ||
    heights.some(height => !Number.isFinite(height) || height <= 0)) return []
  const gaps = typeof gap === 'number' ? heights.map((_, index) => index ? gap : 0) : gap
  const total = heights.reduce((sum, height, index) => sum + height + gaps[index]!, 0)
  if (total > available) return []
  let top = available - total
  return heights.map((height, index) => {
    top += gaps[index]!
    const slot = { top, height }
    top += height
    return slot
  })
}

/** 完整进场后逐条计时，不依赖其他消息的到期时间。 */
export function edgeReadComplete(readableAt: number, now: number, holdSec: number): boolean {
  return Number.isFinite(readableAt) && now - readableAt >= holdSec * 1000
}
