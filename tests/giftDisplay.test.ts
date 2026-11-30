import test from 'node:test'
import assert from 'node:assert/strict'
import { giftDisplayProtected, groupGiftDisplay } from '../src/shared/giftDisplay'
import { giftValueTier } from '../src/shared/giftAppearance'
import { GiftPresentationStore, type PresentedGift } from '../src/shared/giftPresentation'
import type { DanmakuPayload } from '../src/shared/types'
import { alphaContentBounds, unionAnimationBounds } from '../src/shared/animationBounds'
import { mergeConfig } from '../src/shared/config'

test('礼物最短展示默认六秒，从进场完成开始；缓慢进场不会永远阻塞队列', () => {
  assert.equal(mergeConfig({}).giftMinVisibleSec, 6)
  assert.equal(mergeConfig({ giftMinVisibleSec: 0 }).giftMinVisibleSec, 2)
  assert.equal(mergeConfig({ giftMinVisibleSec: Infinity }).giftMinVisibleSec, 6)
  assert.equal(giftDisplayProtected(1000, 1500, 7499, 6), true)
  assert.equal(giftDisplayProtected(1000, 1500, 7500, 6), false)
  assert.equal(giftDisplayProtected(1000, Infinity, 8000, 6), false)
})

test('动画播放中保护卡片，失效动画到上限后释放，不因聊天刷新期限', () => {
  assert.equal(giftDisplayProtected(1000, 1500, 10000, 6, true), true)
  assert.equal(giftDisplayProtected(1000, 1500, 10000, 6, false), false)
  assert.equal(giftDisplayProtected(1000, 1500, 36000, 6, true), false)
})

test('短时同用户多种礼物共用展示卡片，数量、单价和原始分组分别保留', () => {
  const store = new GiftPresentationStore()
  const gift: DanmakuPayload = { kind: 'gift', nick: '观众', userId: '7', roomId: '1', text: '礼物', giftId: 'a', giftName: '荧光棒', giftPrice: 2, giftCount: 3 }
  store.add(gift, 1000)
  store.add({ ...gift, giftId: 'b', giftName: '飞机', giftPrice: 10, giftCount: 2 }, 1200)
  store.add({ ...gift, giftCount: 4 }, 1400)
  const original = store.snapshot()
  const before = structuredClone(original)
  const groups = groupGiftDisplay(original, 5000)
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0]!.gifts.map(item => [item.payload.giftName, item.payload.giftCount, item.payload.giftPrice]), [
    ['荧光棒', 7, 2], ['飞机', 2, 10]
  ])
  assert.deepEqual([...groups[0]!.sourceIds].sort(), [1, 2, 3])
  assert.equal(groups[0]!.updatedAt, 1400)
  assert.equal(groups[0]!.payload.giftId, 'a', '效果与最新收到的礼物保持对应')
  assert.deepEqual(original, before, '展示合并不能修改用于明细核对的分组')
  assert.equal(store.snapshot().length, 2)
  store.retire(groups[0]!.sourceIds)
  assert.equal(store.snapshot().length, 0, '被替换的卡片不能重新排队出现')
})

function displayGift(id: number, at: number, payload: Partial<DanmakuPayload> = {}): PresentedGift {
  return { key: `gift:${id}`, createdAt: at, updatedAt: at, sourceIds: [id],
    payload: { kind: 'gift', nick: '相同昵称', userId: '7', roomId: '1', text: '礼物', giftId: String(id), giftCount: 1, ...payload } }
}

test('用户合并窗口随送礼续期，到期或关闭合并后另建卡片', () => {
  const items = [displayGift(1, 1000), displayGift(2, 5999), displayGift(3, 10_998), displayGift(4, 15_998)]
  const groups = groupGiftDisplay(items, 5000)
  assert.deepEqual(groups.map(group => group.sourceIds), [[1, 2, 3], [4]])
  assert.equal(groupGiftDisplay(items, 0).length, 4)
})

test('同款礼物的长连击不能把间隔超时的其他礼物并回同栏', () => {
  const store = new GiftPresentationStore()
  const gift: DanmakuPayload = { kind: 'gift', userId: '7', roomId: '1', nick: '观众', text: '', giftId: 'a', giftComboWindowMs: 30_000 }
  store.add(gift, 0)
  store.add({ ...gift, giftId: 'b' }, 6000)
  store.add(gift, 12_000)
  const groups = groupGiftDisplay(store.snapshot(), 5000)
  assert.equal(groups.length, 2)
})

