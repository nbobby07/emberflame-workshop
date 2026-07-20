import { app, BrowserWindow, session, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { WorkshopStore } from './store'
import { TerminalService } from './services/terminal-service'
import { PreviewService } from './services/preview-service'
import { FileService } from './services/file-service'
import { GitService } from './services/git-service'
import { WorkflowService } from './services/workflow-service'
import { registerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null
let terminalService: TerminalService | null = null
let previewService: PreviewService | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 980,
    minWidth: 1050,
    minHeight: 700,
    show: false,
    backgroundColor: '#090b10',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#101319', symbolColor: '#c8d0dc', height: 38 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => { mainWindow = null })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!is.dev || !url.startsWith(process.env.ELECTRON_RENDERER_URL ?? '')) event.preventDefault()
  })
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    const allowed = /^http:\/\/(127\.0\.0\.1|localhost):\d+(\/|$)/.test(params.src ?? '')
    if (!allowed) { event.preventDefault(); return }
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    delete webPreferences.preload
  })
  mainWindow.webContents.on('did-attach-webview', (_event, guest) => {
    guest.setWindowOpenHandler(() => ({ action: 'deny' }))
    guest.on('will-navigate', (event, url) => {
      const current = new URL(guest.getURL())
      const next = new URL(url)
      if (next.hostname !== current.hostname || next.port !== current.port || next.protocol !== current.protocol) event.preventDefault()
    })
    guest.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    guest.session.setPermissionCheckHandler(() => false)
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('dev.workshop.desktop')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  const getWindow = (): BrowserWindow | null => mainWindow
  const store = new WorkshopStore(app.getPath('userData'))
  terminalService = new TerminalService(getWindow)
  previewService = new PreviewService(getWindow)
  const git = new GitService(store, join(app.getPath('userData'), 'worktrees'))
  const workflow = new WorkflowService(store, git, join(app.getPath('userData'), 'workflow-logs'), getWindow)
  registerIpc({ store, terminal: terminalService, preview: previewService, files: new FileService(), git, workflow, getWindow })
  createWindow()

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
}).catch((error) => {
  console.error('Workshop failed to start:', error)
  app.quit()
})

app.on('before-quit', () => {
  terminalService?.stopAll()
  previewService?.stopAll()
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
