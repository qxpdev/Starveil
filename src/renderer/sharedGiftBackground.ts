interface VisibleCard {
  bounds: DOMRect
  clip: [number, number, number, number]
  radius: number
  opacity: number
}

export class SharedGiftBackground {
  private readonly output = document.createElement('canvas')
  private readonly context = this.output.getContext('2d')!
  private readonly scene = document.createElement('canvas')
  private readonly sceneContext = this.scene.getContext('2d')!
  private readonly sample = document.createElement('canvas')
  private readonly sampleContext = this.sample.getContext('2d', { willReadFrequently: true })!
  private readonly wash = document.createElement('canvas')
  private readonly washContext = this.wash.getContext('2d')!
  private readonly lists: Array<{ element: HTMLElement; clips: HTMLElement[] }>
  private readonly status: HTMLElement
  private lastSource: HTMLCanvasElement | null = null
  private sampledAt = 0
  private focusY = .5
  private focusHeight = .4

  constructor(private readonly root: HTMLElement) {
    const messages = root.querySelector<HTMLElement>('#messageList')!
    const edges = root.querySelector<HTMLElement>('#edgeLayer')!
    this.lists = [
      { element: messages, clips: [root.querySelector<HTMLElement>('#messagePane')!, messages] },
      { element: root.querySelector<HTMLElement>('#highlightList')!, clips: [root.querySelector<HTMLElement>('#highlightPane')!] },
      { element: edges, clips: [edges] }
    ]
    this.status = root.querySelector<HTMLElement>('#statusBar')!
    this.output.className = 'shared-gift-background'
    this.output.setAttribute('aria-hidden', 'true')
    this.output.hidden = true
    this.sample.width = 24; this.sample.height = 36
    this.wash.width = 3; this.wash.height = 2
    this.washContext.imageSmoothingQuality = 'high'
    root.prepend(this.output)
  }

  private sampleFocus(frame: HTMLCanvasElement): void {
    const now = performance.now()
    const sameSource = this.lastSource === frame
    if (sameSource && now - this.sampledAt < 80) return
    this.lastSource = frame
    this.sampledAt = now
    if (!sameSource) {
      this.focusY = .5
      this.focusHeight = .4
    }

    // 忽略大面积透明留白。按 Alpha 权重取主体附近的纵向范围，防止少量粒子撑大取景。
    const { width, height } = this.sample
    const context = this.sampleContext
    context.clearRect(0, 0, width, height)
    context.drawImage(frame, 0, 0, width, height)
    const { data } = context.getImageData(0, 0, width, height)
    const weights = new Float32Array(height)
    let total = 0
    for (let y = 0; y < height; y++) {
      let weight = 0
      for (let x = 0; x < width; x++) {
        const alpha = data[(y * width + x) * 4 + 3]! / 255
        weight += alpha * alpha
      }
      weights[y] = weight
      total += weight
    }
    if (!total) return
    let cumulative = 0, top = 0, bottom = height
    for (let y = 0; y < height; y++) {
      cumulative += weights[y]!
      if (cumulative <= total * .15) top = y + 1
      if (cumulative >= total * .85) { bottom = y + 1; break }
    }
    const blend = sameSource ? .3 : 1
    this.focusY += ((top + bottom) / (2 * height) - this.focusY) * blend
    this.focusHeight += (Math.max(.4, (bottom - top) / height) - this.focusHeight) * blend
  }

