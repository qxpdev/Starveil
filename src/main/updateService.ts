import { app, net, type BrowserWindow } from 'electron'
import { IPC } from '../shared/ipc'
import { APP_NAME, GITHUB_LATEST_API } from './appMetadata'
import { DEFAULT_UPDATE_REPOSITORY, parseRelease, type UpdateCheckResult } from '../shared/updateCheck'
import type { AppConfig } from '../shared/config'

const CACHE_MS = 60 * 60 * 1000
let getSettings: () => Pick<AppConfig, 'updateAutoCheck' | 'updateCheckIntervalHours'> = () => ({ updateAutoCheck: true, updateCheckIntervalHours: 6 })
let cache: UpdateCheckResult | null = null
const pending = new Map<string, Promise<UpdateCheckResult>>()

export function getCachedUpdateResult(): UpdateCheckResult | null {
  return cache
}

export async function checkForUpdates(forceRefresh: boolean): Promise<UpdateCheckResult> {
  const sourceUrl = DEFAULT_UPDATE_REPOSITORY, currentVersion = app.getVersion(), previous = getCachedUpdateResult()
  if (!forceRefresh && previous && Date.now() - previous.checkedAt < (previous.ok ? CACHE_MS : 60_000)) return previous
  const inFlight = pending.get(sourceUrl)
  if (inFlight) return inFlight
  const request = (async (): Promise<UpdateCheckResult> => {
    let errorKind: UpdateCheckResult['errorKind'] = 'network'
    let result: UpdateCheckResult
    try {
      // Electron 沿用 Windows 系统代理，避免 Node fetch 直连导致下载超时。
      const response = await net.fetch(GITHUB_LATEST_API, {
        signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/vnd.github+json', 'User-Agent': `${APP_NAME}/${currentVersion}` }, credentials: 'omit'
      })
      if (!response.ok) {
        const { status, headers } = response
        const rateLimited = status === 429 || (status === 403 && (
          headers.get('x-ratelimit-remaining') === '0' ||
          headers.has('retry-after') ||
          /rate limit exceeded|exceeded (?:a |the )?(?:secondary |API )?rate limit/i.test(await response.text())
        ))
        if (rateLimited) {
          errorKind = 'rate-limit'
          throw new Error('GitHub 暂时限制请求，请稍后重试。')
        }
        if (status === 403 || status === 404) {
          errorKind = 'unavailable'
          throw new Error(status === 403 ? 'GitHub 拒绝了本次更新检查，请稍后重试或查看 Starveil 发布页。'
            : '暂时未找到可用的正式版本，请稍后重试或查看 Starveil 发布页。')
        }
        throw new Error(`更新服务暂不可用（${status}）`)
      }
      errorKind = 'invalid'
      result = parseRelease(await response.json(), currentVersion, sourceUrl)
    } catch (error) {
      result = { ...(previous?.hasUpdate ? previous : {}), ok: false, currentVersion, sourceUrl, hasUpdate: Boolean(previous?.hasUpdate), checkedAt: Date.now(), errorKind,
        error: errorKind === 'network' ? '网络连接失败或超时，请检查网络与系统代理后重试。' : error instanceof Error ? error.message : String(error) }
    }
    cache = result
    return result
  })().finally(() => pending.delete(sourceUrl))
  pending.set(sourceUrl, request)
  return request
}

export function pushUpdateToHome(homeWin: BrowserWindow | null | undefined, result: UpdateCheckResult): void {
  if (!homeWin || homeWin.isDestroyed()) return
  homeWin.webContents.send(IPC.appUpdatePush, result)
}

export function scheduleUpdateChecks(
  getHomeWin: () => BrowserWindow | null | undefined,
  onAfterCheck: (result: UpdateCheckResult) => void,
  readSettings: typeof getSettings
): void {
  getSettings = readSettings
  let lastRun = 0
  const run = (): void => {
    const settings = getSettings()
    if (!settings.updateAutoCheck || Date.now() - lastRun < settings.updateCheckIntervalHours * CACHE_MS) return
    lastRun = Date.now()
    void checkForUpdates(false).then(result => {
      pushUpdateToHome(getHomeWin(), result); onAfterCheck(result)
    })
  }
  const first = setTimeout(run, 5_000), timer = setInterval(run, 60_000)
  app.once('before-quit', () => { clearTimeout(first); clearInterval(timer) })
}

export function isAllowedExternalUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.username && !u.password && (u.hostname === 'github.com' || u.hostname.endsWith('.github.com') || u.hostname.endsWith('.githubusercontent.com'))
  } catch { return false }
}
