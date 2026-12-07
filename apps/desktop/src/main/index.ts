import { app, BrowserWindow, protocol, session, shell } from 'electron'
import { join } from 'node:path'
import { is } from './utils/env'
import { getDb, closeDb } from './db/database'
import { loadSettings } from './settings'
import * as tabManager from './browser/tabManager'
import { registerNetlensProtocol } from './browser/netlensProtocol'
import { createSplashWindow } from './browser/splash'
import { registerIpcHandlers } from './ipc/handlers'
import { startProxyServer, stopProxyServer } from './proxy/server'

// Schéma privilégié "netlens://" : notre page d'accueil interne (tableau de
// bord généré à la volée côté main, voir browser/homeDashboard.ts). Déclaré
// avant app.ready comme l'exige Electron pour tout schéma personnalisé.
protocol.registerSchemesAsPrivileged([
  { scheme: 'netlens', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

/**
 * Point d'entrée du processus principal Electron.
 *
 * Sécurité (exigence du cahier des charges) :
 *  - contextIsolation: true  -> le monde JS de la page et celui du preload
 *    sont isolés, la page ne peut pas modifier les objets exposés par le
 *    preload avant qu'ils n'atteignent contextBridge.
 *  - nodeIntegration: false  -> aucune API Node.js (require, fs, ...)
 *    n'est accessible depuis le code de la page.
 *  - sandbox: true           -> le processus renderer tourne dans le
 *    bac à sable OS natif de Chromium, avec un minimum de privilèges.
 *  - preload minimal, typé via contextBridge (voir src/preload/index.ts).
 */

let mainWindow: BrowserWindow | null = null
let splashWindow: BrowserWindow | null = null

function createMainWindow(): void {
  splashWindow = createSplashWindow()

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#0B0E14',
    autoHideMenuBar: true,
    title: 'NetLens',
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: {
      // Le preload est volontairement compilé en CommonJS (index.js) :
      // Electron refuse un preload en modules ES lorsque le renderer est
      // en bac à sable (sandbox: true), ce qui laisserait window.api
      // indéfini et donc une fenêtre vide.
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // En développement, on remonte les erreurs du renderer dans le terminal :
  // sans cela, une erreur JavaScript au démarrage se traduit simplement par
  // une fenêtre vide, sans aucune indication côté processus principal.
  if (is.dev) {
    mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`)
    })
    mainWindow.webContents.on('did-fail-load', (_e, code, desc, failedUrl) => {
      console.error(`[renderer] échec de chargement ${failedUrl} : ${desc} (${code})`)
    })
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      console.error('[renderer] processus terminé :', details.reason)
    })
  }

  mainWindow.on('ready-to-show', () => {
    splashWindow?.close()
    splashWindow = null
    mainWindow?.show()
  })

  // Les liens ouverts avec target="_blank" dans l'UI (pas dans un onglet
  // NetLens) sont redirigés vers le navigateur système, jamais ouverts
  // comme une nouvelle fenêtre Electron non contrôlée.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  tabManager.initTabManager(mainWindow)
  registerIpcHandlers(mainWindow)

  const settings = loadSettings()
  tabManager.applyProxyMode(settings.proxy.mode, settings.proxy.port)
  startProxyServer(settings.proxy.port)

  // Premier onglet ouvert automatiquement sur la page d'accueil NetLens.
  tabManager.createTab(settings.homepage)
}

app.whenReady().then(() => {
  getDb() // initialise la base SQLite (et ses migrations) avant tout le reste

  // Couvre la session par défaut (utilisée par la fenêtre principale elle-
  // même) ; la session des onglets a son propre enregistrement, voir
  // tabManager.initTabManager -> registerNetlensProtocol.
  registerNetlensProtocol(session.defaultSession)

  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  tabManager.destroyAllTabs()
  stopProxyServer()
  closeDb()
  if (process.platform !== 'darwin') app.quit()
})
