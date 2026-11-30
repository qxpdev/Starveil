import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_UPDATE_REPOSITORY, parseRelease, shouldNotifyUpdate, isOfficialUpdate } from '../src/shared/updateCheck'

const repo = 'https://github.com/qxpdev/Starveil'
const release = { tag_name: 'v1.11.0', html_url: repo + '/releases/tag/v1.11.0', body: '改进动效与连击', assets: [
  { name: 'Starveil-1.11.0-win-x64.exe', browser_download_url: repo + '/releases/download/v1.11.0/Starveil-1.11.0-win-x64.exe' }
] }

test('正式版发现、Windows 下载、说明与忽略版本分别处理', () => {
  const result = parseRelease(release, '1.10.4', repo, 123)
  assert.equal(result.hasUpdate, true); assert.equal(result.checkedAt, 123)
  assert.equal(result.openUrl, release.assets[0]!.browser_download_url)
  assert.equal(result.releaseNotes, '改进动效与连击')
  assert.equal(shouldNotifyUpdate(result, true, ''), true)
  assert.equal(shouldNotifyUpdate(result, true, '1.11.0'), false)
  assert.equal(shouldNotifyUpdate(result, false, ''), false)
  assert.equal(parseRelease(release, '1.11.0', repo).hasUpdate, false)
  assert.equal(parseRelease(release, '1.12.0', repo).hasUpdate, false)
})

test('非法版本、草稿、预发布和来自其他仓库的地址不会误报更新', () => {
  for (const patch of [{ tag_name: 'not-a-version' }, { tag_name: 'v1.12.0-beta.1' }, { draft: true }, { prerelease: true }, { html_url: 'https://evil.test/releases/tag/v1.11.0' }]) assert.throws(() => parseRelease({ ...release, ...patch }, '1.0.0', repo))
  assert.equal(parseRelease({ ...release, assets: [{ name: 'setup.exe', browser_download_url: 'https://evil.test/setup.exe' }] }, '1.0.0', repo).openUrl, release.html_url)
  assert.equal(parseRelease({ ...release, assets: [] }, '1.0.0', repo).openUrl, release.html_url)
})

test('版本提示固定使用正式发布仓库，不接受旧源或其他仓库的结果', () => {
  const result = parseRelease(release, '1.10.4', repo)
  assert.equal(DEFAULT_UPDATE_REPOSITORY, repo)
  assert.equal(isOfficialUpdate(result), true)
  assert.equal(isOfficialUpdate({ ...result, sourceUrl: repo.toLowerCase() }), true)
  for (const sourceUrl of ['https://github.com/qxpdev/Starveil-downloads', 'https://github.com.evil.test/qxpdev/Starveil', 'http://github.com/qxpdev/Starveil']) {
    assert.equal(isOfficialUpdate({ ...result, sourceUrl }), false)
  }
})
