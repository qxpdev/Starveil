/** 斗鱼房间礼物目录与活动奖池。普通礼物和奖励道具独立查价，接口中的分换算为元。 */

import type { GiftMetadata, GiftBannerCatalog, OfficialGiftEffect, OfficialGiftSkin, GameplaySourceStatus } from '../shared/types'
import { giftCatalogKey, mergeGiftMetadata } from '../shared/giftMetadata'
import { officialGiftUrl, officialGiftVideoUrl, officialGiftSvgaUrl, officialGiftColor } from '../shared/giftMedia'
import { normalizeComboWindow } from '../shared/giftCombo'
import { gameplayGiftReferences, parseGameplayConfig, type GameplayFamily } from './gameplayCatalog'
import { diamondGiftCatalogFromResponses } from './diamondFans'
import { isKnownFreeGiftName } from '../shared/freeGifts'
import { safeEmoticonUrl } from '../shared/emoticons'
import type { FansMedalCatalog } from '../shared/fansMedal'
export { isKnownFreeGiftName } from '../shared/freeGifts'
export { resolveGiftMetadata } from '../shared/giftMetadata'
export type DouyuGiftMeta = GiftMetadata

export interface DouyuRoomGiftCatalog {
  roomId: string
  gifts: Map<string, DouyuGiftMeta>
  banners?: GiftBannerCatalog
  gameplaySources?: GameplaySourceStatus[]
}

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asRecord(value: unknown): JsonRecord {
  return isRecord(value) ? value : {}
}

function finiteNonNegative(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

function safeDouyuImage(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const candidate = raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:/i, 'https:')
  try {
    const url = new URL(candidate)
    if (
      url.protocol === 'https:' &&
      (url.hostname === 'douyucdn.cn' || url.hostname.endsWith('.douyucdn.cn'))
    ) {
      return url.href
    }
  } catch {
    /* 忽略无效或非斗鱼图片地址 */
  }
  return ''
}

async function fetchText(url: string, timeoutMs = 12_000): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        Referer: 'https://www.douyu.com/'
      }
    })
    if (!response.ok) throw new Error(`斗鱼数据请求失败：HTTP ${response.status}`)
    return await response.text()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchJson(url: string, timeoutMs = 12_000): Promise<JsonRecord> {
  const text = await fetchText(url, timeoutMs)
  const value = JSON.parse(text) as unknown
  if (!isRecord(value)) throw new Error('斗鱼礼物接口返回值不是对象')
  return value
}

function medalTable<T>(source: unknown, select: (value: unknown) => T | undefined): Record<string, T> {
  const table: Record<string, T> = Object.create(null)
  for (const [id, raw] of Object.entries(asRecord(source))) {
    const value = select(raw)
    if (value !== undefined) table[id] = value
  }
  return table
}

function medalBaseCatalog(data: JsonRecord): FansMedalCatalog {
  const backgrounds = asRecord(data.bgPics)
  const heads = asRecord(data.hPics)
  const roomHeads: Record<string, string> = Object.create(null)
  const specialHeads: Record<string, string> = Object.create(null)
  for (const raw of Array.isArray(data.fansMedals) ? data.fansMedals : []) {
    const medal = asRecord(raw)
    const image = safeEmoticonUrl(asRecord(medal.resource).webHdPic)
    if (!image) continue
    if (typeof medal.c_id === 'string') specialHeads[medal.c_id] ??= image
    for (const [roomId, enabled] of Object.entries(asRecord(medal.room_ids_v2))) {
      if (enabled) roomHeads[roomId] ??= image
    }
  }
  return {
    backgrounds: medalTable(data.commBg, key => safeEmoticonUrl(backgrounds[String(key)]) || undefined),
    superHeads: medalTable(data.commHp, key => safeEmoticonUrl(heads[String(key)]) || undefined),
    roomHeads, specialHeads
  }
}

