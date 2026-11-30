import type { AppConfig } from '../shared/config'
import { EDGE_ENTER_MS, EDGE_ENTER_EASING, EDGE_REPLACE_MS, EDGE_GAP, edgeFlowSlots, edgeReadComplete } from '../shared/edgeMotion'
import { advanceFlowMotion, retargetFlowMotion, motionSpeedScale, motionDistance, type MotionState } from '../shared/motion'
import { entranceFrames } from './presentationMotion'
import { giftDisplayProtected } from '../shared/giftDisplay'

interface EdgeItem {
  top: number | null
  height: number
  motion: MotionState
}

interface Departure {
  animation: Animation
  top: number
  height: number
}

/** 新消息立即从底部进入，整列平滑上移；顶部礼物独立停留，不阻塞消息流。 */
export class EdgeStage {
  private items = new Map<HTMLElement, EdgeItem>()
  private entrances = new Map<HTMLElement, Animation>()
  private departures = new Map<HTMLElement, Departure>()
  private frozenBounds = new WeakMap<HTMLElement, { top: number; height: number }>()
  private pendingReveals = new Set<HTMLElement>()
  private frameDepth = 0
  private frameHeight = 0
  private layoutPending = false
  private readyTimes = new Map<HTMLElement, number>()
  private mountedAt = new Map<HTMLElement, number>()
  private pinnedGift: HTMLElement | null = null
  private pinnedAt = Infinity
  private pinnedTop: number | null = null
  private available = 0
  private giftHoldSec = 4
  private side: 'left' | 'right' = 'right'
  private limit = 4
  private motion = true
  private speed = 1
  private gap = EDGE_GAP
  private giftGap = EDGE_GAP
  private config: AppConfig | null = null

  constructor(
    private layer: HTMLElement,
    private fit: (element: HTMLElement, height: number) => void,
    private replace: (element: HTMLElement) => void
  ) {}

  configure(config: AppConfig, motion: boolean): void {
    this.config = config
    this.side = config.edgeSide
    this.limit = config.edgeMaxVisible
    this.gap = config.edgeMessageGap
    this.giftGap = config.giftMessageGap
    this.giftHoldSec = config.edgeGiftTopHoldSec
    const wasMotion = this.motion
    this.motion = motion
    const speed = motionSpeedScale(config.speedPxPerSec)
    if (!motion && wasMotion) {
      for (const [element, animation] of this.entrances) {
        animation.cancel()
        this.markReady(element)
      }
      this.entrances.clear()
      for (const [element, item] of this.items) {
        item.motion = { offset: 0, velocity: 0, acceleration: 0 }
        element.style.translate = ''
        // 进场已结束但纵向衔接尚未停稳的条目也要开始计时，
        // 否则清零后 advance 会跳过它，readableAt 会永久停在 Infinity。
        if (!this.pendingReveals.has(element) && this.readyTimes.get(element) === Infinity) this.markReady(element)
      }
      for (const [element, { animation }] of this.departures) { animation.cancel(); element.remove() }
      this.departures.clear()
    } else if (speed !== this.speed) {
      for (const animation of this.entrances.values()) animation.updatePlaybackRate(speed)
      for (const { animation } of this.departures.values()) animation.updatePlaybackRate(speed)
    }
    this.speed = speed
  }

  has(element: HTMLElement): boolean { return this.items.has(element) }
  readableAt(element: HTMLElement): number { return this.readyTimes.get(element) ?? 0 }
  isPinnedGift(element: HTMLElement): boolean { return this.pinnedGift === element }
  isProtectedGift(element: HTMLElement, now = Date.now()): boolean {
    return element.classList.contains('highlight-row') && giftDisplayProtected(this.mountedAt.get(element) ?? now,
      this.readableAt(element), now, this.config?.giftMinVisibleSec ?? 6, element.dataset.effectActive === 'true')
  }
  isHead(element: HTMLElement): boolean {
    for (const current of this.items.keys()) if (current !== this.pinnedGift) return current === element
    return false
  }
  giftHoldComplete(element: HTMLElement, now: number): boolean {
    return this.pinnedGift === element && edgeReadComplete(this.pinnedAt, now, this.giftHoldSec)
  }
  get travel(): string { return `translate3d(${(this.side === 'left' ? -1 : 1) * motionDistance(this.config?.motionIntensity)}px, 0, 0)` }

  /** 同帧广播只提交一次布局，挂载中的消息不会提前出现在错误的位置。 */
  beginFrame(): void {
    if (!this.frameDepth) this.frameHeight = this.layer.clientHeight
    this.frameDepth += 1
  }

  endFrame(): void {
    if (this.frameDepth) this.frameDepth -= 1
    if (!this.frameDepth && this.layoutPending) this.commitLayout()
  }

  private stream(): HTMLElement[] { return [...this.items.keys()].filter(element => element !== this.pinnedGift) }

