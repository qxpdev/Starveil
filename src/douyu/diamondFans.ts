import type { GiftMetadata, OfficialGiftEffect } from '../shared/types'
import { officialGiftUrl, officialGiftVideoUrl, officialGiftSvgaUrl } from '../shared/giftMedia'

type JsonRecord = Record<string, unknown>
const record = (value: unknown): JsonRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
const data = (value: unknown): JsonRecord => {
  const response = record(value)
  try { return record(typeof response.data === 'string' ? JSON.parse(response.data) : response.data ?? response) }
  catch { return {} }
}

/** 对齐官网 DiamondsFansRankServices：1–2、3–5、6–11、12 个月以上四档。 */
export function diamondMonthTier(months: number | undefined): 1 | 3 | 6 | 12 {
  return (months ?? 0) >= 12 ? 12 : (months ?? 0) >= 6 ? 6 : (months ?? 0) >= 3 ? 3 : 1
}

export function diamondGiftId(months: number | undefined): string { return `diamond:${diamondMonthTier(months)}` }

// 官网 2026-09-28 的 BANNER_4_DIAMONDS 静态素材及开通默认广播 ID。
// 地址来自官方模块声明；动画内容通过当前配置读取，不按金额推测特效。
const TIERS = [
  { month: 1, effectId: '2471', banner: '1_544c5e4.webp', image: 'logo1_44ec7ba.webp' },
  { month: 3, effectId: '2472', banner: '2_0b474c3.webp', image: 'logo2_84554bb.webp' },
  { month: 6, effectId: '2473', banner: '3_3881fde.webp', image: 'logo3_3e4b930.webp' },
  { month: 12, effectId: '2474', banner: '4_9e69045.webp', image: 'logo4_eaacd77.webp' }
] as const
const IMAGE_BASE = 'https://shark2.douyucdn.cn/front-publish/live-next-player-aside-master/assets/images/'

function effectFromConfig(value: unknown): OfficialGiftEffect | undefined {
  const source = record(value)
  if (Number(source.ctype) !== 1) return undefined
  // 此接口仍名为 svgaurl，但官网已同时发布 MP4 与 SVGA，按真实扩展名选择解码器。
  const video = officialGiftVideoUrl(source.svgaurl)
  const svga = officialGiftSvgaUrl(source.svgaurl)
  return video || svga ? { ...(video ? { video } : {}), ...(svga ? { svga } : {}) } : undefined
}

/**
 * 来源：inter_com_w_diamond_fans、comm_broadcast_w 与 property_info_26。
 * dgb_price 的单位为分，是官方标准价，不是 dfobc/dfrbc 这笔订单的实付。
 */
export function diamondGiftCatalogFromResponses(config: unknown, broadcast: unknown, properties: unknown): Map<string, GiftMetadata> {
  const settings = data(config), broadcasts = data(broadcast), props = record(data(properties).property_info)
  const rawPrice = settings.dgb_price
  const priceFen = (typeof rawPrice === 'number' || typeof rawPrice === 'string' && rawPrice.trim()) ? Number(rawPrice) : NaN
  const monthlyPriceYuan = Number.isSafeInteger(priceFen) && priceFen > 0 && priceFen <= 100_000_000 ? priceFen / 100 : null
  const customEffects: Record<string, OfficialGiftEffect> = {}
  for (const [id, raw] of Object.entries(props)) {
    const prop = record(raw), effectId = String(prop.web_pic_small ?? '')
    if (!/^\d{1,18}$/.test(id) || id === '0' || Number(prop.property_type) !== 26 || !/^\d{1,18}$/.test(effectId)) continue
    const effect = effectFromConfig(broadcasts[effectId])
    if (effect) customEffects[id] = effect
  }
  return new Map(TIERS.map(tier => {
    const id = diamondGiftId(tier.month), bannerId = id
    const banner = officialGiftUrl(IMAGE_BASE + tier.banner)!
    const image = officialGiftUrl(IMAGE_BASE + tier.image)!
    const standard = effectFromConfig(broadcasts[tier.effectId])
    const effects: Record<string, OfficialGiftEffect> = {
      '0': { ...standard, bannerId, banner },
      ...Object.fromEntries(Object.entries(customEffects).map(([eid, effect]) => [eid, { ...effect, bannerId, banner }]))
    }
    return [id, {
      id, name: '钻石粉丝', image, staticImage: image, comboWindowMs: 0,
      priceYuan: null, isFree: false, subscription: { kind: 'diamond', monthlyPriceYuan }, effects
    }]
  }))
}
