import type { DanmakuPayload } from '../shared/types'
import type { AppConfig } from '../shared/config'
import { alphaContentBounds, unionAnimationBounds, type AnimationBounds } from '../shared/animationBounds'
import { giftEffectIdentity, giftEffectSources } from '../shared/giftEffectSelection'
import { MAX_GIFT_VIDEO_SECONDS, parseVapInfo, readGiftVideoBytes, type VapInfo, type VapFusionSource } from '../shared/vap'

async function loadVideo(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(`xingmu-gift://media/?url=${encodeURIComponent(url)}`, { signal, credentials: 'omit' })
  return readGiftVideoBytes(response)
}

function officialAvatarUrl(value: string | undefined): string | undefined {
  const raw = String(value || '').trim()
  if (!raw) return undefined
  if (!/^(?:https?:)?\/\//i.test(raw)) {
    const path = raw.replace(/^\/+/, '').replace(/[^a-zA-Z0-9_./-]/g, '')
    if (!path || path.includes('..')) return undefined
    return `https://apic.douyucdn.cn/upload/${path}${/\.(?:jpe?g|png|gif|webp)$/i.test(path) ? '' : '_small.jpg'}`
  }
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:/i, 'https:'))
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        (url.hostname === 'douyucdn.cn' || url.hostname.endsWith('.douyucdn.cn'))) return url.href
  } catch { /* 非官方或无效头像不会进入官方动画。 */ }
  return undefined
}

function loadFusionImage(url: string, source: VapFusionSource, signal: AbortSignal): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const image = new Image()
    const cleanup = (): void => { image.onload = null; image.onerror = null; signal.removeEventListener('abort', abort) }
    const abort = (): void => { cleanup(); image.removeAttribute('src'); reject(signal.reason) }
    image.crossOrigin = 'anonymous'
    image.referrerPolicy = 'no-referrer'
    image.onload = () => {
      cleanup()
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 16_777_216) { reject(new Error('官方身份素材尺寸无效')); return }
      const canvas = document.createElement('canvas')
      canvas.width = source.width; canvas.height = source.height
      const context = canvas.getContext('2d')
      if (!context) { reject(new Error('官方身份素材绘制不可用')); return }
      context.drawImage(image, 0, 0, source.width, source.height)
      resolve(canvas)
    }
    image.onerror = () => { cleanup(); reject(new Error('官方动画的身份素材不可用')) }
    signal.addEventListener('abort', abort, { once: true })
    image.src = url
  })
}

function fusionText(source: VapFusionSource, text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = source.width; canvas.height = source.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('官方动画文字绘制不可用')
  // 钻粉官网为 tit 槽指定的字体参数；文字仍按实际昵称与受赠关系填充。
  context.font = 'bold 24px "Microsoft YaHei", "Segoe UI", sans-serif'
  context.fillStyle = '#ffec84'
  context.textAlign = 'center'; context.textBaseline = 'middle'
  const original = Array.from(text)
  const characters = original.slice(0, 96)
  while (characters.length && context.measureText(characters.join('') + (characters.length < original.length ? '…' : '')).width > source.width - 4) characters.pop()
  const visible = characters.join('') + (characters.length < original.length ? '…' : '')
  context.fillText(visible, source.width / 2, source.height / 2)
  return canvas
}

