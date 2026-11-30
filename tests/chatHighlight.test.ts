import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { resolveChatHighlight, normalizeChatHighlightRules, CHAT_HIGHLIGHT_TEXT_LIMIT } from '../src/shared/chatHighlight'
import { DEFAULT_CONFIG, mergeConfig } from '../src/shared/config'
import { AppearancePreview } from '../src/shared/appearancePreview'
import { ConfigStore } from '../src/main/configStore'

const message = { nick: '观众', text: 'Hello 生日快乐', userId: '123' }

test('重点弹幕优先级稳定，同一消息只使用一个分类', () => {
  const config = mergeConfig({ chatHighlightUsers: '123', chatHighlightKeywords: 'hello' })
  const input = { ...message, isRoomAdmin: true, isHighEnergy: true }
  assert.deepEqual(resolveChatHighlight(input, config), { kind: 'user', label: '关注用户' })
  assert.deepEqual(resolveChatHighlight(input, { ...config, chatHighlightUsers: '' }), { kind: 'moderator', label: '房管' })
  assert.deepEqual(resolveChatHighlight({ ...input, isSuper: true }, { ...config, chatHighlightUsers: '' }), { kind: 'moderator', label: '超管' })
  assert.deepEqual(resolveChatHighlight(input, { ...config, chatHighlightUsers: '', chatHighlightModerators: false }), { kind: 'energy', label: '高能' })
  assert.deepEqual(resolveChatHighlight(input, { ...config, chatHighlightUsers: '', chatHighlightModerators: false, chatHighlightHighEnergy: false }), { kind: 'keyword', label: '关键词' })
})

test('UID 完整匹配，关键词按正文中的字面文本匹配且忽略大小写', () => {
  const config = mergeConfig({ chatHighlightUsers: '12,1234', chatHighlightKeywords: 'HELLO' })
  assert.equal(resolveChatHighlight(message, config)?.kind, 'keyword')
  assert.equal(resolveChatHighlight({ ...message, text: 'world' }, config), undefined)
  assert.equal(resolveChatHighlight({ ...message, userId: '12', text: 'world' }, config)?.kind, 'user')
  assert.equal(resolveChatHighlight(message, { ...config, chatHighlightKeywords: '.*' }), undefined)
  assert.equal(resolveChatHighlight({ ...message, text: '特殊符号 .* 也按原文' }, { ...config, chatHighlightKeywords: '.*' })?.kind, 'keyword')
  assert.equal(resolveChatHighlight({ ...message, nick: 'HELLO', text: 'world' }, config), undefined)
})

test('关闭总开关后全部回退普通展示，礼物与欢迎消息不参与重点弹幕', () => {
  const config = mergeConfig({ chatHighlightUsers: '123', chatHighlightKeywords: 'hello' })
  assert.equal(resolveChatHighlight(message, { ...config, chatHighlightEnabled: false }), undefined)
  for (const kind of ['gift', 'welcome', 'fans'] as const) {
    assert.equal(resolveChatHighlight({ ...message, kind, isHighEnergy: true, isSuper: true }, config), undefined)
  }
  assert.equal(resolveChatHighlight({ ...message, kind: 'danmaku' }, config)?.kind, 'user')
})

test('规则去重并限制大小，非法 UID 与过长关键词不会变成更宽泛的匹配', () => {
  assert.equal(normalizeChatHighlightRules('123， 456\r\n123\n12x\n', 'users'), '123\n456')
  assert.equal(normalizeChatHighlightRules('Hello，hello\n生日快乐', 'keywords'), 'Hello\n生日快乐')
  assert.equal(normalizeChatHighlightRules(['hello'], 'keywords'), '')
  assert.equal(normalizeChatHighlightRules('a'.repeat(81), 'keywords'), '')
  assert.equal(normalizeChatHighlightRules('1'.repeat(33), 'users'), '')
  const tooMany = Array.from({ length: 100 }, (_, i) => `key${i}`).join('\n')
  assert.equal(normalizeChatHighlightRules(tooMany, 'keywords').split('\n').length, 64)
  const boundary = ' '.repeat(CHAT_HIGHLIGHT_TEXT_LIMIT - 1) + 'XY'
  assert.equal(normalizeChatHighlightRules(boundary, 'keywords'), '')
})

test('旧配置获得默认开关，新设置保存后重新加载保持归一化结果', t => {
  const directory = mkdtempSync(join(tmpdir(), 'starveil-chat-rules-'))
  t.after(() => {
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep))
    rmSync(directory, { recursive: true, force: true })
  })
  const config = mergeConfig({ giftSkinEnabled: false, giftSvgaEnabled: false, giftAnimationQuality: 'low',
    giftTierEnabled: false, giftTierAnimation: false, chatHighlightEnabled: false,
    chatHighlightHighEnergy: false, chatHighlightModerators: false, chatHighlightAnimation: false,
    chatHighlightUsers: ' 123,456,123 ', chatHighlightKeywords: 'Hello，hello\n生日快乐' })
  new ConfigStore(directory).save(config)
  const loaded = new ConfigStore(directory).load()
  assert.deepEqual(loaded, config)
  assert.equal(loaded.chatHighlightUsers, '123\n456')
  assert.equal(loaded.chatHighlightKeywords, 'Hello\n生日快乐')
  const previous = mergeConfig({ fontSize: 20 })
  assert.equal(previous.giftSkinEnabled, true)
  assert.equal(previous.giftSvgaEnabled, true)
  assert.equal(previous.giftAnimationQuality, 'balanced')
  assert.equal(previous.chatHighlightEnabled, true)
  assert.equal(previous.chatHighlightUsers, '')
  const malformed = mergeConfig({ giftAnimationQuality: 'unknown', chatHighlightEnabled: 'off', giftSvgaEnabled: 'false' } as unknown as Partial<typeof DEFAULT_CONFIG>)
  assert.equal(malformed.giftAnimationQuality, 'balanced')
  assert.equal(malformed.chatHighlightEnabled, false)
  assert.equal(malformed.giftSvgaEnabled, false)
})

test('开关、规则和画质立即预览，预览撤销不会写入持久配置', () => {
  const saved = mergeConfig(undefined)
  const preview = new AppearancePreview()
  const shown = preview.update(saved, { giftOfficialAnimation: false, giftSkinEnabled: false, giftSvgaEnabled: false,
    giftAnimationQuality: 'high', giftTierEnabled: false, giftTierAnimation: false,
    chatHighlightEnabled: false, chatHighlightHighEnergy: false, chatHighlightModerators: false,
    chatHighlightAnimation: false, chatHighlightUsers: '123,123', chatHighlightKeywords: 'hello,HELLO' })
  assert.equal(shown.giftOfficialAnimation, false)
  assert.equal(shown.giftSkinEnabled, false)
  assert.equal(shown.giftSvgaEnabled, false)
  assert.equal(shown.giftAnimationQuality, 'high')
  assert.equal(shown.giftTierEnabled, false)
  assert.equal(shown.giftTierAnimation, false)
  assert.equal(shown.chatHighlightEnabled, false)
  assert.equal(shown.chatHighlightHighEnergy, false)
  assert.equal(shown.chatHighlightModerators, false)
  assert.equal(shown.chatHighlightAnimation, false)
  assert.equal(shown.chatHighlightUsers, '123')
  assert.equal(shown.chatHighlightKeywords, 'hello')
  assert.equal(saved.chatHighlightUsers, '')
  preview.clear()
  assert.deepEqual(preview.config(saved), saved)
})
