import type { AppConfig } from './config'
import type { DanmakuPayload } from './types'
import { officialGiftSvgaUrl, officialGiftVideoUrl } from './giftMedia'

export interface GiftEffectSource { format: 'vap' | 'svga'; url: string }

/** 同栏换礼物或订阅内容时切换效果；数量和补价不影响播放身份。 */
export function giftEffectIdentity(payload: DanmakuPayload, sourceUrl: string): string {
  return JSON.stringify([payload.giftCatalogType || 'gift', payload.giftId || payload.giftKind || payload.giftName,
    payload.giftSkinId || '0', payload.giftEffectId || sourceUrl,
    ...(payload.giftKind === 'diamond' ? [payload.giftSubscriptionAction, payload.giftSubscriptionMonths,
      payload.giftRecipientRoomId, payload.giftForOtherRoom, payload.nick, payload.avatar,
      payload.giftRecipientName, payload.giftRecipientAvatar] : [])])
}

/** 画质只选择同一官方效果的清晰度，不以数量猜测另一个特效。 */
export function giftEffectSources(payload: DanmakuPayload, config: Pick<AppConfig, 'giftOfficialAnimation' | 'giftSvgaEnabled' | 'giftAnimationQuality'>): GiftEffectSource[] {
  if (!config.giftOfficialAnimation) return []
  const videos = config.giftAnimationQuality === 'low' ? [payload.giftVideoLow, payload.giftVideoMid, payload.giftVideo]
    : config.giftAnimationQuality === 'high' ? [payload.giftVideo, payload.giftVideoMid, payload.giftVideoLow]
      : [payload.giftVideoMid, payload.giftVideo, payload.giftVideoLow]
  const result: GiftEffectSource[] = []
  for (const value of videos) {
    const url = officialGiftVideoUrl(value)
    if (url && !result.some(item => item.url === url)) result.push({ format: 'vap', url })
  }
  const svga = config.giftSvgaEnabled && officialGiftSvgaUrl(payload.giftSvga)
  if (svga) result.push({ format: 'svga', url: svga })
  return result
}

/** 对应本次实际广播批量，不把数次追加之和冒充官方批量档位。 */
export function giftBatchTier(payload: DanmakuPayload): { count: number; label: string } | undefined {
  if (payload.lotterySummary || payload.giftIsLottery) return undefined
  const count = payload.giftBatchCount ?? payload.giftCount
  if (!Number.isSafeInteger(count) || !count || count < 2) return undefined
  const label = payload.giftBatchTiers?.[String(count)]
  return typeof label === 'string' && label.trim() ? { count, label: label.trim().slice(0, 32) } : undefined
}