// 与 dy-fan-medal 使用相同的独立配置；钻粉指定尾标另由聊天侧栏检查 Web 开关。
const fansMedalSources: Record<string, (data: JsonRecord) => FansMedalCatalog> = {
  'fans_medal_web_v5.json': medalBaseCatalog,
  'property_info_22.json': data => ({
    headProperties: medalTable(data.property_info, raw => {
      const item = asRecord(raw)
      if (Number(item.property_type) === 22 && item.other_ext1) return `special_${item.other_ext1}`
    })
  }),
  'property_info_44.json': data => ({
    superProperties: Object.keys(medalTable(data.property_info, raw => {
      const item = asRecord(raw)
      if (Number(item.property_type) === 44 && Number(item.property_switch) === 0) return true
    }))
  }),
  'property_info_33.json': data => ({
    customBackgrounds: medalTable(data.property_info, raw => {
      const item = asRecord(raw)
      if (Number(item.property_type) !== 33) return
      const normal = safeEmoticonUrl(item.fansCutomBg) || undefined
      const long = safeEmoticonUrl(item.fansCutomBgLong) || undefined
      if (normal || long) return { normal, long }
    })
  }),
  'config/inter_com_w_diamond_fans.json': data => ({
    roomDiamonds: medalTable(data.dfansCustomization, raw => safeEmoticonUrl(asRecord(raw).webPicWebp) || undefined),
    defaultDiamond: safeEmoticonUrl(asRecord(asRecord(data.diamond_list)['1']).web_medal_pic) || undefined
  }),
  'config/inter_com_w_anchor_rights.json': data => ({
    clubIcons: medalTable(data.list, raw => safeEmoticonUrl(asRecord(raw).webPic) || undefined),
    diamondRights: medalTable(data.list, raw => {
      const item = asRecord(raw)
      if (Number(asRecord(item.vswitch).web) === 1) return safeEmoticonUrl(item.webPic) || undefined
    })
  })
}

export async function fetchFansMedalCatalog(): Promise<FansMedalCatalog> {
  const sources = Object.entries(fansMedalSources)
  const results = await Promise.allSettled(sources.map(async ([path, parse]) => {
    const raw = await fetchText(`https://wconf.douyucdn.cn/resource/common/${path}`)
    const response = asRecord(parseGameplayConfig(raw))
    if (!isRecord(response.data)) throw new Error('斗鱼粉丝牌配置缺少 data 对象')
    return parse(response.data)
  }))
  const catalog: FansMedalCatalog = {}
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') Object.assign(catalog, result.value)
    else console.warn('[fans-medal]', sources[index]![0], result.reason)
  }
  if (results.every(result => result.status === 'rejected')) {
    throw new AggregateError(results.map(result => result.reason), '斗鱼粉丝牌配置暂不可用')
  }
  return catalog
}

/** 解析房间别名；失败时继续使用用户输入的房间号。 */
export async function resolveDouyuRoomId(roomId: string): Promise<string> {
  try {
    const response = await fetchJson(
      `https://wxapp.douyucdn.cn/Live/Room/info/${encodeURIComponent(roomId)}`
    )
    const resolved = String(asRecord(response.data).room_id ?? '').trim()
    return resolved || roomId
  } catch {
    return roomId
  }
}

/** 按实际收到的新礼物 ID 补目录，不维护写死的礼物编号范围。 */
export function addRequestedGiftIds(preInfo: string, giftIds: readonly string[]): string {
  const ids = [...new Set(giftIds.filter(id => /^\d{1,18}$/.test(id)))].slice(-200)
  return ids.length ? preInfo.replace(/--$/, `-${ids.join('_')}-`) : preInfo
}

/** 取得 V2 礼物列表所需的前置信息。 */
async function fetchGiftPreInfo(roomId: string, giftIds: readonly string[]): Promise<string> {
  const response = await fetchJson(
    `https://gift.douyucdn.cn/japi/reward/giftv2/preInfo/pc/v2?rid=${encodeURIComponent(roomId)}&userLevel=135&version=8.6.2.2`
  )
  if (Number(response.error) !== 0) throw new Error('斗鱼礼物前置目录暂不可用')
  const raw = String(asRecord(response.data).giftPreInfo ?? '')
  if (!raw) throw new Error('斗鱼礼物前置目录缺少版本信息')

  return addRequestedGiftIds(raw, giftIds)
}