/** 只填充官网钻粉已确认的四个槽；资料或素材不完整时，整段效果回退静态卡片。 */
async function fusionMaterials(info: VapInfo, payload: DanmakuPayload, signal: AbortSignal): Promise<Map<string, HTMLCanvasElement | HTMLImageElement>> {
  if (!info.fusion) return new Map()
  const months = payload.giftSubscriptionMonths
  const action = payload.giftSubscriptionAction
  if (payload.giftKind !== 'diamond' || ![1, 3, 6, 12].includes(months || 0) || (action !== 'open' && action !== 'renew')) throw new Error('此官方动画缺少订阅资料')
  const userAvatar = officialAvatarUrl(payload.avatar)
  const recipientAvatar = officialAvatarUrl(payload.giftRecipientAvatar)
  if (!userAvatar || !recipientAvatar || !payload.nick || (payload.giftForOtherRoom && !payload.giftRecipientName)) throw new Error('此官方动画缺少身份资料')
  const title = payload.giftForOtherRoom ? `${payload.nick}为${payload.giftRecipientName}` : payload.nick
  const imageSources: Record<string, string> = {
    img: userAvatar,
    img1: recipientAvatar,
    img2: `https://sta-op.douyucdn.cn/front-publish/static-file-master/diamond/effect/${action === 'open' ? 'od' : 'rd'}${months}.png`
  }
  const controller = new AbortController()
  const resourcesSignal = AbortSignal.any([signal, controller.signal])
  try {
    const entries = await Promise.all(info.fusion.sources.map(async source => {
      if (source.type === 'txt' && source.tag === 'tit') return [source.id, fusionText(source, title)] as const
      if (source.type === 'img' && Object.hasOwn(imageSources, source.tag)) return [source.id, await loadFusionImage(imageSources[source.tag]!, source, resourcesSignal)] as const
      throw new Error('此官方动画的动态槽暂不支持')
    }))
    signal.throwIfAborted()
    return new Map<string, HTMLCanvasElement | HTMLImageElement>(entries)
  } catch (error) { controller.abort(); throw error }
}

