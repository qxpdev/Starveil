import test from 'node:test'
import assert from 'node:assert/strict'
import { gameplayGiftReferences, parseGameplayConfig, type GameplayFamily } from '../src/douyu/gameplayCatalog'
import { fetchDouyuGiftCatalog, giftCatalogFromList, lotteryCatalogFromResponse, mergeSettledCatalogs } from '../src/douyu/roomInfo'
import fantasyFixture from './fixtures/fantasy-island.json'
import { GiftPresentationStore, LOTTERY_REWARD_WAIT_MS } from '../src/shared/giftPresentation'
import { interactionStatus } from '../src/shared/interactionStatus'
import { InteractionStore } from '../src/main/interactionStore'
import { SessionStats } from '../src/main/sessionStats'
import type { DanmakuPayload, GiftMetadata, OverlayStatsPayload } from '../src/shared/types'

const configs: [GameplayFamily, object, string, number][] = [
  ['three-kingdoms', { gift_id: 78123, gift_name: '粮草', gift_price: 100, towers: [{ id: 1 }], propList: [{ awardId: 901 }] }, '78123', 1],
  ['exotic-merchant', { gift_id: 78234, gift_name: '异域礼包', gift_price: 100, reward_props: [{ prop_id: 902, prop_value: 99999 }, { prop_id: 902 }, { prop_id: 903 }] }, '78234', 1],
  ['dream-bus', { gift_id: 78345, gift_name: '巴士礼包', gift_price: 100, stations: [{ id: 1 }], propList: [{ awardId: 904 }] }, '78345', 1],
  ['seasonal', { activity_setting: { activity_id: '202609' }, gift_setting: { giftId: 78456, giftName: '拾月笺', giftPrice: '0.5' }, contributionList: [{ propId: 999 }] }, '78456', 0.5]
]

// 官方 V2 于 2026-09-29 返回的关键字段；不把这个 ID 加入生产代码。
const suitcase = { id: 24959, name: '旅行箱', basicInfo: { giftType: 23, subscriptText: '趣味' }, priceInfo: { price: 50, priceType: 'YUCHI' } }

test('真实趣味奖池补齐后，旅行箱与无来源的躺平卡从两张卡片合成一张', () => {
  const initial = giftCatalogFromList([suitcase])
  initial.set('prop:4107', { id: '4107', catalogType: 'prop', name: '躺平卡', image: '', priceYuan: 6, isFree: false })
  const s = new GiftPresentationStore(); s.updateCatalog(initial)
  s.add({ kind: 'gift', roomId: '71415', userId: '8', nick: '观众', text: '旅行箱', giftId: '24959', giftCatalogType: 'gift', giftCount: 20 }, 1000)
  s.add({ kind: 'gift', roomId: '71415', userId: '8', nick: '观众', text: '躺平卡', giftId: '4107', giftCatalogType: 'prop', giftCount: 1 }, 1100)
  assert.equal(s.snapshot().length, 2, '复现旧版本：知道投入类型但缺少奖池')
  const pool = lotteryCatalogFromResponse(fantasyFixture, 'fantasy-island')
  assert.ok(pool.get('24959')?.lotteryRewardIds?.includes('4107'))
  assert.equal(pool.get('24959')?.lotterySource, 'fantasy-island')
  s.updateCatalog(mergeSettledCatalogs([{ status: 'fulfilled', value: initial }, { status: 'fulfilled', value: pool }]))
  const rows = s.snapshot()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].payload.lotterySummary?.inputCount, 20)
  assert.equal(rows[0].payload.lotterySummary?.inputValue, 10)
  assert.equal(rows[0].payload.lotterySummary?.rewardValue, 6, '官方道具价 600 分；奖池 value=60 是贡献值')
  assert.equal(rows[0].payload.lotterySummary?.rewards[0].name, '躺平卡')
})

