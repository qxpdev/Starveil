import type { AppConfig } from '../shared/config'
import type { DouyuStatusPayload } from '../shared/douyuStatus'
import type { GiftCatalogStatus } from '../shared/types'
import { isOfficialUpdate, type UpdateCheckResult } from '../shared/updateCheck'
import { bindTitlebarChrome } from './titlebarChrome'
import { notifyInterfaceReady, updateInterfaceMotion } from './interfaceMotion'
import { icon } from './icons'
import { installWorkbench } from './workbench'

const api = window.settingsApi
const room = document.getElementById('roomId') as HTMLInputElement
const toggle = document.getElementById('toggle') as HTMLButtonElement
const reconnect = document.getElementById('reconnect') as HTMLButtonElement
const status = document.getElementById('connStatus')!
const detail = document.getElementById('connectionDetail')!
const updateHint = document.getElementById('updateHint') as HTMLButtonElement
let current: AppConfig | null = null
let saveQueue: Promise<void> = Promise.resolve()
let saveCount = 0
let busy = false
let lastUpdateUrl = ''
let lastUpdate: UpdateCheckResult | null = null
let saveError = ''
let lastConnectionStatus: DouyuStatusPayload = { state: 'idle' }
const workbench = installWorkbench(openSettings)

async function openSettings(section?: string): Promise<void> {
  await persistRoom(); await saveQueue
  if (!saveError) await api.openSettingsWindow(section)
}

function renderConnection(payload: DouyuStatusPayload): void {
  lastConnectionStatus = payload
  const labels: Record<DouyuStatusPayload['state'], string> = {
    idle: '未连接', connecting: '连接中', 'socket-open': '正在连接', 'login-ok': '已连接',
    'login-fail': '连接失败', closed: '连接已断开', error: '连接异常'
  }
  status.textContent = labels[payload.state]
  status.className = `status-pill ${payload.state === 'login-ok' ? 'ok' : payload.state === 'error' || payload.state === 'login-fail' ? 'err' : payload.state === 'connecting' || payload.state === 'socket-open' ? 'connecting' : ''}`
  if (saveError) { detail.textContent = saveError; detail.dataset.error = 'true'; return }
  const idle = !current?.overlayEnabled && current?.roomId
    ? '桌面弹幕已关闭，开启后继续接收当前房间。'
    : '输入房间后，开启桌面弹幕即可开始接收。'
  detail.textContent = payload.state === 'idle' ? idle : payload.detail || labels[payload.state]
  detail.dataset.error = String(payload.state === 'error' || payload.state === 'login-fail')
}

function renderConfig(config: AppConfig): void {
  current = config
  if (document.activeElement !== room) room.value = config.roomId
  toggle.classList.toggle('off', !config.overlayEnabled)
  const applying = toggle.getAttribute('aria-busy') === 'true'
  document.getElementById('toggleLabel')!.textContent = applying ? '正在应用…' : config.overlayEnabled ? '关闭桌面弹幕' : '开启桌面弹幕'
  document.getElementById('toggleIcon')!.replaceChildren(icon(applying ? 'refresh' : config.overlayEnabled ? 'square' : 'play'))
  toggle.disabled = busy
  reconnect.disabled = busy || !config.overlayEnabled
  const clickThrough = document.getElementById('quickClickThrough') as HTMLInputElement
  clickThrough.checked = config.clickThrough
  clickThrough.title = '关闭鼠标穿透后，可拖动和缩放弹幕窗口'
  ;(document.getElementById('quickTopmost') as HTMLInputElement).checked = config.overlayAlwaysOnTop
  document.getElementById('quickClickThroughState')!.textContent = config.clickThrough ? '已开启 · 可操作下方窗口' : '已关闭 · 可拖动弹幕窗口'
  document.getElementById('quickTopmostState')!.textContent = config.overlayAlwaysOnTop ? '已开启 · 保持在其他窗口上方' : '已关闭 · 使用普通窗口层级'
  updateInterfaceMotion(config)
  if (lastUpdate) renderUpdate(lastUpdate)
}

function saveConfig(partial: Partial<AppConfig>): Promise<void> {
  saveCount++
  saveQueue = saveQueue.then(async () => {
    try {
      current = await api.setConfig(partial)
      saveError = ''
      if (saveCount === 1) { renderConfig(current); renderConnection(lastConnectionStatus) }
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error)
      detail.textContent = saveError; detail.dataset.error = 'true'
      try { renderConfig(await api.getConfig()) } catch { /* 保留现有界面 */ }
    } finally { saveCount-- }
  })
  return saveQueue
}

function persistRoom(): Promise<void> {
  const value = room.value.trim()
  if (current && value === current.roomId) return saveQueue
  return saveConfig({ roomId: value })
}

