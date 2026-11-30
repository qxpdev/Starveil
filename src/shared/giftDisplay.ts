import type { PresentedGift } from './giftPresentation'

export interface GiftDisplayGroup extends PresentedGift {
  gifts: PresentedGift[]
}

/** 只合并悬浮展示；每种礼物和玩法仍保留自己的数量、价格及归属。 */
export function groupGiftDisplay(items: readonly PresentedGift[], windowMs: number): GiftDisplayGroup[] {
  const groups: GiftDisplayGroup[] = []
  const recent = new Map<string, GiftDisplayGroup>()
  const order = new Map(items.map((item, index) => [item.key, index]))
  for (const item of [...items].sort((a, b) => a.updatedAt - b.updatedAt || a.createdAt - b.createdAt)) {
    const uid = item.payload.userId
    const identity = uid && uid !== '0' ? `user:${item.payload.roomId || ''}:${uid}` : item.key
    const previous = recent.get(identity)
    if (windowMs > 0 && previous && item.updatedAt - previous.updatedAt < windowMs) {
      previous.gifts.push(item)
      previous.sourceIds.push(...item.sourceIds)
      if (order.get(item.key)! < order.get(previous.key)!) {
        previous.key = item.key
        previous.createdAt = item.createdAt
      }
      if (item.updatedAt >= previous.updatedAt) {
        previous.payload = item.payload
        previous.updatedAt = item.updatedAt
        previous.comboExpiresAt = item.comboExpiresAt
        previous.comboWindowMs = item.comboWindowMs
      }
    } else {
      const group = { ...item, sourceIds: [...item.sourceIds], gifts: [item] }
      groups.push(group)
      recent.set(identity, group)
    }
  }
  for (const group of groups) group.gifts.sort((a, b) => order.get(a.key)! - order.get(b.key)!)
  return groups
}

/** 最短可读时间从进场完成计起；动画加载/播放也有上限，避免队列永久停住。 */
export function giftDisplayProtected(shownAt: number, readableAt: number, now: number, minSeconds: number, effectActive = false): boolean {
  const start = Number.isFinite(readableAt) ? Math.max(shownAt, readableAt) : shownAt + 1000
  return now < start + minSeconds * 1000 || effectActive && now < shownAt + 35_000
}
