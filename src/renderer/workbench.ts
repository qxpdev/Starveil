import type { DanmakuPayload, GiftCatalogStatus, InteractionRecord, InteractionSnapshot } from '../shared/types'
import { giftQuantity } from '../shared/giftPresentation'
import { interactionStatus } from '../shared/interactionStatus'
import { officialGiftUrl } from '../shared/giftMedia'
import { icon } from './icons'
import { fadeContent, installSelectionIndicator } from './interfaceMotion'

const el = (id: string): HTMLElement => document.getElementById(id)!
const count = (n: number): string => n.toLocaleString('zh-CN')
const money = (n: number | null | undefined): string => n == null ? '未确认' : `¥${n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const time = (at: number): string => new Date(at).toLocaleTimeString('zh-CN', { hour12: false })
function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag); element.className = className; element.textContent = text; return element
}
function giftValue(p: DanmakuPayload): number | null {
  return p.giftIsFree ? 0 : p.giftPrice == null ? null : Math.round(p.giftPrice * 100) * giftQuantity(p) / 100
}
function rewardAmount(p: DanmakuPayload): string {
  const s = p.lotterySummary
  if (!s) return money(giftValue(p))
  if (!s.rewardCount) return '尚未收到'
  if (s.rewardCount === s.unpricedRewardCount) return '价格未确认'
  return money(s.rewardValue) + (s.unpricedRewardCount ? ' + 待确认' : '')
}

export function installWorkbench(openSettings: (section: string) => Promise<void>): { renderCatalog: (status: GiftCatalogStatus) => void } {
  const api = window.settingsApi
  const search = el('interactionSearch') as HTMLInputElement
  const dialog = el('interactionDetail') as HTMLDialogElement
  const main = document.querySelector<HTMLElement>('.home-main')!
  const positions: Record<string, number> = {}
  try {
    const stored = JSON.parse(sessionStorage.getItem('homeScrollPositions') || '{}') as Record<string, unknown>
    for (const name of ['workbench', 'interactions']) {
      const value = stored[name]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) positions[name] = value
    }
  } catch { /* 无已保存位置时从页首开始 */ }
  let latest: InteractionSnapshot | null = null
  let detailKey = ''
  let reviewOnly = false
  let catalogState: GiftCatalogStatus['state'] = 'idle'
  let refreshing = false
  let refreshNotice = ''
  let view = 'workbench'
  let initialized = false
  let restored = false
  const showError = (error: unknown): void => {
    el('workbenchError').hidden = false
    el('workbenchError').textContent = `记录或资料暂时无法更新：${error instanceof Error ? error.message : String(error)}。可重试刷新资料。`
    if (dialog.open) { refreshNotice = '刷新失败，已保留当前记录。请稍后重试。'; el('detailUpdateNote').textContent = refreshNotice }
  }

  function navigate(next: string, focus = true): void {
    const destination = next === 'interactions' ? 'interactions' : 'workbench'
    if (initialized && destination === view) return
    if (restored) positions[view] = main.scrollTop
    const animate = initialized
    view = destination
    el('workbenchPanel').hidden = view !== 'workbench'
    el('interactionsPanel').hidden = view !== 'interactions'
    el('pageTitle').textContent = view === 'workbench' ? '直播工作台' : '互动记录'
    el('pageDescription').textContent = view === 'workbench' ? '管理直播间连接，查看直播统计与礼物记录。' : '搜索礼物记录，核对投入、奖励和来源。'
    document.querySelectorAll<HTMLElement>('[data-home-view]').forEach(button => {
      if (button.dataset.homeView === view) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
    })
    try { sessionStorage.setItem('homeView', view) } catch { /* 导航不依赖存储 */ }
    main.scrollTop = positions[view] || 0
    if (focus) el('pageTitle').focus({ preventScroll: true })
    if (animate) fadeContent(el(view === 'workbench' ? 'workbenchPanel' : 'interactionsPanel'))
    initialized = true
  }

  function paintRow(button: HTMLButtonElement, record: InteractionRecord, detailed: boolean): void {
    const signature = JSON.stringify(record)
    if (button.dataset.signature === signature) return
    button.dataset.signature = signature
    const p = record.payload, s = p.lotterySummary, status = interactionStatus(p)
    const image = node('span', 'record-image')
    const url = officialGiftUrl(p.giftImage)
    if (url) {
      const img = document.createElement('img'); img.alt = ''; img.src = url; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'
      img.addEventListener('error', () => image.replaceChildren(icon(s ? 'gamepad' : 'gift')), { once: true }); image.append(img)
    } else image.append(icon(s ? 'gamepad' : 'gift'))
    const info = node('span', 'record-info')
    const quantity = p.giftKind === 'diamond'
      ? ''
      : s ? s.inputCount ? ` ×${count(s.inputCount)}` : ' · 仅收到奖励' : giftQuantity(p) ? ` ×${count(giftQuantity(p))}` : ''
    info.append(node('strong', '', p.nick || '观众'), node('small', '', `${p.lotteryActivityName ? `${p.lotteryActivityName} · ` : ''}${p.giftName || '礼物'}${quantity}`))
    const amount = node('span', 'record-money')
    if (s) {
      const input = node('span'); input.append(node('small', '', '投入'), document.createTextNode(s.inputCount ? money(s.inputValue) : '未收到'))
      const reward = node('span'); reward.append(node('small', '', '奖励'), document.createTextNode(rewardAmount(p)))
      amount.append(input, reward)
    } else if (p.giftPrice == null && p.giftReferencePrice != null) {
      amount.append(node('small', '', '官方标价'), document.createTextNode(money(p.giftReferencePrice)))
    } else amount.textContent = p.giftKind === 'diamond' || p.giftKind === 'noble'
      ? p.giftPrice == null ? '金额未提供' : rewardAmount(p)
      : giftQuantity(p) ? rewardAmount(p) : '身份互动'
    const badge = node('span', 'record-status', status.label); badge.dataset.tone = status.tone
    button.title = status.description
    button.replaceChildren(...(detailed ? [node('span', 'record-time', time(record.receivedAt))] : []), image, info, amount, badge, icon('arrow-right', 'record-chevron'))
    button.setAttribute('aria-label', `${p.nick}，${p.lotteryActivityName || ''}${p.giftName || '礼物'}，${status.label}，查看详情`)
  }

  function paintList(host: HTMLElement, records: InteractionRecord[], detailed = false): void {
    const previous = new Map([...host.querySelectorAll<HTMLButtonElement>('.record-row')].map(row => [row.dataset.key!, row]))
    const focused = document.activeElement instanceof HTMLButtonElement && document.activeElement.parentElement === host ? document.activeElement : null
    for (const [index, record] of records.entries()) {
      let button = previous.get(record.key)
      if (!button) {
        button = node('button', 'record-row'); button.type = 'button'; button.dataset.key = record.key
        button.addEventListener('click', () => {
          detailKey = record.key; refreshNotice = ''; paintDetail()
          if (!dialog.open) dialog.showModal()
        })
      }
      previous.delete(record.key)
      paintRow(button, record, detailed)
      if (host.children[index] !== button) host.insertBefore(button, host.children[index] || null)
    }
    previous.forEach(row => row.remove())
    if (focused?.isConnected && document.activeElement !== focused && !dialog.open) focused.focus({ preventScroll: true })
  }

  function paintRecords(): void {
    if (!latest) return
    const query = search.value.trim().toLocaleLowerCase()
    const records = latest.records.filter(record => {
      const p = record.payload
      const content = [p.nick, p.userId, p.giftName, p.giftId, p.lotteryActivityName, ...(p.lotterySummary?.rewards.map(r => r.name) || [])].join(' ').toLocaleLowerCase()
      return (!reviewOnly || interactionStatus(p).needsReview) && (!query || content.includes(query))
    })
    paintList(el('recentRows'), latest.records.slice(0, 3))
    paintList(el('interactionRows'), records, true)
    el('recentEmpty').hidden = latest.records.length > 0
    el('interactionsEmpty').hidden = records.length > 0
    el('emptyTitle').textContent = query ? '没有找到相关记录' : reviewOnly ? '当前没有需要核对的记录' : '还没有互动记录'
    el('emptyDescription').textContent = query ? '试试观众昵称、玩法或礼物名称，也可以清除筛选。' : reviewOnly ? '后续出现来源不明或价格缺失的记录时，会集中显示在这里。' : '收到礼物后，将在这里显示投入、奖励和归属状态。'
    el('clearRecordFilters').hidden = !query && !reviewOnly
    el('recordResultCount').textContent = `${count(records.length)} 组记录${query || reviewOnly ? ` · 共 ${latest.records.length} 组` : ''}`
    const reviewCount = latest.records.filter(record => interactionStatus(record.payload).needsReview).length
    el('reviewCount').textContent = String(reviewCount)
    el('reviewBadge').textContent = String(reviewCount); el('reviewBadge').hidden = reviewCount === 0
    el('reviewPending').hidden = reviewCount === 0
    el('reviewPendingCount').textContent = `${count(reviewCount)} 组`
    el('filterAll').setAttribute('aria-pressed', String(!reviewOnly)); el('filterReview').setAttribute('aria-pressed', String(reviewOnly))
    if (dialog.open) paintDetail()
  }

  function paintDetail(): void {
    const record = latest?.records.find(record => record.key === detailKey)
    if (!record) {
      el('detailActions').hidden = true
      el('detailUpdateNote').hidden = false
      el('detailUpdateNote').textContent = '这组记录已移出近期列表，当前详情保留上次内容。长期数据可到历史统计查看。'
      return
    }
    const p = record.payload, s = p.lotterySummary, status = interactionStatus(p)
    const batchOnly = p.lotteryMatchReason === 'multiple-rounds' && !status.needsReview && p.giftPriceSource !== 'manual'
    el('detailActions').hidden = batchOnly
    el('detailUpdateNote').hidden = batchOnly
    el('detailTitle').textContent = `${p.lotteryActivityName ? `${p.lotteryActivityName} · ` : ''}${p.giftName || '礼物'}`
    el('detailViewer').textContent = `${p.nick || '观众'} · 房间 ${p.roomId || latest?.roomId || '未记录'} · ${time(record.receivedAt)}`
    const metric = (label: string, value: string, caption: string): HTMLElement => {
      const item = node('div'); item.append(node('span', '', label), node('strong', '', value), node('small', '', caption)); return item
    }
    el('detailAmounts').replaceChildren(...(s
      ? [metric('投入', s.inputCount ? money(s.inputValue) : '未收到', `${count(s.inputCount)} 件投入礼物`), metric('已收到奖励', rewardAmount(p), `${count(s.rewardCount)} 件奖励`)]
      : p.giftKind === 'diamond'
        ? [metric(p.giftSubscriptionAction === 'renew' ? '续费时长' : '开通时长', p.giftSubscriptionMonths ? `${count(p.giftSubscriptionMonths)} 个月` : '未提供', '按本次开通或续费消息记录'),
          p.giftPrice == null
            ? metric(p.giftReferencePrice == null ? '消费金额' : '官方标价', p.giftReferencePrice == null ? '未提供' : money(p.giftReferencePrice), p.giftReferencePrice == null ? '平台消息没有提供实付金额' : '本次时长对应的官方标准价')
            : metric('消费金额', rewardAmount(p), '按平台确认的金额记录')]
        : [metric('收到数量', count(giftQuantity(p)), '件礼物'), metric('礼物金额', rewardAmount(p), p.giftPriceSource === 'manual' ? '使用手动单价' : p.giftIsFree ? '平台确认为免费' : p.giftPrice == null ? '单价尚未确认' : '使用官方单价')]))
    el('detailStatus').textContent = status.label; el('detailStatus').dataset.tone = status.tone
    el('detailStatusDescription').textContent = p.giftKind === 'diamond'
      ? `已记录本次${p.giftSubscriptionAction === 'renew' ? '续费' : '开通'}，时长按平台消息显示。` : status.description
    el('detailPricing').textContent = s
      ? s.unpricedRewardCount ? `另有 ${count(s.unpricedRewardCount)} 件奖励价格未确认，显示金额仅包含已确认部分。` : s.rewardCount ? '奖励金额按实际奖品单价计算，投入金额单独列出。' : '尚未收到的奖励不计作零元，也不会按概率推算。'
      : p.giftKind === 'diamond' && p.giftPrice == null
        ? p.giftReferencePrice != null ? '官方标价仅供参考，可能与本次实付不同。消息没有提供实付金额，因此标价不计入消费统计。' : '开通或续费已记录；平台消息没有提供实付金额，因此不按套餐价格推算消费。'
        : p.giftPrice == null && !p.giftIsFree ? '价格与归属分别核对；单价缺失不会影响礼物数量。' : '金额不代表主播实际结算收入。'
    const rewards = (s?.rewards || []).map(reward => {
      const item = node('div'); item.append(node('span', '', `${reward.name} ×${count(reward.count)}`), node('strong', '', money(reward.value))); return item
    })
    el('detailRewards').replaceChildren(...rewards)
    const facts: [string, string][] = [
      ['用户昵称', p.nick || '消息未提供'],
      ['用户 UID', p.userId && p.userId !== '0' ? p.userId : '消息未提供'],
      [s ? '投入礼物 ID' : p.giftCatalogType === 'prop' ? '奖励道具 ID' : '礼物 ID', p.giftId || '消息未提供'],
      ['收到时间', new Date(record.receivedAt).toLocaleString('zh-CN', { hour12: false })],
      ['最近更新', new Date(record.updatedAt).toLocaleString('zh-CN', { hour12: false })]
    ]
    if (s?.ruleText) facts.push(['官方玩法说明', s.ruleText])
    if (p.lotteryCandidates?.length) facts.push(['候选投入', p.lotteryCandidates.map(candidate =>
      `${time(candidate.receivedAt)} · ${candidate.giftName} ×${count(candidate.inputCount)}`).join('；')])
    if (p.sourceGiftId) facts.splice(2, 0, ['消息来源 ID', p.sourceGiftId])
    el('detailFacts').replaceChildren(...facts.flatMap(([key, value]) => [node('dt', '', key), node('dd', '', value)]))
    el('detailUpdateNote').textContent = refreshNotice || (p.giftKind === 'diamond'
      ? '官方资料更新后，会重新核对当前记录的标价。'
      : '记录随收到的奖励与官方资料更新。这里只展示本机已收到的消息，不代表最终结算。')
  }

  function renderSnapshot(snapshot: InteractionSnapshot): void {
    const changed = !latest || latest.revision !== snapshot.revision
    latest = snapshot
    const stats = snapshot.stats, active = Boolean(snapshot.roomId)
    el('statsHeading').textContent = stats.scope === 'session' ? '本次运行累计' : '今日统计'
    el('sidebarRoom').textContent = snapshot.roomId || '尚未连接'
    for (const [id, value] of [['statUsers', stats.danmakuUsers], ['statChats', stats.danmakuCount], ['statGifts', stats.giftCount]] as const) el(id).textContent = active ? count(value) : '—'
    el('statValue').textContent = active ? money(stats.giftValue) : '—'
    el('statValueNote').textContent = stats.unknownGiftCount ? `${count(stats.unknownGiftCount)} 件价格未确认` : '按已确认价格累计'
    el('sessionScope').textContent = active ? `房间 ${stats.roomId || snapshot.roomId}${stats.scope === 'today' ? ` · ${stats.date || ''} · 零点切换` : stats.startedAt ? ` · ${time(stats.startedAt)} 开始` : ''}`
      : snapshot.roomId ? `房间 ${snapshot.roomId} · 等待消息` : '连接后开始记录'
    el('lastMessage').textContent = snapshot.lastMessageAt ? `最近收到 ${time(snapshot.lastMessageAt)}` : '等待第一条消息'
    el('recordScope').textContent = `${snapshot.roomId ? `房间 ${snapshot.roomId} 的近期记录` : '当前房间的近期记录'}。同房间重连保留；切换房间或退出应用后清空。长期记录请查看历史统计。`
    if (changed) paintRecords()
    if (!restored) { main.scrollTop = positions[view] || 0; restored = true }
  }

  function renderCatalog(status: GiftCatalogStatus): void {
    catalogState = status.state
    el('catalogDetails').dataset.state = status.state
    el('giftPriceHint').textContent = status.state === 'ready' ? `已确认 ${count(status.pricedCount)} 种价格${status.updatedAt ? ` · ${time(status.updatedAt)} 更新` : ''}`
      : status.state === 'loading' ? '正在核对官方资料…' : status.state === 'error' ? '更新失败 · 保留已有资料，可重试' : '连接直播间后自动更新'
    const sources = status.gameplaySources || []
    el('gameplaySources').replaceChildren(...(sources.length ? sources.map(source => {
      const chip = node('span', 'source-chip'); chip.dataset.state = source.state
      chip.append(icon(source.state === 'ready' ? 'check' : 'alert'), document.createTextNode(`${source.name} · ${source.state === 'ready' ? '已载入' : source.state === 'error' ? '获取失败' : '暂无配置'}`))
      chip.title = source.state === 'ready' ? `已载入 ${source.inputCount} 种玩法投入。具体关联仍需核对收到的用户与奖励消息。` : '保留已收到的礼物；资料恢复后可重新核对。'
      return chip
    }) : [node('span', '', status.state === 'loading' ? '正在核对各玩法的官方资料…' : '连接直播间后，将自动核对各玩法的官方资料。')]))
    document.querySelectorAll<HTMLButtonElement>('[data-refresh-catalog]').forEach(button => {
      button.disabled = refreshing || status.state === 'idle' || status.state === 'loading'
      button.title = status.state === 'idle' ? '连接直播间后可刷新资料' : '重新获取官方礼物、奖池和价格资料'
    })
  }

  document.querySelectorAll<HTMLElement>('[data-home-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.homeView!)))
  el('viewInteractions').addEventListener('click', () => navigate('interactions'))
  el('reviewPending').addEventListener('click', () => {
    reviewOnly = true; search.value = ''; paintRecords(); navigate('interactions')
    main.scrollTop = 0
  })
  el('focusRoom').addEventListener('click', () => { el('roomId').focus(); el('roomId').scrollIntoView({ block: 'center' }) })
  el('openDisplaySettings').addEventListener('click', () => { void openSettings('window') })
  el('openGiftPricing').addEventListener('click', () => { dialog.close(); void openSettings('lottery') })
  el('closeDetail').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => { detailKey = '' })
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
  search.addEventListener('input', paintRecords)
  search.addEventListener('keydown', event => { if (event.key === 'Escape') { search.value = ''; paintRecords() } })
  el('filterAll').addEventListener('click', () => { if (reviewOnly) { reviewOnly = false; paintRecords(); fadeContent(el('recordResults')) } })
  el('filterReview').addEventListener('click', () => { if (!reviewOnly) { reviewOnly = true; paintRecords(); fadeContent(el('recordResults')) } })
  el('clearRecordFilters').addEventListener('click', () => { reviewOnly = false; search.value = ''; paintRecords(); search.focus() })
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && !dialog.open) { event.preventDefault(); navigate('interactions', false); search.focus(); search.select() }
  })
  document.querySelectorAll<HTMLButtonElement>('[data-refresh-catalog]').forEach(button => button.addEventListener('click', () => {
    if (refreshing || catalogState === 'idle' || catalogState === 'loading') return
    refreshing = true; el('workbenchError').hidden = true
    refreshNotice = '正在重新核对官方礼物与玩法资料…'
    if (dialog.open) el('detailUpdateNote').textContent = refreshNotice
    document.querySelectorAll<HTMLButtonElement>('[data-refresh-catalog]').forEach(button => { button.disabled = true })
    void api.refreshGiftCatalog().then(status => {
      refreshing = false
      refreshNotice = status.state === 'ready' ? '资料已更新，近期记录已重新核对。' : status.state === 'idle' ? '当前未连接直播间。连接后可刷新官方资料。' : '资料更新失败，已保留当前记录。请稍后重试。'
      renderCatalog(status)
      if (dialog.open) el('detailUpdateNote').textContent = refreshNotice
      return api.getInteractions()
    }).then(renderSnapshot).catch(error => {
      refreshing = false; showError(error)
      document.querySelectorAll<HTMLButtonElement>('[data-refresh-catalog]').forEach(button => { button.disabled = false })
    })
  }))
  api.onInteractions(renderSnapshot)
  void api.getInteractions().then(renderSnapshot).catch(showError)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void api.getInteractions().then(renderSnapshot).catch(showError) })
  try {
    view = sessionStorage.getItem('homeView') || view
    reviewOnly = sessionStorage.getItem('homeReviewOnly') === 'true'
    search.value = sessionStorage.getItem('homeRecordSearch') || ''
  } catch { /* 默认工作台 */ }
  navigate(view, false)
  main.addEventListener('scroll', () => { if (restored) positions[view] = main.scrollTop }, { passive: true })
  window.addEventListener('pagehide', () => {
    positions[view] = main.scrollTop
    try {
      sessionStorage.setItem('homeScrollPositions', JSON.stringify(positions))
      sessionStorage.setItem('homeReviewOnly', String(reviewOnly))
      sessionStorage.setItem('homeRecordSearch', search.value)
    } catch { /* 不影响页面离开 */ }
  })
  installSelectionIndicator(document.querySelector<HTMLElement>('.app-nav')!)
  installSelectionIndicator(document.querySelector<HTMLElement>('.record-filters')!)
  return { renderCatalog }
}
