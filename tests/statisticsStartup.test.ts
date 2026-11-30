import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { StatisticsStore } from '../src/main/statisticsStore'
import { SessionStats } from '../src/main/sessionStats'

test('历史异步恢复时让出事件循环，重复等待不重载或覆盖本次新增记录', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'starveil-startup-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  for (let day = 1; day <= 24; day++) {
    const date = `2026-08-${String(day).padStart(2, '0')}`
    const stats = new SessionStats(Infinity)
    stats.begin('live:11')
    stats.recordChat({ userId: '1', messageId: `history-${day}`, nick: '观众' })
    writeFileSync(join(directory, date + '.json'), JSON.stringify({ version: 1, date,
      records: [{ roomId: '11', updatedAt: 1, robotFilterModes: [true], state: stats.exportState() }] }))
  }
  const store = new StatisticsStore(directory, () => new Date(2026, 8, 25, 12).getTime())
  const loading = store.load()
  assert.equal(store.load(), loading)
  let completed = false
  void loading.then(() => { completed = true })
  await setImmediate()
  assert.equal(completed, false, '窗口事件可在全部历史恢复完成前处理')
  await loading
  assert.equal(store.query().days.length, 24)
  const chat = { roomId: '11', userId: '1', nick: '观众', text: '测试', dms: '1' }
  store.recordChat('11', { ...chat, messageId: 'history-1' }, true)
  assert.equal(store.query().days.length, 24, '恢复完成后仍跨日去重')
  store.recordChat('11', { ...chat, messageId: 'new-event' }, true)
  await store.load()
  assert.equal(store.query().days.reduce((sum, day) => sum + day.stats.danmakuCount, 0), 25)
  assert.equal(store.flush(), true)
})

test('先设置价格再异步恢复，尚未读入的历史也使用最新价格并完整保存', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'starveil-startup-pricing-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const stats = new SessionStats(Infinity)
  stats.begin('live:11')
  stats.recordGift({ type: 'dgb', giftKind: 'gift', roomId: '11', giftId: '123', giftCount: 2, giftName: '测试礼物', nick: '观众' })
  const date = '2026-09-24'
  writeFileSync(join(directory, date + '.json'), JSON.stringify({ version: 1, date,
    records: [{ roomId: '11', updatedAt: 1, robotFilterModes: [], state: stats.exportState() }] }))
  const store = new StatisticsStore(directory)
  store.updatePricing(new Map([['123', { id: '123', name: '测试礼物', image: '', priceYuan: 6, isFree: false }]]), {})
  await store.load()
  assert.equal(store.query().days[0]!.stats.giftValue, 12)
  assert.equal(store.flush(), true)
  const reopened = new StatisticsStore(directory)
  await reopened.load()
  assert.equal(reopened.query().days[0]!.stats.giftValue, 12)
})
