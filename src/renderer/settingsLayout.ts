import { fadeContent, installSelectionIndicator } from './interfaceMotion'

/** 保留旧版主面板和收藏链接的入口。 */
const legacySections: Record<string, { page: string; group: string }> = {
  edge: { page: 'window', group: 'settings-window-2' },
  filters: { page: 'messages', group: 'settings-messages-4' },
  advanced: { page: 'motion', group: 'settings-motion-0' }
}

export function installSettingsLayout(onNavigate: () => void): void {
  const search = document.getElementById('settingsSearch') as HTMLInputElement
  const clearSearch = document.getElementById('clearSettingsSearch') as HTMLButtonElement
  const searchShortcut = document.getElementById('settingsSearchShortcut')!
  const pages = [...document.querySelectorAll<HTMLElement>('[data-page]')]
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-section]')]
  const scroll = document.querySelector<HTMLElement>('.settings-scroll')!
  const outline = document.getElementById('settingsOutline')!
  const positions: Record<string, number> = {}
  try {
    const saved = JSON.parse(sessionStorage.getItem('settingsScrollPositions') || '{}') as Record<string, unknown>
    for (const page of pages) {
      const value = saved[page.dataset.page!]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) positions[page.dataset.page!] = value
    }
  } catch { /* 无已保存位置时从页首开始 */ }
  let searching = false
  let outlineFrame = 0
  let selected = 'window'
  try { selected = localStorage.getItem('settingsSection') || selected } catch { /* 存储不可用仍可操作 */ }
  selected = new URLSearchParams(location.search).get('section') || selected
  const initialGroup = legacySections[selected]?.group
  selected = legacySections[selected]?.page || selected
  if (!pages.some(page => page.dataset.page === selected)) selected = 'window'
  const groups = pages.flatMap(page => [...page.querySelectorAll<HTMLElement>('[data-settings-group]')].map(group => ({
    page, group, title: group.querySelector('h2')?.textContent || '',
    rows: [...group.querySelectorAll<HTMLElement>('.setting-item')]
  })))
  const jump = (id: string, smooth = false): void => document.getElementById(id)?.scrollIntoView({
    block: 'start', behavior: smooth && !document.documentElement.classList.contains('reduce-motion') ? 'smooth' : 'instant'
  })
  const syncOutline = (): void => {
    outlineFrame = 0
    if (outline.hidden) return
    const current = groups.filter(entry => entry.page.dataset.page === selected)
    const top = scroll.getBoundingClientRect().top + 32
    const last = scroll.scrollTop > 1 && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 3
    let id = current[0]?.group.id
    for (const entry of current) if (last || entry.group.getBoundingClientRect().top <= top) id = entry.group.id
    for (const button of outline.querySelectorAll<HTMLButtonElement>('button')) {
      if (button.dataset.group === id) button.setAttribute('aria-current', 'location')
      else button.removeAttribute('aria-current')
    }
  }
  const scheduleOutline = (): void => { if (!outlineFrame) outlineFrame = requestAnimationFrame(syncOutline) }
  scroll.addEventListener('scroll', () => {
    if (!searching) positions[selected] = scroll.scrollTop
    scheduleOutline()
  }, { passive: true })
  window.addEventListener('resize', scheduleOutline)
  window.addEventListener('pagehide', () => {
    if (outlineFrame) cancelAnimationFrame(outlineFrame)
    if (!searching) positions[selected] = scroll.scrollTop
    try { sessionStorage.setItem('settingsScrollPositions', JSON.stringify(positions)) } catch { /* 不影响导航 */ }
  })
  const apply = (): void => {
    const query = search.value.trim().toLocaleLowerCase()
    clearSearch.hidden = !search.value
    searchShortcut.hidden = Boolean(search.value)
    let matches = 0
    for (const page of pages) {
      let pageMatches = 0
      for (const entry of groups.filter(entry => entry.page === page)) {
        let groupMatches = 0
        for (const row of entry.rows) {
          const match = !query || `${page.dataset.title} ${entry.title} ${row.textContent}`.toLocaleLowerCase().includes(query)
          row.hidden = !match
          if (match) groupMatches++
        }
        entry.group.hidden = groupMatches === 0
        pageMatches += groupMatches
      }
      page.hidden = query ? pageMatches === 0 : page.dataset.page !== selected
      page.classList.toggle('is-search-result', Boolean(query))
      if (!page.hidden) matches += pageMatches
    }
    for (const button of buttons) {
      if (!query && button.dataset.section === selected) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
    }
    if (!query) buttons.find(button => button.dataset.section === selected)!.scrollIntoView({ block: 'nearest' })
    const current = pages.find(page => page.dataset.page === selected)!
    document.getElementById('settingsTitle')!.textContent = query ? '搜索设置' : current.dataset.title!
    document.getElementById('settingsDescription')!.textContent = query ? `“${search.value.trim()}” · ${matches} 项相关设置` : current.dataset.description!
    document.getElementById('noResults')!.hidden = matches > 0
    outline.replaceChildren(); outline.hidden = Boolean(query)
    for (const entry of groups.filter(entry => entry.page === current)) {
      const button = document.createElement('button')
      button.type = 'button'; button.textContent = entry.title; button.dataset.group = entry.group.id
      button.addEventListener('click', () => jump(entry.group.id, true)); outline.appendChild(button)
    }
    document.dispatchEvent(new CustomEvent('settings-section-changed', { detail: query ? 'search' : selected }))
    scheduleOutline()
  }
  const navigate = (section: string): void => {
    const destination = legacySections[section], page = destination?.page || section
    if (!pages.some(entry => entry.dataset.page === page)) return
    if (page === selected && !searching && !destination) return
    if (!searching) positions[selected] = scroll.scrollTop
    const changed = page !== selected || searching
    onNavigate(); selected = page; search.value = ''; searching = false
    try { localStorage.setItem('settingsSection', selected) } catch { /* 无需阻止分类切换 */ }
    apply(); scroll.scrollTop = positions[page] || 0
    if (destination) jump(destination.group)
    if (changed) fadeContent(scroll)
  }
  buttons.forEach(button => button.addEventListener('click', () => navigate(button.dataset.section!)))
  document.querySelectorAll<HTMLElement>('[data-settings-link]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.settingsLink!)))
  window.settingsApi.onSettingsSection(navigate)
  const applySearch = (): void => {
    if (!searching) positions[selected] = scroll.scrollTop
    const previous = searching
    searching = Boolean(search.value.trim())
    onNavigate(); apply(); scroll.scrollTop = searching ? 0 : positions[selected] || 0
    if (previous !== searching) fadeContent(scroll)
  }
  search.addEventListener('input', applySearch)
  clearSearch.addEventListener('click', () => { search.value = ''; applySearch(); search.focus() })
  search.addEventListener('keydown', event => { if (event.key === 'Escape') { search.value = ''; applySearch() } })
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); search.focus(); search.select() }
  })
  apply()
  if (initialGroup) jump(initialGroup)
  else scroll.scrollTop = positions[selected] || 0
  installSelectionIndicator(document.querySelector<HTMLElement>('.settings-nav')!)
  installSelectionIndicator(outline, 'button', 'line')
}