function officialGiftEffects(value: unknown, prefix?: string): Record<string, OfficialGiftEffect> | undefined {
  const effects: Record<string, OfficialGiftEffect> = {}
  for (const [effectId, rawEffect] of Object.entries(asRecord(value))) {
    if (!/^\d{1,18}$/.test(effectId)) continue
    const effect = asRecord(rawEffect), mp4 = asRecord(effect.mp4), banner = asRecord(effect.banner)
    const video = officialGiftVideoUrl(officialGiftUrl(mp4.mp4Src, prefix))
    const videoLow = officialGiftVideoUrl(officialGiftUrl(asRecord(mp4.low).mp4Src, prefix))
    const videoMid = officialGiftVideoUrl(officialGiftUrl(asRecord(mp4.mid).mp4Src, prefix))
    const svga = officialGiftSvgaUrl(officialGiftUrl(asRecord(effect.animation).svga, prefix))
    const image = officialGiftUrl(banner.bannerPicDark || banner.bannerPic, prefix)
    if (video || videoLow || videoMid || svga || image) effects[effectId] = {
      ...(video ? { video } : {}), ...(videoLow ? { videoLow } : {}), ...(videoMid ? { videoMid } : {}),
      ...(svga ? { svga } : {}), ...(image ? { banner: image, bannerId: String(banner.bannerEId || '') } : {})
    }
  }
  return Object.keys(effects).length ? effects : undefined
}

function officialGiftBatchTiers(value: unknown): Record<string, string> | undefined {
  const tiers: Record<string, string> = {}
  for (const [key, raw] of Object.entries(asRecord(value))) {
    const entry = asRecord(raw), count = Number(key)
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 80) : ''
    if (/^\d{1,9}$/.test(key) && count > 0 && Number(entry.batchNum ?? key) === count && name) tiers[String(count)] = name
  }
  return Object.keys(tiers).length ? tiers : undefined
}

function giftSkins(item: JsonRecord, skinData: unknown, prefix?: string): Record<string, OfficialGiftSkin> | undefined {
  const data = asRecord(skinData), skins: Record<string, OfficialGiftSkin> = {}
  const declaredIds = [...(Array.isArray(item.skinIds) ? item.skinIds : []), item.defaultSkinId]
  for (const rawId of declaredIds) {
    const id = String(rawId ?? '').trim()
    if (!/^\d{1,18}$/.test(id) || id === '0' || !Object.hasOwn(data, id)) continue
    const source = asRecord(data[id])
    if (String(source.skinId ?? '') !== id) continue
    const skinPrefix = typeof source.picUrlPrefix === 'string' ? source.picUrlPrefix : prefix
    const name = typeof source.skinName === 'string' ? source.skinName.trim().slice(0, 120) : undefined
    const image = officialGiftUrl(source.focusPic || source.giftPic, skinPrefix)
    const staticImage = officialGiftUrl(source.giftPic || source.chatPic, skinPrefix)
    const borderColor = officialGiftColor(source.borderColor)
    const effects = Number(item.effectStatus) !== 0 ? officialGiftEffects(source.effectInfo, skinPrefix) : undefined
    const batchTiers = officialGiftBatchTiers(source.batchInfo)
    skins[id] = { id, ...(name ? { name } : {}), ...(image ? { image } : {}), ...(staticImage ? { staticImage } : {}),
      ...(borderColor ? { borderColor } : {}), ...(effects ? { effects } : {}), ...(batchTiers ? { batchTiers } : {}) }
  }
  return Object.keys(skins).length ? skins : undefined
}

