import test from 'node:test'
import assert from 'node:assert/strict'
import { giftTargetsRoom, tryParseGift } from '../src/douyu/client'
import { diamondGiftCatalogFromResponses } from '../src/douyu/diamondFans'
import { GiftPresentationStore } from '../src/shared/giftPresentation'
import { resolveOfficialGiftMedia } from '../src/shared/giftMedia'
import { mergeGiftMetadata } from '../src/shared/giftMetadata'
import { interactionStatus } from '../src/shared/interactionStatus'
import { SessionStats } from '../src/main/sessionStats'
import { InteractionStore } from '../src/main/interactionStore'
import type { DanmakuPayload } from '../src/shared/types'

const video = 'https://sta-op.douyucdn.cn/diamond/month1.mp4'
const special = 'https://sta-op.douyucdn.cn/diamond/custom.svga'
const config = { data: { dgb_price: 21800 } }
const broadcasts = { data: {
  '2471': { ctype: 1, svgaurl: video },
  '2472': { ctype: 1, svgaurl: video.replace('month1', 'month3') },
  '2473': { ctype: 1, svgaurl: video.replace('month1', 'month6') },
  '2474': { ctype: 1, svgaurl: video.replace('month1', 'month12') },
  '3756': { ctype: 1, svgaurl: special }
} }
const properties = { data: { property_info: { '6011': { property_type: 26, web_pic_small: '3756' } } } }
const catalog = (): ReturnType<typeof diamondGiftCatalogFromResponses> => diamondGiftCatalogFromResponses(config, broadcasts, properties)
const fields = { type: 'dfobc', bcid: 'event-1', uid: '10', nick: '观众', icon: 'avatar_v3/a',
  rid: '1', rrid: '2', mn: '3', bn: '粉丝团', fl: '12', rnick: '主播', ricon: 'avatar_v3/anchor' }
const payload = (overrides: Record<string, string> = {}): DanmakuPayload => {
  const gift = tryParseGift({ ...fields, ...overrides })!
  return { ...gift, kind: 'gift', text: gift.giftName }
}

test('钻粉广播读取真实月数、头像和受赠房间，月数不误当礼物件数', () => {
  const gift = tryParseGift(fields)!
  assert.equal(gift.giftKind, 'diamond')
  assert.equal(gift.giftName, '开通钻粉 · 3个月')
  assert.equal(gift.giftSubscriptionMonths, 3)
  assert.equal(gift.giftSubscriptionAction, 'open')
  assert.equal(gift.giftRecipientName, '主播')
  assert.equal(gift.giftRecipientAvatar, 'avatar_v3/anchor')
  assert.equal(gift.giftCount, 1)
  assert.equal(gift.giftId, 'diamond:3')
  assert.equal(gift.giftCatalogType, 'gift')
  assert.equal(gift.roomId, '2', '为别的房间代开不能算到当前发送房间')
  assert.equal(gift.avatar, 'avatar_v3/a')
  assert.equal(gift.fansName, '粉丝团')
  assert.equal(gift.fansLevel, '12')
  assert.equal(tryParseGift({ ...fields, type: 'dfrbc' })?.giftName, '续费钻粉 · 3个月')
  assert.equal(tryParseGift({ ...fields, rrid: '' })?.roomId, '1')
})

test('钻粉只归属有效受赠房间，无目标及非法房间广播不会落入当前房间', () => {
  const crossRoom = tryParseGift(fields)!
  assert.equal(giftTargetsRoom(crossRoom, '1'), false)
  assert.equal(giftTargetsRoom(crossRoom, '2'), true)
  assert.equal(crossRoom.giftRecipientRoomId, '2')
  for (const rrid of ['', '0']) {
    const currentRoom = tryParseGift({ ...fields, rrid })!
    assert.equal(currentRoom.roomId, '1')
    assert.equal(currentRoom.giftRecipientRoomId, undefined)
    assert.equal(giftTargetsRoom(currentRoom, '1'), true)
  }
  for (const overrides of [{ rrid: '', rid: '' }, { rrid: '0', rid: '0' },
    { rrid: 'invalid' }, { rrid: '2.5' }, { rrid: '9999999999999999999' }]) {
    const unscoped = tryParseGift({ ...fields, ...overrides })!
    assert.equal(unscoped.roomId, undefined)
    assert.equal(giftTargetsRoom(unscoped, '1'), false)
    assert.equal(giftTargetsRoom(unscoped, '2'), false)
  }
  assert.equal(giftTargetsRoom(tryParseGift({ type: 'dgb', nick: '观众', gfid: '1' })!, '1'), false)
})

