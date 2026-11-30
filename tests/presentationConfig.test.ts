import test from 'node:test'
import assert from 'node:assert/strict'
import { parseConfigFile } from '../src/main/configStore'
import { DEFAULT_CONFIG, mergeConfig } from '../src/shared/config'
import { AppearancePreview } from '../src/shared/appearancePreview'

test('旧礼物间距沿用当前模式，独立保存后不再随聊天间距改变', () => {
  for (const [danmakuScrollDirection, expectedGap] of [['edge', 13], ['verticalUp', 21]] as const) {
    const migrated = parseConfigFile(JSON.stringify({ danmakuScrollDirection, edgeMessageGap: 13, lanePadding: 21 }))
    assert.equal(migrated.giftMessageGap, expectedGap)
    assert.equal(migrated.edgeMessageGap, 13)
    assert.equal(migrated.lanePadding, 21)
    const independent = mergeConfig({ ...migrated, edgeMessageGap: 3, lanePadding: 4 })
    assert.equal(independent.giftMessageGap, expectedGap)
    assert.deepEqual(parseConfigFile(JSON.stringify(independent)), independent)
  }
  assert.equal(mergeConfig({ giftMessageGap: 0 }).giftMessageGap, 0)
  assert.equal(mergeConfig({ giftMessageGap: 100 }).giftMessageGap, 40)
  assert.equal(mergeConfig({ giftMessageGap: Infinity }).giftMessageGap, DEFAULT_CONFIG.giftMessageGap)
})

test('金额自定义颜色独立持久化，废弃冷却进度条设置不再保存', () => {
  const migrated = parseConfigFile(JSON.stringify({ giftComboIndicator: true, giftComboMode: 'custom',
    giftComboWindowSec: 17, giftAmountColor: ' #ABCDEF ', giftValueColors: false }))
  assert.equal(migrated.giftAmountColor, '#abcdef')
  assert.equal(migrated.giftValueColors, false)
  assert.equal(migrated.giftComboMode, 'custom')
  assert.equal(migrated.giftComboWindowSec, 17)
  assert.equal('giftComboIndicator' in migrated, false)
  assert.equal('giftComboIndicator' in DEFAULT_CONFIG, false)
  assert.deepEqual(parseConfigFile(JSON.stringify(migrated)), migrated)
  assert.equal(mergeConfig({ giftAmountColor: 'red' }).giftAmountColor, DEFAULT_CONFIG.giftAmountColor)
})

test('旧单行礼物布局退役，重新保存后不再携带布局开关且保留圆角和透明度', () => {
  for (const giftLayout of ['inline', 'card']) {
    const config = parseConfigFile(JSON.stringify({ giftLayout, giftRadius: 18,
      giftBackgroundOpacity: .24, fontSize: 32 }))
    assert.equal('giftLayout' in config, false)
    assert.equal(config.giftRadius, 18)
    assert.equal(config.giftBackgroundOpacity, .24)
    assert.equal(config.fontSize, 32)
    assert.deepEqual(parseConfigFile(JSON.stringify(config)), config)
  }
})

test('礼物与官方条使用同一背景透明度，旧默认官方条保留且迁移只发生一次', () => {
  const config = parseConfigFile(JSON.stringify({ giftBackgroundOpacity: 0, giftBannerOpacity: 1 }))
  assert.equal(config.giftBackgroundOpacity, 1)
  assert.equal('giftBannerOpacity' in config, false)
  const saved = mergeConfig({ ...config, giftBackgroundOpacity: .25 })
  assert.equal(parseConfigFile(JSON.stringify(saved)).giftBackgroundOpacity, .25)
  assert.equal(mergeConfig({ giftBackgroundOpacity: .7, giftBannerOpacity: .2 }).giftBackgroundOpacity, .7)
  assert.equal(mergeConfig({ giftBackgroundOpacity: 0, giftBannerOpacity: 0 }).giftBackgroundOpacity, 0)
})