test('趣味奖池自动跟进新投入和奖励 ID，接口集成不依赖旅行箱名称', async () => {
  const originalFetch = globalThis.fetch
  const next = { error: 0, data: { '88888': { giftName: '下一期玩法', giftPrice: 50, ratio: { '1': { award: [{ pid: 99999 }] } } } } }
  globalThis.fetch = async url => {
    if (String(url).includes('/fantasyIsLand/config?rid=71415')) return new Response(JSON.stringify({ ...next, data: JSON.stringify(next.data) }))
    throw new Error('其他来源不可用')
  }
  try {
    const result = await fetchDouyuGiftCatalog('71415', '71415')
    assert.deepEqual(result.gifts.get('88888')?.lotteryRewardIds, ['99999'])
    assert.equal(result.gameplaySources?.find(source => source.name === '趣味礼物奖池')?.state, 'ready')
  } finally { globalThis.fetch = originalFetch }
  assert.equal(lotteryCatalogFromResponse({ error: 1, data: next.data }, 'fantasy-island').size, 0)
  assert.equal(lotteryCatalogFromResponse({ error: 0, data: { 88888: { giftName: '新玩法', ratio: { 1: { award: [{ pid: 0 }, { pid: 'bad' }] } } } } }, 'fantasy-island').size, 0)
})

test('官方趣味类型独立识别：旅行箱和以后更换名称、ID 的玩法无需月度配置', () => {
  for (const gift of [suitcase, { ...suitcase, id: 987654, name: '下一期新玩法', basicInfo: { giftType: '23' } }]) {
    const meta = giftCatalogFromList([gift]).get(String(gift.id))!
    assert.equal(meta.isLottery, true)
    assert.equal(meta.priceYuan, null)
    assert.equal(meta.lotteryPriceYuan, 0.5)
    assert.equal(meta.isFree, false)
    assert.equal(meta.lotteryRewardIds, undefined, '官方类型不提供奖池，不能编造奖励关系')
    assert.equal(meta.lotteryRewardMode, undefined, '趣味玩法不等于保证返奖')
  }
  for (const giftType of [0, 1, 22, 24, 27, 999, undefined, true, '']) {
    const meta = giftCatalogFromList([{ ...suitcase, basicInfo: { giftType, subscriptText: '趣味' } }]).get('24959')!
    assert.equal(meta.isLottery, false, '同名、趣味角标或未知类型都不能单独证明是玩法投入')
    assert.equal(meta.priceYuan, 0.5)
  }
})

test('玩法分类晚到时纠正已计价投入，保留奖品金额；缺少来源的奖品不强行关联', () => {
  const ordinary = giftCatalogFromList([{ ...suitcase, basicInfo: { giftType: 0 } }])
  const rewardMeta: GiftMetadata = { id: '90001', catalogType: 'prop', name: '新奖品', image: '', priceYuan: 3, isFree: false }
  ordinary.set('prop:90001', rewardMeta)
  const stats = new SessionStats(); stats.begin('live:1'); stats.updateCatalog(ordinary)
  const s = new GiftPresentationStore(); s.updateCatalog(ordinary)
  s.add({ kind: 'gift', roomId: '1', userId: '8', nick: '观众', text: '旅行箱', giftId: '24959', giftCatalogType: 'gift', giftCount: 20 }, 1000)
  s.add({ kind: 'gift', roomId: '1', userId: '8', nick: '观众', text: '新奖品', giftId: '90001', giftCatalogType: 'prop', sourceGiftId: '24959', giftCount: 1 }, 1100)
  stats.recordGift({ type: 'dgb', giftKind: 'gift', giftId: '24959', giftName: '旅行箱', giftCatalogType: 'gift', giftCount: 20, userId: '8', nick: '观众', messageId: 'suitcase-input' })
  stats.recordGift({ type: 'dgb', giftKind: 'gift', giftId: '90001', giftName: '新奖品', giftCatalogType: 'prop', giftCount: 1, userId: '8', nick: '观众', messageId: 'suitcase-reward' })
  assert.equal(stats.snapshot().giftCount, 21)
  const updated = mergeSettledCatalogs([{ status: 'fulfilled', value: ordinary }, { status: 'fulfilled', value: giftCatalogFromList([suitcase]) }])
  stats.updateCatalog(updated); s.updateCatalog(updated)
  assert.equal(stats.snapshot().giftCount, 1)
  assert.equal(stats.snapshot().giftValue, 3)
  const summary = s.snapshot()[0].payload.lotterySummary!
  assert.equal(summary.inputValue, 10)
  assert.equal(summary.rewardValue, 3)
  assert.equal(s.snapshot().length, 1)
  s.add({ kind: 'gift', roomId: '1', userId: '8', nick: '观众', text: '新奖品', giftId: '90001', giftCatalogType: 'prop', giftCount: 1 }, 1200)
  assert.equal(s.snapshot().length, 2)
  assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardValue, 3)
})

