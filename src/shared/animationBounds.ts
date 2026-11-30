export type AnimationBounds = [number, number, number, number]

export function unionAnimationBounds(a: AnimationBounds | null, b: AnimationBounds): AnimationBounds {
  if (!a) return [...b]
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1])
  return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]
}

/** VAP 的独立 alpha 平面；黑色内容仍是可见内容，不能按 RGB 颜色去黑。 */
export function alphaContentBounds(pixels: Uint8ClampedArray, width: number, height: number, sceneWidth: number, sceneHeight: number, channel: 0 | 3 = 0): AnimationBounds | null {
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + channel]! <= 8) continue
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  if (right < 0) return null
  // 留出采样误差与光晕，范围始终位于官方画布内。
  left = Math.max(0, left - 3); top = Math.max(0, top - 3)
  right = Math.min(width, right + 4); bottom = Math.min(height, bottom + 4)
  return [left / width * sceneWidth, top / height * sceneHeight, (right - left) / width * sceneWidth, (bottom - top) / height * sceneHeight]
}
