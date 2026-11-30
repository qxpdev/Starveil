import type { ChatMessage } from './client'
import { parseDouyuList } from './protocol'

interface HighEnergyReference {
  id: string
  roomId: string
  userId?: string
  nick: string
  avatar?: string
  content?: string
  realPriceFishFin?: number
  priceFishFin?: number
}

export interface HighEnergyEvent {
  action: 'snapshot' | 'add' | 'remove'
  records: HighEnergyReference[]
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') { try { return record(JSON.parse(value)) } catch { return {} } }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : '' }
function identifier(value: unknown): string {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : text(value)
  return /^[a-zA-Z0-9_-]{1,100}$/.test(id) ? id : ''
}

/** 斗鱼高能详情的 realPrice 和 price 都以百分之一鱼翅为单位。 */
function fishFin(value: unknown): number | undefined {
  const amount = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0 ? amount / 100 : undefined
}

// 官网与高能共用队列的陪玩订单单独展示，订单价格不属于弹幕。
function isCompanionOrder(bizType: unknown): boolean { return bizType === 1 || bizType === '1' }

/**
 * 官网 HighEnergyServices.userList/anchorList:
 * voice_trlt / anchor_voice_trlt 的 mtype=2 为新增，list 为两层 STT 数组。
 * mtype=1 是已有记录快照，其他类型是撤下记录；都不能重播为新弹幕。
 */
export function parseHighEnergyEvent(fields: Record<string, string>, roomId: string): HighEnergyEvent | null {
  if (fields.type !== 'voice_trlt' && fields.type !== 'anchor_voice_trlt') return null
  const action = fields.mtype === '2' ? 'add' : fields.mtype === '1' ? 'snapshot' : 'remove'
  const records: HighEnergyReference[] = []
  if (fields.rid && fields.rid !== roomId) return { action, records }
  for (const item of parseDouyuList(fields.list || '')) {
    const id = identifier(item.vrId)
    if (!id || (item.rid && item.rid !== roomId) || isCompanionOrder(item.bizType)) continue
    records.push({ id, roomId, nick: text(item.un), userId: identifier(item.uid) || undefined,
      avatar: text(item.uat) || undefined, content: text(item.content) || undefined,
      realPriceFishFin: fishFin(item.realPrice), priceFishFin: fishFin(item.price) })
  }
  return { action, records }
}

/** content 来自该记录的公开详情或原广播，鱼翅金额优先采用 realPrice。 */
export function highEnergyChat(detail: unknown, reference: HighEnergyReference): ChatMessage | null {
  const data = record(detail)
  if (identifier(data.voiceRecordId) !== reference.id) return null
  const roomId = identifier(data.rid ?? data.roomId)
  if (roomId && roomId !== reference.roomId) return null
  const content = text(data.content) || reference.content
  if (!content || content.length > 10_000) return null
  const price = data.realPrice !== undefined ? fishFin(data.realPrice) : reference.realPriceFishFin ??
    (data.price !== undefined ? fishFin(data.price) : reference.priceFishFin)
  return {
    messageId: 'high-energy:' + reference.roomId + ':' + reference.id,
    roomId: reference.roomId,
    userId: identifier(data.uid) || reference.userId,
    nick: text(data.userNick) || reference.nick || '观众',
    avatar: text(data.userIcon) || reference.avatar,
    text: content,
    isHighEnergy: true,
    ...(price !== undefined ? { highEnergyPriceFishFin: price } : {})
  }
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) throw new Error('高能正文接口 HTTP ' + response.status)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > 512 * 1024) throw new Error('高能正文响应过大')
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally { await reader.cancel() }
}

/** 新广播缺少正文或实际鱼翅金额时读取官方详情；访客 CSRF 仅存内存。 */
export class HighEnergyReader {
  private pending = new Map<string, HighEnergyReference>()
  private seen = new Set<string>()
  private removed = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private controller = new AbortController()
  private work: Promise<void> | null = null
  private csrf: { cookie: string; token: string; at: number } | null = null

  constructor(private onMessage: (message: ChatMessage) => void, private request: typeof fetch = fetch,
    private onError: (error: Error) => void = () => {}) {}