test('其他活动接口全部失败仍可从 V2 自动识别新玩法，并暴露失败来源供重试', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const path = String(url)
    if (path.includes('/preInfo/')) return new Response(JSON.stringify({ error: 0, data: { giftPreInfo: 'v1-1---' } }))
    if (path.includes('/list/details/')) return new Response(JSON.stringify({ error: 0, data: { giftList: [suitcase] } }))
    throw new Error('模拟活动配置暂时不可用')
  }
  try {
    const result = await fetchDouyuGiftCatalog('1', '1')
    assert.equal(result.gifts.get('24959')?.isLottery, true)
    assert.equal(result.gifts.get('24959')?.lotteryPriceYuan, 0.5)
    assert.equal(result.gameplaySources?.find(source => source.name === '官方玩法分类')?.state, 'ready')
    assert.ok(result.gameplaySources?.some(source => source.state === 'error'))
  } finally { globalThis.fetch = originalFetch }
})

test('V2 业务错误或格式变化明确标记失败；下次恢复后自动识别新玩法', async () => {
  const originalFetch = globalThis.fetch
  let preInfo: unknown = { error: 1, data: {} }
  let details: unknown = { error: 0, data: { giftList: [suitcase] } }
  globalThis.fetch = async (url) => {
    const path = String(url)
    if (path.includes('/preInfo/')) return new Response(JSON.stringify(preInfo))
    if (path.includes('/list/details/')) return new Response(JSON.stringify(details))
    throw new Error('无其他活动来源')
  }
  try {
    const state = async () => (await fetchDouyuGiftCatalog('1', '1')).gameplaySources?.find(source => source.name === '官方玩法分类')?.state
    assert.equal(await state(), 'error')
    preInfo = { error: 0, data: {} }
    assert.equal(await state(), 'error')
    preInfo = { error: 0, data: { giftPreInfo: 'v1-1---' } }
    details = { error: 1, data: { giftList: [suitcase] } }
    assert.equal(await state(), 'error')
    details = { error: 0, data: { newGiftList: [suitcase] } }
    assert.equal(await state(), 'error')
    details = { error: 0, data: { giftList: [suitcase] } }
    assert.equal(await state(), 'ready')
  } finally { globalThis.fetch = originalFetch }
})

test('四类官方玩法独立读取投入；更换 ID 仍生效，分与元的单位分别处理', () => {
  for (const [family, data, id, inputPrice] of configs) {
    const parsed = gameplayGiftReferences({ data }, family)
    assert.equal(parsed.input?.id, id)
    assert.equal(parsed.input?.isLottery, true)
    assert.equal(parsed.input?.lotteryPriceYuan, inputPrice)
    assert.equal(parsed.input?.priceYuan, null, '投入价格不能当成收到的奖励价格')
    assert.equal(parsed.input?.isFree, false)
    assert.equal(parsed.input?.lotterySource, family)
    if (family === 'seasonal') assert.deepEqual(parsed.propIds, [], '贡献列表不是已验证的奖池')
  }
  const merchant = gameplayGiftReferences({ data: configs[1][1] }, 'exotic-merchant')
  assert.deepEqual(merchant.propIds, ['902', '903'])
  assert.equal('prop_value' in merchant.input!, false, '宣传贡献值不能写入单价')
})

