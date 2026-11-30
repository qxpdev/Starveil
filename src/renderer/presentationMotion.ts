import type { AppConfig } from '../shared/config'
import { motionDistance } from '../shared/motion'

type NumberMotion = { frame: number; value: number; target: number; format: string; finish: () => void }
const numbers = new Map<HTMLElement, NumberMotion>()
const preference = matchMedia('(prefers-reduced-motion: reduce)')
export function motionEnabled(config: AppConfig): boolean { return config.motionEnabled && !preference.matches }

export function finishNumberMotion(): void {
  for (const state of [...numbers.values()]) { cancelAnimationFrame(state.frame); state.finish() }
  numbers.clear()
}
preference.addEventListener('change', () => { if (preference.matches) finishNumberMotion() })
document.addEventListener('visibilitychange', () => { if (document.hidden) finishNumberMotion() })

export function setAnimatedNumber(element: HTMLElement, target: number, config: AppConfig, initial?: number): void {
  const previous = numbers.get(element)
  const formatKey = [element.dataset.prefix, element.dataset.suffix, element.dataset.decimals].join('|')
  if (previous?.target === target && previous.format === formatKey) return
  if (previous) cancelAnimationFrame(previous.frame)
  const from = previous?.value ?? initial ?? target
  const prefix = element.dataset.prefix || '', suffix = element.dataset.suffix || ''
  const decimals = Math.min(2, Math.max(0, Number(element.dataset.decimals) || 0))
  const formatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: decimals })
  const format = (value: number): string => prefix + formatter.format(value) + suffix
  const finish = (): void => { element.textContent = format(target); numbers.delete(element) }
  if (!motionEnabled(config) || !config.giftNumberAnimation || from === target) { finish(); return }
  const start = performance.now(), duration = Math.min(700, config.motionDurationMs)
  const state: NumberMotion = { frame: 0, value: from, target, format: formatKey, finish }
  const tick = (now: number): void => {
    if (!element.isConnected) { numbers.delete(element); return }
    const progress = Math.min(1, (now - start) / duration)
    state.value = from + (target - from) * (1 - (1 - progress) ** 3)
    element.textContent = format(state.value)
    if (progress < 1) state.frame = requestAnimationFrame(tick)
    else finish()
  }
  numbers.set(element, state)
  state.frame = requestAnimationFrame(tick)
}

export function numberSpan(parent: HTMLElement, className: string, value: number, prefix = '', suffix = '', decimals = 2): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = className
  Object.assign(span.dataset, { number: String(value), prefix, suffix, decimals: String(decimals) })
  span.textContent = prefix + new Intl.NumberFormat('zh-CN', { maximumFractionDigits: decimals }).format(value) + suffix
  parent.appendChild(span)
  return span
}

export function entranceFrames(config: AppConfig): Keyframe[] {
  if (config.motionStyle === 'minimal') return [{ opacity: 0 }, { opacity: 1 }]
  return [{ transform: `translate3d(0,${motionDistance(config.motionIntensity) * 4}px,0)`, opacity: 0 },
    { transform: 'translate3d(0,0,0)', opacity: 1 }]
}

export function applyMotionTheme(root: HTMLElement, config: AppConfig): void {
  root.dataset.motionStyle = config.motionStyle
  root.style.setProperty('--motion-duration', `${config.motionDurationMs}ms`)
  root.style.setProperty('--motion-distance', `${motionDistance(config.motionIntensity)}px`)
  root.style.setProperty('--message-enter-distance', `${motionDistance(config.motionIntensity) * 4}px`)
  root.style.setProperty('--motion-easing', 'cubic-bezier(.22,1,.36,1)')
  root.classList.toggle('reduce-motion', !motionEnabled(config))
  if (!motionEnabled(config) || !config.giftNumberAnimation) finishNumberMotion()
}
