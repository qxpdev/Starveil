import type { DanmakuPayload, GiftMetadata, GiftBannerCatalog, LotteryGiftSummary, LotteryMatchReason } from './types'
import { giftCatalogKey, resolveGiftMetadata } from './giftMetadata'
import { resolveOfficialGiftMedia } from './giftMedia'
import { canAppendGift, giftComboWindow, type GiftComboOptions } from './giftCombo'
import { isFreeGift } from './freeGifts'
import { giftEffectIdentity } from './giftEffectSelection'

export const LOTTERY_JOIN_MS = 6_000
/** 游戏开奖可能经过多站或动画；仅凭已确认的来源/奖池延长等待，不改变投入分组。 */
export const LOTTERY_REWARD_WAIT_MS = 180_000

interface ReceivedGift {
  skipIfFree?: boolean
  id: number
  at: number
  payload: DanmakuPayload
}

export interface PresentedGift {
  key: string
  payload: DanmakuPayload
  createdAt: number
  updatedAt: number
  sourceIds: number[]
  comboExpiresAt?: number
  comboWindowMs?: number
  animationReceipts?: readonly GiftAnimationReceipt[]
}

export interface GiftAnimationReceipt {
  id: number
  at: number
  payload: DanmakuPayload
}

export function giftQuantity(payload: DanmakuPayload): number {
  const count = Number(payload.giftCount)
  if (Number.isFinite(count) && count >= 0) return Math.min(1_000_000_000, Math.floor(count))
  return payload.giftKind && payload.giftKind !== 'gift' && payload.giftKind !== 'unknown' ? 0 : 1
}

function unitFen(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null
  const fen = Math.round(value * 100)
  return Number.isSafeInteger(fen) ? fen : null
}

function pricedPayload(payload: DanmakuPayload, catalog: ReadonlyMap<string, GiftMetadata>, banners: GiftBannerCatalog): DanmakuPayload {
  const meta = resolveGiftMetadata(payload, catalog)
  const { giftPrice: oldPrice, giftPriceSource: oldSource, giftIsFree: oldFree, ...unpriced } = payload
  const media = resolveOfficialGiftMedia(payload, meta, banners)
  if (!meta) return { ...(oldSource === 'manual' ? { ...unpriced, giftKind: 'unknown' as const } : payload), ...media, giftBatchCount: giftQuantity(payload) }
  const subscription = payload.giftKind === 'diamond' && meta.subscription?.kind === 'diamond' ? meta.subscription : undefined
  const keepPlatformPrice = subscription && oldSource === 'platform' && oldPrice != null
  const price = keepPlatformPrice ? oldPrice : meta.isFree ? 0 : meta.priceYuan
  const months = payload.giftSubscriptionMonths
  const referencePriceFen = subscription?.monthlyPriceYuan != null && Number.isSafeInteger(months) && months! > 0
    ? Math.round(subscription.monthlyPriceYuan * 100) * months! : null
  return {
    ...unpriced, ...media, giftBatchCount: giftQuantity(payload), giftId: meta.id,
    giftName: subscription ? payload.giftName : meta.name || payload.giftName,
    giftImage: meta.image || payload.giftImage, giftIsFree: meta.isFree, giftIsLottery: meta.isLottery,
    ...(subscription ? { giftReferencePrice: referencePriceFen != null && Number.isSafeInteger(referencePriceFen) ? referencePriceFen / 100 : undefined } : {}),
    ...(meta.lotteryActivityName ? { lotteryActivityName: meta.lotteryActivityName } : {}),
    ...(meta.comboWindowMs !== undefined ? { giftComboWindowMs: meta.comboWindowMs } : {}),
    ...(price != null ? { giftPrice: price, giftPriceSource: keepPlatformPrice ? oldSource : meta.priceSource } : {}),
    giftKind: !payload.giftKind || payload.giftKind === 'gift' || payload.giftKind === 'unknown'
      ? price != null ? 'gift' : 'unknown' : payload.giftKind
  }
}

interface GiftGroup extends PresentedGift {
  source?: GiftMetadata
  effects?: Map<string, GiftAnimationReceipt>
  rewards: Map<string, { name: string; count: number; valueFen: number | null; image?: string }>
  lastInputAt?: number
  lastInput?: DanmakuPayload
  lastInputRetiredAt?: number
}

/**
 * 仅负责展示。保留原始分项以便目录晚到、补价、清除补价时重新计算。
 * 不以奖励数量反推投入，不把缺失的 UID、cid 或昵称当作可靠批次关系。
 */
export class GiftPresentationStore {
  private sequence = 0
  private records: ReceivedGift[] = []
  private catalog = new Map<string, GiftMetadata>()
  private banners: GiftBannerCatalog = {}
  private rewardSources = new Map<string, GiftMetadata[]>()
  private retired = new Map<number, number>()