test('无效玩法结构、非法 ID 和空白价格不会产生伪造的投入或免费价格', () => {
  const base = configs[0][1]
  for (const gift_id of [0, -1, '1/2', true, 'abc', '999999999999999999999']) {
    assert.equal(gameplayGiftReferences({ data: { ...base, gift_id } }, 'three-kingdoms').input, null)
  }
  assert.equal(gameplayGiftReferences({ data: { ...base, towers: [] } }, 'three-kingdoms').input, null)
  assert.equal(gameplayGiftReferences({ data: { ...base, propList: [{ awardId: -1 }] } }, 'three-kingdoms').input, null)
  for (const gift_price of ['', ' ', true, -1, Infinity, undefined]) assert.equal(gameplayGiftReferences({ data: { ...base, gift_price } }, 'three-kingdoms').input?.lotteryPriceYuan, null)
  assert.deepEqual(parseGameplayConfig('DYConfigCallback({"data":{"gift_id":1}});'), { data: { gift_id: 1 } })
  assert.deepEqual(parseGameplayConfig('{"data":{}}'), { data: {} })
  assert.throws(() => parseGameplayConfig('alert(1)'))
})

test('普通类型和类型 23 由官方配置升级为玩法投入，独立道具价格保持不变', () => {
  for (const [family, data, id, price] of configs) {
    const ordinary = giftCatalogFromList([{ id, name: '旧目录名称', basicInfo: { giftType: family === 'seasonal' ? 23 : 0 }, priceInfo: { price: price * 100 } }])
    const references = gameplayGiftReferences({ data }, family)
    const source = new Map([[id, references.input!]])
    const merged = mergeSettledCatalogs([{ status: 'fulfilled', value: ordinary }, { status: 'fulfilled', value: source }])
    assert.equal(merged.get(id)?.isLottery, true)
    assert.equal(merged.get(id)?.priceYuan, null)
    const stats = new SessionStats(); stats.begin('live:1')
    stats.recordGift({ type: 'dgb', giftKind: 'gift', giftId: id, giftName: references.input!.name, giftCount: 20, userId: '8', nick: '测试观众', messageId: 'input' })
    stats.updateCatalog(merged)
    assert.equal(stats.snapshot().giftCount, 0, '玩法投入不重复算作主播收到的礼物')
  }
})

const catalog = new Map<string, GiftMetadata>([
  ['10', { id: '10', name: '玩法礼包', image: '', priceYuan: null, isFree: false, isLottery: true, lotteryPriceYuan: 1, lotteryRewardIds: ['20'], comboWindowMs: 30_000 }],
  ['prop:20', { id: '20', catalogType: 'prop', name: '奖品', image: '', priceYuan: 3, isFree: false }]
])
const input = (roomId = '1'): DanmakuPayload => ({ kind: 'gift', userId: '8', roomId, nick: '观众', text: '玩法礼包', giftId: '10', giftCount: 1, giftKind: 'gift' })
const reward = (roomId = '1'): DanmakuPayload => ({ ...input(roomId), giftId: '20', giftName: '奖品', giftCatalogType: 'prop', sourceGiftId: '10' })
const store = (): GiftPresentationStore => { const store = new GiftPresentationStore(); store.updateCatalog(catalog); return store }

test('超过三分钟的连续投入按最后一次投入等待奖励，不截断同一连击', () => {
  const s = store()
  for (let i = 0; i < 12; i++) s.add({ ...input(), giftHits: i + 1 }, 1000 + i * 29_000)
  s.add(reward(), 1000 + 11 * 29_000 + 10_000)
  const rows = s.snapshot()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].payload.lotterySummary?.inputValue, 12)
  assert.equal(rows[0].payload.lotterySummary?.rewardValue, 3)
})

test('奖励先到四十秒后补齐投入，保留原卡片且清除缺少投入状态', () => {
  const s = store(); s.add(reward(), 1000)
  const first = s.snapshot()[0]
  assert.equal(interactionStatus(first.payload).label, '未收到投入')
  s.add(input(), 41_000)
  const rows = s.snapshot()
  assert.equal(rows.length, 1); assert.equal(rows[0].key, first.key)
  assert.equal(rows[0].payload.lotterySummary?.inputCount, 1)
  assert.equal(rows[0].payload.lotteryMatchReason, undefined)
  assert.equal(interactionStatus(rows[0].payload).label, '已关联')
})

