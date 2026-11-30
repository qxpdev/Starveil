import test from 'node:test'
import assert from 'node:assert/strict'
import { canAppendGift, normalizeComboWindow } from '../src/shared/giftCombo'
import { giftCatalogFromList } from '../src/douyu/roomInfo'
import { GiftPresentationStore } from '../src/shared/giftPresentation'
import { mergeConfig } from '../src/shared/config'
import type { DanmakuPayload } from '../src/shared/types'

const gift = (hits: number): DanmakuPayload => ({ kind: 'gift', nick: '观众', userId: '7', text: '火箭', giftId: '1', giftKind: 'gift', giftCount: 1, giftHits: hits })

test('官方 hitInterval 按毫秒读取，0 与未知冷却分开处理', () => {
  for (const value of [5_000, 30_000, 120_000, 0]) {
    const catalog = giftCatalogFromList([{ id: '1', name: '火箭', hitInterval: value, priceInfo: { price: 50000 }, basicInfo: {} }])
    assert.equal(catalog.get('1')?.comboWindowMs, value)
  }
  for (const value of [null, undefined, '', '   ', true, -1, Infinity, 600_001]) assert.equal(normalizeComboWindow(value), undefined)
})

test('30 秒礼物可追加跨越原来的 1 秒窗口，冷却到期与 hits 重置分组', () => {
  const store = new GiftPresentationStore()
  store.updateCatalog(giftCatalogFromList([{ id: '1', name: '火箭', hitInterval: 30000, priceInfo: { price: 50000 }, basicInfo: {} }]))
  store.add(gift(1), 1000); store.add(gift(2), 29_000)
  let rows = store.snapshot()
  assert.equal(rows.length, 1); assert.equal(rows[0]!.payload.giftCount, 2)
  assert.equal(rows[0]!.comboExpiresAt, 59_000)
  store.add(gift(3), 59_000)
  assert.equal(store.snapshot().length, 2)
  store.add(gift(1), 60_000)
  rows = store.snapshot()
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map(row => row.payload.giftCount), [2, 1, 1])
})

test('官方冷却随最后一次发送续时，不受固定总时长截断；数量不乘 hits', () => {
  const store = new GiftPresentationStore()
  for (let i = 1; i <= 8; i++) store.add({ ...gift(i * 100), giftCount: 2, giftComboWindowMs: 120_000 }, i * 100_000)
  assert.equal(store.snapshot().length, 1)
  assert.equal(store.snapshot()[0]!.payload.giftCount, 16)
  assert.equal(store.snapshot(false).length, 8)
})

test('备用、自定义、禁用冷却与乱序消息的界限明确', () => {
  assert.equal(canAppendGift(gift(1), gift(2), 4999), true)
  assert.equal(canAppendGift(gift(1), gift(2), 5000), false)
  assert.equal(canAppendGift(gift(1), { ...gift(2), giftComboWindowMs: 0 }, 1), false)
  assert.equal(canAppendGift(gift(1), { ...gift(2), giftComboWindowMs: 120000 }, 10000, { mode: 'custom', fallbackMs: 5000 }), false)
  assert.equal(canAppendGift(gift(1), gift(2), -1), false)
})

test('新动效和更新设置升级旧配置时保留原设置并限制异常输入', () => {
  const config = mergeConfig({ motionEnabled: false, giftRadius: 1000, motionDurationMs: -10, motionIntensity: Infinity, updateSourceUrl: 'https://github.com/owner/releases.git', updateCheckIntervalHours: 24 })
  assert.equal(config.motionEnabled, false); assert.equal(config.giftRadius, 28); assert.equal(config.motionDurationMs, 180)
  assert.equal(config.motionIntensity, .65); assert.equal(config.updateCheckIntervalHours, 24)
  assert.equal('updateSourceUrl' in config, false, '旧配置中的自定义更新源应移除，始终使用正式发布仓库')
})

test('晚到开奖不刷新投入冷却；同活动多轮奖励不强行关联最近一轮', () => {
  const store = new GiftPresentationStore()
  store.updateCatalog(new Map([
    ['2', { id: '2', name: '幸运礼盒', image: '', priceYuan: null, isFree: false, isLottery: true, lotteryPriceYuan: 10, lotteryRewardIds: ['3'], comboWindowMs: 5000 }],
    ['prop:3', { id: '3', catalogType: 'prop', name: '幸运星', image: '', priceYuan: 1, isFree: false }]
  ]))
  const input = { ...gift(1), giftId: '2', giftCount: 10 }
  const reward: DanmakuPayload = { ...gift(1), giftId: '3', giftCount: 6, giftCatalogType: 'prop', sourceGiftId: '2' }
  store.add(input, 1000)
  store.add(reward, 5500)
  assert.equal(store.snapshot()[0]!.comboExpiresAt, 6000)
  store.add({ ...input, giftHits: 2 }, 6100)
  assert.equal(store.snapshot().length, 2)
  store.add(reward, 6200)
  const rows = store.snapshot()
  assert.equal(rows.length, 3)
  assert.equal(rows[0]!.payload.lotterySummary?.rewardValue, 6)
  assert.equal(rows[1]!.payload.lotterySummary?.rewardCount, 0)
  assert.equal(rows[2]!.payload.lotteryUnmatched, true)
  assert.equal(rows[2]!.payload.giftCount, 6)
})