/** V2 的皮肤表是全局表，必须经礼物自身的声明关联，不能按 skinid 跨礼物取素材。 */
export function giftCatalogFromList(value: unknown, skinData?: unknown): Map<string, DouyuGiftMeta> {
  const catalog = new Map<string, DouyuGiftMeta>()
  if (!Array.isArray(value)) return catalog
  for (const rawItem of value) {
    const item = asRecord(rawItem)
    const id = String(item.id ?? '').trim()
    if (!id) continue
    const basicInfo = asRecord(item.basicInfo)
    const priceInfo = asRecord(item.priceInfo)
    const name = String(item.name ?? '').trim()
    const priceFen = finiteNonNegative(priceInfo.price)
    // 17 为变幻礼物，23 为趣味玩法投入。直接读取官方类型，不依赖活动名、
    // 礼物 ID 或按月份拼接的活动配置；类型本身不证明奖池或保证返奖。
    const giftType = finiteNonNegative(basicInfo.giftType)
    const isLottery = giftType === 17 || giftType === 23
    const priceYuan = isLottery || priceFen == null ? null : priceFen / 100
    const prefix = typeof item.picUrlPrefix === 'string' ? item.picUrlPrefix : undefined
    const effects = Number(item.effectStatus) !== 0 ? officialGiftEffects(item.effectInfo, prefix) : undefined
    const skins = giftSkins(item, skinData, prefix)
    const defaultSkinId = String(item.defaultSkinId ?? '').trim()
    const batchTiers = officialGiftBatchTiers(item.batchInfo)
    catalog.set(id, {
      id,
      name,
      image: officialGiftUrl(basicInfo.focusPic || basicInfo.giftPic, prefix) || '',
      staticImage: officialGiftUrl(basicInfo.giftPic || basicInfo.chatPic, prefix),
      ...(normalizeComboWindow(item.hitInterval) !== undefined ? { comboWindowMs: normalizeComboWindow(item.hitInterval) } : {}),
      ...(effects ? { effects } : {}),
      ...(skins ? { skins } : {}),
      ...(/^\d{1,18}$/.test(defaultSkinId) && defaultSkinId !== '0' ? { defaultSkinId } : {}),
      ...(batchTiers ? { batchTiers } : {}),
      priceYuan,
      isFree: !isLottery && (priceYuan === 0 || isKnownFreeGiftName(name)),
      isLottery,
      ...(isLottery ? { lotteryPriceYuan: priceFen == null ? null : priceFen / 100 } : {})
    })
  }
  return catalog
}

export function giftBannersFromResponse(value: unknown): GiftBannerCatalog {
  const response = asRecord(value)
  if (Number(response.error) !== 0) return {}
  let data: JsonRecord
  try { data = asRecord(typeof response.data === 'string' ? JSON.parse(response.data) : response.data) }
  catch { return {} }
  const banners: GiftBannerCatalog = {}
  for (const [id, item] of Object.entries(asRecord(data.bannersNew))) {
    const banner = asRecord(item)
    const image = officialGiftUrl(banner.bannerPicDark || banner.bannerPic)
    if (/^\d{1,18}$/.test(id) && image) banners[id] = image
  }
  return banners
}

/**
 * 官方 PropDataServices 使用 /api/prop/v5/web/single?pid=...。
 * priceType=2 的 price 单位是分；奖池 ratio.award.value 是贡献值，不能当作元。
 */
export function propMetadataFromResponse(value: unknown, requestedId?: string): DouyuGiftMeta | undefined {
  const response = asRecord(value)
  if (Number(response.error) !== 0) return undefined
  let data: JsonRecord
  try {
    data = asRecord(typeof response.data === 'string' ? JSON.parse(response.data) : response.data)
  } catch { return undefined }
  const id = String(data.id ?? '').trim()
  if (!/^\d{1,18}$/.test(id) || id === '0' || (requestedId && requestedId !== id)) return undefined
  const name = String(data.name ?? '').trim()
  const priceFen = finiteNonNegative(data.price)
  const priceType = finiteNonNegative(data.priceType)
  const isFree = finiteNonNegative(data.isValuable) === 0 || priceType === 1 || priceFen === 0 || isKnownFreeGiftName(name)
  const priceYuan = isFree ? 0 : priceType === 2 && priceFen != null ? priceFen / 100 : null
  let image = ''
  for (const source of [data.focusPic, data.propPic, data.chatPic]) {
    const candidates = Array.isArray(source) ? source.map(item => asRecord(item).src) : [source]
    for (const candidate of candidates) {
      const path = String(candidate ?? '').trim()
      if (!path) continue
      image = /^(?:https?:)?\/\//i.test(path) ? safeDouyuImage(path)
        : safeDouyuImage(`${String(data.picUrlPrefix || 'https://gfs-op.douyucdn.cn/dygift').replace(/\/$/, '')}/${path.replace(/^\//, '')}`)
      if (image) break
    }
    if (image) break
  }
  return { id, catalogType: 'prop', name, image, priceYuan, isFree }
}

