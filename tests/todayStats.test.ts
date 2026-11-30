import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TodayStats } from '../src/main/todayStats'
import { SessionStats } from '../src/main/sessionStats'
import { StatisticsStore } from '../src/main/statisticsStore'
import { mergeConfig } from '../src/shared/config'
import { AppearancePreview } from '../src/shared/appearancePreview'

const chat = (id?: string, userId = '1') => ({ roomId: '11', userId, nick: '观众', text: '测试', dms: '1', messageId: id })
const gift = { type: 'dgb' as const, giftKind: 'gift' as const, roomId: '11', giftId: '123', giftName: '测试礼物', giftCount: 2, nick: '观众', messageId: 'gift-1' }
const catalog = new Map([['123', { id: '123', name: '测试礼物', image: '', priceYuan: 6, isFree: false }]])

test('没有新消息也在本地零点切换今日值，贵宾保留当前值，本次运行独立累计', () => {
  let now = new Date(2026, 8, 29, 23, 59, 59).getTime()
  const today = new TodayStats(() => now), session = new SessionStats()
  session.begin('live:11')
  today.updateCatalog(catalog, '11'); session.updateCatalog(catalog)
  today.recordChat('11', chat('before')); session.recordChat(chat('before'))
  today.recordGift('11', gift); session.recordGift(gift)
  assert.equal(today.snapshot('11', 128).giftValue, 12)
  now += 1000
  const reset = today.snapshot('11', 128)
  assert.equal(reset.date, '2026-09-30')
  assert.equal(reset.startedAt, now)
  assert.equal(reset.noble, 128)
  assert.equal(reset.danmakuCount, 0)
  assert.equal(reset.giftValue, 0)
  today.recordChat('11', chat('after')); session.recordChat(chat('after'))
  assert.equal(today.snapshot('11', 128).danmakuUsers, 1)
  assert.equal(today.snapshot('11', 128).danmakuCount, 1)
  assert.equal(session.snapshot().danmakuCount, 2)
  assert.equal(session.snapshot().giftValue, 12)
})

test('今日统计独立于历史保存，切房间不混合、返回和重连不重复计数', () => {
  const today = new TodayStats()
  today.recordChat('11', chat('a')); today.recordChat('11', chat('a'))
  today.recordChat('12', { ...chat('b'), roomId: '12' })
  today.recordChat('11', chat('c', '2'))
  assert.equal(today.snapshot('11', null).danmakuCount, 2)
  assert.equal(today.snapshot('11', null).danmakuUsers, 2)
  assert.equal(today.snapshot('12', null).danmakuCount, 1)
})

test('重启恢复已保存的今日值，缺失消息 ID 的新增消息只计一次，昨天不混入', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'starveil-today-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  let now = new Date(2026, 8, 28, 23).getTime()
  const store = new StatisticsStore(directory, () => now)
  await store.load()
  store.recordChat('11', chat('yesterday'), true)
  now = new Date(2026, 8, 29, 12).getTime()
  store.recordChat('11', chat('saved'), true)
  store.updatePricing(catalog, {}); store.recordGift('11', gift); store.flush()
  const reopened = new StatisticsStore(directory, () => now); await reopened.load()
  const today = new TodayStats(() => now, (room, date) => reopened.dayState(room, date))
  today.recordChat('11', chat())
  reopened.recordChat('11', chat(), true)
  today.recordChat('11', chat('saved'))
  assert.equal(today.snapshot('11', null).danmakuCount, 2)
  assert.equal(today.snapshot('11', null).giftValue, 12)
  assert.equal(today.snapshot('12', null).giftCount, 0)
  reopened.flush()
})

test('跨多日休眠和年末恢复会切换日期，晚到价格只补齐对应房间礼物', () => {
  let now = new Date(2026, 11, 31, 23).getTime()
  const today = new TodayStats(() => now)
  today.recordGift('11', gift)
  assert.equal(today.snapshot('11', null).unknownGiftCount, 2)
  today.updateCatalog(catalog, '11')
  assert.equal(today.snapshot('11', null).giftValue, 12)
  today.updateCatalog(new Map(), '11')
  assert.equal(today.snapshot('11', null).giftValue, 12, '重连目录尚未返回时不清空已确认价格')
  today.updateCatalog(new Map(), '12')
  assert.equal(today.snapshot('11', null).giftValue, 12)
  now = new Date(2027, 0, 3, 10).getTime()
  assert.equal(today.snapshot('11', null).date, '2027-01-03')
  assert.equal(today.snapshot('11', null).giftCount, 0)
})

test('撤销手动补价后今日金额回到待确认，后到的平台价仍可补齐', () => {
  const today = new TodayStats()
  today.recordGift('11', gift)
  today.updateCatalog(new Map([['123', { ...catalog.get('123')!, priceSource: 'manual' as const }]]), '11')
  assert.equal(today.snapshot('11', null).giftValue, 12)
  today.updateCatalog(new Map(), '11')
  assert.equal(today.snapshot('11', null).giftValue, 0)
  assert.equal(today.snapshot('11', null).unknownGiftCount, 2)
  today.updateCatalog(catalog, '11')
  assert.equal(today.snapshot('11', null).giftValue, 12)
})

test('旧配置默认今日统计，礼物参数独立归一化并支持外观预览', () => {
  const saved = mergeConfig({ fontSize: 40, avatarSize: 80, giftEffectHeight: 144 })
  assert.equal('giftEffectHeight' in saved, false)
  assert.equal(saved.statsScope, 'today')
  assert.equal(saved.giftFontSize, 15)
  const preview = new AppearancePreview()
  const changed = preview.update(saved, { giftFontSize: 20, giftAvatarSize: 32, giftAmountScale: .7, giftNicknameScale: 1.3, giftInfoScale: 1.2, giftArtSize: 48, statsScope: 'session' })
  assert.equal(changed.fontSize, 40)
  assert.equal(changed.avatarSize, 80)
  assert.equal(changed.giftAvatarSize, 32)
  assert.equal(changed.giftAmountScale, .7)
  assert.equal(changed.giftArtSize, 48)
  assert.equal(changed.statsScope, 'today')
  preview.clear(); assert.deepEqual(preview.config(saved), saved)
  const limited = mergeConfig({ giftFontSize: 0, giftAvatarSize: 999, giftArtSize: Infinity, statsScope: 'session' })
  assert.equal(limited.giftFontSize, 12)
  assert.equal(limited.giftAvatarSize, 64)
  assert.equal(limited.giftArtSize, 36)
  assert.equal(limited.statsScope, 'session')
})