test('钻粉目录晚到补齐官方标价和素材，保留开通动作，不伪造实付', () => {
  const s = new GiftPresentationStore()
  s.add(payload(), 1000)
  const before = s.snapshot()[0]
  assert.equal(before.payload.giftReferencePrice, undefined)
  assert.equal(interactionStatus(before.payload).label, '标价待获取')
  s.updateCatalog(catalog())
  const after = s.snapshot()[0]
  assert.equal(after.key, before.key)
  assert.equal(after.payload.giftName, '开通钻粉 · 3个月')
  assert.equal(after.payload.giftReferencePrice, 654)
  assert.equal(after.payload.giftPrice, undefined)
  assert.equal(after.payload.giftIsFree, false)
  assert.equal(after.payload.giftVideo, video.replace('month1', 'month3'))
  assert.match(after.payload.giftBanner!, /2_0b474c3\.webp$/)
  assert.match(after.payload.giftStaticImage!, /logo2_84554bb\.webp$/)
  assert.equal(interactionStatus(after.payload).label, '常规标价')
  assert.equal(interactionStatus(after.payload).needsReview, false)
})

test('续费标价按官方当前月价和广播实际月数自动更新，与素材档位分别计算', () => {
  const s = new GiftPresentationStore()
  s.add(payload({ type: 'dfrbc', mn: '5', eid: '6011', price: '13800', pc: '13800' }), 1000)
  const first = s.snapshot()[0]
  const updated = diamondGiftCatalogFromResponses({ data: { dgb_price: '19950' } }, broadcasts, properties)
  s.updateCatalog(updated)
  const renewed = s.snapshot()[0]
  assert.equal(renewed.key, first.key)
  assert.equal(renewed.payload.giftId, 'diamond:3')
  assert.equal(renewed.payload.giftName, '续费钻粉 · 5个月')
  assert.equal(renewed.payload.giftReferencePrice, 997.5)
  assert.equal(renewed.payload.giftPrice, undefined)
  assert.equal(interactionStatus(renewed.payload).label, '常规标价')
})

test('官方标价到达时保留记录已有的平台金额', () => {
  for (const giftPrice of [128, 0]) {
    const s = new GiftPresentationStore()
    s.add({ ...payload(), giftPrice, giftPriceSource: 'platform' })
    s.updateCatalog(catalog())
    const p = s.snapshot()[0].payload
    assert.equal(p.giftPrice, giftPrice)
    assert.equal(p.giftPriceSource, 'platform')
    assert.equal(p.giftReferencePrice, 654)
  }
})

test('钻粉四档边界与官网一致，未知专属 eid 回退该月份官方默认效果', () => {
  const entries = catalog()
  for (const [mn, tier] of [[1, 1], [2, 1], [3, 3], [5, 3], [6, 6], [11, 6], [12, 12], [24, 12]]) {
    const p = payload({ mn: String(mn), eid: '99999' })
    assert.equal(p.giftId, `diamond:${tier}`)
    assert.equal(resolveOfficialGiftMedia(p, entries.get(p.giftId!), {}).giftVideo, video.replace('month1', `month${tier}`))
  }
})

test('专属 eid 只按 property_info_26 的官方映射取素材，未确认格式不能跨表借用', () => {
  const p = payload({ eid: '6011' }), meta = catalog().get(p.giftId!)!
  const media = resolveOfficialGiftMedia(p, meta, {})
  assert.equal(media.giftSvga, special)
  assert.equal(media.giftVideo, undefined)
  const invalid = diamondGiftCatalogFromResponses(config, { data: { ...broadcasts.data,
    '3756': { ctype: 1, svgaurl: 'https://unrelated.example/animation.mp4' } } }, properties).get(p.giftId!)!
  assert.equal(resolveOfficialGiftMedia(p, invalid, {}).giftVideo, video.replace('month1', 'month3'))
  const wrongType = diamondGiftCatalogFromResponses(config, broadcasts,
    { data: { property_info: { '6011': { property_type: 2, web_pic_small: '3756' } } } }).get(p.giftId!)!
  assert.equal(resolveOfficialGiftMedia(p, wrongType, {}).giftSvga, undefined)
  assert.equal(resolveOfficialGiftMedia({ ...p, giftKind: 'gift', giftEffectId: '99999' }, meta, {}).giftVideo, undefined,
    '普通礼物仍不能猜默认特效')
})

test('缺少或非法月数、价格保持未知，不用展示贡献值或广播里的未知字段计价', () => {
  for (const mn of ['', '0', '-1', '1.5', 'NaN', '1201']) {
    const s = new GiftPresentationStore(); s.updateCatalog(catalog())
    const p = payload({ mn, price: '65400', pc: '65400' }); s.add(p)
    assert.equal(p.giftSubscriptionMonths, undefined)
    const presented = s.snapshot()[0].payload
    assert.equal(presented.giftReferencePrice, undefined)
    assert.equal(presented.giftPrice, undefined)
    assert.equal(interactionStatus(presented).label, '月数未提供')
  }
  for (const dgb_price of [undefined, '', ' ', false, 0, -1, 2.5, Infinity, '218000000000']) {
    const invalid = diamondGiftCatalogFromResponses({ data: { dgb_price } }, broadcasts, properties)
    assert.equal(invalid.get('diamond:1')?.subscription?.monthlyPriceYuan, null)
    assert.equal(invalid.get('diamond:1')?.priceYuan, null)
    assert.equal(invalid.get('diamond:1')?.isFree, false)
  }
})

