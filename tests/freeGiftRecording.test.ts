import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeConfig, DEFAULT_CONFIG } from '../src/shared/config'
import { isFreeGift } from '../src/shared/freeGifts'
import { giftCatalogFromList, propMetadataFromResponse } from '../src/douyu/roomInfo'
import { SessionStats } from '../src/main/sessionStats'
import { TodayStats } from '../src/main/todayStats'
import { StatisticsStore } from '../src/main/statisticsStore'
import { InteractionStore } from '../src/main/interactionStore'
import { GiftPresentationStore } from '../src/shared/giftPresentation'
import type { GiftMessage } from '../src/douyu/client'
import type { GiftMetadata, DanmakuPayload } from '../src/shared/types'

const gift = (id: string, name = '新礼物', messageId = id): GiftMessage => ({ type: 'dgb', roomId: '1', giftId: id, giftName: name, giftCount: 2, giftKind: 'gift', giftCatalogType: 'gift', nick: '观众', userId: '8', messageId })
const catalog = new Map<string, GiftMetadata>([
  ['10', { id: '10', name: '免费道具', image: '', isFree: true, priceYuan: 0 }],
  ['20', { id: '20', name: '付费礼物', image: '', isFree: false, priceYuan: 6 }],
  ['30', { id: '30', name: '玩法投入', image: '', isFree: false, isLottery: true, priceYuan: null, lotteryPriceYuan: 0.5 }]
])
const payload = (id: string): DanmakuPayload => ({ kind: 'gift', giftKind: 'gift', roomId: '1', giftId: id, giftName: '新礼物', giftCount: 2, giftCatalogType: 'gift', nick: '观众', text: '礼物', userId: '8' })

test('新开关默认关闭，旧配置升级关闭，与显示免费礼物独立保存', () => {
  assert.equal(DEFAULT_CONFIG.recordFreeGifts, false)
  assert.equal(mergeConfig({ showFreeGifts: true }).recordFreeGifts, false)
  assert.equal(mergeConfig({ recordFreeGifts: true }).recordFreeGifts, true)
  assert.equal(mergeConfig({ recordFreeGifts: true }).showFreeGifts, false)
  assert.equal(isFreeGift(gift('unknown'), catalog), false)
  assert.equal(isFreeGift({ ...payload('30'), giftPrice: 0 }, catalog), false)
})

test('默认策略不计免费件数；付费和未知保留，玩法投入单独记录，开关仅影响新消息', () => {
  const s = new SessionStats(); s.begin('live:1'); s.updateCatalog(catalog)
  s.recordGift(gift('10'), false); s.recordGift(gift('20'), false); s.recordGift(gift('30'), false)
  s.recordGift(gift('40'), false)
  assert.equal(s.snapshot().giftCount, 4)
  assert.equal(s.snapshot().giftValue, 12)
  assert.equal(s.snapshot().unknownGiftCount, 2)
  assert.deepEqual(s.getGiftBuckets().map(g => g.giftId), ['20', '30', '40'])
  s.recordGift(gift('10', '免费道具', 'enabled'), true)
  assert.equal(s.snapshot().giftCount, 6)
  s.recordGift(gift('10', '免费道具', 'disabled'), false)
  assert.equal(s.snapshot().giftCount, 6)
  const restored = SessionStats.restore(s.exportState())
  restored.recordGift(gift('10', '免费道具', 'enabled'), true)
  assert.equal(restored.snapshot().giftCount, 6, '重启后去重仍有效')
})

test('价格晚到按接收时开关移除免费记录，开启时接收的旧记录保留，恢复后不复活', () => {
  const s = new SessionStats(); s.begin('live:1')
  s.recordGift(gift('10', '新礼物', 'off'), false)
  s.recordGift(gift('10', '新礼物', 'on'), true)
  assert.equal(s.snapshot().unknownGiftCount, 4)
  const restored = SessionStats.restore(s.exportState()); restored.updateCatalog(catalog)
  assert.equal(restored.snapshot().giftCount, 2)
  assert.equal(restored.snapshot().unknownGiftCount, 0)
  assert.equal(restored.exportState().gifts.length, 1)
  assert.equal(SessionStats.restore(restored.exportState()).snapshot().giftCount, 2)
})