/** 新奖励按实际 pid 查询，限制并发并隔离单项失败，避免活动更换时维护固定价格表。 */
export async function fetchDouyuPropCatalog(propIds: readonly string[]): Promise<Map<string, DouyuGiftMeta>> {
  const ids = [...new Set(propIds.filter(id => /^\d{1,18}$/.test(id) && id !== '0'))].slice(-200).reverse()
  const catalog = new Map<string, DouyuGiftMeta>()
  // 新到的未知 ID 位于队尾，优先查询；整批共享时限，网络异常时不逐项累加等待。
  const deadline = Date.now() + 12_000
  let next = 0
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
    while (next < ids.length) {
      const remainingMs = deadline - Date.now()
      if (remainingMs <= 0) break
      const id = ids[next++]!
      try {
        const result = await fetchJson(`https://gift.douyucdn.cn/api/prop/v5/web/single?pid=${encodeURIComponent(id)}`, remainingMs)
        const meta = propMetadataFromResponse(result, id)
        if (meta) catalog.set(giftCatalogKey(meta.id, 'prop'), meta)
      } catch {
        // 缺价继续保留待确认，主进程会重试；一项失败不影响其他奖励。
      }
    }
  }))
  return catalog
}

async function fetchRoomGiftV2(preInfo: string): Promise<Map<string, DouyuGiftMeta>> {
  if (!preInfo) return new Map()
  const response = await fetchJson(
    `https://gift.douyucdn.cn/japi/reward/giftv2/list/details/pc/v2?giftPreInfo=${encodeURIComponent(preInfo)}&userLevel=150`
  )
  const data = asRecord(response.data)
  if (Number(response.error) !== 0 || !Array.isArray(data.giftList)) throw new Error('斗鱼 V2 礼物目录暂不可用或格式已变化')
  return giftCatalogFromList(data.giftList, data.skinData)
}

async function fetchRoomGiftLegacy(roomId: string): Promise<Map<string, DouyuGiftMeta>> {
  const response = await fetchJson(
    `https://gift.douyucdn.cn/api/gift/v2/web/list?rid=${encodeURIComponent(roomId)}`
  )
  const data = asRecord(response.data)
  return giftCatalogFromList(data.giftList, data.skinData)
}

/** 读取背包礼物 JSONP；失败不影响其他礼物目录。 */
async function fetchBagGiftCatalog(): Promise<Map<string, DouyuGiftMeta>> {
  const raw = await fetchText(
    'http://webconf.douyucdn.cn/resource/common/prop_gift_list/prop_gift_config.json'
  )
  const parsed = parseGameplayConfig(raw)
  const data = asRecord(asRecord(parsed).data)
  const catalog = new Map<string, DouyuGiftMeta>()
  for (const [id, rawItem] of Object.entries(data)) {
    const item = asRecord(rawItem)
    const name = String(item.name ?? '').trim()
    const priceFen = finiteNonNegative(item.pc)
    const priceYuan = priceFen == null ? null : priceFen / 100
    catalog.set(id, {
      id,
      name,
      image: safeDouyuImage(item.himg),
      priceYuan,
      // 该清单也包含超级火箭等付费礼物，不能仅凭“来自背包目录”判免费。
      isFree: priceYuan === 0 || isKnownFreeGiftName(name)
    })
  }
  return catalog
}

/** 读取本月活动礼物目录。 */
async function fetchActivityGiftCatalog(): Promise<Map<string, DouyuGiftMeta>> {
  const now = new Date()
  const month = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const raw = await fetchText(
    `https://webconf.douyucdn.cn/resource/common/activity/actqzs${month}_w.json`
  )
  const prefix = 'DYConfigCallback('
  const start = raw.indexOf(prefix)
  const end = raw.lastIndexOf(')')
  if (start < 0 || end <= start) return new Map()
  const parsed = JSON.parse(raw.slice(start + prefix.length, end)) as unknown
  const exchangeList = asRecord(asRecord(parsed).data).exchangeList
  const catalog = new Map<string, DouyuGiftMeta>()
  const seasonal = gameplayGiftReferences(parsed, 'seasonal')
  if (seasonal.input) catalog.set(seasonal.input.id, seasonal.input)
  for (const rawEntry of Array.isArray(exchangeList) ? exchangeList : []) {
    const award = asRecord(asRecord(rawEntry).awardInfo)
    const awardType = Number(award.awardType)
    if (!Object.keys(award).length || awardType === 96 || awardType === 103) continue
    const id = String(award.cardId ?? '').trim()
    if (!id) continue
    const name = String(award.name ?? '').trim()
    catalog.set(id, {
      id,
      name,
      image: safeDouyuImage(award.pic),
      // 此接口没有真实价格，展示占位值不能当作金额入账。
      priceYuan: null,
      isFree: isKnownFreeGiftName(name)
    })
  }
  return catalog
}