test('不同礼物轮流追加时使用最近送礼时间，卡片标识和分项次序稳定', () => {
  const first = displayGift(1, 1000)
  const second = displayGift(2, 2000)
  const before = groupGiftDisplay([first, second], 5000)[0]!
  const after = groupGiftDisplay([{ ...first, updatedAt: 3000 }, second], 5000)[0]!
  assert.equal(after.key, before.key)
  assert.deepEqual(after.gifts.map(gift => gift.key), ['gift:1', 'gift:2'])
  assert.equal(after.payload.giftId, '1')
  const simultaneous = { ...second, createdAt: 1000, updatedAt: 1000 }
  assert.equal(groupGiftDisplay([{ ...first, updatedAt: 3000 }, simultaneous], 5000)[0]!.key, first.key)
})

test('同名不同用户、不同房间、缺失 UID 的礼物不能误合并', () => {
  const items = [displayGift(1, 1000), displayGift(2, 1100, { userId: '8' }),
    displayGift(3, 1200, { roomId: '2' }), displayGift(4, 1300, { userId: undefined }),
    displayGift(5, 1400, { userId: undefined }), displayGift(6, 1500, { userId: '0' }),
    displayGift(7, 1600, { userId: '0' })]
  assert.equal(groupGiftDisplay(items, 5000).length, 7)
})

test('玩法与普通礼物只合并外层展示，保留独立的投入与奖励金额', () => {
  const lottery = displayGift(1, 1000, { giftIsLottery: true, lotterySummary: {
    inputCount: 10, inputValue: 100, rewardCount: 2, rewardValue: 5, unpricedRewardCount: 0,
    rewards: [{ name: '幸运星', count: 2, value: 5 }]
  } })
  const ordinary = displayGift(2, 1200, { giftPrice: 3, giftCount: 2 })
  const group = groupGiftDisplay([lottery, ordinary], 5000)[0]!
  assert.equal(group.gifts.length, 2)
  assert.equal(group.gifts[0]!.payload.lotterySummary?.inputValue, 100)
  assert.equal(group.gifts[0]!.payload.lotterySummary?.rewardValue, 5)
  assert.equal(giftValueTier(group.gifts.map(item => item.payload)), 'medium', '分级按 5 + 3 × 2，不按投入 100 元')
})

test('合并卡按所有礼物的已知总价值分级，未定价不能当免费', () => {
  const gift: DanmakuPayload = { nick: '观众', text: '', giftCount: 1 }
  assert.equal(giftValueTier([{ ...gift, giftPrice: 6 }, { ...gift, giftPrice: 5 }]), 'medium')
  assert.equal(giftValueTier([{ ...gift, giftPrice: 60 }, { ...gift, giftPrice: 50 }]), 'large')
  assert.equal(giftValueTier([{ ...gift, giftPrice: 600 }, { ...gift, giftPrice: 500 }]), 'premium')
  assert.equal(giftValueTier([gift, { ...gift, giftIsFree: true }]), 'pending')
  assert.equal(giftValueTier([{ ...gift, giftPrice: 0 }, { ...gift, giftIsFree: true }]), 'free')
  assert.equal(giftValueTier([gift, { ...gift, giftPrice: 10 }]), 'medium')
})

test('动画按 alpha 内容范围居中，保留边缘安全区与透明帧，不以 RGB 黑色判断透明', () => {
  const pixels = new Uint8ClampedArray(20 * 40 * 4)
  assert.equal(alphaContentBounds(pixels, 20, 40, 200, 400), null)
  pixels[(25 * 20 + 8) * 4] = 255
  pixels[(32 * 20 + 12) * 4] = 255
  assert.deepEqual(alphaContentBounds(pixels, 20, 40, 200, 400)?.map(Math.round), [50, 220, 110, 140])
  pixels[0] = 255
  assert.deepEqual(alphaContentBounds(pixels, 20, 40, 200, 400)?.map(Math.round), [0, 0, 160, 360])
  assert.deepEqual(unionAnimationBounds([50, 200, 100, 150], [0, 100, 200, 80]), [0, 100, 200, 250])
})