  update(frame: HTMLCanvasElement | null): void {
    if (!frame) {
      if (!this.output.hidden) {
        this.output.hidden = true
        this.output.width = this.output.height = 1
        this.scene.width = this.scene.height = 1
      }
      this.lastSource = null
      return
    }
    const rootBounds = this.root.getBoundingClientRect()
    const cards: VisibleCard[] = []
    const giftOpacity = Number(getComputedStyle(this.root).getPropertyValue('--gift-opacity') || '1')
    for (const { element, clips } of this.lists) {
      if (!element.childElementCount || !element.getClientRects().length) continue
      const containers = [rootBounds, ...clips.map(container => container.getBoundingClientRect())]
      const left = Math.max(...containers.map(rect => rect.left)), top = Math.max(...containers.map(rect => rect.top))
      const right = Math.min(...containers.map(rect => rect.right)), bottom = Math.min(...containers.map(rect => rect.bottom))
      for (const card of element.children) {
        if (!card.matches('.message-row, .highlight-row')) continue
        const bounds = card.getBoundingClientRect()
        const x = Math.max(left, bounds.left), y = Math.max(top, bounds.top)
        const width = Math.min(right, bounds.right) - x, height = Math.min(bottom, bounds.bottom) - y
        if (width <= 0 || height <= 0) continue
        const style = getComputedStyle(card)
        const opacity = Number(style.opacity) * (card.classList.contains('highlight-row') ? giftOpacity : 1)
        if (!opacity || style.visibility !== 'visible') continue
        cards.push({ bounds, clip: [x, y, width, height], radius: parseFloat(style.borderTopLeftRadius), opacity })
      }
    }
    if (!cards.length) { this.update(null); return }

    // 所有卡取同一幅画；默认窗口底色仍由 root 绘制，因此卡片间隙保持原样。
    const left = Math.min(...cards.map(card => card.clip[0]))
    const top = Math.min(...cards.map(card => card.clip[1]))
    const width = Math.max(...cards.map(card => card.clip[0] + card.clip[2])) - left
    const height = Math.max(...cards.map(card => card.clip[1] + card.clip[3])) - top
    this.sampleFocus(frame)
    const fullScale = Math.max(width / frame.width, height / frame.height)
    const scale = Math.min(fullScale, height / (frame.height * this.focusHeight))
    const spare = 1 - scale / fullScale
    const imageWidth = frame.width * scale, imageHeight = frame.height * scale
    const x = (width - imageWidth) * (.5 + Math.min(spare * .15, .075))
    const y = Math.min(0, Math.max(height - imageHeight, height * .52 - imageHeight * this.focusY))
    const density = Math.min(devicePixelRatio, 2, 2048 / Math.max(rootBounds.width, rootBounds.height))
    const sceneWidth = Math.max(1, Math.round(width * density)), sceneHeight = Math.max(1, Math.round(height * density))
    if (this.scene.width !== sceneWidth) this.scene.width = sceneWidth
    if (this.scene.height !== sceneHeight) this.scene.height = sceneHeight
    const scene = this.sceneContext
    scene.setTransform(sceneWidth / width, 0, 0, sceneHeight / height, 0, 0)
    scene.clearRect(0, 0, width, height)
    scene.drawImage(frame, x, y, imageWidth, imageHeight)
    if (spare > .005) {
      const softness = Math.min(.23, spare * .45)
      const edges = scene.createLinearGradient(x, 0, x + imageWidth, 0)
      edges.addColorStop(0, 'transparent')
      edges.addColorStop(softness, 'black')
      edges.addColorStop(1 - softness, 'black')
      edges.addColorStop(1, 'transparent')
      scene.save()
      scene.globalCompositeOperation = 'destination-in'
      scene.fillStyle = edges
      scene.fillRect(0, 0, width, height)
      // 短卡两端取自同一帧的柔和色块，避免小幅动画出现硬矩形边界。
      const wash = this.washContext
      const washHeight = frame.height * this.focusHeight
      const washTop = Math.max(0, Math.min(frame.height - washHeight, frame.height * this.focusY - washHeight / 2))
      wash.clearRect(0, 0, this.wash.width, this.wash.height)
      wash.drawImage(frame, 0, washTop, frame.width, washHeight, 0, 0, this.wash.width, this.wash.height)
      scene.globalCompositeOperation = 'destination-over'
      scene.globalAlpha = Math.min(.78, spare * 1.35)
      scene.drawImage(this.wash, 0, 0, width, height)
      scene.restore()
    }

    const outputWidth = Math.max(1, Math.round(rootBounds.width * density))
    const outputHeight = Math.max(1, Math.round(rootBounds.height * density))
    if (this.output.width !== outputWidth) this.output.width = outputWidth
    if (this.output.height !== outputHeight) this.output.height = outputHeight
    const context = this.context
    context.setTransform(outputWidth / rootBounds.width, 0, 0, outputHeight / rootBounds.height,
      -rootBounds.left * outputWidth / rootBounds.width, -rootBounds.top * outputHeight / rootBounds.height)
    context.clearRect(rootBounds.left, rootBounds.top, rootBounds.width, rootBounds.height)
    for (const { bounds, clip, radius, opacity } of cards) {
      context.save()
      context.beginPath()
      context.rect(...clip)
      context.clip()
      context.beginPath()
      context.roundRect(bounds.left, bounds.top, bounds.width, bounds.height, radius)
      context.clip()
      context.globalAlpha = opacity
      context.drawImage(this.scene, left, top, width, height)
      context.restore()
    }
    // 边缘模式的统计栏可叠在卡片上，保留这块区域原有画面。
    const status = this.status.getBoundingClientRect()
    if (status.width && status.height && !this.status.classList.contains('is-idle-hidden')) {
      context.clearRect(status.left, status.top, status.width, status.height)
    }
    this.output.hidden = false
  }
}
