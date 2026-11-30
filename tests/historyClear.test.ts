import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StatisticsStore } from '../src/main/statisticsStore'

test('清除所有历史同时删除正文、备份、待保存消息，重启不恢复旧记录', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'starveil-clear-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new StatisticsStore(dir)
  await store.load()
  const chat = { roomId: '11', userId: '17', nick: '测试观众', text: '清除前', dms: '1' }
  store.recordChat('11', { ...chat, messageId: 'saved' }, true, true)
  store.flush()
  store.recordChat('11', { ...chat, messageId: 'pending' }, true, true)
  writeFileSync(join(dir, 'unrelated.txt'), '保留其他文件')
  assert.equal((await store.chats.query()).total, 2)
  assert.deepEqual(await store.clearAll(), {})
  assert.equal(store.query().days.length, 0)
  assert.equal((await store.chats.query()).total, 0)
  store.flush()
  assert.ok(!readdirSync(dir).some(file => file.endsWith('.json') || file.endsWith('.bak')))
  assert.equal(readFileSync(join(dir, 'unrelated.txt'), 'utf8'), '保留其他文件')
  const restored = new StatisticsStore(dir); await restored.load()
  assert.equal(restored.query().days.length, 0)
  assert.equal((await restored.chats.query()).total, 0)
  store.recordChat('11', { ...chat, messageId: 'new', text: '清除后' }, true, true)
  store.flush()
  const reopened = new StatisticsStore(dir); await reopened.load()
  assert.equal(reopened.query().days[0]!.stats.danmakuCount, 1)
  assert.deepEqual((await reopened.chats.query()).messages.map(x => x.text), ['清除后'])
})

test('清除请求等待启动恢复结束，损坏的历史与恢复备份一起移除', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'starveil-clear-load-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const suffix of ['', '.bak', '.damaged-123', '.12345678-1234-1234-1234-123456789abc.tmp', '.bak.12345678-1234-1234-1234-123456789abc.tmp']) {
    writeFileSync(join(dir, '2026-09-01.json' + suffix), 'invalid')
  }
  const store = new StatisticsStore(dir)
  void store.load()
  await store.clearAll()
  const restored = new StatisticsStore(dir); await restored.load()
  assert.equal(restored.query().notice, null)
  assert.equal(readdirSync(dir).length, 0)
})
