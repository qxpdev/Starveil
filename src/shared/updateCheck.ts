/** GitHub Release `tag_name` / package.json 版本号归一化与比较 */
import packageInfo from '../../package.json'

export const DEFAULT_UPDATE_REPOSITORY = packageInfo.repository.url.replace(/\.git$/, '').replace(/\/$/, '')

export function isOfficialUpdate(result: UpdateCheckResult): boolean {
  return result.sourceUrl?.toLowerCase() === DEFAULT_UPDATE_REPOSITORY.toLowerCase()
}

export interface UpdateCheckResult {
  ok: boolean
  currentVersion: string
  hasUpdate: boolean
  latestVersion?: string
  /** 优先指向 Release 中的安装包直链，否则为 Release 页面 */
  openUrl?: string
  checkedAt: number
  error?: string
  errorKind?: 'unavailable' | 'rate-limit' | 'network' | 'invalid'
  releaseUrl?: string
  releaseNotes?: string
  publishedAt?: string
  sourceUrl?: string
}

/** 发布信息只接受指定仓库的稳定版本，缺失/非法版本绝不显示为已是最新。 */
export function parseRelease(value: unknown, currentVersion: string, repository: string, now = Date.now()): UpdateCheckResult {
  if (!value || typeof value !== 'object') throw new Error('发布信息不是有效对象')
  const data = value as Record<string, unknown>
  const version = typeof data.tag_name === 'string' ? stripVersionPrefix(data.tag_name) : ''
  if (!/^\d+\.\d+\.\d+$/.test(version) || data.draft === true || data.prerelease === true) throw new Error('没有可用的正式版本')
  const releaseUrl = typeof data.html_url === 'string' ? data.html_url : ''
  if (!releaseUrl.startsWith(repository + '/releases/tag/')) throw new Error('发布页面不属于所选仓库')
  const assets = Array.isArray(data.assets) ? data.assets as { name?: string; browser_download_url?: string }[] : []
  const candidates = assets.filter(a => typeof a?.name === 'string' && /\.exe$/i.test(a.name) && typeof a.browser_download_url === 'string' && a.browser_download_url.startsWith(repository + '/releases/download/'))
  const exe = candidates.find(a => /win.*x64|x64.*win/i.test(a.name!)) || candidates[0]
  return { ok: true, currentVersion, latestVersion: version, hasUpdate: compareSemver(currentVersion, version) < 0,
    openUrl: exe?.browser_download_url || releaseUrl, releaseUrl, sourceUrl: repository, checkedAt: now,
    releaseNotes: typeof data.body === 'string' ? data.body.slice(0, 12_000) : '',
    publishedAt: typeof data.published_at === 'string' ? data.published_at : undefined }
}

export function shouldNotifyUpdate(result: UpdateCheckResult, enabled: boolean, skippedVersion: string): boolean {
  return enabled && result.ok && result.hasUpdate && Boolean(result.latestVersion) && result.latestVersion !== skippedVersion
}

export function stripVersionPrefix(v: string): string {
  return v.trim().replace(/^v/i, '')
}

/** 语义化版本三段比较；非法或非数字段按 0 处理 */
export function compareSemver(a: string, b: string): number {
  const pa = stripVersionPrefix(a)
    .split('.')
    .slice(0, 3)
    .map((x) => {
      const n = parseInt(x.replace(/\D.*$/, ''), 10)
      return Number.isFinite(n) ? n : 0
    })
  const pb = stripVersionPrefix(b)
    .split('.')
    .slice(0, 3)
    .map((x) => {
      const n = parseInt(x.replace(/\D.*$/, ''), 10)
      return Number.isFinite(n) ? n : 0
    })
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da - db
  }
  return 0
}
