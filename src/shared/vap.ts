/** VAP 的透明区域保存在 MP4 vapc box 中；不猜测左右分屏，也不把黑色当透明色。 */
export interface VapInfo {
  width: number
  height: number
  videoWidth: number
  videoHeight: number
  rgb: [number, number, number, number]
  alpha: [number, number, number, number]
  duration: number
  fusion?: VapFusionInfo
}

export interface VapFusionSource {
  id: string
  type: 'img' | 'txt'
  tag: string
  width: number
  height: number
}

export interface VapFusionPlacement {
  sourceId: string
  z: number
  rect: [number, number, number, number]
  mask: [number, number, number, number]
}

export interface VapFusionInfo {
  fps: number
  frameCount: number
  sources: readonly VapFusionSource[]
  frames: ReadonlyMap<number, readonly VapFusionPlacement[]>
}

export const MAX_GIFT_VIDEO_BYTES = 16 * 1024 * 1024
export const MAX_GIFT_VIDEO_SECONDS = 15

/** 同时核验声明大小和实际字节数，服务端缺少或误报 Content-Length 也不能无限占用内存。 */
export async function readGiftVideoBytes(response: Response): Promise<ArrayBuffer> {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_GIFT_VIDEO_BYTES) {
    await response.body?.cancel()
    throw new Error('礼物动画不可用或超过单项限制')
  }
  const reader = response.body.getReader(), chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.byteLength
      if (size > MAX_GIFT_VIDEO_BYTES) throw new Error('礼物动画超过单项限制')
      chunks.push(next.value)
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes.buffer
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function dimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4096
}

function frame(value: unknown, width: number, height: number): value is VapInfo['rgb'] {
  return Array.isArray(value) && value.length === 4 && value.every(n => Number.isInteger(n) && n >= 0) &&
    value[2] > 0 && value[3] > 0 && value[0] + value[2] <= width && value[1] + value[3] <= height
}

/** VAPX 的动态材料必须显式给出每帧位置和遮罩；不补造缺失帧，也不推测旋转。 */
function parseFusionInfo(data: Record<string, unknown>, info: VapInfo, fps: number, frameCount: number): VapFusionInfo | null {
  const rawSources = data.src, rawFrames = data.frame
  if (!Array.isArray(rawSources) || !rawSources.length || rawSources.length > 8 ||
    !Array.isArray(rawFrames) || !rawFrames.length || rawFrames.length > frameCount) return null
  const sources: VapFusionSource[] = []
  const sourceIds = new Set<string>()
  let pixels = 0
  for (const raw of rawSources) {
    const source = record(raw)
    const { srcId, srcType, srcTag, w, h } = source
    if (typeof srcId !== 'string' || !/^\d{1,18}$/.test(srcId) || sourceIds.has(srcId) ||
      (srcType !== 'txt' && srcType !== 'img') || typeof srcTag !== 'string' || !/^[A-Za-z][\w:-]{0,63}$/.test(srcTag) ||
      source.fitType !== 'fitXY' || source.loadType !== (srcType === 'txt' ? 'local' : 'net') ||
      !dimension(w) || !dimension(h)) return null
    pixels += w * h
    if (pixels > 2 * 1024 * 1024) return null
    sourceIds.add(srcId)
    sources.push({ id: srcId, type: srcType, tag: srcTag, width: w, height: h })
  }
  const frames = new Map<number, VapFusionPlacement[]>()
  const usedSources = new Set<string>()
  for (const raw of rawFrames) {
    const entry = record(raw)
    const index = entry.i
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= frameCount || frames.has(index) ||
      !Array.isArray(entry.obj) || entry.obj.length > 8) return null
    const placements: VapFusionPlacement[] = []
    const seen = new Set<string>()
    for (const rawPlacement of entry.obj) {
      const placement = record(rawPlacement)
      const { srcId, z } = placement
      if (typeof srcId !== 'string' || !sourceIds.has(srcId) || seen.has(srcId) ||
        typeof z !== 'number' || !Number.isInteger(z) || z < 0 || z > 65535 || placement.mt !== 0 ||
        !frame(placement.frame, info.width, info.height) || !frame(placement.mFrame, info.videoWidth, info.videoHeight)) return null
      seen.add(srcId); usedSources.add(srcId)
      placements.push({ sourceId: srcId, z, rect: [...placement.frame], mask: [...placement.mFrame] })
    }
    frames.set(index, placements.sort((a, b) => a.z - b.z))
  }
  // 声明却从未使用的材料意味着未支持或损坏的数据，不把它当已完成的合成效果。
  if (usedSources.size !== sourceIds.size) return null
  return { fps, frameCount, sources, frames: new Map([...frames].sort((a, b) => a[0] - b[0])) }
}

export function parseVapInfo(buffer: ArrayBuffer): VapInfo | null {
  if (buffer.byteLength > MAX_GIFT_VIDEO_BYTES) return null
  const view = new DataView(buffer)
  const decoder = new TextDecoder()
  let offset = 0
  while (offset + 8 <= view.byteLength) {
    let size = view.getUint32(offset), header = 8
    const type = decoder.decode(new Uint8Array(buffer, offset + 4, 4))
    if (size === 1) {
      if (offset + 16 > view.byteLength) return null
      size = view.getUint32(offset + 8) * 2 ** 32 + view.getUint32(offset + 12)
      header = 16
    } else if (size === 0) size = view.byteLength - offset
    if (!Number.isSafeInteger(size) || size < header || offset + size > view.byteLength) return null
    if (type === 'vapc') {
      if (size - header > 128 * 1024) return null
      try {
        const data = record(JSON.parse(decoder.decode(new Uint8Array(buffer, offset + header, size - header))))
        const info = record(data.info)
        const vapx = Number(info.isVapx ?? 0)
        if (![1, 2].includes(Number(info.v)) || ![0, 1].includes(vapx) || Number(info.orien || 0) !== 0 ||
          vapx === 1 && Number(info.v) !== 2) return null
        const { w, h, videoW, videoH, fps, f } = info
        if (!dimension(w) || !dimension(h) || !dimension(videoW) || !dimension(videoH) ||
            videoW * videoH > 8_388_608 || typeof fps !== 'number' || fps <= 0 || fps > 60 ||
            typeof f !== 'number' || !Number.isInteger(f) || f <= 0 || f / fps > MAX_GIFT_VIDEO_SECONDS ||
            !frame(info.rgbFrame, videoW, videoH) || !frame(info.aFrame, videoW, videoH)) return null
        const parsed: VapInfo = { width: w, height: h, videoWidth: videoW, videoHeight: videoH,
          rgb: info.rgbFrame, alpha: info.aFrame, duration: f / fps }
        if (vapx === 1) {
          const fusion = parseFusionInfo(data, parsed, fps, f)
          if (!fusion) return null
          parsed.fusion = fusion
        }
        return parsed
      } catch { return null }
    }
    offset += size
  }
  return null
}
