import type { AppConfig } from '../shared/config'
import { isOfficialUpdate, type UpdateCheckResult } from '../shared/updateCheck'

export function installUpdatePanel(read: () => AppConfig, save: (patch: Partial<AppConfig>) => void, flush: () => Promise<void>): { renderConfig: () => void } {
  const api = window.settingsApi
  const check = document.getElementById('checkUpdates') as HTMLButtonElement
  const status = document.getElementById('updateStatus')!
  let result: UpdateCheckResult | null = null
  let checking = false
  const renderConfig = (): void => {
    const skipped = read().updateSkippedVersion
    document.getElementById('skippedUpdateLabel')!.textContent = skipped ? `已忽略 v${skipped}；仍可手动下载。` : '没有忽略的版本'
    ;(document.getElementById('restoreUpdateNotice') as HTMLButtonElement).disabled = !skipped
    document.getElementById('updateNavDot')!.hidden = !(result?.hasUpdate && result.latestVersion !== skipped && read().updateNotifications)
  }
  const render = (next: UpdateCheckResult): void => {
    if (!isOfficialUpdate(next)) return
    result = next
    status.dataset.state = next.hasUpdate ? 'available' : next.ok ? 'current' : 'error'
    status.textContent = next.ok ? next.hasUpdate ? `v${next.latestVersion} 已可下载` : `当前 v${next.currentVersion} 已是最新正式版本` : `暂未完成检查：${next.error || '网络不可用'}${next.hasUpdate ? ` 仍可下载此前发现的 v${next.latestVersion}。` : ''}`
    document.getElementById('updateCheckedAt')!.textContent = `上次检查 ${new Date(next.checkedAt).toLocaleString('zh-CN')}`
    document.getElementById('updateActions')!.hidden = !(next.hasUpdate && next.openUrl)
    document.getElementById('updateReleaseNotes')!.hidden = !next.releaseNotes
    document.getElementById('updateNotesText')!.textContent = next.releaseNotes || ''
    renderConfig()
  }
  check.addEventListener('click', () => { void (async () => {
    if (checking) return
    checking = true; check.disabled = true; check.textContent = '正在检查…'; status.textContent = '正在连接更新源…'; status.dataset.state = 'checking'
    try { await flush(); render(await api.checkUpdate(true)) }
    catch { status.textContent = '暂时无法检查更新，请重试。'; status.dataset.state = 'error' }
    finally { checking = false; check.disabled = false; check.textContent = '重新检查' }
  })() })
  const open = async (url?: string): Promise<void> => {
    if (!url) return
    try { if (!await api.openExternal(url)) throw new Error('invalid URL') }
    catch { status.textContent = '无法打开下载页面，请重试或使用发布页。'; status.dataset.state = 'error' }
  }
  document.getElementById('downloadUpdate')!.addEventListener('click', () => { void open(result?.openUrl) })
  document.getElementById('openUpdateRelease')!.addEventListener('click', () => { void open(result?.releaseUrl || result?.openUrl) })
  document.getElementById('skipUpdate')!.addEventListener('click', () => { if (result?.latestVersion) { save({ updateSkippedVersion: result.latestVersion }); renderConfig() } })
  document.getElementById('restoreUpdateNotice')!.addEventListener('click', () => { save({ updateSkippedVersion: '' }); renderConfig() })
  api.onUpdateInfo(render)
  void api.getUpdateInfo().then(cached => { if (cached) render(cached) }).catch(() => { /* 手动检查仍然可用 */ })
  return { renderConfig }
}
