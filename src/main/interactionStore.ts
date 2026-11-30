import { GiftPresentationStore } from '../shared/giftPresentation'
import type { GiftComboOptions } from '../shared/giftCombo'
import type { DanmakuPayload, GiftMetadata, InteractionRecord, InteractionSnapshot, OverlayStatsPayload } from '../shared/types'

const RECORD_LIMIT = 160
const EVENT_LIMIT = 5_000

/** 收到的礼物不依赖悬浮窗显示开关；聊天仅更新活动时间，不缓存正文。 */
export class InteractionStore {
  private gifts = new GiftPresentationStore()
  private scope: string | null = null
  private roomId = ''
  private lastMessageAt: number | null = null
  private revision = 0
  private dirty = true
  private records: InteractionRecord[] = []
  private fold = true
  private combo: GiftComboOptions = { mode: 'platform', fallbackMs: 6_000 }

  begin(roomId: string): boolean {
    if (roomId === this.scope) return false
    this.scope = roomId; this.roomId = roomId
    this.gifts.clear(); this.gifts.updateCatalog(new Map())
    this.lastMessageAt = null; this.invalidate()
    return true
  }

  configure(fold: boolean, combo: GiftComboOptions): void {
    if (this.fold === fold && this.combo.mode === combo.mode && this.combo.fallbackMs === combo.fallbackMs) return
    this.fold = fold; this.combo = { ...combo }; this.invalidate()
  }

  updateCatalog(catalog: ReadonlyMap<string, GiftMetadata>): void {
    this.gifts.updateCatalog(catalog); this.invalidate()
  }

  receive(payload: DanmakuPayload, at = Date.now(), recordFreeGifts = true): void {
    this.lastMessageAt = at
    if (payload.roomId) this.roomId = payload.roomId
    if (payload.kind !== 'gift') return
    if (this.gifts.size >= EVENT_LIMIT) {
      this.computeRecords()
      // 一组无限续连击也不能无限占用内存；超限按整组移出，避免显示半组总额。
      if (this.gifts.size >= EVENT_LIMIT) this.gifts.clear()
    }
    this.gifts.add({ ...payload, roomId: payload.roomId || this.roomId }, at, recordFreeGifts)
    this.invalidate()
  }

  private invalidate(): void { this.dirty = true; this.revision++ }

  private computeRecords(): void {
    if (!this.dirty) return
    this.records = this.gifts.snapshot(this.fold, this.combo).slice(-RECORD_LIMIT).reverse().map(group => {
      // 工作台只需要文字与静态图；特效媒体由悬浮窗独立处理。
      const p = group.payload
      const payload: DanmakuPayload = {
        kind: 'gift', nick: p.nick, text: p.text, userId: p.userId, roomId: p.roomId,
        giftKind: p.giftKind, giftId: p.giftId, giftName: p.giftName, giftCount: p.giftCount,
        giftCatalogType: p.giftCatalogType, sourceGiftId: p.sourceGiftId,
        giftImage: p.giftStaticImage || p.giftImage, giftPrice: p.giftPrice,
        giftSubscriptionMonths: p.giftSubscriptionMonths, giftReferencePrice: p.giftReferencePrice,
        giftSubscriptionAction: p.giftSubscriptionAction,
        giftPriceSource: p.giftPriceSource, giftIsFree: p.giftIsFree, giftIsLottery: p.giftIsLottery,
        lotterySummary: p.lotterySummary, lotteryUnmatched: p.lotteryUnmatched,
        lotteryMatchReason: p.lotteryMatchReason, lotteryActivityName: p.lotteryActivityName,
        lotteryCandidates: p.lotteryCandidates
      }
      return { key: group.key, receivedAt: group.createdAt, updatedAt: group.updatedAt, payload }
    })
    this.dirty = false
  }

  snapshot(stats: OverlayStatsPayload): InteractionSnapshot {
    this.computeRecords()
    return { revision: this.revision, roomId: this.roomId, lastMessageAt: this.lastMessageAt,
      stats, records: this.records, limit: RECORD_LIMIT }
  }
}
