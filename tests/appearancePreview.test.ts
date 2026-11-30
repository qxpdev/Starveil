import test from 'node:test'
import assert from 'node:assert/strict'
import { AppearancePreview } from '../src/shared/appearancePreview'
import { mergeConfig } from '../src/shared/config'
import { parseConfigFile } from '../src/main/configStore'

test('半号字号与投影可即时预览，原来的字体、加粗和描边开关已移除', () => {
  const defaults = mergeConfig(undefined)
  assert.equal(defaults.fontSize, 17.5)
  assert.equal(defaults.textShadowColor, '#000000')
  assert.equal(defaults.textShadowStrength, 1)
  const saved = parseConfigFile('{"fontSize":24,"overlayFontFamily":"dengxian","overlayTextBold":true,"overlayTextOutline":true,"textShadowColor":"#123456","textShadowStrength":0.65}')
  assert.equal('overlayFontFamily' in saved, false)
  assert.equal('overlayTextBold' in saved, false)
  assert.equal('overlayTextOutline' in saved, false)
  assert.equal(saved.fontSize, 24)
  assert.equal(saved.textShadowColor, '#123456')
  assert.equal(saved.textShadowStrength, 0.65)
  const preview = new AppearancePreview()
  const visible = preview.update(saved, { fontSize: 19.5, textShadowColor: '', overlayTextOutline: true })
  assert.equal(visible.fontSize, 19.5)
  assert.equal(visible.textShadowColor, '')
  assert.equal('overlayTextOutline' in visible, false)
  preview.clear()
  assert.deepEqual(preview.config(saved), saved)
})

test('只开旧描边时迁移为黑色投影，原先关闭两种效果时保持关闭', () => {
  for (const inactive of [
    { textShadowColor: '', textShadowStrength: 0.45 },
    { textShadowColor: '#123456', textShadowStrength: 0 }
  ]) {
    const migrated = mergeConfig({ ...inactive, overlayTextOutline: true })
    assert.equal(migrated.textShadowColor, '#000000')
    assert.equal(migrated.textShadowStrength, 1)
    assert.equal('overlayTextOutline' in migrated, false)
    const disabled = mergeConfig({ ...inactive, overlayTextOutline: false })
    assert.equal(disabled.textShadowColor, inactive.textShadowColor)
    assert.equal(disabled.textShadowStrength, inactive.textShadowStrength)
  }
})

test('拖动预览立即生效，已保存配置与其他功能保持独立', () => {
  const saved = mergeConfig({ fontSize: 20, lineHeight: 1.5, roomId: '84452', dailyStatisticsEnabled: true })
  const preview = new AppearancePreview()
  const visible = preview.update(saved, { fontSize: 34, lineHeight: 1.1, roomId: '1', dailyStatisticsEnabled: false, overlayEnabled: false })
  assert.equal(visible.fontSize, 34)
  assert.equal(visible.lineHeight, 1.1)
  assert.equal(visible.roomId, '84452')
  assert.equal(visible.dailyStatisticsEnabled, true)
  assert.equal(visible.overlayEnabled, saved.overlayEnabled)
  assert.equal(saved.fontSize, 20)
  assert.equal(saved.lineHeight, 1.5)
})

test('多个控件的连续预览累积并遵循已保存设置的合法范围', () => {
  const saved = mergeConfig({ fontSize: 20 })
  const preview = new AppearancePreview()
  preview.update(saved, { fontSize: 500, opacity: .45 })
  const visible = preview.update(saved, { lineHeight: -1, usernameTextColor: '#abcdef', avatarSize: Infinity })
  assert.equal(visible.fontSize, 96)
  assert.equal(visible.opacity, .45)
  assert.equal(visible.lineHeight, 1)
  assert.equal(visible.usernameTextColor, '#abcdef')
  assert.equal(visible.avatarSize, saved.avatarSize)
  assert.deepEqual(preview.update(saved, ['fontSize', 50]), visible)
})

