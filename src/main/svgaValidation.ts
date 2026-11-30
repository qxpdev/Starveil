import { inflate, inflateRaw } from 'node:zlib'
import { promisify } from 'node:util'
import { MAX_GIFT_VIDEO_BYTES, MAX_GIFT_VIDEO_SECONDS } from '../shared/vap'

export const MAX_SVGA_INFLATED_BYTES = 32 * 1024 * 1024
const MAX_SVGA_PIXELS = 16_777_216
const MAX_SVGA_IMAGES = 128
const MAX_SVGA_SPRITES = 256
const MAX_SVGA_FRAME_ENTRIES = 65_536
const inflateAsync = promisify(inflate)
const inflateRawAsync = promisify(inflateRaw)
function invalid(): never { throw new Error('SVGA 礼物动画无效或超过播放限制') }

export interface SvgaLegacyData {
  format: 'svga1'
  movie: { viewBox: { width: number; height: number }; fps: number; frames: number }
  sprites: Record<string, unknown>[]
  images: Record<string, string>
}

function movieParams(width: number, height: number, fps: number, frames: number): void {
  if (![width, height].every(n => Number.isFinite(n) && n > 0 && n <= 4096) || width * height > 8_388_608 ||
      !Number.isInteger(fps) || fps < 1 || fps > 60 || !Number.isInteger(frames) || frames < 1 ||
      frames / fps > MAX_GIFT_VIDEO_SECONDS) invalid()
}

function safeImageKey(value: unknown): value is string {
  return typeof value === 'string' && /^[\w .-]{1,256}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value)
}

/** 在浏览器图片解码前限制实际像素，不相信压缩后的字节数。 */
function imagePixels(data: Buffer): number {
  let width = 0, height = 0
  if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
      data.toString('ascii', 12, 16) === 'IHDR') {
    width = data.readUInt32BE(16); height = data.readUInt32BE(20)
  } else if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2
    while (offset + 4 <= data.length) {
      if (data[offset++] !== 0xff) invalid()
      while (data[offset] === 0xff) offset++
      const marker = data[offset++]
      if (marker === 0xd9 || marker === 0xda) break
      if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue
      if (offset + 2 > data.length) invalid()
      const length = data.readUInt16BE(offset)
      if (length < 2 || offset + length > data.length) invalid()
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8) invalid()
        height = data.readUInt16BE(offset + 3); width = data.readUInt16BE(offset + 5); break
      }
      offset += length
    }
  } else if (data.length >= 30 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') {
    const kind = data.toString('ascii', 12, 16)
    if (kind === 'VP8X') {
      width = data.readUIntLE(24, 3) + 1; height = data.readUIntLE(27, 3) + 1
    } else if (kind === 'VP8 ' && data.toString('hex', 23, 26) === '9d012a') {
      width = data.readUInt16LE(26) & 0x3fff; height = data.readUInt16LE(28) & 0x3fff
    } else if (kind === 'VP8L' && data[20] === 0x2f) {
      const bits = data.readUInt32LE(21)
      width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1
    }
  }
  if (!width || !height || width > 4096 || height > 4096 || width * height > 8_388_608) invalid()
  return width * height
}