function createRenderer(canvas: HTMLCanvasElement, info: VapInfo, materials: ReadonlyMap<string, HTMLCanvasElement | HTMLImageElement>): { draw: (video: HTMLVideoElement, mediaTime: number) => void; dispose: () => void } {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
  if (!gl) throw new Error('透明动画渲染不可用')
  const vertex = gl.createShader(gl.VERTEX_SHADER)!, fragment = gl.createShader(gl.FRAGMENT_SHADER)!
  const program = gl.createProgram()!, buffer = gl.createBuffer()!, texture = gl.createTexture()!
  const materialTextures = new Map<string, WebGLTexture>()
  const dispose = (): void => {
    for (const material of materialTextures.values()) gl.deleteTexture(material)
    gl.deleteTexture(texture); gl.deleteBuffer(buffer); gl.deleteProgram(program)
    gl.deleteShader(vertex); gl.deleteShader(fragment)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  try {
    gl.shaderSource(vertex, 'attribute vec2 position; attribute vec2 sourceUv; varying vec2 uv; void main(){ gl_Position=vec4(position,0.,1.); uv=sourceUv; }')
    gl.shaderSource(fragment, `precision mediump float;
      uniform sampler2D video; uniform sampler2D material; uniform vec2 size; uniform vec4 rgb; uniform vec4 alpha;
      uniform vec4 mask; uniform int isFusion; varying vec2 uv;
      void main(){
        if (isFusion == 1) {
          vec4 color=texture2D(material,uv);
          float a=color.a*texture2D(video,(mask.xy+uv*mask.zw)/size).r;
          gl_FragColor=vec4(color.rgb*a,a);
          return;
        }
        vec3 color=texture2D(video,(rgb.xy+uv*rgb.zw)/size).rgb;
        float a=texture2D(video,(alpha.xy+uv*alpha.zw)/size).r;
        gl_FragColor=vec4(color*a,a);
      }`)
    for (const shader of [vertex, fragment]) {
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('透明动画着色器不可用')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('透明动画程序不可用')
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    const vertices = new Float32Array(24)
    const geometry = (x: number, y: number, width: number, height: number): void => {
      const left = x / info.width * 2 - 1, right = (x + width) / info.width * 2 - 1
      const top = 1 - y / info.height * 2, bottom = 1 - (y + height) / info.height * 2
      vertices.set([left, bottom, 0, 1, right, bottom, 1, 1, left, top, 0, 0, left, top, 0, 0, right, bottom, 1, 1, right, top, 1, 0])
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW)
    }
    const position = gl.getAttribLocation(program, 'position')
    const sourceUv = gl.getAttribLocation(program, 'sourceUv')
    gl.enableVertexAttribArray(position)
    gl.enableVertexAttribArray(sourceUv)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0)
    gl.vertexAttribPointer(sourceUv, 2, gl.FLOAT, false, 16, 8)
    const configureTexture = (value: WebGLTexture): void => {
      gl.bindTexture(gl.TEXTURE_2D, value)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    gl.activeTexture(gl.TEXTURE1)
    for (const [id, image] of materials) {
      const material = gl.createTexture()
      if (!material) throw new Error('官方动态素材绘制不可用')
      materialTextures.set(id, material)
      configureTexture(material)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    }
    if (!materials.size) gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.activeTexture(gl.TEXTURE0)
    configureTexture(texture)
    gl.uniform1i(gl.getUniformLocation(program, 'video'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'material'), 1)
    gl.uniform2f(gl.getUniformLocation(program, 'size'), info.videoWidth, info.videoHeight)
    gl.uniform4fv(gl.getUniformLocation(program, 'rgb'), info.rgb)
    gl.uniform4fv(gl.getUniformLocation(program, 'alpha'), info.alpha)
    const layerMode = gl.getUniformLocation(program, 'isFusion')
    const mask = gl.getUniformLocation(program, 'mask')
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.viewport(0, 0, canvas.width, canvas.height)
    return {
      draw(video, mediaTime): void {
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        gl.uniform1i(layerMode, 0)
        geometry(0, 0, info.width, info.height)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        if (!info.fusion) return
        const frame = Math.min(info.fusion.frameCount - 1, Math.floor((mediaTime + .0001) * info.fusion.fps))
        gl.uniform1i(layerMode, 1)
        gl.activeTexture(gl.TEXTURE1)
        for (const placement of info.fusion.frames.get(frame) || []) {
          gl.bindTexture(gl.TEXTURE_2D, materialTextures.get(placement.sourceId)!)
          gl.uniform4fv(mask, placement.mask)
          geometry(...placement.rect)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
        }
      }, dispose
    }
  } catch (error) { dispose(); throw error }
}

type PublishGiftFrame = (frame: HTMLCanvasElement | null, thumbnail?: HTMLCanvasElement | null) => void

/** 解码后的整幅画面供背景与卡内动画共用。 */
async function playVap(url: string, signal: AbortSignal, quality: AppConfig['giftAnimationQuality'], payload: DanmakuPayload, publish: PublishGiftFrame): Promise<void> {
  const bytes = await loadVideo(url, signal)
  signal.throwIfAborted()
  const info = parseVapInfo(bytes)
  if (!info) throw new Error('此礼物动画暂不支持透明播放')
  const materials = await fusionMaterials(info, payload, signal)
  signal.throwIfAborted()
  const video = document.createElement('video')
  video.muted = true; video.playsInline = true; video.preload = 'auto'
  const canvas = document.createElement('canvas')
  const thumbnail = payload.giftKind === 'diamond' ? document.createElement('canvas') : canvas
  thumbnail.className = 'gift-effect-canvas'
  thumbnail.dataset.format = info.fusion ? 'vapx' : 'vap'
  thumbnail.setAttribute('aria-hidden', 'true')
  const thumbnailContext = thumbnail === canvas ? null : thumbnail.getContext('2d')
  if (thumbnail !== canvas && !thumbnailContext) throw new Error('钻粉卡片动画绘制不可用')
  const limit = quality === 'low' ? 192 : quality === 'high' ? 640 : 384
  const scale = Math.min(1, limit / Math.max(info.width, info.height))
  canvas.width = Math.max(1, Math.round(info.width * scale))
  canvas.height = Math.max(1, Math.round(info.height * scale))
  let renderer: ReturnType<typeof createRenderer> | undefined
  let frame = 0
  let frameIsVideo = false
  let content: AnimationBounds | null = null
  const sampler = document.createElement('canvas')
  sampler.width = 96; sampler.height = Math.max(1, Math.min(192, Math.round(96 * info.height / info.width)))
  const sample = payload.giftKind === 'diamond' ? sampler.getContext('2d', { willReadFrequently: true }) : null
  const materialBounds = new Map<string, AnimationBounds>()
  if (sample) for (const [id, image] of materials) {
    sample.clearRect(0, 0, sampler.width, sampler.height)
    sample.drawImage(image, 0, 0, sampler.width, sampler.height)
    const bounds = alphaContentBounds(sample.getImageData(0, 0, sampler.width, sampler.height).data, sampler.width, sampler.height, 1, 1, 3)
    if (bounds) materialBounds.set(id, bounds)
  }
  const measure = (): void => {
    if (!sample) return
    sample.drawImage(video, ...info.alpha, 0, 0, sampler.width, sampler.height)
    let bounds = alphaContentBounds(sample.getImageData(0, 0, sampler.width, sampler.height).data, sampler.width, sampler.height, info.width, info.height)
    const index = Math.min((info.fusion?.frameCount || 1) - 1, Math.floor((video.currentTime + .0001) * (info.fusion?.fps || 1)))
    for (const placement of info.fusion?.frames.get(index) || []) {
      const b = materialBounds.get(placement.sourceId) || [0, 0, 1, 1]
      const [x, y, w, h] = placement.rect
      bounds = unionAnimationBounds(bounds, [x + b[0]! * w, y + b[1]! * h, b[2]! * w, b[3]! * h])
    }
    if (bounds) {
      // 主体完整且居中，限制初始粒子阶段的放大倍率；向外立即容纳，向内平滑收紧。
      const width = Math.max(bounds[2], info.width * .3), height = Math.max(bounds[3], info.height * .4)
      bounds = [Math.max(0, Math.min(info.width - width, bounds[0] + (bounds[2] - width) / 2)),
        Math.max(0, Math.min(info.height - height, bounds[1] + (bounds[3] - height) / 2)), width, height]
      const expanded = unionAnimationBounds(content, bounds)
      content = expanded.map((value, i) => value + (bounds![i]! - value) * .15) as AnimationBounds
    }
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = (): void => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      video.onloadeddata = () => { signal.removeEventListener('abort', abort); resolve() }
      video.onerror = () => { signal.removeEventListener('abort', abort); reject(new Error('礼物视频加载失败')) }
      video.src = blobUrl
    })
    signal.throwIfAborted()
    if (video.videoWidth !== info.videoWidth || video.videoHeight !== info.videoHeight ||
        !Number.isFinite(video.duration) || video.duration <= 0 || video.duration > MAX_GIFT_VIDEO_SECONDS) throw new Error('礼物视频与透明信息不匹配')
    renderer = createRenderer(canvas, info, materials)
    await new Promise<void>((resolve, reject) => {
      const abort = (): void => reject(signal.reason)
      const finish = (): void => { signal.removeEventListener('abort', abort); resolve() }
      signal.addEventListener('abort', abort, { once: true })
      video.onended = finish
      video.onerror = () => { signal.removeEventListener('abort', abort); reject(new Error('礼物视频播放失败')) }
      const draw = (_now?: number, metadata?: VideoFrameCallbackMetadata): void => {
        if (signal.aborted || video.ended) return
        try {
          if (video.readyState >= 2) {
            measure()
            renderer!.draw(video, metadata?.mediaTime ?? video.currentTime)
            if (thumbnailContext) {
              const [x, y, width, height] = content || [0, 0, info.width, info.height]
              const scaleX = canvas.width / info.width, scaleY = canvas.height / info.height
              const factor = Math.min(scale, Math.max(96, 64 * devicePixelRatio) / Math.max(width, height))
              const w = Math.max(1, Math.round(width * factor)), h = Math.max(1, Math.round(height * factor))
              if (thumbnail.width !== w) thumbnail.width = w
              if (thumbnail.height !== h) thumbnail.height = h
              thumbnailContext.clearRect(0, 0, w, h)
              thumbnailContext.drawImage(canvas, x * scaleX, y * scaleY, width * scaleX, height * scaleY, 0, 0, w, h)
            }
            publish(canvas, thumbnail)
          }
          frameIsVideo = 'requestVideoFrameCallback' in video
          frame = frameIsVideo ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw)
        } catch (error) { signal.removeEventListener('abort', abort); reject(error) }
      }
      void video.play().then(() => draw(), error => { signal.removeEventListener('abort', abort); reject(error) })
    })
  } finally {
    publish(null)
    video.onloadeddata = null; video.onerror = null; video.onended = null
    if (frameIsVideo) video.cancelVideoFrameCallback(frame)
    else cancelAnimationFrame(frame)
    video.pause(); video.removeAttribute('src'); video.load()
    URL.revokeObjectURL(blobUrl)
    renderer?.dispose()
    canvas.width = canvas.height = 1
    thumbnail.width = thumbnail.height = 1
    sampler.width = sampler.height = 1
  }
}