bindTitlebarChrome(async () => { await persistRoom(); await saveQueue; return !saveError })
room.addEventListener('blur', () => { void persistRoom() })
room.addEventListener('input', () => {
  if (room.hasAttribute('aria-invalid') && room.value.trim()) {
    room.removeAttribute('aria-invalid')
    renderConnection(lastConnectionStatus)
  }
})
room.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); if (!current?.overlayEnabled) toggle.click(); else void persistRoom() }
})

toggle.addEventListener('click', async () => {
  if (busy) return
  busy = true; toggle.disabled = true
  toggle.setAttribute('aria-busy', 'true')
  reconnect.disabled = true
  document.getElementById('toggleLabel')!.textContent = '正在应用…'
  document.getElementById('toggleIcon')!.replaceChildren(icon('refresh'))
  try {
    await persistRoom()
    await saveQueue
    if (saveError) return
    const config = await api.getConfig()
    if (!config.overlayEnabled && !room.value.trim()) {
      detail.textContent = '请先输入房间号或直播间链接。'; detail.dataset.error = 'true'
      room.setAttribute('aria-invalid', 'true'); room.focus(); return
    }
    room.removeAttribute('aria-invalid')
    await saveConfig({ roomId: room.value.trim(), overlayEnabled: !config.overlayEnabled })
  } catch (error) { detail.textContent = String(error); detail.dataset.error = 'true' }
  finally { busy = false; toggle.removeAttribute('aria-busy'); toggle.disabled = false; if (current) renderConfig(current) }
})

reconnect.addEventListener('click', async () => {
  if (busy) return
  busy = true; reconnect.disabled = true
  reconnect.setAttribute('aria-busy', 'true')
  toggle.disabled = true
  try { await persistRoom(); await saveQueue; if (!saveError) await api.reconnectDouyu() }
  catch (error) { detail.textContent = String(error); detail.dataset.error = 'true' }
  finally { busy = false; reconnect.removeAttribute('aria-busy'); if (current) renderConfig(current) }
})

for (const [id, field] of [['quickClickThrough', 'clickThrough'], ['quickTopmost', 'overlayAlwaysOnTop']] as const) {
  const input = document.getElementById(id) as HTMLInputElement
  input.addEventListener('change', () => { void saveConfig({ [field]: input.checked }) })
}
document.getElementById('openSettings')!.addEventListener('click', () => { void openSettings() })
document.getElementById('openHistory')!.addEventListener('click', () => { void openSettings('history') })

function renderCatalog(catalog: GiftCatalogStatus): void {
  workbench.renderCatalog(catalog)
}
function renderUpdate(result: UpdateCheckResult): void {
  lastUpdate = result
  const visible = Boolean(current && isOfficialUpdate(result)) && result.hasUpdate && result.latestVersion !== current?.updateSkippedVersion && current?.updateNotifications !== false
  lastUpdateUrl = visible && result.openUrl ? result.openUrl : ''
  updateHint.hidden = !lastUpdateUrl
  updateHint.textContent = lastUpdateUrl ? `v${result.latestVersion} 可下载` : ''
  document.getElementById('updateBanner')!.hidden = !lastUpdateUrl
  document.getElementById('updateBannerVersion')!.textContent = `Starveil v${result.latestVersion || ''} 已发布`
}
updateHint.addEventListener('click', () => { if (lastUpdateUrl) void openSettings('updates') })
document.getElementById('reviewUpdate')!.addEventListener('click', () => { void openSettings('updates') })
document.getElementById('dismissUpdate')!.addEventListener('click', () => { if (lastUpdate?.latestVersion) void saveConfig({ updateSkippedVersion: lastUpdate.latestVersion }) })

api.onConfig(config => { current = config; if (!saveCount) renderConfig(config); if (lastUpdate) renderUpdate(lastUpdate) })
api.onDouyuStatus(renderConnection)
api.onGiftCatalogStatus(renderCatalog)
api.onUpdateInfo(renderUpdate)
api.onHomeLogo(dataUrl => { (document.getElementById('homeLogo') as HTMLImageElement).src = dataUrl })
void api.getConfig().then(config => { renderConfig(config); if (!config.overlayEnabled) renderConnection({ state: 'idle' }) }).catch(error => {
  detail.textContent = `设置加载失败：${String(error)}`; detail.dataset.error = 'true'
}).finally(notifyInterfaceReady)
// 版本号不等待网络更新检查，离线启动也能立即显示。
void api.getAppVersion().then(version => { document.getElementById('appVersion')!.textContent = `v${version}` })
void api.getGiftCatalogStatus().then(renderCatalog)
void api.getUpdateInfo().then(result => { if (result) renderUpdate(result) }).catch(() => { /* 等待下次推送 */ })