  /** 只保留一条顶部礼物；下一条到顶时接替，不能形成另一条等待队列。 */
  holdGift(element: HTMLElement, now = Date.now()): boolean {
    if (!this.giftHoldSec || !this.isHead(element) || !element.classList.contains('highlight-row') ||
      element.classList.contains('is-leaving')) return false
    if (this.pinnedGift && this.isProtectedGift(this.pinnedGift, now)) return false
    if (this.pinnedGift) this.replace(this.pinnedGift)
    this.pinnedGift = element
    this.pinnedAt = Number.isFinite(this.readableAt(element)) ? now : Infinity
    this.pinnedTop = this.items.get(element)?.top ?? null
    element.dataset.edgeRole = 'pinned-gift'
    return true
  }

  refreshGiftHold(element: HTMLElement, now: number): void {
    if (this.pinnedGift === element) this.pinnedAt = Number.isFinite(this.readableAt(element)) ? now : Infinity
  }

  mount(element: HTMLElement): boolean {
    if ((this.frameDepth ? this.frameHeight : this.layer.clientHeight) <= 0) return false
    element.classList.add('edge-item', 'is-static')
    element.dataset.edgeRole = 'stream'
    element.style.visibility = 'hidden'
    this.layer.appendChild(element)
    this.items.set(element, { top: null, height: 0, motion: { offset: 0, velocity: 0, acceleration: 0 } })
    this.mountedAt.set(element, Date.now())
    this.pendingReveals.add(element)
    this.readyTimes.set(element, Infinity)
    this.layout()
    return this.items.has(element)
  }

  layout(): void {
    this.layoutPending = true
    if (!this.frameDepth) this.commitLayout()
  }

  private trimOldest(): boolean {
    const first = [...this.items.keys()].find(element => element !== this.pinnedGift && !this.isProtectedGift(element))
      ?? (this.pinnedGift && !this.isProtectedGift(this.pinnedGift) ? this.pinnedGift : undefined)
      ?? this.items.keys().next().value
    if (!first) return false
    if (first === this.pinnedGift || this.isProtectedGift(first) || !this.holdGift(first)) this.replace(first)
    return true
  }

  private commitLayout(): void {
    this.layoutPending = false
    // 先丢弃同帧已被覆盖的未展示消息，再测量。高峰时最多测量同屏条数，
    // 不为稍后立即移除的几百条消息依次 fit、强制布局、启动进场动画。
    while (this.items.size > this.limit && this.trimOldest()) { /* trim before reading layout */ }
    const available = this.layer.clientHeight
    if (available <= 0) return
    if (this.pinnedTop != null && this.available) this.pinnedTop += available - this.available
    this.available = available
    const maximum = available + 'px'
    for (const element of this.items.keys()) {
      if (element.style.maxHeight !== maximum) element.style.maxHeight = maximum
    }
    for (const element of this.items.keys()) {
      this.fit(element, available)
    }
    for (const [element, item] of this.items) {
      item.height = Math.max(1, element.offsetHeight)
    }
    if (this.pinnedGift && !this.giftHoldSec) this.replace(this.pinnedGift)

    // 只裁剪已经在屏幕上的条目。最新消息不等保留时间或退场动画结束。
    const fits = (): boolean => this.items.size <= this.limit &&
      [...(this.pinnedGift ? [this.pinnedGift] : []), ...this.stream()].reduce((sum, element, index) =>
        sum + this.items.get(element)!.height + (index ? element.classList.contains('highlight-row') ? this.giftGap : this.gap : 0), 0) <= available
    while (!fits() && this.trimOldest()) { /* trim to measured height */ }

    const ordered = [...(this.pinnedGift ? [this.pinnedGift] : []), ...this.stream()]
    const slots = edgeFlowSlots(ordered.map(element => this.items.get(element)!.height), available,
      ordered.map((element, index) => index ? element.classList.contains('highlight-row') ? this.giftGap : this.gap : 0))
    if (this.pinnedGift && slots.length) {
      // 下方消息变短或到期，不让正在顶部停留的礼物向下掉；空间增长时只向上让位。
      this.pinnedTop = Math.max(0, Math.min(this.pinnedTop ?? slots[0]!.top, slots[0]!.top))
      slots[0]!.top = this.pinnedTop
    }
    let precedingMotion: MotionState | undefined
    for (let index = 0; index < slots.length; index++) {
      const element = ordered[index]!, item = this.items.get(element)!, slot = slots[index]!
      const existing = item.top != null
      item.motion = !this.motion ? { offset: 0, velocity: 0, acceleration: 0 }
        : existing ? retargetFlowMotion(item.motion, item.top! - slot.top)
        : precedingMotion ? { ...precedingMotion } : { offset: 0, velocity: 0, acceleration: 0 }
      // 新行沿用前一条的纵向轨迹，从裁切区域下方随队列进入。
      // 不把新行直接放在底部，与尚未上移的旧末行交叠。
      precedingMotion = item.motion
      item.top = slot.top
      element.style.top = slot.top + 'px'
      element.style.translate = item.motion.offset ? '0 ' + item.motion.offset + 'px' : ''
    }
    for (const element of [...this.pendingReveals]) {
      this.pendingReveals.delete(element)
      if (this.items.has(element)) this.reveal(element)
    }
  }

