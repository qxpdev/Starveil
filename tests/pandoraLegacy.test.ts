import test from 'node:test'
import assert from 'node:assert/strict'
import fixture from './fixtures/pandora-legacy.json'
import { lotteryCatalogFromResponse, mergeSettledCatalogs } from '../src/douyu/roomInfo'
import { tryParseGift } from '../src/douyu/client'
import { GiftPresentationStore } from '../src/shared/giftPresentation'
import { SessionStats } from '../src/main/sessionStats'
import type { DanmakuPayload, GiftMetadata } from '../src/shared/types'

const award = fixture.data['22629'].ratio['10'].award[0]!
const legacy = new Map<string, GiftMetadata>([['20611', { id: '20611', name: award.name, image: award.webGifPic, isFree: false, priceYuan: 2 }],
  ['prop:2291', { id: '2291', catalogType: 'prop', name: award.name, image: award.appGifPic, isFree: false, priceYuan: 2 }]])
const pool = lotteryCatalogFromResponse(fixture)
const catalog = () => mergeSettledCatalogs([{ status: 'fulfilled', value: legacy }, { status: 'fulfilled', value: pool }])
const parsed = (id: string, count: string, extra: Record<string, string> = {}) => tryParseGift({ type: 'dgb', rid: '71415', uid: '8', nn: '家敬Z', gfid: id, gfcnt: count, ...extra })!
const payload = (id: string, count: string, extra?: Record<string, string>): DanmakuPayload => ({ ...parsed(id, count, extra), kind: 'gift', text: '礼物' })

test('官方奖池 pid 与旧礼物 ID 通过名称和同一素材建立对应，不将奖品当成投入', () => {
  const c = catalog()
  assert.deepEqual(c.get('22629')?.lotteryRewardAliases, [{ giftId: '20611', propId: '2291' }])
  assert.equal(c.get('20611')?.isLottery, false)
  const s = new GiftPresentationStore(); s.updateCatalog(c)
  s.add(payload('22629', '10'), 1000); s.add(payload('20611', '1'), 1100)
  const rows = s.snapshot(true, undefined, 'activity')
  assert.equal(rows.length, 1); assert.equal(rows[0].payload.lotterySummary?.inputValue, 10)
  assert.equal(rows[0].payload.lotterySummary?.rewardValue, 2)
  assert.equal(rows[0].payload.lotterySummary?.rewards[0].name, '浪漫花束')
  const stats = new SessionStats(); stats.updateCatalog(c)
  stats.recordGift(parsed('22629', '10')); stats.recordGift(parsed('20611', '1'))
  assert.equal(stats.snapshot().giftValue, 2); assert.equal(stats.snapshot().giftCount, 1)
})

test('目录晚到重建旧格式奖励关联，新 pid 广播中 gfid 为已确认奖品别名也能关联', () => {
  const s = new GiftPresentationStore(); s.updateCatalog(legacy)
  s.add(payload('22629', '10'), 1000); s.add(payload('20611', '1'), 1100)
  assert.equal(s.snapshot().length, 2); s.updateCatalog(catalog()); assert.equal(s.snapshot().length, 1)
  s.add(payload('20611', '2', { gpf: '1', pid: '2291' }), 1200)
  assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardCount, 3)
  assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardValue, 6)
})

test('明确普通送礼、不同观众房间、未知来源不能借用近期魔盒', () => {
  const cases: Record<string, string>[] = [{ gpf: '0' }, { uid: '9' }, { rid: '2' }, { gpf: '1', pid: '2291', gfid: '99999' }]
  for (const extra of cases) {
    const s = new GiftPresentationStore(); s.updateCatalog(catalog()); s.add(payload('22629', '10'), 1000)
    s.add(payload('20611', '1', extra), 1100)
    assert.equal(s.snapshot(true, undefined, 'activity').length, 2)
    assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardCount, 0)
  }
})

test('同名不同素材不匹配；更换投入、道具与旧礼物 ID 后按官方资料自动建立新对应', () => {
  const wrong = new Map(legacy); wrong.set('20611', { ...legacy.get('20611')!, image: 'https://gfs-op.douyucdn.cn/dygift/different.png' })
  const mismatch = mergeSettledCatalogs([{ status: 'fulfilled', value: wrong }, { status: 'fulfilled', value: pool }])
  assert.deepEqual(mismatch.get('22629')?.lotteryRewardAliases, [])
  const next = lotteryCatalogFromResponse({ error: 0, data: { '88888': { ...fixture.data['22629'], ratio: { '1': { award: [{ ...award, pid: 77777, name: '新奖励' }] } } } } })
  const newLegacy = new Map([['99999', { ...legacy.get('20611')!, id: '99999', name: '新奖励' }]])
  const merged = mergeSettledCatalogs([{ status: 'fulfilled', value: newLegacy }, { status: 'fulfilled', value: next }])
  assert.deepEqual(merged.get('88888')?.lotteryRewardAliases, [{ giftId: '99999', propId: '77777' }])
})

test('同一旧礼物同时对应多个道具 ID 时不猜测别名', () => {
  const ambiguous = lotteryCatalogFromResponse({ error: 0, data: { '22629': { ...fixture.data['22629'],
    ratio: { '1': { award: [award, { ...award, pid: 77777 }] } } } } })
  const merged = mergeSettledCatalogs([{ status: 'fulfilled', value: legacy }, { status: 'fulfilled', value: ambiguous }])
  assert.deepEqual(merged.get('22629')?.lotteryRewardAliases, [])
  const s = new GiftPresentationStore(); s.updateCatalog(merged)
  s.add(payload('22629', '10'), 1000); s.add(payload('20611', '1'), 1100)
  assert.equal(s.snapshot().length, 2)
})
