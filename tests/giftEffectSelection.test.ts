import test from 'node:test'
import assert from 'node:assert/strict'
import { giftCatalogFromList } from '../src/douyu/roomInfo'
import { DEFAULT_CONFIG } from '../src/shared/config'
import { giftBatchTier, giftEffectSources, giftEffectIdentity } from '../src/shared/giftEffectSelection'
import type { DanmakuPayload } from '../src/shared/types'
import { resolveOfficialGiftMedia } from '../src/shared/giftMedia'

const prefix = 'https://gfs-op.douyucdn.cn/dygift'

test('皮肤只关联礼物自身的声明，未知明确皮肤不借用基础款或其他礼物效果', () => {
  const skin = { skinId: 12, skinName: '星光皮肤', focusPic: '/skin.gif', giftPic: '/skin.png', borderColor: '#A1B2C3',
    effectInfo: { '100': { animation: { svga: '/skin.svga' }, mp4: { mp4Src: '/skin.mp4', low: { mp4Src: '/skin-low.mp4' }, mid: { mp4Src: '/skin-mid.mp4' } } } },
    batchInfo: { '66': { batchNum: 66, name: '六六大顺' }, '99': { batchNum: 88, name: '错误档位' } } }
  const catalog = giftCatalogFromList([{ id: 1, name: '礼物', effectStatus: 1, picUrlPrefix: prefix,
    skinIds: [12], defaultSkinId: 12, basicInfo: { giftPic: '/base.png' }, priceInfo: { price: 100 },
    effectInfo: { '100': { mp4: { mp4Src: '/base.mp4' } } } }], { '12': skin, '13': { ...skin, skinId: 13 } })
  const meta = catalog.get('1')!
  assert.deepEqual(Object.keys(meta.skins!), ['12'])
  const payload = { nick: '观众', text: '', giftSkinId: '12', giftEffectId: '100' }
  const media = resolveOfficialGiftMedia(payload, meta, {})
  assert.equal(media.giftSkinImage, prefix + '/skin.gif')
  assert.equal(media.giftSkinColor, '#a1b2c3')
  assert.equal(media.giftVideoLow, prefix + '/skin-low.mp4')
  assert.equal(media.giftSvga, prefix + '/skin.svga')
  assert.deepEqual(media.giftBatchTiers, { '66': '六六大顺' })
  assert.equal(resolveOfficialGiftMedia({ ...payload, giftSkinId: '0' }, meta, {}).giftVideo, prefix + '/skin.mp4')
  assert.equal(resolveOfficialGiftMedia({ ...payload, giftSkinId: '13' }, meta, {}).giftVideo, undefined)
  assert.equal(resolveOfficialGiftMedia({ ...payload, giftEffectId: undefined }, meta, {}).giftSvga, undefined)
})

test('画质只选择同一效果，关闭 SVGA 保留视频，关闭官方动画不返回素材', () => {
  const payload = { nick: '观众', text: '', giftVideo: prefix + '/high.mp4', giftVideoLow: prefix + '/low.mp4',
    giftVideoMid: prefix + '/mid.mp4', giftSvga: prefix + '/effect.svga' }
  assert.deepEqual(giftEffectSources(payload, { ...DEFAULT_CONFIG, giftAnimationQuality: 'low' }).map(item => item.url),
    [payload.giftVideoLow, payload.giftVideoMid, payload.giftVideo, payload.giftSvga])
  assert.equal(giftEffectSources(payload, { ...DEFAULT_CONFIG, giftAnimationQuality: 'balanced' })[0]!.url, payload.giftVideoMid)
  assert.equal(giftEffectSources(payload, { ...DEFAULT_CONFIG, giftAnimationQuality: 'high' })[0]!.url, payload.giftVideo)
  assert.equal(giftEffectSources(payload, { ...DEFAULT_CONFIG, giftSvgaEnabled: false }).every(item => item.format === 'vap'), true)
  assert.deepEqual(giftEffectSources(payload, { ...DEFAULT_CONFIG, giftOfficialAnimation: false }), [])
  assert.equal(giftEffectSources({ ...payload, giftVideoLow: payload.giftVideo, giftVideoMid: undefined }, DEFAULT_CONFIG).length, 2)
})

test('数量档位匹配实际单次批量，累计连击与抽奖不冒充另一档位', () => {
  const payload = { nick: '观众', text: '', giftCount: 132, giftBatchCount: 66, giftBatchTiers: { '66': '六六大顺', '132': '累计档位' } }
  assert.deepEqual(giftBatchTier(payload), { count: 66, label: '六六大顺' })
  assert.equal(giftBatchTier({ ...payload, giftBatchCount: 65 }), undefined)
  assert.equal(giftBatchTier({ ...payload, giftIsLottery: true }), undefined)
})

test('不同礼物及钻粉开通续费分别播放，同礼物追加补价不重播', () => {
  const gift: DanmakuPayload = { nick: '观众', text: '', giftId: '1', giftKind: 'unknown', giftEffectId: '100' }
  const identity = giftEffectIdentity(gift, prefix + '/effect.mp4')
  assert.notEqual(giftEffectIdentity({ ...gift, giftId: '2' }, prefix + '/effect.mp4'), identity)
  assert.equal(giftEffectIdentity({ ...gift, giftKind: 'gift', giftPrice: 10, giftCount: 3 }, prefix + '/effect.mp4'), identity)
  const diamond: DanmakuPayload = { ...gift, giftId: 'diamond:3', giftKind: 'diamond', giftSubscriptionMonths: 3, giftSubscriptionAction: 'open', giftRecipientRoomId: '10' }
  const opened = giftEffectIdentity(diamond, prefix + '/diamond.mp4')
  assert.notEqual(giftEffectIdentity({ ...diamond, giftSubscriptionAction: 'renew' }, prefix + '/diamond.mp4'), opened)
  assert.notEqual(giftEffectIdentity({ ...diamond, giftRecipientRoomId: '11', giftForOtherRoom: true }, prefix + '/diamond.mp4'), opened)
  assert.equal(giftEffectIdentity({ ...diamond, giftReferencePrice: 30 }, prefix + '/diamond.mp4'), opened)
})
