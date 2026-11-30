import { icon } from './icons'

/** 保留原生 select 作为表单值，弹层统一主题、定位和键盘选择。 */
export function installSelectControls(): { sync: () => void } {
  const updates: (() => void)[] = []
  let closeActive: (() => void) | undefined
  for (const [index, select] of [...document.querySelectorAll('select')].entries()) {
    const wrapper = document.createElement('span'); wrapper.className = 'select-control'
    const button = document.createElement('button'); button.type = 'button'; button.className = 'select-trigger'
    button.setAttribute('role', 'combobox'); button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false')
    const label = document.createElement('span'); label.className = 'select-value'
    button.append(label, icon('chevron'))
    const menu = document.createElement('div'); menu.className = 'select-menu'; menu.id = `select-menu-${index}`
    menu.setAttribute('role', 'listbox'); menu.setAttribute('popover', 'manual')
    const name = select.getAttribute('aria-label') || select.labels?.[0]?.textContent?.split(select.options[0]?.text || '\0')[0]?.trim() || '选择选项'
    button.setAttribute('aria-label', name); menu.setAttribute('aria-label', name)
    button.setAttribute('aria-controls', menu.id)
    const labels = [...(select.labels || [])]
    select.before(wrapper); wrapper.append(select, button); select.hidden = true; select.tabIndex = -1
    document.body.append(menu)
    let active = -1, opened = false, search = '', typedAt = 0
    const options = (): HTMLOptionElement[] => [...select.options]
    const close = (): void => {
      if (!opened) return
      opened = false; menu.hidePopover(); button.setAttribute('aria-expanded', 'false'); button.removeAttribute('aria-activedescendant')
      if (closeActive === close) closeActive = undefined
    }
    const mark = (next: number): void => {
      active = next
      for (const [i, row] of [...menu.children].entries()) (row as HTMLElement).dataset.active = String(i === active)
      const row = menu.children[active] as HTMLElement | undefined
      if (row) { button.setAttribute('aria-activedescendant', row.id); row.scrollIntoView({ block: 'nearest' }) }
    }
    const sync = (): void => {
      label.textContent = select.selectedOptions[0]?.label || '请选择'
      button.disabled = select.disabled
      if (opened) close()
    }
    const choose = (i: number): void => {
      const option = select.options[i]
      if (!option || option.disabled) return
      const changed = select.selectedIndex !== i
      select.selectedIndex = i; close(); sync(); button.focus({ preventScroll: true })
      if (changed) { select.dispatchEvent(new Event('input', { bubbles: true })); select.dispatchEvent(new Event('change', { bubbles: true })) }
    }
    const open = (): void => {
      if (select.disabled || opened) return
      closeActive?.(); closeActive = close
      menu.replaceChildren(...options().map((option, i) => {
        const row = document.createElement('div'); row.className = 'select-option'; row.id = `${menu.id}-${i}`
        row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(option.selected)); row.setAttribute('aria-disabled', String(option.disabled))
        row.append(document.createTextNode(option.label), icon('check')); row.addEventListener('pointerdown', e => e.preventDefault())
        row.addEventListener('click', () => choose(i)); row.addEventListener('pointermove', () => { if (!option.disabled) mark(i) })
        return row
      }))
      opened = true; button.setAttribute('aria-expanded', 'true'); menu.showPopover()
      const rect = button.getBoundingClientRect(), availableBelow = innerHeight - rect.bottom - 12, above = rect.top - 12
      const up = availableBelow < Math.min(240, menu.scrollHeight) && above > availableBelow
      const height = Math.min(320, up ? above : availableBelow)
      menu.style.maxHeight = `${Math.max(36, height)}px`
      menu.style.width = `${Math.min(innerWidth - 24, Math.max(rect.width, 200))}px`
      menu.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - menu.offsetWidth - 12))}px`
      menu.style.top = `${up ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6}px`
      mark(select.selectedIndex)
    }
    button.addEventListener('click', () => opened ? close() : open())
    button.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (opened) { e.preventDefault(); e.stopPropagation(); close() }; return }
      if (e.key === 'Tab') { close(); return }
      if (['Enter', ' '].includes(e.key)) { e.preventDefault(); if (opened) choose(active); else open(); return }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        if (!opened) { open(); return }
        const available = options().flatMap((option, i) => option.disabled ? [] : [i])
        const at = available.indexOf(active), last = available.length - 1
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? last : Math.max(0, Math.min(last, at + (e.key === 'ArrowDown' ? 1 : -1)))
        if (available[next] !== undefined) mark(available[next]!)
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault(); if (!opened) open()
        search = (Date.now() - typedAt < 700 ? search : '') + e.key.toLocaleLowerCase(); typedAt = Date.now()
        const i = options().findIndex(option => !option.disabled && option.label.toLocaleLowerCase().startsWith(search))
        if (i >= 0) mark(i)
      }
    })
    labels.forEach(item => item.addEventListener('click', e => { if (e.target === item) { e.preventDefault(); button.focus() } }))
    select.addEventListener('change', sync)
    select.addEventListener('select-sync', sync)
    new MutationObserver(sync).observe(select, { attributes: true, childList: true, subtree: true, characterData: true })
    document.addEventListener('pointerdown', e => { if (!wrapper.contains(e.target as Node) && !menu.contains(e.target as Node)) close() })
    document.addEventListener('scroll', e => { if (!menu.contains(e.target as Node)) close() }, true)
    button.addEventListener('blur', close)
    window.addEventListener('resize', close)
    document.addEventListener('settings-section-changed', close)
    updates.push(sync); sync()
  }
  return { sync: () => updates.forEach(update => update()) }
}
