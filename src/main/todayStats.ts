import type { ChatMessage, GiftMessage } from '../douyu/client'
import type { DouyuGiftMeta } from '../douyu/roomInfo'
import { localDateKey } from '../shared/statistics'
import type { OverlayStatsPayload } from '../shared/types'
import { SessionStats, type StatisticsState } from './sessionStats'

/** 今日展示独立于历史保存开关；按本地日历日分桶，读快照也会跨日。 */
export class TodayStats {
  private date = ''
  private rooms = new Map<string, SessionStats>()
  private catalog = new Map<string, DouyuGiftMeta>()

  constructor(private readonly now: () => number = Date.now,
    private readonly restore?: (roomId: string, date: string) => StatisticsState | undefined) {}

  private room(roomId: string): SessionStats {
    const date = localDateKey(this.now())
    if (date !== this.date) { this.date = date; this.rooms.clear() }
    let stats = this.rooms.get(roomId)
    if (!stats) {
      const saved = this.restore?.(roomId, date)
      stats = saved ? SessionStats.restore(saved) : new SessionStats()
      if (!saved) stats.begin(`live:${roomId}`)
      this.applyCatalog(stats)
      this.rooms.set(roomId, stats)
    }
    return stats
  }

  recordChat(roomId: string, message: ChatMessage): void { this.room(roomId).recordChat(message) }
  recordGift(roomId: string, gift: GiftMessage, recordFreeGifts = true): void { this.room(roomId).recordGift(gift, recordFreeGifts) }

  private applyCatalog(stats: SessionStats): void {
    // 目录重新加载或请求失败时保留已确认的平台价；删除的手动补价不能继续沿用。
    const confirmed = new Map([...stats.getCatalog()].filter(([, meta]) => meta.priceSource !== 'manual'))
    stats.updateCatalog(confirmed, true)
    stats.updateCatalog(this.catalog)
  }

  updateCatalog(catalog: ReadonlyMap<string, DouyuGiftMeta>, roomId: string): void {
    this.catalog = new Map(catalog)
    const stats = this.rooms.get(roomId)
    if (stats) this.applyCatalog(stats)
  }

  snapshot(roomId: string, noble: number | null): OverlayStatsPayload {
    const result = this.room(roomId).snapshot()
    const midnight = new Date(this.now())
    midnight.setHours(0, 0, 0, 0)
    return { ...result, noble, scope: 'today', date: this.date, roomId, startedAt: midnight.getTime() }
  }
}