/** 只读取校验需要的 protobuf 字段；每次跳过都校验边界和总字段数量。 */
class ProtoReader {
  offset = 0
  constructor(readonly data: Buffer, private readonly budget: { left: number }) {}
  get done(): boolean { return this.offset === this.data.length }
  uint(): number {
    let result = 0, multiplier = 1
    for (let count = 0; count < 10; count++) {
      if (this.offset >= this.data.length) invalid()
      const byte = this.data[this.offset++]
      result += (byte & 127) * multiplier
      if (!Number.isSafeInteger(result)) invalid()
      if (!(byte & 128)) return result
      multiplier *= 128
    }
    return invalid()
  }
  tag(): [number, number] {
    if (--this.budget.left < 0) invalid()
    const tag = this.uint()
    if (tag < 8 || tag > 0xffffffff) invalid()
    return [Math.floor(tag / 8), tag & 7]
  }
  bytes(wire: number): Buffer {
    if (wire !== 2) invalid()
    const length = this.uint(), end = this.offset + length
    if (end > this.data.length) invalid()
    const result = this.data.subarray(this.offset, end); this.offset = end
    return result
  }
  float(wire: number): number {
    if (wire !== 5 || this.offset + 4 > this.data.length) invalid()
    const result = this.data.readFloatLE(this.offset); this.offset += 4; return result
  }
  skip(wire: number): void {
    if (wire === 0) { this.uint(); return }
    if (wire === 2) { this.bytes(wire); return }
    if (wire !== 1 && wire !== 5) invalid()
    this.offset += wire === 1 ? 8 : 4
    if (this.offset > this.data.length) invalid()
  }
  child(data: Buffer): ProtoReader { return new ProtoReader(data, this.budget) }
}

function validateFrame(reader: ProtoReader, shapes: { count: number }): void {
  let frameShapes = 0
  while (!reader.done) {
    const [field, wire] = reader.tag()
    if (field === 5) {
      if (++frameShapes > 128 || ++shapes.count > 16_384) invalid()
      const shape = reader.child(reader.bytes(wire))
      while (!shape.done) {
        const [key, type] = shape.tag()
        if ([2, 3, 4, 10, 11].includes(key)) {
          const args = shape.child(shape.bytes(type))
          while (!args.done) {
            const [part, encoding] = args.tag()
            if (key === 2 && part === 1) {
              if (args.bytes(encoding).length > 16_384) invalid()
            } else args.skip(encoding)
          }
        } else shape.skip(type)
      }
    } else if (field === 2 || field === 3) {
      const numbers = reader.child(reader.bytes(wire))
      while (!numbers.done) { const [, type] = numbers.tag(); numbers.skip(type) }
    } else if (field === 4) {
      if (reader.bytes(wire).length > 16_384) invalid()
    } else reader.skip(wire)
  }
}

function validateV2(data: Buffer): void {
  const movie = new ProtoReader(data, { left: 150_000 })
  let hasParams = false, images = 0, pixels = 0, sprites = 0, frameEntries = 0, frames = 0, longestSprite = 0
  const imageKeys = new Set<string>()
  const shapes = { count: 0 }
  while (!movie.done) {
    const [field, wire] = movie.tag()
    if (field === 2) {
      if (hasParams) invalid()
      hasParams = true
      const params = movie.child(movie.bytes(wire))
      let width = 0, height = 0, fps = 0
      while (!params.done) {
        const [key, type] = params.tag()
        if (key === 1) width = params.float(type)
        else if (key === 2) height = params.float(type)
        else if (key === 3 || key === 4) {
          if (type !== 0) invalid()
          const value = params.uint()
          if (key === 3) fps = value; else frames = value
        } else params.skip(type)
      }
      movieParams(width, height, fps, frames)
    } else if (field === 3) {
      if (++images > MAX_SVGA_IMAGES) invalid()
      const entry = movie.child(movie.bytes(wire))
      let image: Buffer | undefined
      let imageKey = ''
      while (!entry.done) {
        const [key, type] = entry.tag()
        if (key === 1) imageKey = entry.bytes(type).toString('utf8')
        else if (key === 2) { if (image) invalid(); image = entry.bytes(type) }
        else entry.skip(type)
      }
      if (!image || !safeImageKey(imageKey) || imageKeys.has(imageKey)) invalid()
      imageKeys.add(imageKey)
      pixels += imagePixels(image)
      if (pixels > MAX_SVGA_PIXELS) invalid()
    } else if (field === 4) {
      if (++sprites > MAX_SVGA_SPRITES) invalid()
      const sprite = movie.child(movie.bytes(wire))
      let count = 0
      while (!sprite.done) {
        const [key, type] = sprite.tag()
        if (key === 2) {
          if (++count > 900 || ++frameEntries > MAX_SVGA_FRAME_ENTRIES) invalid()
          const frame = sprite.bytes(type)
          if (frame.length > 64 * 1024) invalid()
          validateFrame(sprite.child(frame), shapes)
        } else sprite.skip(type)
      }
      longestSprite = Math.max(longestSprite, count)
    } else movie.skip(wire)
  }
  if (!hasParams || !sprites || !frameEntries || longestSprite > frames) invalid()
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let result = value
  for (let i = 0; i < 8; i++) result = result & 1 ? 0xedb88320 ^ (result >>> 1) : result >>> 1
  return result >>> 0
})
function crc32(data: Buffer): number {
  let result = 0xffffffff
  for (const byte of data) result = crcTable[(result ^ byte) & 255] ^ (result >>> 8)
  return (result ^ 0xffffffff) >>> 0
}