interface GiftEffectEntry {
  element: HTMLElement | null
  host?: HTMLElement
  key?: object
  payload: DanmakuPayload
  ready: boolean
}

interface ActiveGiftEffect {
  key: object
  identity: string
  preferences: string
  controller: AbortController
  element: HTMLElement | null
  host: HTMLElement | null
  frame: HTMLCanvasElement | null
  thumbnail: HTMLCanvasElement | null
}

/** 同时至多一个效果；同一礼物不会因补价、连击或切换画质重复播放。 */
export class OfficialGiftEffects {
  private attempted = new WeakMap<object, Set<string>>()
  private active: ActiveGiftEffect | null = null

  get frame(): HTMLCanvasElement | null { return this.active?.frame ?? null }

  private attachThumbnail(effect: ActiveGiftEffect): void {
    if (!effect.host || !effect.thumbnail) return
    effect.host.appendChild(effect.thumbnail)
    effect.host.parentElement?.classList.add('is-playing')
  }

  private updateTarget(effect: ActiveGiftEffect, element: HTMLElement | null, host: HTMLElement | null): void {
    if (effect.element !== element) {
      if (effect.element) delete effect.element.dataset.effectActive
      if (element) element.dataset.effectActive = 'true'
      effect.element = element
    }
    if (effect.host === host) return
    effect.host?.parentElement?.classList.remove('is-playing')
    effect.thumbnail?.remove()
    effect.host = host
    this.attachThumbnail(effect)
  }

