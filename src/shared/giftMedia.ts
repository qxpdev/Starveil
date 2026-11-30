import type { DanmakuPayload, GiftMetadata, GiftBannerCatalog } from './types'

/** 官方媒体只允许斗鱼 CDN；拒绝凭据、端口和外部跳转目标。 */
export function officialGiftUrl(value: unknown, prefix = 'https://gfs-op.douyucdn.cn/dygift'): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const raw = value.trim()
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:/i, 'https:'), `${prefix.replace(/\/$/, '')}/`)
    // 接口中的 /2024/... 相对 picUrlPrefix，而非域名根路径。
    if (raw.startsWith('/') && !raw.startsWith('//')) return officialGiftUrl(prefix.replace(/\/$/, '') + raw)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        (url.hostname === 'douyucdn.cn' || url.hostname.endsWith('.douyucdn.cn'))) return url.href
  } catch { /* 无效来源保持内置展示 */ }
  return undefined
}

export function officialGiftVideoUrl(value: unknown): string | undefined {
  const url = officialGiftUrl(value)
  return url && url.length <= 2048 && new URL(url).pathname.toLowerCase().endsWith('.mp4') ? url : undefined
}

export function officialGiftSvgaUrl(value: unknown): string | undefined {
  const url = officialGiftUrl(value)
  return url && url.length <= 2048 && new URL(url).pathname.toLowerCase().endsWith('.svga') ? url : undefined
}

/** 目录颜色只能作为颜色值使用，不能把接口字符串注入样式。 */
export function officialGiftColor(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : undefined
}

/** 与官方网页一致：eic 选效果，bnidv2 选礼物条。缺少编号时不随意播放目录里的首个效果。 */
export function resolveOfficialGiftMedia(payload: DanmakuPayload, meta: GiftMetadata | undefined, banners: GiftBannerCatalog):
  Pick<DanmakuPayload, 'giftVideo' | 'giftVideoLow' | 'giftVideoMid' | 'giftSvga' | 'giftBanner' | 'giftStaticImage' |
    'giftSkinImage' | 'giftSkinStaticImage' | 'giftSkinColor' | 'giftBatchTiers'> {
  const explicitSkinId = payload.giftSkinId && payload.giftSkinId !== '0' ? payload.giftSkinId : undefined
  const skinId = explicitSkinId || meta?.defaultSkinId
  const skin = skinId && Object.hasOwn(meta?.skins || {}, skinId) ? meta?.skins?.[skinId] : undefined
  // 未知的明确皮肤不可借用基础款效果；缺省皮肤未返回详情时继续使用基础款目录。
  const effects = skin ? skin.effects : explicitSkinId ? undefined : meta?.effects
  // 钻粉目录的 0 是官网为该月份档位指定的默认效果；普通礼物仍只按 eic 触发。
  const diamond = payload.giftKind === 'diamond' && meta?.subscription?.kind === 'diamond'
  const effect = payload.giftEffectId && Object.hasOwn(effects || {}, payload.giftEffectId) ? effects?.[payload.giftEffectId]
    : diamond ? effects?.['0'] : undefined
  const banner = payload.giftBannerId && payload.giftBannerId !== '0'
    ? (effect?.bannerId === payload.giftBannerId ? effect.banner : undefined) || banners[payload.giftBannerId] : undefined
  return {
    giftVideo: officialGiftVideoUrl(effect?.video),
    giftVideoLow: officialGiftVideoUrl(effect?.videoLow),
    giftVideoMid: officialGiftVideoUrl(effect?.videoMid),
    giftSvga: officialGiftSvgaUrl(effect?.svga),
    giftBanner: officialGiftUrl(banner),
    giftStaticImage: officialGiftUrl(meta?.staticImage),
    giftSkinImage: officialGiftUrl(skin?.image),
    giftSkinStaticImage: officialGiftUrl(skin?.staticImage),
    giftSkinColor: officialGiftColor(skin?.borderColor),
    giftBatchTiers: skin ? skin.batchTiers : explicitSkinId ? undefined : meta?.batchTiers
  }
}
