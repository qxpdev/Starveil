import { Player } from 'svga'
import type { Video } from 'svga/dist/types'
import workerUrl from 'svga/dist/parser.js?url'
import { readGiftVideoBytes } from '../shared/vap'
import { legacySvgaVideo, scaleSvgaVideo, validateSvgaVideo } from '../shared/svgaPresentation'
import type { AppConfig } from '../shared/config'

/** 结束、取消和超时走同一清理路径，不遗留下载、Worker 或 ImageBitmap。 */
export async function playSvga(host: HTMLElement, url: string, signal: AbortSignal, quality: AppConfig['giftAnimationQuality']): Promise<void> {
  const response = await fetch(`xingmu-gift://media/?url=${encodeURIComponent(url)}`, { signal, credentials: 'omit' })
  const legacy = response.headers.get('content-type')?.includes('application/json')
  const bytes = await readGiftVideoBytes(response)
  signal.throwIfAborted()
  let worker: Worker | undefined, blobUrl: string | undefined, data: Video | undefined, player: Player | undefined
  const canvas = document.createElement('canvas')
  canvas.className = 'gift-effect-canvas'; canvas.setAttribute('aria-hidden', 'true')
  const waitFor = <T>(operation: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
    const abort = (): void => reject(signal.reason)
    if (signal.aborted) { reject(signal.reason); return }
    signal.addEventListener('abort', abort, { once: true })
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
  try {
    if (legacy) data = legacySvgaVideo(JSON.parse(new TextDecoder().decode(bytes)))
    else {
      // 本地独立 Worker 使用包内解码器，主页面无需开启 eval 或 Blob 脚本权限。
      worker = new Worker(workerUrl)
      blobUrl = URL.createObjectURL(new Blob([bytes]))
      data = await waitFor(new Promise<Video>((resolve, reject) => {
        worker!.onmessage = event => event.data instanceof Error ? reject(event.data) : resolve(event.data)
        worker!.onerror = () => reject(new Error('SVGA 解码失败'))
        worker!.postMessage({ url: blobUrl, options: { isDisableImageBitmapShim: false } })
      }))
    }
    signal.throwIfAborted()
    validateSvgaVideo(data)
    scaleSvgaVideo(data, quality === 'low' ? 192 : quality === 'high' ? 640 : 384)
    player = new Player({ container: canvas, loop: 1, isCacheFrames: false, isUseIntersectionObserver: false, isOpenNoExecutionDelay: false })
    await waitFor(player.mount(data))
    signal.throwIfAborted()
    host.appendChild(canvas)
    await waitFor(new Promise<void>(resolve => {
      player!.onProcess = () => host.parentElement?.classList.add('is-playing')
      player!.onEnd = resolve
      player!.start()
    }))
  } finally {
    worker?.terminate()
    if (blobUrl) URL.revokeObjectURL(blobUrl)
    player?.destroy()
    for (const bitmap of Object.values(data?.images || {})) if (bitmap instanceof ImageBitmap) bitmap.close()
    canvas.remove(); canvas.width = 1; canvas.height = 1
    host.parentElement?.classList.remove('is-playing')
  }
}
