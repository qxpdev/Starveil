import test from 'node:test'
import assert from 'node:assert/strict'
import { GiftPresentationStore, LOTTERY_REWARD_WAIT_MS } from '../src/shared/giftPresentation'
import { giftCatalogFromList, lotteryCatalogFromResponse, mergeSettledCatalogs } from '../src/douyu/roomInfo'
import { interactionStatus } from '../src/shared/interactionStatus'
import type { DanmakuPayload, GiftMetadata } from '../src/shared/types'
import fixture from './fixtures/fantasy-island.json'

const initial = giftCatalogFromList([{ id: 24959, name: '旅行箱', hitInterval: 60000,
  basicInfo: { giftType: 23 }, priceInfo: { price: 50, priceType: 'YUCHI' } }])
initial.set('prop:4105', { id: '4105', catalogType: 'prop', name: '防晒帽', image: '', priceYuan: .1, isFree: false })
const catalog = mergeSettledCatalogs([{ status: 'fulfilled', value: initial },
  { status: 'fulfilled', value: lotteryCatalogFromResponse(fixture, 'fantasy-island') }])
const input = (count: number, hits = 1): DanmakuPayload => ({ kind: 'gift', giftKind: 'gift', roomId: '71415', userId: '8', nick: '荆北寅二郎', text: '旅行箱', giftName: '旅行箱', giftId: '24959', giftCatalogType: 'gift', giftCount: count, giftHits: hits })
const reward = (count: number): DanmakuPayload => ({ ...input(count), text: '防晒帽', giftName: '防晒帽', giftId: '4105', giftCatalogType: 'prop' })
const view = () => { const s = new GiftPresentationStore(); s.updateCatalog(catalog); return s }
const activities = (s: GiftPresentationStore) => s.snapshot(true, undefined, 'activity')

test('奖品图标随奖励目录补齐与更新，始终对应实际奖品且不重复计数', () => {
  const s = view(); s.add(input(2), 1000); s.add(reward(3), 1100)
  assert.equal(activities(s)[0].payload.lotterySummary?.rewards[0].image, undefined)
  const image = 'https://gfs-op.douyucdn.cn/dygift/reward.png'
  s.updateCatalog(new Map([...catalog, ['prop:4105', { ...catalog.get('prop:4105')!, image }]]))
  assert.equal(activities(s)[0].payload.lotterySummary?.rewards[0].image, image)
  assert.equal(activities(s)[0].payload.lotterySummary?.rewardCount, 3)
})

test('截图回归：旅行箱共九个与防晒帽八个跨连击轮次仍呈现一张累计卡片', () => {
  const s = view(); s.add(input(4, 4), 1000); s.add(input(5, 1), 2000); s.add(reward(8), 2100)
  assert.equal(s.snapshot().length, 3, '明细仍保留两轮投入和批次不明的奖励')
  assert.equal(s.snapshot()[2].payload.lotteryMatchReason, 'multiple-rounds')
  const rows = activities(s); assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].sourceIds, [1, 2, 3])
  const p = rows[0].payload
  assert.equal(p.lotterySummary?.inputCount, 9); assert.equal(p.lotterySummary?.inputValue, 4.5)
  assert.equal(p.lotterySummary?.rewardCount, 8); assert.equal(p.lotterySummary?.rewardValue, .8)
  assert.deepEqual(p.lotterySummary?.rewards, [{ name: '防晒帽', count: 8, value: .8 }])
  assert.equal(p.lotteryMatchReason, undefined); assert.equal(interactionStatus(p).label, '玩法累计')
  assert.equal(rows[0].comboExpiresAt, 62000, '奖励不延长投入冷却')
  assert.equal(s.snapshot(false, { mode: 'custom', fallbackMs: 1000 }, 'activity').length, 1)
})

test('跨冷却继续累计，超过三分钟的投入另起卡片，奖品不续投入窗口', () => {
  const s = view(); s.add(input(4), 1000); s.add(input(5), 62000); s.add(reward(8), 63000)
  assert.equal(activities(s).length, 1)
  s.add(reward(1), 62000 + LOTTERY_REWARD_WAIT_MS)
  s.add(input(1), 62001 + LOTTERY_REWARD_WAIT_MS)
  assert.equal(activities(s).length, 2)
  s.add(reward(2), 62002 + LOTTERY_REWARD_WAIT_MS)
  assert.deepEqual(activities(s).map(x => [x.payload.lotterySummary?.inputCount, x.payload.lotterySummary?.rewardCount]), [[9, 9], [1, 2]])
})