test('特殊通知独立去重，开通及续费不按官方标价混入收到的礼物金额', () => {
  const stats = new SessionStats(); stats.begin('live:2')
  const open = tryParseGift(fields)!, renew = tryParseGift({ ...fields, type: 'dfrbc' })!
  assert.equal(stats.recordGiftNotification(open), true)
  assert.equal(stats.recordGiftNotification(open), false)
  assert.equal(stats.recordGiftNotification(renew), true)
  assert.equal(stats.recordGiftNotification(renew), false)
  const withPlaceholderId = tryParseGift({ ...fields, cid: '0', mn: '03' })!
  assert.equal(withPlaceholderId.messageId, open.messageId)
  assert.equal(stats.recordGiftNotification(withPlaceholderId), false)
  assert.equal(stats.recordGiftNotification(tryParseGift({ ...fields, rrid: '3' })!), true,
    '同批次为另一个房间开通仍是独立通知')
  assert.equal(stats.recordGiftNotification(tryParseGift({ ...fields, bcid: 'event-2', type: 'dfrbc' })!), true,
    '新的续费通知不能被上次续费吞掉')
  assert.equal(stats.recordGift(open), false)
  stats.updateCatalog(catalog())
  assert.equal(stats.snapshot().giftCount, 0)
  assert.equal(stats.snapshot().giftValue, 0)
  assert.equal(stats.snapshot().unknownGiftCount, 0)
  assert.equal(stats.begin('live:2'), false)
  assert.equal(stats.recordGiftNotification(open), false)
  stats.begin('live:3')
  assert.equal(stats.recordGiftNotification(open), true)
})

test('目录晚到只补钻粉标价，普通礼物金额、件数及历史桶保持独立', () => {
  const stats = new SessionStats(); stats.begin('live:2')
  const interactions = new InteractionStore(); interactions.begin('2')
  const ordinary = tryParseGift({ type: 'dgb', cid: 'gift-1', uid: '10', nick: '观众',
    gfid: '218', gpf: '0', gfcnt: '2', gfn: '普通礼物', rid: '2' })!
  assert.equal(stats.recordGift(ordinary), true)
  const normalCatalog = new Map([['218', { id: '218', name: '普通礼物', image: '', priceYuan: 10, isFree: false }]])
  stats.updateCatalog(normalCatalog)
  interactions.updateCatalog(normalCatalog)
  interactions.receive({ ...ordinary, kind: 'gift', text: ordinary.giftName }, 1000)
  const diamond = payload()
  assert.equal(stats.recordGiftNotification(tryParseGift(fields)!), true)
  interactions.receive(diamond, 1200)
  const before = stats.snapshot()
  assert.equal(before.giftValue, 20)
  assert.equal(before.giftCount, 2)
  const allCatalog = new Map([...normalCatalog, ...catalog()])
  stats.updateCatalog(allCatalog)
  interactions.updateCatalog(allCatalog)
  assert.deepEqual(stats.snapshot(), before)
  const rows = interactions.snapshot(stats.snapshot()).records
  assert.equal(rows.find(row => row.payload.giftKind === 'diamond')?.payload.giftReferencePrice, 654)
  assert.equal(rows.find(row => row.payload.giftKind === 'diamond')?.payload.giftPrice, undefined)
  assert.equal(rows.find(row => row.payload.giftKind === 'gift')?.payload.giftPrice, 10)
  assert.equal(stats.exportState().gifts.length, 1)
  assert.deepEqual(stats.exportState().catalog.map(([id]) => id), ['218'])
  const restored = SessionStats.restore(stats.exportState())
  assert.equal(restored.snapshot().giftValue, 20)
  assert.equal(restored.recordGiftNotification(tryParseGift(fields)!), false)
})

test('连续开通不能折叠掉月数，工作台保留标价且配置刷新失败不抹掉已知参考价', () => {
  const s = new GiftPresentationStore(); s.updateCatalog(catalog()); s.add(payload(), 1000)
  s.add(payload({ mn: '5' }), 1200)
  const rows = s.snapshot(true, { mode: 'custom', fallbackMs: 60_000 })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map(row => row.payload.giftReferencePrice), [654, 1090])
  const workbench = new InteractionStore(); workbench.begin('2'); workbench.updateCatalog(catalog()); workbench.receive(payload())
  const p = workbench.snapshot({ noble: null, danmakuCount: 0, danmakuUsers: 0, giftCount: 0, giftValue: 0 }).records[0].payload
  assert.equal(p.giftSubscriptionMonths, 3)
  assert.equal(p.giftReferencePrice, 654)
  assert.equal(p.giftPrice, undefined)
  const incomplete = diamondGiftCatalogFromResponses(undefined, broadcasts, properties).get('diamond:3')!
  assert.equal(mergeGiftMetadata(catalog().get('diamond:3'), incomplete).subscription?.monthlyPriceYuan, 218)
})