/** ZIP v1 只在内存解压。先验证中央目录的预算，再逐项限制真实解压输出并校验 CRC。 */
async function unzipLegacy(data: Buffer, signal?: AbortSignal): Promise<Map<string, Buffer>> {
  let end = -1
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65_557); i--) {
    if (data.readUInt32LE(i) === 0x06054b50 && i + 22 + data.readUInt16LE(i + 20) === data.length) { end = i; break }
  }
  if (end < 0 || data.readUInt16LE(end + 4) || data.readUInt16LE(end + 6)) invalid()
  const count = data.readUInt16LE(end + 10), directorySize = data.readUInt32LE(end + 12), start = data.readUInt32LE(end + 16)
  if (!count || count > MAX_SVGA_IMAGES + 16 || data.readUInt16LE(end + 8) !== count || start + directorySize !== end) invalid()
  const result = new Map<string, Buffer>()
  let cursor = start, declaredBytes = 0
  const entries: { name: string; method: number; compressed: Buffer; size: number; crc: number }[] = []
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || data.readUInt32LE(cursor) !== 0x02014b50) invalid()
    const flags = data.readUInt16LE(cursor + 8), method = data.readUInt16LE(cursor + 10)
    const crc = data.readUInt32LE(cursor + 16), compressedSize = data.readUInt32LE(cursor + 20), size = data.readUInt32LE(cursor + 24)
    const nameSize = data.readUInt16LE(cursor + 28), extraSize = data.readUInt16LE(cursor + 30), commentSize = data.readUInt16LE(cursor + 32)
    const offset = data.readUInt32LE(cursor + 42), next = cursor + 46 + nameSize + extraSize + commentSize
    if (next > end || flags & ~0x080e || ![0, 8].includes(method) || data.readUInt16LE(cursor + 34) ||
        !nameSize || nameSize > 256 || size > MAX_GIFT_VIDEO_BYTES || (declaredBytes += size) > MAX_SVGA_INFLATED_BYTES) invalid()
    const nameBytes = data.subarray(cursor + 46, cursor + 46 + nameSize), name = nameBytes.toString('utf8')
    // 官方 v1 素材使用平面目录；拒绝路径、重复名称和 ZIP64，避免多义解析。
    if (!/^[\w .-]+$/.test(name) || name === '.' || name === '..' || entries.some(entry => entry.name === name) ||
        offset + 30 > start || data.readUInt32LE(offset) !== 0x04034b50 || data.readUInt16LE(offset + 6) !== flags ||
        data.readUInt16LE(offset + 8) !== method || data.readUInt16LE(offset + 26) !== nameSize) invalid()
    const payloadStart = offset + 30 + nameSize + data.readUInt16LE(offset + 28)
    if (payloadStart + compressedSize > start || !data.subarray(offset + 30, offset + 30 + nameSize).equals(nameBytes)) invalid()
    if (!(flags & 8) && (data.readUInt32LE(offset + 14) !== crc || data.readUInt32LE(offset + 18) !== compressedSize || data.readUInt32LE(offset + 22) !== size)) invalid()
    entries.push({ name, method, compressed: data.subarray(payloadStart, payloadStart + compressedSize), size, crc })
    cursor = next
  }
  if (cursor !== end) invalid()
  for (const entry of entries) {
    signal?.throwIfAborted()
    const content = entry.method === 0 ? entry.compressed : await inflateRawAsync(entry.compressed, { maxOutputLength: Math.max(1, entry.size) })
    signal?.throwIfAborted()
    if (content.length !== entry.size || crc32(content) !== entry.crc) invalid()
    result.set(entry.name, content)
  }
  return result
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : invalid()
}

