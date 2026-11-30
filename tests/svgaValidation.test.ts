import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, deflateSync } from 'node:zlib'
import { MAX_SVGA_INFLATED_BYTES, prepareSvgaBytes } from '../src/main/svgaValidation'
import { MAX_GIFT_VIDEO_BYTES } from '../src/shared/vap'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ocAAAAASUVORK5CYII=', 'base64')
const array = (data: Buffer): ArrayBuffer => Uint8Array.from(data).buffer
const uint = (n: number): Buffer => {
  const out: number[] = []
  do { const next = n % 128; n = Math.floor(n / 128); out.push(next | (n ? 128 : 0)) } while (n)
  return Buffer.from(out)
}
const field = (key: number, data: Buffer): Buffer => Buffer.concat([uint(key * 8 + 2), uint(data.length), data])
const integer = (key: number, value: number): Buffer => Buffer.concat([uint(key * 8), uint(value)])
const float = (key: number, value: number): Buffer => {
  const data = Buffer.alloc(4); data.writeFloatLE(value)
  return Buffer.concat([uint(key * 8 + 5), data])
}
function v2({ width = 320, height = 680, fps = 10, frames = 40, image = png, frame = Buffer.alloc(0) } = {}): Buffer {
  return Buffer.concat([
    field(1, Buffer.from('2.0')),
    field(2, Buffer.concat([float(1, width), float(2, height), integer(3, fps), integer(4, frames)])),
    field(3, Buffer.concat([field(1, Buffer.from('gift')), field(2, image)])),
    field(4, Buffer.concat([field(1, Buffer.from('gift')), field(2, frame)]))
  ])
}
function checksum(data: Buffer): number {
  let value = 0xffffffff
  for (const byte of data) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  }
  return (value ^ 0xffffffff) >>> 0
}
function zip(entries: [string, Buffer][]): Buffer {
  const locals: Buffer[] = [], directory: Buffer[] = []
  let offset = 0
  for (const [filename, source] of entries) {
    const name = Buffer.from(filename), compressed = deflateRawSync(source), crc = checksum(source)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8)
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(source.length, 22); local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10)
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(source.length, 24)
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42)
    locals.push(local, name, compressed); directory.push(central, name)
    offset += local.length + name.length + compressed.length
  }
  const dir = Buffer.concat(directory), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dir, end])
}
const spec = (patch: Record<string, unknown> = {}): Buffer => Buffer.from(JSON.stringify({
  ver: '1.0', movie: { viewBox: { width: 320, height: 680 }, fps: 10, frames: 40 },
  images: { gift: 'gift' }, sprites: [{ imageKey: 'gift', frames: [{ alpha: 1, transform: { a: 1, d: 1 } }] }], ...patch
}))

test('SVGA v2 在校验元数据和内嵌图片后原样返回，交给播放 Worker 解码', async () => {
  const input = array(deflateSync(v2()))
  assert.equal(await prepareSvgaBytes(input), input)
})

test('SVGA v2 拒绝解压炸弹、截断压缩数据和超出传输预算的文件', async () => {
  const overflow = deflateSync(Buffer.alloc(MAX_SVGA_INFLATED_BYTES + 1))
  await assert.rejects(prepareSvgaBytes(array(overflow)))
  const valid = deflateSync(v2())
  await assert.rejects(prepareSvgaBytes(array(valid.subarray(0, valid.length - 4))))
  await assert.rejects(prepareSvgaBytes(new ArrayBuffer(MAX_GIFT_VIDEO_BYTES + 1)), /限制/)
})

test('SVGA v2 拒绝超限尺寸、帧率、时长及危险图片像素', async () => {
  const largeImage = Buffer.from(png); largeImage.writeUInt32BE(16_384, 16)
  for (const input of [v2({ width: 5000 }), v2({ height: Infinity }), v2({ fps: 61 }), v2({ frames: 151 }), v2({ image: largeImage })]) {
    await assert.rejects(prepareSvgaBytes(array(deflateSync(input))), /限制/)
  }
})

