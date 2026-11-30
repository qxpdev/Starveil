import type { DanmakuPayload } from './types'

export type GiftValueTier = 'pending' | 'free' | 'small' | 'medium' | 'large' | 'premium'

/** 使用本卡实际礼物/奖励总价值分级，抽奖投入金额不决定奖励背景。 */
export function giftValueTier(payload: DanmakuPayload | readonly DanmakuPayload[]): GiftValueTier {
  const gifts: readonly DanmakuPayload[] = Array.isArray(payload) ? payload : [payload as DanmakuPayload]
  let value = 0
  let pending = false
  for (const gift of gifts) {
    if (gift.lotterySummary) {
      const summary = gift.lotterySummary
      pending ||= summary.rewardCount <= summary.unpricedRewardCount
      value += summary.rewardValue
    } else if (!gift.giftIsFree && gift.giftPrice !== 0) {
      if (gift.giftIsLottery || gift.giftPrice == null || !Number.isFinite(gift.giftPrice)) pending = true
      else value += gift.giftPrice * (gift.giftCount ?? 1)
    }
  }
  if (value <= 0 && pending) return 'pending'
  return value <= 0 ? 'free' : value < 10 ? 'small' : value < 100 ? 'medium' : value < 1000 ? 'large' : 'premium'
}