test('旧丝滑和弹性预设迁移为短时平滑，克制与自定义短时长保留', () => {
  for (const [motionStyle, motionDurationMs] of [['silk', 520], ['spring', 620]]) {
    const migrated = parseConfigFile(JSON.stringify({ motionStyle, motionDurationMs, motionIntensity: 1 }))
    assert.equal(migrated.motionStyle, 'smooth')
    assert.equal(migrated.motionDurationMs, 280)
    assert.equal(migrated.motionIntensity, .65)
  }
  const custom = parseConfigFile(JSON.stringify({ motionStyle: 'silk', motionDurationMs: 360, motionIntensity: .8 }))
  assert.equal(custom.motionDurationMs, 360)
  assert.equal(custom.motionIntensity, .8)
  assert.equal(mergeConfig({ motionStyle: 'minimal', motionDurationMs: 240 }).motionStyle, 'minimal')
  assert.equal(mergeConfig({ motionDurationMs: 900 }).motionDurationMs, 900)
  assert.equal(mergeConfig({ motionDurationMs: 1100 }).motionDurationMs, 1000)
})

test('未保存动效时长时使用一秒平滑，已保存的自定义时长保留', () => {
  const config = parseConfigFile('{}')
  assert.equal(config.motionStyle, 'smooth')
  assert.equal(config.motionDurationMs, 1000)
  assert.equal(parseConfigFile(JSON.stringify({ motionDurationMs: 280 })).motionDurationMs, 280)
})

test('一秒滑入时长保存后重新加载保持不变', () => {
  const config = mergeConfig({ motionStyle: 'smooth', motionDurationMs: 1000 })
  const restored = parseConfigFile(JSON.stringify(config))
  assert.equal(restored.motionDurationMs, 1000)
  assert.deepEqual(restored, config)
})

test('更换消息节奏和圆角仍支持仅预览与取消，不重置连接或保存配置', () => {
  const saved = mergeConfig({ roomId: '24422', overlayEnabled: true, motionStyle: 'minimal', motionDurationMs: 240 })
  const preview = new AppearancePreview()
  const result = preview.update(saved, { motionStyle: 'smooth', motionDurationMs: 1000, giftRadius: 20, overlayEnabled: false })
  assert.equal(result.motionStyle, 'smooth')
  assert.equal(result.motionDurationMs, 1000)
  assert.equal(result.giftRadius, 20)
  assert.equal(result.overlayEnabled, true)
  assert.equal(saved.motionStyle, 'minimal')
  assert.equal(saved.motionDurationMs, 240)
  preview.clear()
  assert.equal(preview.config(saved).motionDurationMs, 240)
  assert.equal(preview.config(saved).giftRadius, DEFAULT_CONFIG.giftRadius)
})

test('退役弹簧配置转为平滑，保留自定义时长和幅度且重载结果稳定', () => {
  for (const motionDurationMs of [180, 280, 400, 480, 900, 1000]) {
    const config = parseConfigFile(JSON.stringify({ motionStyle: 'spring', motionDurationMs, motionIntensity: 1 }))
    assert.equal(config.motionStyle, 'smooth')
    assert.equal(config.motionDurationMs, motionDurationMs)
    assert.equal(config.motionIntensity, 1)
    assert.deepEqual(parseConfigFile(JSON.stringify(config)), config)
  }
})

test('退役横向与竖向飘屏转为消息流，保留对齐和外观且保存后不再恢复旧模式', () => {
  for (const danmakuScrollDirection of ['horizontal', 'vertical']) {
    const config = parseConfigFile(JSON.stringify({ danmakuScrollDirection, edgeSide: 'right',
      clickThrough: false, danmakuBgOpacity: .37, giftRadius: 18, textShadowStrength: .8 }))
    assert.equal(config.danmakuScrollDirection, 'verticalUp')
    assert.equal(config.edgeSide, 'right')
    assert.equal(config.clickThrough, false)
    assert.equal(config.danmakuBgOpacity, .37)
    assert.equal(config.giftRadius, 18)
    assert.equal(config.textShadowStrength, .8)
    assert.deepEqual(parseConfigFile(JSON.stringify(config)), config)
  }
  for (const danmakuScrollDirection of ['verticalUp', 'edge'] as const) {
    assert.equal(mergeConfig({ danmakuScrollDirection }).danmakuScrollDirection, danmakuScrollDirection)
  }
})