test('相同用户跨房间不关联；已知来源超过等待时间时明确标记间隔较长', () => {
  const s = store(); s.add(input('1'), 1000); s.add(reward('2'), 1100)
  const rows = s.snapshot()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].payload.lotterySummary?.rewardCount, 0)
  assert.equal(rows[1].payload.lotteryMatchReason, 'missing-input')
  const expired = store(); expired.add(input(), 1000); expired.add(reward(), LOTTERY_REWARD_WAIT_MS + 1001)
  assert.equal(expired.snapshot()[1].payload.lotteryMatchReason, 'outside-window')
})

test('来源未识别时不借用另一奖池，相同奖品的不同来源独立保留', () => {
  const s = store(); s.add(input(), 1000)
  s.add({ ...reward(), sourceGiftId: '99' }, 1100)
  s.add({ ...reward(), sourceGiftId: '98' }, 1200)
  const rows = s.snapshot()
  assert.equal(rows.length, 3)
  assert.equal(rows[0].payload.lotterySummary?.rewardCount, 0)
  assert.deepEqual(rows.slice(1).map(row => row.payload.lotteryMatchReason), ['unknown-source', 'unknown-source'])
  assert.equal(rows.slice(1).reduce((sum, row) => sum + row.payload.giftCount!, 0), 2)
})

test('背包免费道具的 gfid 与 pid 不同不代表开奖，目录晚到也不会误报玩法', () => {
  const s = new GiftPresentationStore()
  s.add({ ...reward(), giftId: '268', giftName: '荧光棒', sourceGiftId: '824', giftIsFree: true, giftPrice: 0 }, 1000)
  const pending = s.snapshot()[0].payload
  assert.equal(pending.lotteryUnmatched, undefined)
  assert.equal(pending.lotteryMatchReason, undefined)
  assert.equal(interactionStatus(pending).needsReview, false)
  s.updateCatalog(new Map([
    ['824', { id: '824', name: '荧光棒', priceYuan: 0, isFree: true, image: '' }],
    ['prop:268', { id: '268', catalogType: 'prop', name: '荧光棒', priceYuan: 0, isFree: true, image: '' }]
  ]))
  assert.equal(s.snapshot()[0].payload.lotteryMatchReason, undefined)
  assert.equal(s.snapshot()[0].payload.giftCount, 1)
})

test('免费的真实奖品仍按官方来源与奖池关联，缺少投入和未知来源保持可见', () => {
  const free = new Map(catalog)
  free.set('prop:20', { ...catalog.get('prop:20')!, name: '免费奖励', priceYuan: 0, isFree: true })
  const s = new GiftPresentationStore(); s.updateCatalog(free)
  s.add({ ...reward(), sourceGiftId: undefined }, 1000)
  assert.equal(s.snapshot()[0].payload.lotteryMatchReason, 'missing-input')
  s.add(input(), 2000)
  assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardCount, 1)
  assert.equal(s.snapshot()[0].payload.lotterySummary?.rewardValue, 0)
  s.add({ ...reward(), sourceGiftId: '99' }, 2100)
  assert.equal(s.snapshot()[1].payload.lotteryMatchReason, 'unknown-source')
})

test('奖池同名道具若带已确认的普通来源，不借用近期玩法投入', () => {
  const direct = new Map(catalog)
  direct.set('30', { id: '30', name: '普通礼物', image: '', priceYuan: 3, isFree: false, isLottery: false })
  const s = new GiftPresentationStore(); s.updateCatalog(direct); s.add(input(), 1000)
  s.add({ ...reward(), sourceGiftId: '30' }, 1100)
  const rows = s.snapshot()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].payload.lotterySummary?.rewardCount, 0)
  assert.equal(rows[1].payload.lotteryMatchReason, undefined)
})

