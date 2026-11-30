import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown, CircleAlert, Clock3,
  Coins, Copy, Database, Download, FolderOpen, Gamepad2, Gift, History, LayoutDashboard,
  MessageSquare, Minus, Monitor, MousePointer2, Palette, Pin, Play, Plus, RefreshCw,
  Search, Settings2, ShieldCheck, Sparkles, Square, Type, Users, X, createElement
} from 'lucide'

// 静态导入所用图标，避免把整套图标注册表打入每个窗口。
const registry = {
  activity: Activity, 'arrow-left': ArrowLeft, 'arrow-right': ArrowRight, 'arrow-up-right': ArrowUpRight,
  calendar: CalendarDays, check: Check, chevron: ChevronDown, alert: CircleAlert, clock: Clock3, coins: Coins, copy: Copy,
  database: Database, download: Download, folder: FolderOpen, gamepad: Gamepad2, gift: Gift,
  history: History, dashboard: LayoutDashboard, message: MessageSquare, minus: Minus, monitor: Monitor,
  mouse: MousePointer2, palette: Palette, pin: Pin, play: Play, plus: Plus, refresh: RefreshCw,
  search: Search, settings: Settings2, shield: ShieldCheck, sparkles: Sparkles, square: Square,
  type: Type, users: Users, x: X
}
export type IconName = keyof typeof registry

export function icon(name: IconName, className = ''): SVGElement {
  return createElement(registry[name], { width: 18, height: 18, 'stroke-width': 1.8,
    'aria-hidden': 'true', focusable: 'false', class: `lucide ${className}`.trim(), 'data-icon': name })
}

export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-lucide]').forEach(element => {
    const name = element.dataset.lucide as IconName
    if (registry[name]) element.replaceWith(icon(name, element.className))
  })
}