  add(payload: DanmakuPayload, at = Date.now(), recordFreeGifts = true): void {
    if (!recordFreeGifts && isFreeGift(payload, this.catalog)) return
    this.records = this.records.filter(record => {
      if (!this.retired.has(record.id) || at - record.at <= LOTTERY_REWARD_WAIT_MS) return true
      this.retired.delete(record.id)
      return false
    })
    this.records.push({ id: ++this.sequence, at, payload: { ...payload }, ...(!recordFreeGifts ? { skipIfFree: true } : {}) })
  }

  updateCatalog(catalog: ReadonlyMap<string, GiftMetadata>, banners: GiftBannerCatalog = {}): void {
    this.catalog = new Map(catalog)
    this.banners = banners
    this.discard(this.records.filter(record => record.skipIfFree && isFreeGift(record.payload, this.catalog)).map(record => record.id))
    this.rewardSources.clear()
    for (const meta of catalog.values()) {
      if (!meta.isLottery || meta.catalogType === 'prop') continue
      for (const pid of meta.lotteryRewardIds || []) {
        const key = giftCatalogKey(pid, 'prop')
        const sources = this.rewardSources.get(key) || []
        sources.push(meta)
        this.rewardSources.set(key, sources)
      }
      for (const alias of meta.lotteryRewardAliases || []) {
        const sources = this.rewardSources.get(alias.giftId) || []
        if (!sources.some(source => source.id === meta.id)) sources.push(meta)
        this.rewardSources.set(alias.giftId, sources)
      }
    }
  }

  discard(sourceIds: readonly number[]): void {
    const ids = new Set(sourceIds)
    this.records = this.records.filter(record => !ids.has(record.id))
    for (const id of ids) this.retired.delete(id)
  }

  /** 撤下卡片但短时保留原始投入；晚到奖励仍能核对已经显示过的礼包。 */
  retire(sourceIds: readonly number[]): void {
    for (const id of sourceIds) if (!this.retired.has(id)) this.retired.set(id, this.sequence)
  }

  clear(): void { this.records = []; this.retired.clear() }

  get size(): number { return this.records.length }

