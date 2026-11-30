import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchFansMedalCatalog } from '../src/douyu/roomInfo'
import { resolveFansMedalArt } from '../src/shared/fansMedal'
import type { DanmakuPayload } from '../src/shared/types'

const cdn = 'https://sta-op.douyucdn.cn/'
const message: DanmakuPayload = { nick: '观众', text: '', fansMedal: { roomId: '85' } }

test('官网目录按徽章所属房间、等级和佩戴的权益组合素材', async t => {
  const sources: Record<string, unknown> = {
    'fans_medal_web_v5.json': {
      commBg: { bg_15: 'normal', lbg_15: 'long', bg_61: 'super' },
      bgPics: { normal: cdn + 'normal.png', long: cdn + 'long.png', super: cdn + 'super.png' },
      commHp: { 61: 's1' }, hPics: { s1: cdn + 's1.webp' },
      fansMedals: [
        { c_id: 'room', room_ids_v2: { 85: 1, 93: 0 }, resource: { webHdPic: cdn + 'room.webp' } },
        { c_id: 'special_9', room_ids_v2: { 85: 1 }, resource: { webHdPic: cdn + 'special.webp' } }
      ]
    },
    'property_info_22.json': { property_info: { 501: { property_type: '22', other_ext1: 9 } } },
    'property_info_44.json': { property_info: { 503: { property_type: 44, property_switch: 0 } } },
    'property_info_33.json': { property_info: { 502: {
      property_type: 33, fansCutomBg: cdn + 'custom.webp', fansCutomBgLong: cdn + 'custom-long.webp'
    } } },
    'inter_com_w_anchor_rights.json': { list: {
      100: { vswitch: { web: 1 }, webPic: cdn + 'rights.webp' },
      101: { vswitch: { web: 0 }, webPic: cdn + 'club.webp' }
    } },
    'inter_com_w_diamond_fans.json': {
      dfansCustomization: { 85: { webPicWebp: cdn + 'diamond-room.webp' } },
      diamond_list: { 1: { web_medal_pic: cdn + 'diamond.png' } }
    }
  }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const name = new URL(url).pathname.split('/').pop()!
    return new Response(JSON.stringify({ data: sources[name] }))
  })
  const catalog = await fetchFansMedalCatalog()
  assert.deepEqual(resolveFansMedalArt(catalog, message, 15), {
    background: cdn + 'normal.png', prefix: cdn + 'room.webp', suffix: undefined
  })
  const scoped = { ...message, fansMedal: { ...message.fansMedal, attributeIds: ['501', '502'], clubId: '101' } }
  assert.deepEqual(resolveFansMedalArt(catalog, scoped, 15), {
    background: cdn + 'custom-long.webp', prefix: cdn + 'special.webp', suffix: cdn + 'club.webp'
  })
  const diamond = { ...scoped, isDiamond: true }
  assert.equal(resolveFansMedalArt(catalog, diamond, 15).suffix, cdn + 'diamond-room.webp')
  assert.deepEqual(resolveFansMedalArt(catalog, { ...message, fansMedal: {
    roomId: '85', diamondProtected: true, clubId: '101', diamondIconId: '100'
  } }, 15), { background: cdn + 'long.png', prefix: cdn + 'room.webp', suffix: cdn + 'rights.webp' })
  assert.equal(resolveFansMedalArt(catalog, { ...diamond, fansMedal: {
    roomId: '93', diamondIconId: '101'
  } }, 15).suffix, cdn + 'diamond.png')
  assert.deepEqual(resolveFansMedalArt(catalog, { ...message, fansMedal: {
    roomId: '85', attributeIds: ['502', '503']
  } }, 61), { background: cdn + 'super.png', prefix: cdn + 's1.webp', suffix: undefined })
  assert.equal(resolveFansMedalArt(catalog, { ...message, fansMedal: {
    roomId: '85', attributeIds: ['503', '501']
  } }, 61).prefix, cdn + 'special.webp')
  assert.equal(resolveFansMedalArt(catalog, { ...message, roomId: '85', fansMedal: { roomId: '93' } }, 15).prefix, undefined)
})

test('单个配置仍可生效，拒绝第三方图片并记录其余配置的实际请求错误', async t => {
  const warnings = t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/fans_medal_web_v5.json')) return new Response(JSON.stringify({ data: {
      commBg: { bg_15: 'normal' }, bgPics: { normal: cdn + 'normal.png' },
      fansMedals: [{ room_ids_v2: { 85: 1 }, resource: { webHdPic: 'https://example.org/foreign.png' } }]
    } }))
    return new Response('', { status: 503 })
  })
  assert.deepEqual(resolveFansMedalArt(await fetchFansMedalCatalog(), message, 15), {
    background: cdn + 'normal.png', prefix: undefined, suffix: undefined
  })
  assert.equal(warnings.mock.callCount(), 5)
  assert.match(String(warnings.mock.calls[0]!.arguments[2]), /HTTP 503/)
})