test('拾月笺不靠猜奖池：明确来源可以关联；缺少来源的普通道具不强行归入', () => {
  const seasonal = gameplayGiftReferences({ data: configs[3][1] }, 'seasonal').input!
  const s = new GiftPresentationStore(); s.updateCatalog(new Map([...catalog, [seasonal.id, seasonal]]))
  s.add({ ...input(), giftId: seasonal.id, giftCount: 2 }, 1000)
  s.add({ ...reward(), sourceGiftId: seasonal.id }, 2000)
  s.add({ ...reward(), giftId: '991', sourceGiftId: undefined }, 2100)
  const rows = s.snapshot()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].payload.lotterySummary?.inputValue, 1)
  assert.equal(rows[0].payload.lotterySummary?.rewardValue, 3)
  assert.equal(rows[1].payload.lotterySummary, undefined)
})

test('归属原因和缺价分开表达，缺少 UID 与多轮消息不会虚报关联成功', () => {
  const s = store(); s.add(input(), 1000); s.add(input(), 32_000); s.add(reward(), 32_100)
  assert.equal(s.snapshot()[2].payload.lotteryMatchReason, 'multiple-rounds')
  s.add({ ...reward(), userId: undefined }, 32_200)
  assert.equal(s.snapshot().at(-1)?.payload.lotteryMatchReason, 'missing-user')
  const p = { ...reward(), lotteryUnmatched: true, lotteryMatchReason: 'multiple-rounds' as const, giftPrice: undefined }
  assert.equal(interactionStatus(p).label, '价格未确认')
  assert.equal(interactionStatus(p).needsReview, true)
  assert.equal(interactionStatus({ ...input(), lotterySummary: { inputCount: 2, inputValue: 2, rewardCount: 1, rewardValue: 0, unpricedRewardCount: 1, rewards: [] } }).label, '价格未确认')
})

const emptyStats: OverlayStatsPayload = { noble: null, danmakuUsers: 0, danmakuCount: 0, giftCount: 0, giftValue: 0 }

test('参与不保证返奖；无结果不进入等待或待核对，晚到奖励照常关联', () => {
  const s = store()
  s.updateCatalog(new Map([...catalog].map(([id, value]) => [id, value.isLottery ? { ...value, lotteryRewardMode: 'conditional' as const } : value])))
  s.add(input(), 1000)
  const pending = s.snapshot()[0]!.payload
  assert.equal(interactionStatus(pending).label, '投入已记录')
  assert.equal(interactionStatus(pending).needsReview, false)
  assert.match(interactionStatus(pending).description, /不保证获得奖励/)
  s.add(reward(), 65_000)
  assert.equal(s.snapshot()[0]!.payload.lotterySummary?.rewardCount, 1)
  assert.equal(interactionStatus(s.snapshot()[0]!.payload).label, '已关联')
})

test('奖励批次不明显示实际候选投入，昵称仍随奖励保留', () => {
  const s = store(); s.add(input(), 1000); s.add({ ...input(), giftCount: 3 }, 32_000); s.add(reward(), 32_100)
  const p = s.snapshot()[2]!.payload
  assert.equal(p.nick, reward().nick)
  assert.deepEqual(p.lotteryCandidates?.map(x => [x.receivedAt, x.inputCount]), [[1000, 1], [32_000, 3]])
  assert.equal(interactionStatus(p).label, '奖励已记录')
  assert.equal(interactionStatus(p).needsReview, false)
  assert.match(interactionStatus(p).description, /玩法礼包/)
})