  snapshot(foldOrdinaryGifts = true, comboOptions?: GiftComboOptions, lotteryGrouping: 'round' | 'activity' = 'round'): PresentedGift[] {
    const records = this.records.map(record => ({ ...record, payload: pricedPayload(record.payload, this.catalog, this.banners) }))
    const inputs = new Map<string, { at: number; source: GiftMetadata }[]>()
    const inputSource = (payload: DanmakuPayload): GiftMetadata | undefined => {
      if (payload.giftCatalogType === 'prop') return undefined
      const meta = resolveGiftMetadata(payload, this.catalog)
      if (meta?.isLottery) return meta
      if (payload.giftIsLottery && payload.giftId) return {
        id: payload.giftId, name: payload.giftName || '玩法礼物', image: payload.giftImage || '',
        priceYuan: null, isFree: false, isLottery: true
      }
      return undefined
    }
    for (const record of records) {
      const uid = record.payload.userId
      const source = inputSource(record.payload)
      if (uid && uid !== '0' && source) {
        const userKey = `${record.payload.roomId || ''}:${uid}`
        const list = inputs.get(userKey) || []
        list.push({ at: record.at, source })
        inputs.set(userKey, list)
      }
    }

    const groups: GiftGroup[] = []
    const recent = new Map<string, GiftGroup>()
    for (const record of records) {
      const { payload, at, id } = record
      const uid = payload.userId && payload.userId !== '0' ? payload.userId : `missing:${id}`
      const room = payload.roomId || ''
      const userKey = `${room}:${uid}`
      let source = inputSource(payload)
      const isInput = Boolean(source)
      let matchReason: LotteryMatchReason | undefined
      let candidates: DanmakuPayload['lotteryCandidates']
      const legacyReward = !payload.giftCatalogType && this.rewardSources.has(payload.giftId || '')
      if (!source && (payload.giftCatalogType === 'prop' || legacyReward)) {
        // gpf=1 也用于背包里的荧光棒等普通道具，gfid 与 pid 不同不等于开奖。
        // 仅在官方已确认来源玩法或奖池成员时，才进入奖励归属流程。
        const explicit = payload.sourceGiftId ? this.catalog.get(payload.sourceGiftId) : undefined
        const poolSources = this.rewardSources.get(giftCatalogKey(payload.giftId || '', payload.giftCatalogType)) || []
        const sources = new Set(poolSources.map(meta => meta.id))
        const sourceIsRewardAlias = poolSources.some(meta => meta.lotteryRewardAliases?.some(alias =>
          alias.giftId === payload.sourceGiftId && alias.propId === payload.giftId))
        if (explicit?.isLottery) source = explicit
        else if (payload.sourceGiftId && payload.sourceGiftId !== payload.giftId && !sourceIsRewardAlias) {
          if (!explicit && sources.size) matchReason = 'unknown-source'
        }
        else if (payload.giftId) {
          // 同一个奖品可属于多个奖池；只关联窗口内唯一匹配的真实投入。
          const relatedInputs = (inputs.get(userKey) || []).filter(input => sources.has(input.source.id))
          const candidates = new Map(relatedInputs
            .filter(input => Math.abs(input.at - at) <= LOTTERY_REWARD_WAIT_MS && sources.has(input.source.id))
            .map(input => [input.source.id, input.source]))
          if (candidates.size === 1) source = candidates.values().next().value
          else if (candidates.size > 1) matchReason = 'multiple-sources'
          else if (sources.size) matchReason = relatedInputs.length ? 'outside-window' : 'missing-input'
        }
        if ((!payload.userId || payload.userId === '0') && (source || matchReason)) { source = undefined; matchReason = 'missing-user' }
      }
      if (source && !isInput) {
        // gfid 只能确定活动，不能区分同用户的多轮投入。多轮都在开奖窗口内时单列奖励。
        const rounds = groups.filter(group => group.source?.id === source!.id && group.payload.userId === uid && (group.payload.roomId || '') === room &&
          group.lastInputAt != null && at >= group.lastInputAt && at - group.lastInputAt <= LOTTERY_REWARD_WAIT_MS)
        if (rounds.length > 1) {
          candidates = rounds.map(round => ({ receivedAt: round.createdAt, inputCount: round.payload.lotterySummary?.inputCount || 0, giftName: round.payload.giftName || '玩法礼物' }))
          source = undefined; matchReason = 'multiple-rounds'
        }
        else if (!rounds.length && (inputs.get(userKey) || []).some(input => input.source.id === source!.id && at - input.at > LOTTERY_REWARD_WAIT_MS)) matchReason = 'outside-window'
      }
      const identity = source ? `lottery:${userKey}:${source.id}` :
        `gift:${userKey}:${payload.giftKind || 'gift'}:${giftCatalogKey(payload.giftId || payload.giftName || '', payload.giftCatalogType)}:${payload.sourceGiftId || ''}`
      const previous = recent.get(identity)
      const delayedReward = Boolean(source && !isInput)
      // 退场后的新投入另起批次；保留退场时的序号，重放已退场记录也不能合回旧批。
      const startsNewBatch = isInput && previous?.lastInputRetiredAt != null && id > previous.lastInputRetiredAt
      // 开奖不能刷新下一次投入的冷却；只让投入广播续连击。
      const sourcePayload = source ? { ...payload, giftComboWindowMs: source.comboWindowMs ?? payload.giftComboWindowMs } : payload
      const windowMs = source && sourcePayload.giftComboWindowMs === undefined && !comboOptions ? LOTTERY_JOIN_MS : giftComboWindow(sourcePayload, comboOptions)
      const canJoin = previous && !startsNewBatch && (delayedReward
        ? at >= previous.updatedAt && at - (previous.lastInputAt ?? previous.createdAt) <= LOTTERY_REWARD_WAIT_MS
        : source
          ? previous.lastInputAt == null
            ? at >= previous.createdAt && at - previous.createdAt <= LOTTERY_REWARD_WAIT_MS
            : lotteryGrouping === 'activity'
              // 悬浮窗累计同一玩法，hits 重置或连击冷却结束不再拆开投入与奖励。
              // 核对明细仍用 round 模式；累计窗口只由投入续期，奖励不会续期。
              ? at >= previous.lastInputAt && at - previous.lastInputAt <= LOTTERY_REWARD_WAIT_MS
              : at >= previous.lastInputAt && at - previous.lastInputAt < windowMs &&
                (!previous.lastInput || canAppendGift(previous.lastInput, { ...sourcePayload, giftComboWindowMs: windowMs }, at - previous.lastInputAt))
          : foldOrdinaryGifts && (!payload.giftKind || payload.giftKind === 'gift' || payload.giftKind === 'unknown') &&
            canAppendGift(previous.payload, payload, at - previous.updatedAt, comboOptions))
      const group: GiftGroup = canJoin ? previous : {
        key: `gift:${id}`, payload: { ...payload }, createdAt: at, updatedAt: at, sourceIds: [],
        source, rewards: new Map()
      }
      if (!canJoin) {
        groups.push(group)
        recent.set(identity, group)
        if (source) {
          const summary: LotteryGiftSummary = {
            inputCount: 0, inputValue: null, rewardCount: 0, rewardValue: 0, unpricedRewardCount: 0, rewards: [],
            ...(lotteryGrouping === 'activity' ? { aggregation: 'activity' as const } : {}),
            ...(source.lotteryRewardMode ? { rewardMode: source.lotteryRewardMode } : {}),
            ...(source.lotteryRuleText ? { ruleText: source.lotteryRuleText } : {})
          }
          group.payload = {
            ...payload, kind: 'gift', giftKind: 'gift', giftId: source.id, giftCatalogType: 'gift',
            giftName: source.name || '玩法礼物', giftImage: source.image || undefined,
            ...(source.lotteryActivityName ? { lotteryActivityName: source.lotteryActivityName } : {}),
            giftStaticImage: source.staticImage,
            // 奖励先到时不能在投入礼包上播放奖励本身的特效。
            ...(!isInput ? { giftEffectId: undefined, giftVideo: undefined, giftBanner: undefined, giftBannerId: undefined } : {}),
            text: source.name || '玩法礼物', giftCount: 0, giftIsLottery: true, lotterySummary: summary
          }
          delete group.payload.giftPrice
          delete group.payload.giftPriceSource
          delete group.payload.giftIsFree
          delete group.payload.fallbackGiftId
          delete group.payload.sourceGiftId
          if (!isInput) { group.payload.lotteryUnmatched = true; group.payload.lotteryMatchReason = matchReason || 'missing-input' }
        }
      }
      group.sourceIds.push(id)
      group.updatedAt = at
      const animation = payload.giftVideo || payload.giftVideoMid || payload.giftVideoLow || payload.giftSvga
      if (animation) {
        // 只记录实际广播触发的效果。后续连击即使不带特效，也不能覆盖这一笔。
        const effects = group.effects ??= new Map()
        const effectKey = giftEffectIdentity(payload, animation)
        if (!effects.has(effectKey)) effects.set(effectKey, { id, at, payload })
      }
      if (!delayedReward) {
        group.comboWindowMs = windowMs
        group.comboExpiresAt = at + windowMs
      }
      if (!source) {
        if (canJoin) group.payload = { ...group.payload, ...payload,
          giftCount: giftQuantity(group.payload) + giftQuantity(payload),
          giftHits: Math.max(group.payload.giftHits || 0, payload.giftHits || 0) }
        if (matchReason) { group.payload.lotteryUnmatched = true; group.payload.lotteryMatchReason = matchReason }
        if (candidates) group.payload.lotteryCandidates = candidates
        continue
      }

      const summary = group.payload.lotterySummary!
      const count = giftQuantity(payload)
      if (isInput) {
        delete group.payload.lotteryUnmatched
        delete group.payload.lotteryMatchReason
        group.lastInputAt = at
        group.lastInput = sourcePayload
        group.lastInputRetiredAt = this.retired.get(id)
        group.payload.giftComboWindowMs = sourcePayload.giftComboWindowMs
        group.payload.giftHits = sourcePayload.giftHits
        summary.inputCount += count
        const priceFen = unitFen(source.lotteryPriceYuan)
        summary.inputValue = priceFen == null ? null : summary.inputCount * priceFen / 100
        group.payload.giftCount = summary.inputCount
      } else {
        const priceFen = payload.giftIsFree ? 0 : unitFen(payload.giftPrice)
        const key = giftCatalogKey(payload.giftId || payload.giftName || '', payload.giftCatalogType)
        const reward = group.rewards.get(key)
        group.rewards.set(key, {
          name: payload.giftName || '未知奖励', count: (reward?.count || 0) + count,
          ...((payload.giftStaticImage || payload.giftImage) ? { image: payload.giftStaticImage || payload.giftImage } : {}),
          valueFen: priceFen == null || reward?.valueFen === null ? null : (reward?.valueFen || 0) + priceFen * count
        })
        summary.rewardCount += count
        if (priceFen == null) summary.unpricedRewardCount += count
        else summary.rewardValue += priceFen * count
      }
    }

    for (const group of groups) {
      const summary = group.payload.lotterySummary
      if (!summary) continue
      summary.rewards = [...group.rewards.values()].map(item => ({ name: item.name, count: item.count,
        ...(item.image ? { image: item.image } : {}),
        value: item.valueFen == null ? null : item.valueFen / 100 }))
      summary.rewardValue /= 100
    }
    // 容量裁剪按整组进行，不能丢掉半组后仍把剩余金额当作这组总额。
    let size = this.records.length
    const discarded = new Set<number>()
    while (groups.length > 1 && (groups.length > 160 || size > 5_000)) {
      const oldest = groups.shift()!
      for (const id of oldest.sourceIds) discarded.add(id)
      size -= oldest.sourceIds.length
    }
    if (discarded.size) this.discard([...discarded])
    return groups.filter(group => group.sourceIds.some(id => !this.retired.has(id)))
      .map(({ source: _source, rewards: _rewards, lastInput: _input, lastInputAt: _inputAt, lastInputRetiredAt: _retiredAt, effects, ...group }) =>
        effects ? { ...group, animationReceipts: [...effects.values()] } : group)
  }
}
