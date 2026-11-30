import type { AppConfig } from '../shared/config'
import './interfaceMotion.css'

const preference = matchMedia('(prefers-reduced-motion: reduce)')
const active = new Map<Animation, () => void>()
const fades = new WeakMap<HTMLElement, Animation>()
const ease = 'cubic-bezier(.2, 0, 0, 1)'
let enabled = false
let installed = false
let disclosureId = 0

const canAnimate = (): boolean => enabled && !preference.matches && !document.hidden

function cancel(animation?: Animation | null): void {
  if (!animation) return
  active.delete(animation)
  animation.onfinish = null
  animation.cancel()
}

function animate(element: HTMLElement, frames: Keyframe[], duration: number, kind: string, complete?: () => void): Animation | null {
  if (!canAnimate()) { complete?.(); return null }
  const animation = element.animate(frames, { duration, easing: ease })
  animation.id = `starveil-ui-${kind}`
  let finished = false
  const finish = (): void => {
    if (finished) return
    finished = true
    active.delete(animation)
    complete?.()
    animation.cancel()
  }
  active.set(animation, finish)
  animation.onfinish = finish
  return animation
}

function settle(): void {
  for (const finish of [...active.values()]) finish()
}

/** 应用壳使用固定短时长，消息流的时长设置不会拖慢导航和控件。 */
export function updateInterfaceMotion(config: Pick<AppConfig, 'motionEnabled'>): void {
  enabled = config.motionEnabled
  document.documentElement.classList.toggle('reduce-motion', !enabled || preference.matches)
  if (!canAnimate()) settle()
}

export function notifyInterfaceReady(): void {
  window.settingsApi.pageReady()
}

/** 页面立即切换，仅渐显新内容；连续操作不会等待前一个过渡。 */
export function fadeContent(element: HTMLElement): void {
  const previous = fades.get(element)
  const opacity = previous?.playState === 'running' ? Number(getComputedStyle(element).opacity) : .45
  cancel(previous)
  const animation = animate(element, [{ opacity }, { opacity: 1 }], 160, 'content', () => fades.delete(element))
  if (animation) fades.set(element, animation)
}

/** 背景负责移动，按钮本身和点击区域始终保持原位。 */
export function installSelectionIndicator(container: HTMLElement, selector = 'button', style: 'background' | 'line' = 'background'): void {
  const indicator = document.createElement('span')
  indicator.className = 'ui-selection-indicator'
  indicator.setAttribute('aria-hidden', 'true')
  indicator.hidden = true
  container.classList.add('ui-selection')
  container.classList.toggle('ui-selection-line', style === 'line')
  container.append(indicator)
  let selected: HTMLElement | null = null
  let animation: Animation | null = null
  let frame = 0
  let lastPosition = ''

  const update = (motion: boolean): void => {
    frame = 0
    const next = [...container.querySelectorAll<HTMLElement>(selector)].find(button =>
      button.getAttribute('aria-current') === 'page' || button.getAttribute('aria-current') === 'location' ||
      button.getAttribute('aria-selected') === 'true' || button.getAttribute('aria-pressed') === 'true') || null
    if (!indicator.isConnected) container.append(indicator)
    if (!next || !container.getClientRects().length || !next.getClientRects().length) {
      cancel(animation); indicator.hidden = true; selected = null; lastPosition = ''; return
    }
    const rect = next.getBoundingClientRect(), parent = container.getBoundingClientRect()
    const position = { transform: `translate3d(${rect.left - parent.left - container.clientLeft + container.scrollLeft}px, ${rect.top - parent.top - container.clientTop + container.scrollTop}px, 0)`, width: `${rect.width}px`, height: `${rect.height}px` }
    const signature = JSON.stringify(position)
    if (selected === next && signature === lastPosition) return
    const previous = getComputedStyle(indicator)
    const from = { transform: previous.transform, width: previous.width, height: previous.height }
    const shouldMove = motion && selected !== null && !indicator.hidden
    cancel(animation)
    Object.assign(indicator.style, position)
    indicator.hidden = false
    if (shouldMove) animation = animate(indicator, [from, position], 180, 'selection')
    selected = next; lastPosition = signature
  }
  const schedule = (): void => { if (!frame) frame = requestAnimationFrame(() => update(true)) }
  const observer = new MutationObserver(schedule)
  observer.observe(container, { attributes: true, attributeFilter: ['aria-current', 'aria-selected', 'aria-pressed'], childList: true, subtree: true })
  const resize = new ResizeObserver(() => update(false))
  resize.observe(container)
  update(false)
  window.addEventListener('pagehide', () => {
    observer.disconnect(); resize.disconnect(); cancel(animation)
    if (frame) cancelAnimationFrame(frame)
  }, { once: true })
}

type Disclosure = { body: HTMLElement; target: boolean; animation: Animation | null }
const disclosures = new WeakMap<HTMLDetailsElement, Disclosure>()

function toggleDisclosure(details: HTMLDetailsElement, summary: HTMLElement): void {
  let state = disclosures.get(details)
  if (!state) {
    const body = document.createElement('div')
    body.className = 'ui-disclosure-body'
    body.id = `ui-disclosure-${++disclosureId}`
    for (const child of [...details.childNodes]) if (child !== summary) body.append(child)
    details.append(body)
    summary.setAttribute('aria-controls', body.id)
    state = { body, target: details.open, animation: null }
    disclosures.set(details, state)
  }
  const current = state
  if (!current.animation) current.target = details.open
  const height = details.open ? current.body.getBoundingClientRect().height : 0
  cancel(current.animation)
  current.target = !current.target
  summary.setAttribute('aria-expanded', String(current.target))
  details.dataset.expanded = String(current.target)
  details.open = true
  const targetHeight = current.target ? current.body.scrollHeight : 0
  const finish = (): void => {
    details.open = current.target
    current.body.style.height = ''
    current.body.style.overflow = ''
    current.animation = null
  }
  current.body.style.height = `${targetHeight}px`
  current.body.style.overflow = 'clip'
  current.animation = animate(current.body, [{ height: `${height}px` }, { height: `${targetHeight}px` }], current.target ? 200 : 160, 'disclosure', finish)
}

export function installInterfaceMotion(): void {
  if (installed) return
  installed = true
  document.documentElement.classList.toggle('reduce-motion', !enabled || preference.matches)
  preference.addEventListener('change', () => {
    document.documentElement.classList.toggle('reduce-motion', !enabled || preference.matches)
    if (!canAnimate()) settle()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle() })
  window.addEventListener('pagehide', settle)
  document.addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    const summary = target.closest<HTMLElement>('details > summary')
    if (!summary || event.defaultPrevented || target.closest('a, button, input, select')) return
    const details = summary.parentElement as HTMLDetailsElement
    event.preventDefault()
    toggleDisclosure(details, summary)
  })
}
