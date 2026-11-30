import type { GiftMetadata } from '../shared/types'
import { officialGiftUrl } from '../shared/giftMedia'

export type GameplayFamily = 'dream-bus' | 'three-kingdoms' | 'exotic-merchant' | 'seasonal'

export interface GameplayReferences {
  input: GiftMetadata | null
  propIds: string[]
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const validId = (value: unknown): string => {
  const id = String(value ?? '').trim()
  return /^[1-9]\d{0,17}$/.test(id) ? id : ''
}
const price = (value: unknown, divisor: number): number | null => {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number / divisor : null
}

/** 每个解析器只消费已核对的官方字段；奖池贡献值不能替代奖品的真实单价。 */
export function gameplayGiftReferences(value: unknown, family: GameplayFamily): GameplayReferences {
  const data = record(record(value).data)
  if (family === 'seasonal') {
    const gift = record(data.gift_setting), activity = record(data.activity_setting)
    const id = validId(gift.giftId)
    if (!id || !activity.activity_id || typeof gift.giftName !== 'string' || !gift.giftName.trim()) return { input: null, propIds: [] }
    return {
      input: { id, catalogType: 'gift', name: gift.giftName.trim(), image: officialGiftUrl(gift.giftImg) || '',
        priceYuan: null, isFree: false, isLottery: true, lotteryPriceYuan: price(gift.giftPrice, 1),
        lotteryActivityName: '当期活动', lotterySource: family, lotteryRewardMode: 'unknown' },
      propIds: []
    }
  }
  const id = validId(data.gift_id)
  const rawProps = family === 'exotic-merchant' ? data.reward_props : data.propList
  const propIds = Array.isArray(rawProps)
    ? [...new Set(rawProps.map(item => validId(record(item)[family === 'exotic-merchant' ? 'prop_id' : 'awardId'])).filter(Boolean))]
    : []
  const structure = family === 'dream-bus' ? data.stations : family === 'three-kingdoms' ? data.towers : rawProps
  if (!id || !propIds.length || !Array.isArray(structure) || !structure.length) return { input: null, propIds: [] }
  const names = { 'dream-bus': '梦想巴士', 'three-kingdoms': '大话三国', 'exotic-merchant': '异域商人' }
  return {
    input: { id, catalogType: 'gift', name: typeof data.gift_name === 'string' ? data.gift_name.trim() : '',
      image: officialGiftUrl(data.gift_pic) || '', priceYuan: null, isFree: false, isLottery: true,
      lotteryPriceYuan: price(data.gift_price, 100), lotteryRewardIds: propIds,
      lotteryActivityName: names[family], lotterySource: family,
      lotteryRewardMode: family === 'three-kingdoms' || family === 'dream-bus' ? 'conditional' : 'unknown' },
    propIds
  }
}

/** JSONP 只解析对象内容，不执行远程脚本。 */
export function parseGameplayConfig(raw: string): unknown {
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('玩法资料格式无效')
  return JSON.parse(raw.slice(start, end + 1)) as unknown
}
