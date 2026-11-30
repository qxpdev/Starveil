import test from 'node:test'
import assert from 'node:assert/strict'
import { parseVapInfo } from '../src/shared/vap'

interface Fixture {
  info: Record<string, unknown>
  src: Record<string, unknown>[]
  frame: { i: unknown; obj: Record<string, unknown>[] }[]
}

function fixture(): Fixture {
  return {
    info: { v: 2, f: 145, w: 750, h: 1334, fps: 24, videoW: 1136, videoH: 1344,
      aFrame: [754, 0, 375, 667], rgbFrame: [0, 0, 750, 1334], isVapx: 1, orien: 0 },
    src: [
      { srcId: '0', srcType: 'txt', srcTag: 'tit', loadType: 'local', fitType: 'fitXY', w: 312, h: 37 },
      { srcId: '1', srcType: 'img', srcTag: 'img', loadType: 'net', fitType: 'fitXY', w: 63, h: 63 }
    ],
    frame: [
      { i: 108, obj: [
        { srcId: '1', z: 3, frame: [258, 1104, 63, 63], mFrame: [1070, 671, 63, 63], mt: 0 },
        { srcId: '0', z: 0, frame: [219, 1174, 312, 37], mFrame: [754, 671, 312, 37], mt: 0 }
      ] },
      { i: 53, obj: [
        { srcId: '0', z: 0, frame: [290, 1182, 170, 20], mFrame: [754, 671, 170, 20], mt: 0 },
        { srcId: '1', z: 1, frame: [311, 1144, 35, 34], mFrame: [928, 671, 35, 34], mt: 0 }
      ] }
    ]
  }
}

function mp4(data: unknown): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(data))
  const bytes = new Uint8Array(json.byteLength + 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, bytes.byteLength)
  bytes.set(new TextEncoder().encode('vapc'), 4)
  bytes.set(json, 8)
  return bytes.buffer
}

test('官方 VAPX 帧可乱序：只在给定帧合成，并按真实图层顺序返回遮罩与材料', () => {
  const info = parseVapInfo(mp4(fixture()))!
  assert.equal(info.width, 750)
  assert.equal(info.height, 1334)
  assert.equal(info.duration, 145 / 24)
  assert.deepEqual(info.fusion?.sources, [
    { id: '0', type: 'txt', tag: 'tit', width: 312, height: 37 },
    { id: '1', type: 'img', tag: 'img', width: 63, height: 63 }
  ])
  assert.deepEqual([...info.fusion!.frames.keys()], [53, 108])
  assert.equal(info.fusion?.fps, 24)
  assert.equal(info.fusion?.frameCount, 145)
  assert.equal(info.fusion?.frames.get(54), undefined, '未声明的帧不能延用上一帧的头像和文字')
  assert.deepEqual(info.fusion?.frames.get(108)?.map(item => item.sourceId), ['0', '1'])
  assert.deepEqual(info.fusion?.frames.get(108)?.[1].mask, [1070, 671, 63, 63])
})

test('VAPX 拒绝材料缺失、重复或错引，不能播放缺头像与文字的半成品', () => {
  const changes: ((data: Fixture) => void)[] = [
    data => { data.src = [] },
    data => { data.frame = [] },
    data => { data.src[1].srcId = '0' },
    data => { data.src[0].srcId = 0 },
    data => { data.src[0].srcTag = '' },
    data => { data.frame[0].obj[0].srcId = 'missing' },
    data => { data.frame[0].obj.push({ ...data.frame[0].obj[0] }) },
    data => { data.src.push({ ...data.src[0], srcId: '8', srcTag: 'unused' }) },
    data => { data.frame[1].i = 108 }
  ]
  for (const change of changes) {
    const data = fixture(); change(data)
    assert.equal(parseVapInfo(mp4(data)), null)
  }
})

test('动态素材和遮罩必须在输出/视频边界内，非法帧号与图层不进入 WebGL', () => {
  const changes: ((data: Fixture) => void)[] = [
    data => { data.frame[0].i = -1 },
    data => { data.frame[0].i = 145 },
    data => { data.frame[0].i = 5.5 },
    data => { data.frame[0].obj[0].frame = [-1, 0, 63, 63] },
    data => { data.frame[0].obj[0].frame = [720, 0, 63, 63] },
    data => { data.frame[0].obj[0].frame = [0, 0, 0, 63] },
    data => { data.frame[0].obj[0].mFrame = [1130, 0, 63, 63] },
    data => { data.frame[0].obj[0].mFrame = [1070.5, 671, 63, 63] },
    data => { data.frame[0].obj[0].z = 0.5 },
    data => { data.frame[0].obj[0].z = -1 }
  ]
  for (const change of changes) {
    const data = fixture(); change(data)
    assert.equal(parseVapInfo(mp4(data)), null)
  }
})

test('未支持的旋转、填充模式、加载类型和版本保持静态回退', () => {
  const changes: ((data: Fixture) => void)[] = [
    data => { data.info.v = 1 },
    data => { data.info.isVapx = 2 },
    data => { data.info.orien = 1 },
    data => { data.src[1].fitType = 'centerCrop' },
    data => { data.src[1].srcType = 'video' },
    data => { data.src[1].loadType = 'local' },
    data => { data.frame[0].obj[0].mt = 90 }
  ]
  for (const change of changes) {
    const data = fixture(); change(data)
    assert.equal(parseVapInfo(mp4(data)), null)
  }
})

test('VAPX 有材料数量、总像素、帧数和元数据限制；纯 VAP 保持原返回结构', () => {
  const tooMany = fixture()
  tooMany.src = Array.from({ length: 9 }, (_, id) => ({ ...tooMany.src[0], srcId: String(id) }))
  assert.equal(parseVapInfo(mp4(tooMany)), null)
  const tooLarge = fixture(); tooLarge.src[0].w = 2048; tooLarge.src[0].h = 1024
  assert.equal(parseVapInfo(mp4(tooLarge)), null)
  const tooLong = fixture(); tooLong.info.f = 361
  assert.equal(parseVapInfo(mp4(tooLong)), null)
  assert.equal(parseVapInfo(mp4({ ...fixture(), padding: 'x'.repeat(128 * 1024) })), null)
  const pure = fixture(); pure.info.isVapx = 0
  const info = parseVapInfo(mp4({ info: pure.info }))!
  assert.equal(info.fusion, undefined)
  assert.deepEqual(info.rgb, [0, 0, 750, 1334])
  assert.deepEqual(info.alpha, [754, 0, 375, 667])
})