export function mergeSettledCatalogs(
  results: PromiseSettledResult<Map<string, DouyuGiftMeta>>[]
): Map<string, DouyuGiftMeta> {
  const merged = new Map<string, DouyuGiftMeta>()
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    for (const [id, item] of result.value) {
      merged.set(id, mergeGiftMetadata(merged.get(id), item))
    }
  }
  // 旧 dgb 使用礼物 ID，新奖池使用道具 pid；只有官方名称和素材同时一致才建立别名。
  const byArtwork = new Map<string, string[]>()
  for (const item of merged.values()) {
    if (item.isLottery || item.catalogType === 'prop' || !item.name || !item.image) continue
    const key = JSON.stringify([item.name, item.image])
    byArtwork.set(key, [...(byArtwork.get(key) || []), item.id])
  }
  for (const item of merged.values()) {
    if (!item.isLottery || !item.lotteryRewardReferences) continue
    const aliases = new Map<string, { giftId: string; propId: string }>()
    const ambiguous = new Set<string>()
    for (const reward of item.lotteryRewardReferences) for (const image of reward.images) {
      const matches = byArtwork.get(JSON.stringify([reward.name, image])) || []
      if (matches.length !== 1) continue
      const giftId = matches[0]!
      if (aliases.has(giftId) && aliases.get(giftId)!.propId !== reward.propId) ambiguous.add(giftId)
      aliases.set(giftId, { giftId, propId: reward.propId })
    }
    item.lotteryRewardAliases = [...aliases.values()].filter(alias => !ambiguous.has(alias.giftId))
  }
  return merged
}

/** 梦想巴士的投入礼物在普通目录中是 giftType=0；以官方玩法配置确认其用途。 */
export function dreamBusGiftReferences(value: unknown): { input: DouyuGiftMeta | null; propIds: string[] } {
  return gameplayGiftReferences(value, 'dream-bus')
}

/** 通用变幻礼物配置，活动换名、投入 ID 或奖励 ID 更新时无需改源码。 */
export function lotteryCatalogFromResponse(value: unknown, source: 'pandora' | 'fantasy-island' = 'pandora'): Map<string, DouyuGiftMeta> {
  const response = asRecord(value)
  const catalog = new Map<string, DouyuGiftMeta>()
  if (Number(response.error) !== 0) return catalog
  let data: JsonRecord
  try { data = asRecord(typeof response.data === 'string' ? JSON.parse(response.data) : response.data) }
  catch { return catalog }
  for (const [id, raw] of Object.entries(data)) {
    const item = asRecord(raw)
    const awards = Object.values(asRecord(item.ratio)).flatMap(rawTier => {
      const awards = asRecord(rawTier).award
      return Array.isArray(awards) ? awards.map(asRecord) : []
    })
    const rewards = [...new Set(awards.map(award => String(award.pid ?? '').trim()).filter(pid => /^\d{1,18}$/.test(pid) && pid !== '0'))]
    const references = rewards.map(propId => {
      const entries = awards.filter(award => String(award.pid) === propId)
      return { propId, name: String(entries[0]?.name || '').trim(), images: [...new Set(entries.flatMap(award =>
        [award.webGifPic, award.webPic, award.appGifPic, award.appPic].map(safeDouyuImage).filter(Boolean)))] }
    })
    const priceFen = finiteNonNegative(item.giftPrice)
    if (!/^\d{1,18}$/.test(id) || id === '0' || !rewards.length) continue
    catalog.set(id, { id, catalogType: 'gift', name: String(item.giftName || '').trim(),
      image: safeDouyuImage(item.giftPic), priceYuan: null, isFree: false, isLottery: true,
      lotteryPriceYuan: priceFen == null ? null : priceFen / 100, lotteryRewardIds: rewards, lotterySource: source,
      lotteryRewardReferences: references,
      lotteryRewardMode: 'transform',
      ...(typeof item.webBannerTxt === 'string' && item.webBannerTxt.trim() ? { lotteryRuleText: item.webBannerTxt.trim().slice(0, 200) } : {}) })
  }
  return catalog
}