test('SVGA v2 拒绝越界 protobuf、重复参数及不完整内容', async () => {
  for (const input of [Buffer.from([0x12, 0x80]), Buffer.concat([v2(), field(2, Buffer.alloc(0))]), field(1, Buffer.from('2.0'))]) {
    await assert.rejects(prepareSvgaBytes(array(deflateSync(input))), /限制/)
  }
})

test('SVGA v2 限制帧内形状数量，防止小体积字段产生海量渲染对象', async () => {
  const denseFrame = Buffer.concat(Array.from({ length: 129 }, () => field(5, Buffer.alloc(0))))
  await assert.rejects(prepareSvgaBytes(array(deflateSync(v2({ frame: denseFrame })))), /限制/)
  const path = field(5, field(2, field(1, Buffer.alloc(16_385, 0x4d))))
  await assert.rejects(prepareSvgaBytes(array(deflateSync(v2({ frame: path })))), /限制/)
})

test('斗鱼 SVGA v1 ZIP 转换为原始帧和内嵌图片 JSON，不需要渲染进程解压 ZIP', async () => {
  const output = await prepareSvgaBytes(array(zip([['movie.spec', spec()], ['gift.png', png]])))
  const result = JSON.parse(Buffer.from(output).toString())
  assert.equal(result.format, 'svga1')
  assert.deepEqual(result.movie, { viewBox: { width: 320, height: 680 }, fps: 10, frames: 40 })
  assert.deepEqual(Buffer.from(result.images.gift, 'base64'), png)
  assert.deepEqual(result.sprites[0].frames, [{ alpha: 1, transform: { a: 1, d: 1 } }])
})

test('SVGA v1 拒绝截断 ZIP、重复名称、路径名和缺失引用图片', async () => {
  const valid = zip([['movie.spec', spec()], ['gift.png', png]])
  for (const data of [
    valid.subarray(0, valid.length - 5),
    zip([['movie.spec', spec()], ['movie.spec', spec()]]),
    zip([['../movie.spec', spec()], ['gift.png', png]]),
    zip([['movie.spec', spec()]])
  ]) await assert.rejects(prepareSvgaBytes(array(data)), /限制/)
})

test('SVGA v1 检查中央目录、真实解压长度和 CRC，不能靠虚报大小绕过预算', async () => {
  const source = zip([['movie.spec', spec()], ['gift.png', png]])
  const directory = source.readUInt32LE(source.length - 6)
  const corruptCrc = Buffer.from(source)
  const oldCrc = corruptCrc.readUInt32LE(14)
  corruptCrc.writeUInt32LE((oldCrc + 1) >>> 0, 14); corruptCrc.writeUInt32LE((oldCrc + 1) >>> 0, directory + 16)
  await assert.rejects(prepareSvgaBytes(array(corruptCrc)), /限制/)
  for (const size of [1, MAX_GIFT_VIDEO_BYTES + 1]) {
    const declared = Buffer.from(source)
    declared.writeUInt32LE(size, 22); declared.writeUInt32LE(size, directory + 24)
    await assert.rejects(prepareSvgaBytes(array(declared)))
  }
})

test('SVGA v1 校验时长、图片像素、帧数和嵌套值，取消请求不继续解压', async () => {
  const badImage = Buffer.from(png); badImage.writeUInt32BE(8192, 20)
  const source = (movie: Buffer, image = png): ArrayBuffer => array(zip([['movie.spec', movie], ['gift.png', image]]))
  await assert.rejects(prepareSvgaBytes(source(spec(), badImage)), /限制/)
  await assert.rejects(prepareSvgaBytes(source(spec({ movie: { viewBox: { width: 320, height: 680 }, fps: 10, frames: 151 } }))), /限制/)
  await assert.rejects(prepareSvgaBytes(source(spec({ sprites: [{ imageKey: 'gift', frames: Array.from({ length: 41 }, () => ({})) }] }))), /限制/)
  await assert.rejects(prepareSvgaBytes(source(spec({ sprites: [{ imageKey: 'gift', frames: [{ transform: { a: 1e20 } }] }] }))), /限制/)
  await assert.rejects(prepareSvgaBytes(source(spec()), AbortSignal.abort()), { name: 'AbortError' })
})
