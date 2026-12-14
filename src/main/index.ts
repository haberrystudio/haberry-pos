import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, watch } from 'node:fs'
import { getDb, closeDb } from './db'
import { registerIpc } from './ipc'
import { backfillInternalCodes } from './services/catalog'
import { ensureDefaultFeeRules } from './services/money'
import { refreshPromisesAndRatings } from './services/credit'
import { autoBackup } from './services/reports'

/** The icon is baked into the bundle when packaged; in dev it has to be set. */
function devIconPath(): string | undefined {
  if (app.isPackaged) return undefined
  const candidates = [join(__dirname, '../../build/icon.png'), join(process.cwd(), 'build/icon.png')]
  return candidates.find((p) => existsSync(p))
}

const development = !app.isPackaged && process.env.HABERRY_DEV === '1'
if (development) {
  const dir = join(app.getAppPath(), '.haberry-dev')
  mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
  console.log('Haberry POS development profile', dir)
}

function createWindow(): void {
  const icon = devIconPath()
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#F8FAFC',
    title: 'Haberry POS',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const page = join(__dirname, '../renderer/index.html')
  void win.loadFile(page)
  if (development) {
    let timer: ReturnType<typeof setTimeout>
    const watcher = watch(join(__dirname, '../renderer'), (_, name) => {
      if (name !== 'index.html') return
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!win.isDestroyed() && existsSync(page)) win.webContents.reload()
      }, 350)
    })
    win.once('closed', () => { clearTimeout(timer); watcher.close() })
  }
}

/**
 * Full screen for the counter. Hiding the app's own chrome is only half of it —
 * the OS title bar and menu bar take a strip too, and on a small shop monitor
 * that strip is a row of products.
 */
ipcMain.handle('window:fullscreen', (e, on: boolean) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win) return false
  win.setFullScreen(on)
  return win.isFullScreen()
})

app.whenReady().then(() => {
  const devIcon = devIconPath()
  if (devIcon && process.platform === 'darwin') app.dock?.setIcon(devIcon)

  getDb()
  backfillInternalCodes()
  ensureDefaultFeeRules()
  // A promise whose date has passed unpaid is broken; ratings follow from that.
  refreshPromisesAndRatings()
  autoBackup()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', closeDb)