async function fetchLotteryGiftCatalog(roomId: string, source: 'pandora' | 'fantasy-island' = 'pandora'): Promise<Map<string, DouyuGiftMeta>> {
  const path = source === 'fantasy-island' ? 'fantasyIsLand' : 'pandora'
  const response = await fetchJson(`https://www.douyu.com/japi/interact/comm/${path}/config?rid=${encodeURIComponent(roomId)}`)
  if (Number(response.error) !== 0) throw new Error('斗鱼玩法奖池暂不可用')
  const data: unknown = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  if (!isRecord(data)) throw new Error('斗鱼玩法奖池格式无效')
  return lotteryCatalogFromResponse({ ...response, data }, source)
}

async function fetchGameplayGiftCatalog(family: Exclude<GameplayFamily, 'seasonal'>): Promise<Map<string, DouyuGiftMeta>> {
  const filenames = { 'dream-bus': 'dream_bus_w.json', 'three-kingdoms': 'defense_tower_w.json', 'exotic-merchant': 'exotic_merchant_w.json' }
  const raw = await fetchText(`https://webconf.douyucdn.cn/resource/common/${filenames[family]}`)
  const references = gameplayGiftReferences(parseGameplayConfig(raw), family)
  if (!references.input) return new Map()
  // 活动表里的展示贡献值不作单价，奖励仍查询统一的官方道具接口。
  const catalog = await fetchDouyuPropCatalog(references.propIds)
  catalog.set(references.input.id, references.input)
  return catalog
}

async function fetchDiamondGiftCatalog(): Promise<Map<string, DouyuGiftMeta>> {
  const responses = await Promise.allSettled([
    'config/inter_com_w_diamond_fans.json', 'comm_broadcast_w.json', 'property_info_26.json'
  ].map(path => fetchText(`https://webconf.douyucdn.cn/resource/common/${path}`).then(parseGameplayConfig)))
  if (responses.every(response => response.status === 'rejected')) throw new Error('钻粉官方资料暂不可用')
  return diamondGiftCatalogFromResponses(...responses.map(response => response.status === 'fulfilled' ? response.value : undefined) as [unknown, unknown, unknown])
}

/**
 * 合并普通礼物的四个官方来源；奖励道具独立查询，不能用主礼物价格代替。
 */
export async function fetchDouyuGiftCatalog(roomId: string, resolvedRoomId?: string, giftIds: readonly string[] = [], propIds: readonly string[] = []): Promise<DouyuRoomGiftCatalog> {
  const realRoomId = resolvedRoomId || await resolveDouyuRoomId(roomId)
  const [results, banners] = await Promise.all([Promise.allSettled([
    fetchBagGiftCatalog(),
    fetchActivityGiftCatalog(),
    fetchRoomGiftLegacy(realRoomId),
    fetchGiftPreInfo(realRoomId, giftIds).then(fetchRoomGiftV2),
    fetchDouyuPropCatalog(propIds),
    fetchGameplayGiftCatalog('dream-bus'),
    fetchLotteryGiftCatalog(realRoomId),
    fetchGameplayGiftCatalog('three-kingdoms'),
    fetchGameplayGiftCatalog('exotic-merchant'),
    fetchDiamondGiftCatalog(),
    fetchLotteryGiftCatalog(realRoomId, 'fantasy-island'),
  ]), fetchJson('https://gift.douyucdn.cn/api/gift/v1/web/commonConfig')
    .then(giftBannersFromResponse).catch(() => undefined)])
  const gameplaySources = ([['官方玩法分类', 3], ['当期活动', 1], ['梦想巴士', 5], ['变幻礼物', 6], ['大话三国', 7], ['异域商人', 8], ['趣味礼物奖池', 10]] as const).map(([name, index]): GameplaySourceStatus => {
    const result = results[index]!
    const inputCount = result.status === 'fulfilled' ? [...result.value.values()].filter(item => item.isLottery).length : 0
    return { name, state: result.status === 'rejected' ? 'error' : inputCount ? 'ready' : 'unavailable', inputCount }
  })
  return { roomId: realRoomId, gifts: mergeSettledCatalogs(results), banners, gameplaySources }
}