test('今日与落盘历史执行相同策略，升级前的免费历史不删除', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'starveil-free-gifts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const history = new StatisticsStore(dir); await history.load()
  history.recordGift('1', gift('10', '旧免费记录', 'old'), true)
  history.recordGift('1', gift('10', '新礼物', 'new'), false)
  history.recordGift('1', gift('20'), false)
  history.updatePricing(catalog, {}); history.flush()
  const reopened = new StatisticsStore(dir); await reopened.load()
  const today = new TodayStats(Date.now, (room, date) => reopened.dayState(room, date))
  today.updateCatalog(catalog, '1')
  assert.equal(today.snapshot('1', null).giftCount, 4)
  today.recordGift('1', gift('10', '新免费', 'next'), false)
  assert.equal(today.snapshot('1', null).giftCount, 4)
  assert.equal(today.snapshot('1', null).giftValue, 12)
  assert.equal(reopened.dayState('1', today.snapshot('1', null).date!)?.gifts.length, 2)
})

test('近期互动过滤免费新记录及晚到分类；桌面显示的汇总器仍独立保留免费奖励', () => {
  const interactions = new InteractionStore(); interactions.begin('1')
  interactions.receive(payload('10'), 1000, false)
  interactions.receive(payload('20'), 1001, false)
  interactions.receive(payload('30'), 1002, false)
  interactions.updateCatalog(catalog)
  const rows = interactions.snapshot(new SessionStats().snapshot()).records
  assert.equal(rows.length, 2)
  assert.equal(rows.some(r => r.payload.giftId === '10'), false)
  const display = new GiftPresentationStore(); display.updateCatalog(catalog)
  display.add(payload('10'))
  assert.equal(display.snapshot().length, 1, '记录开关不能连带关闭桌面显示')
})

test('鱼丸与超大丸星在目录缺失时也按免费礼物过滤，开启记录后价值为零', () => {
  for (const [id, name] of [['901', '鱼丸'], ['902', '100鱼丸'], ['903', '超大丸星']]) {
    const skipped = new SessionStats()
    skipped.recordGift(gift(id, name), false)
    assert.equal(skipped.snapshot().giftCount, 0, name)
    const recorded = new SessionStats()
    recorded.recordGift(gift(id, name), true)
    assert.equal(recorded.snapshot().giftCount, 2, name)
    assert.equal(recorded.snapshot().giftValue, 0, name)
    assert.equal(recorded.snapshot().unknownGiftCount, 0, name)
  }
})

test('鱼丸与超大丸星的非零目录展示价归为免费，晚到目录移除未开启记录时接收的礼物', () => {
  for (const [id, name] of [['901', '鱼丸'], ['903', '超大丸星']]) {
    const priced = giftCatalogFromList([{ id, name, priceInfo: { price: 100 } }])
    const prop = propMetadataFromResponse({ error: 0, data: { id, name, price: 100, priceType: 2, isValuable: 1 } })!
    assert.equal(prop.isFree, true, name)
    assert.equal(prop.priceYuan, 0, name)
    const skipped = new SessionStats()
    skipped.recordGift(gift(id), false)
    skipped.updateCatalog(priced)
    assert.equal(skipped.snapshot().giftCount, 0, name)
    const recorded = new SessionStats()
    recorded.updateCatalog(priced)
    recorded.recordGift(gift(id), true)
    assert.equal(recorded.snapshot().giftCount, 2, name)
    assert.equal(recorded.snapshot().giftValue, 0, name)
    assert.equal(recorded.snapshot().unknownGiftCount, 0, name)
    const display = new GiftPresentationStore()
    display.updateCatalog(priced)
    display.add(payload(id))
    const shown = display.snapshot()[0].payload
    assert.equal(shown.giftName, name)
    assert.equal(shown.giftIsFree, true, name)
    assert.equal(shown.giftPrice, 0, name)
  }
})