  /** 列表让位独立于整卡进退场，频繁消息延续速度与加速度，不重启动画。 */
  advance(dt: number): void {
    for (const [element, item] of this.items) {
      if (!item.motion.offset && !item.motion.velocity) continue
      item.motion = this.motion ? advanceFlowMotion(item.motion, dt, this.speed * 100) : { offset: 0, velocity: 0, acceleration: 0 }
      element.style.translate = item.motion.offset ? '0 ' + item.motion.offset + 'px' : ''
      if (!item.motion.offset && !item.motion.velocity && !this.entrances.has(element) && this.readyTimes.get(element) === Infinity) this.markReady(element)
    }
  }

  freeze(element: HTMLElement): Keyframe {
    // 尚未展示的条目无需读样式或生成退场影像。
    if (this.pendingReveals.has(element)) return { transform: 'none', opacity: 0 }
    const style = getComputedStyle(element)
    const frame = { transform: style.transform, opacity: style.opacity }
    const item = this.items.get(element)
    if (item && item.top != null) {
      item.top += item.motion.offset
      item.motion = { offset: 0, velocity: 0, acceleration: 0 }
      element.style.top = item.top + 'px'
      element.style.translate = ''
      this.frozenBounds.set(element, { top: item.top, height: item.height })
    }
    this.entrances.get(element)?.cancel()
    this.entrances.delete(element)
    return frame
  }

  /** 离场影像不占消息流容量，数量受限，也不延迟新消息。 */
  exitReplaced(element: HTMLElement, from: Keyframe): void {
    if (!this.motion || Number(from.opacity) === 0) return
    const bounds = this.frozenBounds.get(element) ?? { top: parseFloat(element.style.top), height: 0 }
    for (const [old, { animation, top, height }] of this.departures) {
      if (Math.abs(top - bounds.top) < height || this.departures.size >= this.limit) {
        animation.cancel(); old.remove(); this.departures.delete(old)
      }
    }
    this.layer.appendChild(element)
    element.classList.add('is-leaving')
    const animation = element.animate([from, { ...(this.config?.motionStyle === 'minimal' ? {} : { transform: this.travel }), opacity: 0 }], {
      duration: EDGE_REPLACE_MS, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'both'
    })
    animation.playbackRate = this.speed
    this.departures.set(element, { animation, ...bounds })
    animation.onfinish = () => { this.departures.delete(element); animation.cancel(); element.remove() }
  }

  private markReady(element: HTMLElement): void {
    const motion = this.items.get(element)?.motion
    if (this.motion && (motion?.offset || motion?.velocity || this.entrances.has(element))) return
    const now = Date.now()
    this.readyTimes.set(element, now)
    if (this.pinnedGift === element && !Number.isFinite(this.pinnedAt)) this.pinnedAt = now
  }

  reveal(element: HTMLElement, from?: Keyframe): void {
    this.entrances.get(element)?.cancel()
    this.entrances.delete(element)
    element.style.visibility = ''
    this.readyTimes.set(element, Infinity)
    if (!this.motion) { this.markReady(element); return }
    const animation = element.animate(
      from ? [from, { transform: 'translate3d(0,0,0)', opacity: 1 }] : this.config ? entranceFrames(this.config) : [{ transform: 'translate3d(0,32px,0)', opacity: 0 }, { transform: 'translate3d(0,0,0)', opacity: 1 }],
      { duration: this.config?.motionDurationMs ?? EDGE_ENTER_MS,
        easing: EDGE_ENTER_EASING, fill: 'both' }
    )
    animation.playbackRate = this.speed
    this.entrances.set(element, animation)
    animation.onfinish = () => {
      if (this.entrances.get(element) !== animation) return
      this.entrances.delete(element)
      this.markReady(element)
      animation.cancel()
    }
  }

  unmount(element: HTMLElement): void {
    this.entrances.get(element)?.cancel()
    this.entrances.delete(element)
    this.pendingReveals.delete(element)
    this.readyTimes.delete(element)
    this.mountedAt.delete(element)
    this.items.delete(element)
    if (this.pinnedGift === element) { this.pinnedGift = null; this.pinnedAt = Infinity; this.pinnedTop = null }
  }

  clear(): void {
    for (const animation of this.entrances.values()) animation.cancel()
    for (const { animation } of this.departures.values()) animation.cancel()
    this.entrances.clear()
    this.departures.clear()
    this.pendingReveals.clear()
    this.layoutPending = false
    this.frameDepth = 0
    this.frameHeight = 0
    this.readyTimes.clear()
    this.mountedAt.clear()
    this.items.clear()
    this.pinnedGift = null
    this.pinnedAt = Infinity
    this.pinnedTop = null
    this.available = 0
    this.layer.replaceChildren()
  }
}
