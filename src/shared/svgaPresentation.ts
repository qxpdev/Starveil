import type { Video, VideoFrameShapes, VideoStyles, Transform, VideoFrameShape } from 'svga/dist/types'

function record(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('SVGA 数据不完整')
  return value as Record<string, any>
}
function number(value: unknown, fallback = 0): number {
  if (value === undefined || value === null) return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || Math.abs(n) > 1_000_000) throw new Error('SVGA 坐标越界')
  return n
}
function transform(value: unknown): Transform {
  const v = value == null ? {} : record(value)
  return { a: number(v.a, 1), b: number(v.b), c: number(v.c), d: number(v.d, 1), tx: number(v.tx), ty: number(v.ty) }
}
function color(value: unknown): VideoStyles['fill'] {
  if (value == null) return null
  if (!Array.isArray(value) || value.length !== 4 || !value.every(n => typeof n === 'number' && n >= 0 && n <= 1)) throw new Error('SVGA 颜色无效')
  return `rgba(${Math.round(value[0] * 255)}, ${Math.round(value[1] * 255)}, ${Math.round(value[2] * 255)}, ${Number(value[3])})`
}
function styles(value: unknown): VideoStyles {
  const v = value == null ? {} : record(value)
  return { fill: color(v.fill), stroke: color(v.stroke), strokeWidth: number(v.strokeWidth),
    lineCap: ['butt', 'round', 'square'].includes(v.lineCap) ? v.lineCap : null,
    lineJoin: ['miter', 'round', 'bevel'].includes(v.lineJoin) ? v.lineJoin : null,
    miterLimit: number(v.miterLimit, 10), lineDash: Array.isArray(v.lineDash) ? v.lineDash.slice(0, 3).map(n => number(n)) : [] }
}

/** 老版 SVGA 的 JSON 帧与新版播放器模型之间的显式适配；未知形状回退图片。 */
export function legacySvgaVideo(value: unknown): Video {
  const data = record(value), movie = record(data.movie), size = record(movie.viewBox)
  if (data.format !== 'svga1' || !Array.isArray(data.sprites)) throw new Error('SVGA 格式不支持')
  const video: Video = { version: '1.0', size: { width: number(size.width), height: number(size.height) },
    fps: number(movie.fps), frames: number(movie.frames), images: record(data.images), replaceElements: {}, dynamicElements: {},
    sprites: data.sprites.map(input => {
      const sprite = record(input)
      let previousShapes: VideoFrameShapes = []
      if (!Array.isArray(sprite.frames)) throw new Error('SVGA 缺少帧')
      return { imageKey: String(sprite.imageKey || ''), frames: sprite.frames.map((input: unknown) => {
        const frame = record(input), layout = frame.layout == null ? {} : record(frame.layout)
        const shapes: VideoFrameShapes = []
        for (const item of frame.shapes || []) {
          const shape = record(item)
          if (shape.type === 'keep') { shapes.push(...previousShapes); continue }
          if (!['shape', 'rect', 'ellipse'].includes(shape.type)) throw new Error('SVGA 形状暂不支持')
          const args = record(shape.args || shape.pathArgs)
          const path = shape.type === 'shape' ? { d: String(args.d || '') }
            : shape.type === 'rect' ? { x: number(args.x), y: number(args.y), width: number(args.width), height: number(args.height), cornerRadius: number(args.cornerRadius) }
              : { x: number(args.x), y: number(args.y), radiusX: number(args.radiusX), radiusY: number(args.radiusY) }
          shapes.push({ type: shape.type, path, styles: styles(shape.styles), transform: transform(shape.transform) } as VideoFrameShape)
        }
        previousShapes = shapes
        return { alpha: number(frame.alpha, 1), transform: transform(frame.transform), nx: 0, ny: 0,
          layout: { x: number(layout.x), y: number(layout.y), width: number(layout.width), height: number(layout.height) },
          clipPath: String(frame.clipPath || ''), maskPath: frame.clipPath ? { d: String(frame.clipPath), transform: undefined, styles: { ...styles(undefined), fill: 'rgba(0, 0, 0, 1)' } } : null, shapes }
      }) }
    }) }
  validateSvgaVideo(video)
  return video
}

export function validateSvgaVideo(video: Video): void {
  const { width, height } = video.size || {}
  if (![width, height].every(n => Number.isFinite(n) && n > 0 && n <= 4096) || width * height > 8_388_608 ||
      !Number.isInteger(video.fps) || video.fps <= 0 || video.fps > 60 || !Number.isInteger(video.frames) || video.frames <= 0 ||
      video.frames / video.fps > 15 || !Array.isArray(video.sprites) || video.sprites.length > 256 ||
      video.sprites.reduce((n, sprite) => n + sprite.frames.length, 0) > 80_000 || Object.keys(video.images).length > 256) throw new Error('SVGA 超过播放限制')
}

/** 一次性解码后缩小画布与场景变换，降低每帧绘制开销且不改变播放时长。 */
export function scaleSvgaVideo(video: Video, maxSide: number): void {
  const scale = Math.min(1, maxSide / Math.max(video.size.width, video.size.height))
  if (scale >= 1) return
  video.size = { width: Math.max(1, Math.round(video.size.width * scale)), height: Math.max(1, Math.round(video.size.height * scale)) }
  for (const sprite of video.sprites) for (const frame of sprite.frames) {
    const t = frame.transform || { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }
    frame.transform = { a: t.a * scale, b: t.b * scale, c: t.c * scale, d: t.d * scale, tx: t.tx * scale, ty: t.ty * scale }
    frame.nx *= scale; frame.ny *= scale
  }
}
