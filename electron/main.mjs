import {
  app,
  BrowserWindow,
  clipboard,
  Menu,
  nativeImage,
  shell,
  Tray,
} from 'electron'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectConnector } from '../server/connector.mjs'
import { createGatewayServer } from '../server/gateway-server.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_PORT = Number(process.env.MULSA_GATEWAY_PORT || 8787)

let mainWindow = null
let tray = null
let gateway = null
let connector = null
let actualPort = DEFAULT_PORT
let isQuitting = false

function detectLanIp() {
  const ifaces = os.networkInterfaces()
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        return info.address
      }
    }
  }
  return '127.0.0.1'
}

function createTrayIcon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 15V9l4 3.5L16 9v6"/></svg>`
  const img = nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  )
  img.setTemplateImage(true)
  return img
}

async function startEmbeddedServices() {
  // Ensure user's PATH includes common macOS CLI paths (Homebrew, ~/.local/bin, /usr/local/bin)
  const home = os.homedir()
  const extraPaths = [
    path.join(home, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    path.join(home, '.cargo', 'bin'),
  ]
  const existing = (process.env.PATH || '').split(':').filter(Boolean)
  process.env.PATH = [...new Set([...extraPaths, ...existing])].join(':')

  gateway = createGatewayServer({
    host: '0.0.0.0',
    port: DEFAULT_PORT,
    quiet: true,
  })
  try {
    const addr = await gateway.start()
    actualPort = typeof addr === 'object' && addr ? addr.port : DEFAULT_PORT
  } catch {
    gateway = createGatewayServer({
      host: '0.0.0.0',
      port: 0,
      quiet: true,
    })
    const addr = await gateway.start()
    actualPort = typeof addr === 'object' && addr ? addr.port : DEFAULT_PORT
  }

  connector = connectConnector({
    relayUrl: `ws://127.0.0.1:${actualPort}/tunnel/connect`,
    logger: { log() {}, warn() {}, error() {} },
  })
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Mulsa',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 15 },
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && process.platform === 'darwin') {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(`http://127.0.0.1:${actualPort}/`)
}

function createAppTray() {
  tray = new Tray(createTrayIcon())
  tray.setToolTip('Mulsa — 多 Agent 协作工作台')

  const rebuildMenu = () => {
    const localUrl = `http://127.0.0.1:${actualPort}/`
    const lanUrl = `http://${detectLanIp()}:${actualPort}/`
    const menu = Menu.buildFromTemplate([
      {
        label: '打开 Mulsa 工作台',
        click: () => {
          if (!mainWindow) createMainWindow()
          mainWindow?.show()
          mainWindow?.focus()
        },
      },
      { type: 'separator' },
      {
        label: `本机地址: ${localUrl}`,
        click: () => void shell.openExternal(localUrl),
      },
      {
        label: `复制局域网地址 (${lanUrl})`,
        click: () => clipboard.writeText(lanUrl),
      },
      { type: 'separator' },
      {
        label: '退出 Mulsa',
        accelerator: 'CommandOrControl+Q',
        click: () => {
          isQuitting = true
          app.quit()
        },
      },
    ])
    tray?.setContextMenu(menu)
  }

  rebuildMenu()
  tray.on('click', () => {
    if (!mainWindow) createMainWindow()
    mainWindow?.show()
    mainWindow?.focus()
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    await startEmbeddedServices()
    createMainWindow()
    createAppTray()

    app.on('activate', () => {
      if (!mainWindow) {
        createMainWindow()
      } else {
        mainWindow.show()
        mainWindow.focus()
      }
    })
  })

  app.on('before-quit', async () => {
    isQuitting = true
    try {
      connector?.close()
    } catch {
      // ignore
    }
    try {
      await gateway?.stop()
    } catch {
      // ignore
    }
  })
}
