import { net, protocol } from 'electron'
import { officialGiftSvgaUrl, officialGiftVideoUrl } from '../shared/giftMedia'
import { readGiftVideoBytes } from '../shared/vap'
import { GiftVideoMemoryCache } from './giftMediaCache'
import { prepareSvgaBytes } from './svgaValidation'

const videos = new GiftVideoMemoryCache(async (url, signal) => {
  const bytes = await readGiftVideoBytes(await net.fetch(url, {
    signal, credentials: 'omit', redirect: 'error', headers: { Referer: 'https://www.douyu.com/' }
  }))
  return officialGiftSvgaUrl(url) ? prepareSvgaBytes(bytes, signal) : bytes
})

export function giftVideoCacheBytes(): number { return videos.bytes }
export function clearGiftVideoCache(): void { videos.clear() }

export function registerGiftMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'xingmu-gift', privileges: {
    standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true
  } }])
}

/** 官方媒体经主进程白名单与大小校验，使用 Electron 网络栈沿用系统代理。 */
export function installGiftMediaProtocol(): void {
  protocol.handle('xingmu-gift', async request => {
    const address = new URL(request.url)
    const candidate = address.searchParams.get('url')
    const source = address.hostname === 'media' && request.method === 'GET'
      ? officialGiftVideoUrl(candidate) || officialGiftSvgaUrl(candidate) : undefined
    if (!source) return new Response(null, { status: 400 })
    try {
      // 先完整校验这一个有界视频，再跨 Electron 协议返回，避免上游流在回调结束后中断。
      const bytes = await videos.get(source, AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]))
      const contentType = officialGiftSvgaUrl(source)
        ? new Uint8Array(bytes)[0] === 0x7b ? 'application/json' : 'application/octet-stream' : 'video/mp4'
      return new Response(bytes, { headers: {
        'Content-Type': contentType, 'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Content-Length': String(bytes.byteLength)
      } })
    } catch { return new Response(null, { status: 502 }) }
  })
}