test('较早的保存完成后仍显示最新拖动值，不发生回弹', () => {
  const saved = mergeConfig({ fontSize: 20 })
  const preview = new AppearancePreview()
  preview.update(saved, { fontSize: 24, lineHeight: 1.2 })
  preview.update(saved, { fontSize: 32 })
  const olderSave = mergeConfig({ ...saved, fontSize: 24 })
  preview.acceptSaved(olderSave, { fontSize: 24 })
  assert.equal(preview.config(olderSave).fontSize, 32)
  assert.equal(preview.config(olderSave).lineHeight, 1.2)
  const latestSave = mergeConfig({ ...olderSave, fontSize: 32, lineHeight: 1.2 })
  preview.acceptSaved(latestSave, { fontSize: 32, lineHeight: 1.2 })
  assert.equal(preview.config({ ...latestSave, fontSize: 28 }).fontSize, 28)
})

test('保存归一化后的值会结束预览，不覆盖后续设置', () => {
  const saved = mergeConfig(undefined)
  const preview = new AppearancePreview()
  preview.update(saved, { fontSize: 1000 })
  const committed = mergeConfig({ ...saved, fontSize: 1000 })
  preview.acceptSaved(committed, { fontSize: 1000 })
  assert.equal(preview.config({ ...committed, fontSize: 30 }).fontSize, 30)
})

test('保存失败或离开设置后撤回预览，采用最近的持久配置', () => {
  const saved = mergeConfig({ fontSize: 20, lineHeight: 1.1 })
  const preview = new AppearancePreview()
  preview.update(saved, { fontSize: 28, lineHeight: 2 })
  const current = { ...saved, fontSize: 24, roomId: '999' }
  preview.clear()
  assert.deepEqual(preview.config(current), current)
})

test('礼物与统计透明度可独立预览，预览不能切换缓存位置或统计显示方式', () => {
  const saved = mergeConfig({ giftOpacity: 1, giftBackgroundOpacity: .55, statusOpacity: 1 })
  const preview = new AppearancePreview()
  const shown = preview.update(saved, { giftOpacity: .42, giftBackgroundOpacity: .16,
    statusOpacity: .75, statusBackgroundOpacity: .5, statusFontSize: 18, edgeMessageGap: 3,
    cacheDirectory: 'C:\\elsewhere', edgeStatusMode: 'always' })
  assert.equal(shown.giftOpacity, .42)
  assert.equal(shown.giftBackgroundOpacity, .16)
  assert.equal(shown.statusOpacity, .75)
  assert.equal(shown.statusBackgroundOpacity, .5)
  assert.equal(shown.statusFontSize, 18)
  assert.equal(shown.edgeMessageGap, 3)
  assert.equal(shown.opacity, saved.opacity)
  assert.equal(shown.danmakuBgOpacity, saved.danmakuBgOpacity)
  assert.equal(shown.cacheDirectory, saved.cacheDirectory)
  assert.equal(shown.edgeStatusMode, saved.edgeStatusMode)
  preview.clear()
  assert.deepEqual(preview.config(saved), saved)
})

test('消息与礼物间距和金额配色可独立预览，取消后恢复已保存外观', () => {
  const saved = mergeConfig({ lanePadding: 8, edgeMessageGap: 6, giftMessageGap: 12,
    giftAmountColor: '#92e0c7', giftValueColors: true })
  const preview = new AppearancePreview()
  const shown = preview.update(saved, { lanePadding: 2, edgeMessageGap: 4, giftMessageGap: 20,
    giftAmountColor: '#ABCDEF', giftValueColors: false })
  assert.equal(shown.lanePadding, 2)
  assert.equal(shown.edgeMessageGap, 4)
  assert.equal(shown.giftMessageGap, 20)
  assert.equal(shown.giftAmountColor, '#abcdef')
  assert.equal(shown.giftValueColors, false)
  assert.equal(saved.giftMessageGap, 12)
  assert.equal(saved.giftAmountColor, '#92e0c7')
  assert.equal(saved.giftValueColors, true)
  preview.clear()
  assert.deepEqual(preview.config(saved), saved)
})