  accept(event: HighEnergyEvent): void {
    if (this.controller.signal.aborted) return
    for (const ref of event.records) {
      if (event.action !== 'add') {
        this.seen.add(ref.id)
        if (event.action === 'remove') { this.pending.delete(ref.id); this.removed.add(ref.id) }
        continue
      }
      if (this.seen.has(ref.id)) continue
      this.seen.add(ref.id)
      if (ref.content && ref.realPriceFishFin !== undefined) this.emitBroadcast(ref)
      else this.pending.set(ref.id, ref)
    }
    while (this.pending.size > 100) {
      const ref = this.pending.values().next().value!
      this.pending.delete(ref.id)
      this.emitBroadcast(ref)
    }
    while (this.seen.size > 2000) {
      const id = this.seen.values().next().value!
      this.seen.delete(id); this.removed.delete(id)
    }
    if (this.pending.size && !this.timer && !this.work) this.timer = setTimeout(() => { void this.flush() }, 80)
  }

  private emitBroadcast(ref: HighEnergyReference): void {
    if (!ref.content || this.removed.has(ref.id) || this.controller.signal.aborted) return
    const chat = highEnergyChat({ voiceRecordId: ref.id }, ref)
    if (chat) this.onMessage(chat)
  }

  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.work) return this.work
    if (this.controller.signal.aborted || !this.pending.size) return Promise.resolve()
    const requested = new Map([...this.pending].slice(0, 40))
    for (const id of requested.keys()) this.pending.delete(id)
    this.work = this.resolve(requested).catch(error => {
      if (!this.controller.signal.aborted) this.onError(error instanceof Error ? error : new Error(String(error)))
    }).finally(() => {
      for (const ref of requested.values()) this.emitBroadcast(ref)
      this.work = null
      if (this.pending.size && !this.controller.signal.aborted) this.timer = setTimeout(() => { void this.flush() }, 80)
    })
    return this.work
  }

  private async resolve(requested: Map<string, HighEnergyReference>): Promise<void> {
    const references = [...requested.values()]
    const origin = 'https://www.douyu.com'
    const headers = { 'User-Agent': 'Mozilla/5.0', Referer: origin + '/pages/high-energy-barrage',
      'X-Requested-With': 'XMLHttpRequest' }
    const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(8000)])
    if (!this.csrf || Date.now() - this.csrf.at > 300_000) {
      const response = await this.request(origin + '/curl/csrfNlApi/getCsrfCookie', { headers, signal, redirect: 'error' })
      const cookies = response.headers.getSetCookie().map(value => value.split(';')[0]!)
      const token = cookies.find(value => value.startsWith('acf_ccn='))?.slice(8)
      await boundedJson(response)
      if (!token) throw new Error('高能正文接口暂未提供访客校验信息')
      this.csrf = { cookie: cookies.join('; '), token: decodeURIComponent(token), at: Date.now() }
    }
    const response = await this.request(origin + '/japi/revenuenc/web/voiceDanmu/play/batchVoiceDetail', {
      method: 'POST', redirect: 'error', signal,
      headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: this.csrf.cookie },
      body: new URLSearchParams({ rid: references[0]!.roomId, recordIdList: references.map(ref => ref.id).join(','), ctn: this.csrf.token })
    })
    if (response.status === 403) this.csrf = null
    const result = record(await boundedJson(response))
    if (Number(result.error) !== 0) throw new Error('斗鱼暂未返回高能弹幕正文')
    const records = record(result.data).recordList
    if (!Array.isArray(records)) return
    for (const detail of records.slice(0, 100)) {
      const data = record(detail)
      const ref = requested.get(identifier(data.voiceRecordId))
      if (!ref || this.removed.has(ref.id) || this.controller.signal.aborted) continue
      if (isCompanionOrder(data.bizType)) {
        const roomId = identifier(data.rid ?? data.roomId)
        if (!roomId || roomId === ref.roomId) requested.delete(ref.id)
        continue
      }
      const chat = highEnergyChat(data, ref)
      if (chat) { requested.delete(ref.id); this.onMessage(chat) }
    }
  }

  stop(): void {
    this.controller.abort()
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.pending.clear()
    this.seen.clear()
    this.removed.clear()
    this.csrf = null
  }
}