  update(entries: readonly GiftEffectEntry[], config: AppConfig, motionAllowed: boolean): void {
    const preferences = `${config.giftSvgaEnabled}:${config.giftAnimationQuality}`
    if (!config.giftOfficialAnimation || !motionAllowed || document.hidden || (this.active && this.active.preferences !== preferences)) {
      this.stop()
      return
    }
    const active = this.active
    if (active) {
      if (active.controller.signal.aborted) return
      const current = entries.find(entry => entry.ready && (entry.key ?? entry.element) === active.key &&
        giftEffectIdentity(entry.payload, giftEffectSources(entry.payload, config)[0]?.url || '') === active.identity)
      this.updateTarget(active, current?.element ?? null, current?.host ?? current?.element?.querySelector<HTMLElement>('.gift-effect-host') ?? null)
      return
    }
    for (const entry of entries) {
      const key = entry.key ?? entry.element
      if (!key || !entry.ready) continue
      const sources = giftEffectSources(entry.payload, config)
      if (!sources.length) continue
      const identity = giftEffectIdentity(entry.payload, sources[0]!.url)
      const played = this.attempted.get(key) || new Set<string>()
      if (played.has(identity)) continue
      played.add(identity); this.attempted.set(key, played)
      const controller = new AbortController()
      const effect: ActiveGiftEffect = { key, identity, preferences, controller, element: null, host: null, frame: null, thumbnail: null }
      this.active = effect
      this.updateTarget(effect, entry.element, entry.host ?? entry.element?.querySelector<HTMLElement>('.gift-effect-host') ?? null)
      const publish: PublishGiftFrame = (frame, thumbnail = frame) => {
        if ((frame && controller.signal.aborted) || (effect.frame === frame && effect.thumbnail === thumbnail)) return
        effect.frame = frame
        effect.thumbnail?.remove()
        effect.thumbnail = thumbnail
        if (thumbnail) this.attachThumbnail(effect)
        else effect.host?.parentElement?.classList.remove('is-playing')
      }
      const timer = setTimeout(() => controller.abort(), 35_000)
      void (async () => {
        for (const source of sources) {
          if (controller.signal.aborted) break
          try {
            if (source.format === 'svga') {
              const { playSvga } = await import('./svgaEffects')
              controller.signal.throwIfAborted()
              await playSvga(source.url, controller.signal, config.giftAnimationQuality, publish)
            } else await playVap(source.url, controller.signal, config.giftAnimationQuality, entry.payload, publish)
            break
          } catch { /* 降级至同一效果的可用素材，全部失败时保留礼物图。 */ }
        }
      })().finally(() => {
        clearTimeout(timer)
        this.updateTarget(effect, null, null)
        if (this.active === effect) this.active = null
      })
      break
    }
  }

  stop(): void {
    const effect = this.active
    if (!effect) return
    effect.frame = null
    this.updateTarget(effect, null, null)
    effect.controller.abort()
  }
  clear(): void { this.stop(); this.attempted = new WeakMap() }
}
