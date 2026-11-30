import { resolveGiftMetadata, type GiftReference } from './giftMetadata'
import type { GiftMetadata } from './types'

const FREE_NAMES = ['荧光棒', '赞', '鱼丸', '超大丸星', '弱鸡', '呵呵', '稳', '充能电池', '陪伴印章'] as const

export function isKnownFreeGiftName(value: unknown): boolean {
  const name = String(value ?? '').trim()
  return Boolean(name) && FREE_NAMES.some(keyword =>
    keyword.length <= 2 && keyword !== '鱼丸' ? name === keyword : name.includes(keyword))
}

/** 未知价不是免费；玩法投入也不能因奖励金额为零被过滤。 */
export function isFreeGift(gift: GiftReference & { name?: string; giftName?: string; giftIsFree?: boolean; giftIsLottery?: boolean; giftPrice?: number }, catalog: ReadonlyMap<string, GiftMetadata>): boolean {
  const meta = resolveGiftMetadata(gift, catalog)
  if (meta?.isLottery || gift.giftIsLottery) return false
  return Boolean(meta?.isFree || meta?.priceYuan === 0 || gift.giftIsFree || gift.giftPrice === 0 ||
    isKnownFreeGiftName(meta?.name || gift.giftName || gift.name))
}
