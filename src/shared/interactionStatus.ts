import type { DanmakuPayload, LotteryMatchReason } from './types'

export interface InteractionStatus {
  label: string
  description: string
  tone: 'neutral' | 'success' | 'attention'
  needsReview: boolean
}

const reasons: Record<Exclude<LotteryMatchReason, 'multiple-rounds'>, Pick<InteractionStatus, 'label' | 'description'>> = {
  'missing-user': { label: '用户未识别', description: '这条奖励缺少用户标识，无法核对是谁的投入。奖励已保留，不按相同昵称合并。' },
  'unknown-source': { label: '玩法未识别', description: '已收到奖励，但当前玩法资料还不能确认对应的投入礼物。可以刷新礼物资料后重新核对。' },
  'missing-input': { label: '未收到投入', description: '已收到奖励，但没有可核对的近期投入记录。可能在连接前已参与玩法；奖励不会因此丢弃。' },
  'multiple-sources': { label: '来源待核对', description: '同一观众近期参与了多个包含这个奖品的玩法，当前消息不足以确定来源。奖励单独保留。' },
  'outside-window': { label: '间隔较长', description: '找到了同类投入，但已超过当前可核对的时间范围。奖励单独保留，避免与另一轮混在一起。' }
}

export function interactionStatus(payload: DanmakuPayload): InteractionStatus {
  const reason = payload.lotteryMatchReason
  if (reason === 'multiple-rounds') {
    const missingPrice = payload.giftPrice == null && !payload.giftIsFree
    const input = payload.lotteryCandidates?.[0]?.giftName
    return {
      label: missingPrice ? '价格未确认' : '奖励已记录',
      description: `这位观众有多轮${input ? `「${input}」` : '同一玩法的'}投入都符合条件。奖励已收到，广播未指明具体批次。可在互动详情的「查看记录依据」中查看候选投入。`,
      tone: missingPrice ? 'attention' : 'neutral',
      needsReview: missingPrice
    }
  }
  if (reason) return { ...reasons[reason], tone: 'attention', needsReview: true }
  if (payload.lotteryUnmatched) return { label: '来源未确认', description: '奖励已保留，暂时无法确认对应投入。刷新礼物资料后会重新核对。', tone: 'attention', needsReview: true }
  const summary = payload.lotterySummary
  if (summary) {
    if (!summary.inputCount) return { ...reasons['missing-input'], tone: 'attention', needsReview: true }
    if (!summary.rewardCount) return {
      label: '投入已记录',
      description: summary.rewardMode === 'conditional'
        ? '参与已记录，此类玩法按选项结果发奖，投入不保证获得奖励。目前未收到对应奖励；不会持续等待或据此判定未中奖。后续收到可确认的奖励仍会更新。'
        : summary.rewardMode === 'transform'
          ? '变幻礼物投入已记录，目前未收到可关联的奖励消息。未收到消息不等于未中奖或零元奖励；后续收到可确认的奖励会更新，不显示持续等待。'
          : '参与已记录，目前未收到可关联的奖励。活动奖励条件以官方说明为准，不预设每次投入都会返奖，也不将未收到消息判定为未中奖。',
      tone: 'neutral', needsReview: false
    }
    if (summary.unpricedRewardCount || summary.inputValue == null) return { label: '价格未确认', description: '投入与奖励已关联，部分价格尚未取得。已确认的金额照常显示，资料更新后自动补全。', tone: 'attention', needsReview: true }
    if (summary.aggregation === 'activity') return { label: '玩法累计', description: '汇总同一房间、同一观众在此玩法的近期投入与已收到奖励。相邻投入间隔不超过三分钟时合并展示。可在互动详情中查看每条奖励的归属或候选投入。', tone: 'success', needsReview: false }
    return { label: '已关联', description: '按同一用户、官方玩法来源和近期投入关联，金额随实际收到的奖励累计。', tone: 'success', needsReview: false }
  }
  if ((payload.giftKind === 'diamond' || payload.giftKind === 'noble') && payload.giftPrice == null) {
    if (payload.giftKind === 'diamond' && payload.giftReferencePrice != null) return { label: '常规标价', description: '按斗鱼常规月价乘以本次月数计算。活动优惠以购买时的结算价为准。广播未提供订单实付，标价不计入消费统计。', tone: 'neutral', needsReview: false }
    if (payload.giftReferencePrice != null) return { label: '官方标价', description: '按斗鱼公布的月价和本次月数计算。广播未提供实付金额，标价不计入消费统计。', tone: 'neutral', needsReview: false }
    if (payload.giftKind === 'diamond') return payload.giftSubscriptionMonths == null
      ? { label: '月数未提供', description: '这条广播缺少有效月数，无法计算本次开通或续费的总标价。', tone: 'neutral', needsReview: false }
      : { label: '标价待获取', description: '已记录月数，取得斗鱼的官方月价后会自动补全标价。', tone: 'neutral', needsReview: false }
    return { label: '金额未提供', description: '开通或续费已记录，当前广播未提供可确认的支付金额，不按套餐价格推算消费。', tone: 'neutral', needsReview: false }
  }
  if (payload.giftPrice == null && !payload.giftIsFree && (!payload.giftKind || ['gift', 'unknown'].includes(payload.giftKind))) {
    return { label: '价格未确认', description: '礼物和数量已记录，等待官方价格。可以刷新礼物资料，或在设置中填写手动价格。', tone: 'attention', needsReview: true }
  }
  return { label: '已记录', description: '礼物已记录，按实际数量和已确认单价计算。', tone: 'success', needsReview: false }
}