test('目录晚到、奖励先到和卡片已撤下时重新汇总，不丢奖品或重复计数', () => {
  const s = view(); s.updateCatalog(initial)
  s.add(reward(8), 1000); s.add(input(4, 4), 2000); s.add(input(5, 1), 3000)
  assert.equal(activities(s).length, 2)
  s.updateCatalog(catalog); const row = activities(s)[0]
  assert.equal(activities(s).length, 1); assert.equal(row.payload.lotterySummary?.rewardValue, .8)
  s.retire(row.sourceIds); assert.equal(activities(s).length, 0)
  s.updateCatalog(catalog); assert.equal(activities(s).length, 0)
  s.add(reward(2), 4000)
  assert.equal(activities(s).length, 1); assert.equal(activities(s)[0].payload.lotterySummary?.inputCount, 9)
  assert.equal(activities(s)[0].payload.lotterySummary?.rewardValue, 1)
})

test('砸蛋等玩法卡片退场后再次投入另起批次，数量和金额不带入上一批', () => {
  for (const grouping of ['round', 'activity'] as const) {
    const s = view(); s.add(input(4, 1), 1000); s.add(input(2, 2), 1100); s.add(reward(3), 1200)
    const first = s.snapshot(true, undefined, grouping)[0]
    assert.equal(first.payload.lotterySummary?.inputValue, 3)
    s.retire(first.sourceIds)
    assert.equal(s.snapshot(true, undefined, grouping).length, 0)
    s.add(input(5, 3), 2000); s.add(input(1, 4), 2100)
    s.updateCatalog(catalog)
    const rows = s.snapshot(true, undefined, grouping)
    assert.equal(rows.length, 1)
    assert.notEqual(rows[0].key, first.key)
    assert.deepEqual(rows[0].sourceIds, [4, 5])
    assert.equal(rows[0].payload.lotterySummary?.inputCount, 6)
    assert.equal(rows[0].payload.lotterySummary?.inputValue, 3)
    assert.equal(rows[0].payload.lotterySummary?.rewardCount, 0)
    assert.equal(rows[0].payload.lotterySummary?.rewardValue, 0)
  }
})

test('旧卡退场后晚到奖励仍核对旧批次，再次投入不会续接恢复显示的旧批次', () => {
  const s = view(); s.add(input(4, 1), 1000); s.add(input(2, 2), 1100)
  const first = activities(s)[0]; s.retire(first.sourceIds)
  s.add(reward(3), 2000)
  const restored = activities(s)[0]
  assert.equal(restored.key, first.key)
  assert.equal(restored.payload.lotterySummary?.inputCount, 6)
  assert.equal(restored.payload.lotterySummary?.inputValue, 3)
  assert.equal(restored.payload.lotterySummary?.rewardValue, .3)
  s.add(input(5, 3), 2100)
  const rows = activities(s)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map(row => row.sourceIds), [[1, 2, 3], [4]])
  assert.equal(rows[1].payload.lotterySummary?.inputCount, 5)
  assert.equal(rows[1].payload.lotterySummary?.inputValue, 2.5)
  assert.equal(rows[1].payload.lotterySummary?.rewardCount, 0)
  assert.equal(rows[1].payload.lotterySummary?.rewardValue, 0)
})

test('新旧批次再次退场和重建目录后仍独立，无法区分批次的奖励不把历史金额合并', () => {
  const s = view(); s.add(input(4, 1), 1000); s.add(input(2, 2), 1100)
  s.retire(activities(s)[0].sourceIds)
  s.add(input(5, 3), 2000)
  s.retire(activities(s)[0].sourceIds)
  s.updateCatalog(catalog)
  assert.equal(activities(s).length, 0)
  s.add(reward(3), 2100)
  const rows = activities(s)
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].sourceIds, [4])
  assert.equal(rows[0].payload.lotterySummary, undefined)
  assert.equal(rows[0].payload.lotteryMatchReason, 'multiple-rounds')
  assert.equal(rows[0].payload.giftCount, 3)
  assert.equal(rows[0].payload.giftPrice, .1)
  assert.deepEqual(rows[0].payload.lotteryCandidates?.map(candidate => candidate.inputCount), [6, 5])
})

test('累计不跨房间或观众，不吞并普通背包礼物、未知来源或多奖池歧义', () => {
  for (const extra of [{ roomId: '2' }, { userId: '9' }, { userId: undefined }, { sourceGiftId: '99' }]) {
    const s = view(); s.add(input(9), 1000); s.add({ ...reward(8), ...extra }, 1100)
    assert.equal(activities(s).length, 2); assert.equal(activities(s)[0].payload.lotterySummary?.rewardCount, 0)
  }
  const second: GiftMetadata = { ...catalog.get('24959')!, id: '99999', name: '另一玩法' }
  const s = view(); s.updateCatalog(new Map([...catalog, ['99999', second],
    ['30', { id: '30', name: '普通礼物', image: '', priceYuan: .1, isFree: false }]]))
  s.add(input(9), 1000); s.add({ ...input(1), giftId: '99999' }, 1050); s.add(reward(8), 1100)
  assert.equal(activities(s).length, 3); assert.equal(activities(s)[2].payload.lotteryMatchReason, 'multiple-sources')
  s.add({ ...reward(1), sourceGiftId: '30' }, 1200)
  assert.equal(activities(s).length, 4); assert.equal(activities(s)[3].payload.lotterySummary, undefined)
})
