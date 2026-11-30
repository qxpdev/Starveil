import { BrowserWindow, WebContentsView, type WebContents } from 'electron'
import { IPC } from '../shared/ipc'

/** 主界面保持在原窗口中，设置预先加载一次；导航只改变可见页面，不截图或重建文档。 */
export class MainPages {
  private settings: WebContentsView | null = null
  private settingsReady = false
  private target: 'home' | 'settings' = 'home'
  private section: string | undefined
  private disposed = false

  constructor(private readonly win: BrowserWindow, private readonly preload: string,
    private readonly loadSettings: (contents: WebContents) => Promise<void>,
    private readonly resetPreview: () => void) {
    win.on('resize', this.resize)
    win.on('closed', () => this.dispose())
    // 不把设置初始化放在点击路径上，也不阻塞主界面的首次加载。
    win.webContents.once('did-finish-load', () => this.prepareSettings())
  }

  owns(contents: WebContents): boolean {
    return !this.disposed && (contents === this.win.webContents || contents === this.settings?.webContents)
  }

  sendSettings(channel: string, ...args: unknown[]): void {
    const contents = this.settings?.webContents
    if (contents && !contents.isDestroyed()) contents.send(channel, ...args)
  }

  broadcast(channel: string, ...args: unknown[]): void {
    if (this.disposed || this.win.isDestroyed()) return
    this.win.webContents.send(channel, ...args)
    this.sendSettings(channel, ...args)
  }

  ready(contents: WebContents): void {
    if (contents !== this.settings?.webContents) return
    this.settingsReady = true
    if (this.target === 'settings') this.revealSettings()
  }

  show(page: 'home' | 'settings', section?: string): void {
    if (this.disposed || this.win.isDestroyed()) return
    this.target = page
    this.section = page === 'settings' ? section : undefined
    if (page === 'home') {
      this.settings?.setVisible(false)
      this.resetPreview()
      this.win.webContents.focus()
    } else {
      this.prepareSettings()
      if (this.settingsReady) this.revealSettings()
    }
  }

  private revealSettings(): void {
    if (!this.settings || this.win.isDestroyed()) return
    if (this.section) this.sendSettings(IPC.settingsSection, this.section)
    this.section = undefined
    this.resize()
    this.settings.setVisible(true)
    this.settings.webContents.focus()
    this.sendSettings(IPC.windowStatePush, { maximized: this.win.isMaximized() })
    this.sendSettings(IPC.mainPageShown)
  }

  private readonly resize = (): void => {
    if (!this.settings || this.win.isDestroyed()) return
    const [width, height] = this.win.getContentSize()
    this.settings.setBounds({ x: 0, y: 0, width, height })
  }

  private prepareSettings(): void {
    if (this.settings || this.disposed || this.win.isDestroyed()) return
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, contextIsolation: true, nodeIntegration: false, devTools: false, sandbox: false
    } })
    this.settings = view
    this.settingsReady = false
    view.setBackgroundColor('#f6f8fa')
    view.setVisible(false)
    this.resize()
    this.win.contentView.addChildView(view)
    view.webContents.on('did-start-loading', () => { this.settingsReady = false; this.resetPreview() })
    view.webContents.on('render-process-gone', () => {
      if (this.settings !== view || this.disposed) return
      this.releaseSettings()
      if (!this.win.isDestroyed()) this.win.webContents.focus()
      this.resetPreview()
    })
    void this.loadSettings(view.webContents).catch(() => {
      if (this.settings === view) this.releaseSettings()
    })
  }

  private releaseSettings(): void {
    const view = this.settings
    this.settings = null
    this.settingsReady = false
    if (!view) return
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view)
    if (!view.webContents.isDestroyed()) view.webContents.close()
  }

  private dispose(): void {
    this.disposed = true
    this.win.removeListener('resize', this.resize)
    this.releaseSettings()
  }
}