function validateFrameValues(value: unknown): void {
  const queue: [unknown, number][] = [[value, 0]]
  let count = 0
  while (queue.length) {
    const [item, depth] = queue.pop()!
    if (++count > 100_000 || depth > 16) invalid()
    if (typeof item === 'number' && (!Number.isFinite(item) || Math.abs(item) > 1_000_000)) invalid()
    if (typeof item === 'string' && item.length > 16_384) invalid()
    if (item && typeof item === 'object') {
      const values = Object.values(item)
      if (values.length > 1024) invalid()
      for (const child of values) queue.push([child, depth + 1])
    }
  }
}

async function legacyData(data: Buffer, signal?: AbortSignal): Promise<SvgaLegacyData> {
  const files = await unzipLegacy(data, signal), spec = files.get('movie.spec')
  if (!spec || spec.length > 2 * 1024 * 1024) invalid()
  const source = record(JSON.parse(spec.toString('utf8'))), movie = record(source.movie), viewBox = record(movie.viewBox)
  const width = Number(viewBox.width), height = Number(viewBox.height), fps = Number(movie.fps), frames = Number(movie.frames)
  movieParams(width, height, fps, frames)
  const entries = Object.entries(record(source.images))
  if (entries.length > MAX_SVGA_IMAGES || !Array.isArray(source.sprites) || !source.sprites.length || source.sprites.length > MAX_SVGA_SPRITES) invalid()
  const images: Record<string, string> = Object.create(null)
  let pixels = 0, frameEntries = 0
  for (const [key, value] of entries) {
    if (!safeImageKey(key) || !safeImageKey(value)) invalid()
    const image = files.get(value) || files.get(value + '.png') || files.get(value + '.jpg') || files.get(value + '.jpeg') || files.get(value + '.webp')
    if (!image) invalid()
    pixels += imagePixels(image)
    if (pixels > MAX_SVGA_PIXELS) invalid()
    images[key] = image.toString('base64')
  }
  const sprites = source.sprites.map(value => {
    const sprite = record(value)
    if (!safeImageKey(sprite.imageKey) || !Array.isArray(sprite.frames) ||
        sprite.frames.length > frames || (frameEntries += sprite.frames.length) > MAX_SVGA_FRAME_ENTRIES) invalid()
    validateFrameValues(sprite.frames)
    return { imageKey: sprite.imageKey, frames: sprite.frames }
  })
  if (!frameEntries) invalid()
  return { format: 'svga1', movie: { viewBox: { width, height }, fps, frames }, images, sprites }
}

/** v1 转换成受限 JSON，v2 在有界解压和元数据校验后保留原始数据供 Worker 解码。 */
export async function prepareSvgaBytes(bytes: ArrayBuffer, signal?: AbortSignal): Promise<ArrayBuffer> {
  signal?.throwIfAborted()
  if (bytes.byteLength < 4 || bytes.byteLength > MAX_GIFT_VIDEO_BYTES) invalid()
  const data = Buffer.from(bytes)
  if (data.readUInt32LE(0) === 0x04034b50) {
    const serialized = Buffer.from(JSON.stringify(await legacyData(data, signal)))
    if (serialized.length > MAX_GIFT_VIDEO_BYTES) invalid()
    return Uint8Array.from(serialized).buffer
  }
  const inflated = await inflateAsync(data, { maxOutputLength: MAX_SVGA_INFLATED_BYTES })
  signal?.throwIfAborted()
  validateV2(inflated)
  return bytes
}