test('同一奖池多轮投入后的星光贝全部留存，补齐单价后自动退出需核对', () => {
  const interactions = new InteractionStore()
  interactions.begin('1')
  interactions.configure(false, { mode: 'platform', fallbackMs: 6000 })
  const box: GiftMetadata = { id: '25015', name: '星湾秘匣', image: '', priceYuan: null, isFree: false,
    isLottery: true, lotteryPriceYuan: 0.5, lotteryRewardIds: ['4159'], comboWindowMs: 6000 }
  const shell: GiftMetadata = { id: '4159', name: '星光贝', catalogType: 'prop', image: '', priceYuan: null, isFree: false }
  const prices = new Map<string, GiftMetadata>([[box.id, box], ['prop:4159', shell]])
  interactions.updateCatalog(prices)
  for (const at of [0, 15_000]) interactions.receive({ ...input(), giftId: box.id }, at)
  const quantities = [1, 1, 1, 2, 1]
  quantities.forEach((giftCount, index) => interactions.receive({
    ...input(), giftId: shell.id, giftCatalogType: 'prop', giftCount
  }, 16_000 + 1000 * index))
  const initial = interactions.snapshot(emptyStats).records
  assert.equal(initial.filter(row => interactionStatus(row.payload).needsReview).length, 5)

  prices.set('prop:4159', { ...shell, priceYuan: 0.1, priceSource: 'platform' })
  interactions.updateCatalog(prices)
  const records = interactions.snapshot(emptyStats).records
  assert.deepEqual(records.map(row => row.key), initial.map(row => row.key))
  assert.equal(records.filter(row => interactionStatus(row.payload).needsReview).length, 0)
  const rewards = records.filter(row => row.payload.giftId === shell.id)
  assert.deepEqual(rewards.map(row => row.payload.giftCount), [...quantities].reverse())
  for (const { payload } of rewards) {
    assert.equal(payload.giftPrice, 0.1)
    assert.equal(payload.lotteryMatchReason, 'multiple-rounds')
    assert.equal(payload.lotteryCandidates?.length, 2)
    assert.equal(interactionStatus(payload).label, '奖励已记录')
  }
})

test('工作台缓存仅随礼物或资料更新重算；聊天不缓存正文，同房间重连保留', () => {
  const s = new InteractionStore(); s.begin('1'); s.updateCatalog(catalog); s.receive(input(), 1000)
  const initial = s.snapshot(emptyStats)
  s.receive({ kind: 'danmaku', nick: '观众', text: '不应缓存的聊天正文', roomId: '1' }, 2000)
  const after = s.snapshot({ ...emptyStats, danmakuCount: 1 })
  assert.equal(initial.records, after.records)
  assert.equal(after.lastMessageAt, 2000)
  assert.equal(after.records.length, 1)
  assert.equal(s.begin('1'), false)
  assert.equal(s.snapshot(emptyStats).records.length, 1)
  s.receive(reward(), 2500)
  assert.notEqual(s.snapshot(emptyStats).records, initial.records)
  s.begin('2'); assert.equal(s.snapshot(emptyStats).records.length, 0)
  s.begin(''); assert.equal(s.snapshot(emptyStats).roomId, '')
  assert.equal(s.snapshot(emptyStats).lastMessageAt, null)
})

test('房间别名解析为数字 ID 后，同一输入房间重连保留记录', () => {
  const s = new InteractionStore()
  assert.equal(s.begin('room-alias'), true)
  s.receive({ ...input(), roomId: '24422' }, 1000)
  const snapshot = s.snapshot(emptyStats)
  assert.equal(snapshot.roomId, '24422')
  assert.equal(s.begin('room-alias'), false)
  assert.equal(s.snapshot(emptyStats).records, snapshot.records)
  assert.equal(s.snapshot(emptyStats).roomId, '24422')
})

test('工作台最多保留 160 整组，单组持续追加也有容量边界', () => {
  const s = new InteractionStore(); s.begin('1')
  for (let i = 0; i < 200; i++) s.receive({ ...input(), userId: String(i + 1), giftIsLottery: false }, i)
  assert.equal(s.snapshot(emptyStats).records.length, 160)
  const long = new InteractionStore(); long.begin('1'); long.updateCatalog(catalog)
  for (let i = 0; i <= 5000; i++) long.receive(input(), i)
  const remaining = long.snapshot(emptyStats).records
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].payload.lotterySummary?.inputCount, 1, '达到原始事件容量后整组移出，不声称截断片段为完整总额')
})
