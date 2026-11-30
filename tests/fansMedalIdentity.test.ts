import test from 'node:test'
import assert from 'node:assert/strict'
import { tryParseChat, tryParseChatChunk, tryParseGift } from '../src/douyu/client'

test('聊天按佩戴牌的房间筛选专属属性，保留钻粉保护期和累计月数', () => {
  const chat = tryParseChatChunk('type@=chatmsg/rid@=22/brid@=11/nn@=观众/txt@=你好/bnn@=粉丝团/bl@=25/' +
    'nail@=700_22@S600_11@S/ail@=600@S800@S/diaf@=0/ipf@=1/dfgm@=6/diafid@=9/')!
  assert.equal(chat.roomId, '22')
  assert.equal(chat.isDiamond, false)
  assert.deepEqual(chat.fansMedal, {
    roomId: '11', attributeIds: ['600', '800'], diamondProtected: true, diamondMonths: 6, diamondIconId: '9'
  })
})

test('俱乐部尾饰取自聊天 fid，普通礼物单独保留佩戴房间和钻粉尾饰', () => {
  const fields = { rid: '22', brid: '11', nn: '观众', bnn: '粉丝团', bl: '16', fid: '8' }
  assert.deepEqual(tryParseChat({ ...fields, type: 'chatmsg' })?.fansMedal, { roomId: '11', clubId: '8' })
  const gift = tryParseGift({ ...fields, type: 'dgb', gfid: '1', diaf: '1', ipf: '1', dfgm: '12', diafid: '7' })!
  assert.equal(gift.isDiamond, true)
  assert.deepEqual(gift.fansMedal, { roomId: '11', diamondMonths: 12, diamondIconId: '7' })
  assert.equal(tryParseChat({ type: 'chatmsg', nn: '观众', bnn: '旧牌', bl: '15' })?.fansMedal, undefined)
})

test('开通与续费广播的牌房间取 rid，mn 仅表示本次购买月数', () => {
  for (const type of ['dfobc', 'dfrbc']) {
    const gift = tryParseGift({ type, rid: '11', rrid: '22', nn: '观众', bn: '粉丝团', fl: '25', mn: '3' })!
    assert.deepEqual(gift.fansMedal, { roomId: '11' })
    assert.equal(gift.roomId, '22')
    assert.equal(gift.giftSubscriptionMonths, 3)
  }
})
