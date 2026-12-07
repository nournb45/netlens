import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { BrowserWindow, WebContentsView, session, type Session } from 'electron'
import { getDb } from '@main/db/database'
import { detectServer } from '@main/analyzer/serverDetect'
import { installCertificateObserver, getCertificateFor } from '@main/security/certStore'
import { proxyEvents, setActiveTopHost } from '@main/proxy/server'
import { buildErrorPageHtml } from './errorPages'
import { registerNetlensProtocol } from './netlensProtocol'
import type { CertificateInfo, LayoutRect, ProxyMode, TabState } from '@shared/types'

/**
 * Gestionnaire d'onglets : chaque onglet est un `WebContentsView` (l'API
 * moderne d'Electron pour intégrer un contenu web dans une fenêtre, qui
 * remplace l'ancien <webview> et l'ancien BrowserView). Tous les onglets
 * partagent la MÊME session Electron (cookies/stockage partagés comme sur
 * un vrai navigateur), et c'est au niveau de cette session qu'on configure
 * le proxy HTTP (session.setProxy) : ainsi, absolument tout le trafic de
 * tous les onglets passe par notre proxy local quand le mode "NetLens" est
 * actif — c'est l'exigence centrale du cahier des charges.
 */

interface TabRecord {
  id: string
  view: WebContentsView
  state: TabState
  /** En-têtes de la dernière réponse "document" vue par le proxy pour cet
   * onglet — alimente l'analyse serveur et l'audit de sécurité à la demande. */
  lastDocumentHeaders: Record<string, string> | null
}

const tabs = new Map<string, TabRecord>()
let activeTabId: string | null = null
let mainWindow: BrowserWindow | null = null
let sharedSession: Session | null = null
let lastBounds: LayoutRect = { x: 0, y: 0, width: 0, height: 0 }

export const tabEvents = new EventEmitter()

function emitTabEvent(record: TabRecord): void {
  tabEvents.emit('update', record.state)
}

export function initTabManager(window: BrowserWindow): void {
  mainWindow = window
  sharedSession = session.fromPartition('persist:netlens-tabs')
  installCertificateObserver(sharedSession)
  registerNetlensProtocol(sharedSession)

  // Corrélation pédagogique : quand le proxy journalise le document HTML
  // principal d'un hôte, on en déduit le logiciel serveur affiché dans le
  // badge de la barre d'adresse (Apache/Nginx/...).
  proxyEvents.on('entry', (entry) => {
    if (entry.resourceType !== 'document') return
    for (const record of tabs.values()) {
      try {
        if (new URL(record.state.url).hostname === entry.host) {
          const info = detectServer(entry.responseHeaders, '1.1')
          record.state.serverSoftware = info.software
          record.lastDocumentHeaders = entry.responseHeaders
          emitTabEvent(record)
        }
      } catch {
        /* URL d'onglet invalide (page interne) : on ignore */
      }
    }
  })
}

export function applyProxyMode(mode: ProxyMode, port: number): void {
  if (!sharedSession) return
  if (mode === 'direct') {
    sharedSession.setProxy({ mode: 'direct' })
  } else {
    // Modes "netlens" et "upstream" pointent TOUJOURS vers notre proxy local :
    // le chaînage vers un proxy amont (mode "upstream") est géré À L'INTÉRIEUR
    // de notre proxy (voir proxy/server.ts), pas au niveau de Chromium.
    sharedSession.setProxy({ proxyRules: `http=127.0.0.1:${port};https=127.0.0.1:${port}` })
  }
}

function defaultState(id: string, url: string): TabState {
  return {
    id,
    title: 'Nouvel onglet',
    url,
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    isSecure: url.startsWith('https:'),
    favicon: null,
    serverSoftware: null
  }
}

function recordHistory(url: string, title: string): void {
  if (!/^https?:/.test(url)) return
  getDb().prepare('INSERT INTO history (url, title) VALUES (?, ?)').run(url, title)
}

export function createTab(url = 'netlens://home'): TabState {
  if (!mainWindow || !sharedSession) throw new Error('TabManager non initialisé')
  const id = randomUUID()

  const view = new WebContentsView({
    webPreferences: {
      session: sharedSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  const record: TabRecord = { id, view, state: defaultState(id, url), lastDocumentHeaders: null }
  tabs.set(id, record)
  mainWindow.contentView.addChildView(view)
  view.setBounds({ x: 0, y: 0, width: 0, height: 0 })

  const wc = view.webContents

  wc.on('did-start-loading', () => {
    record.state.isLoading = true
    emitTabEvent(record)
  })
  wc.on('did-stop-loading', () => {
    record.state.isLoading = false
    record.state.canGoBack = wc.navigationHistory.canGoBack()
    record.state.canGoForward = wc.navigationHistory.canGoForward()
    emitTabEvent(record)
  })
  wc.on('page-title-updated', (_e, title) => {
    record.state.title = title
    emitTabEvent(record)
  })
  wc.on('page-favicon-updated', (_e, favicons) => {
    record.state.favicon = favicons[0] ?? null
    emitTabEvent(record)
  })
  wc.on('did-navigate', (_e, navigatedUrl) => {
    record.state.url = navigatedUrl
    record.state.isSecure = navigatedUrl.startsWith('https:')
    record.state.serverSoftware = null
    if (activeTabId === id) {
      try {
        setActiveTopHost(new URL(navigatedUrl).hostname)
      } catch {
        setActiveTopHost(null)
      }
    }
    recordHistory(navigatedUrl, record.state.title)
    emitTabEvent(record)
  })
  wc.on('did-navigate-in-page', (_e, navigatedUrl) => {
    record.state.url = navigatedUrl
    emitTabEvent(record)
  })
  wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return // -3 = ERR_ABORTED (navigation annulée normalement)
    wc.loadURL(
      'data:text/html;charset=utf-8,' + encodeURIComponent(buildErrorPageHtml(errorCode, errorDescription, validatedURL))
    )
  })

  void navigate(id, url)

  return record.state
}

export function closeTab(id: string): void {
  const record = tabs.get(id)
  if (!record || !mainWindow) return
  mainWindow.contentView.removeChildView(record.view)
  record.view.webContents.close()
  tabs.delete(id)

  if (activeTabId === id) {
    activeTabId = null
    const next = Array.from(tabs.keys())[0]
    if (next) activateTab(next)
  }
}

export function activateTab(id: string): void {
  const record = tabs.get(id)
  if (!record || !mainWindow) return

  if (activeTabId && activeTabId !== id) {
    const prev = tabs.get(activeTabId)
    prev?.view.setBounds({ x: 0, y: 0, width: 0, height: 0 })
  }
  activeTabId = id
  record.view.setBounds({
    x: Math.round(lastBounds.x),
    y: Math.round(lastBounds.y),
    width: Math.round(lastBounds.width),
    height: Math.round(lastBounds.height)
  })
  try {
    setActiveTopHost(new URL(record.state.url).hostname)
  } catch {
    setActiveTopHost(null)
  }
}

export function updateBounds(rect: LayoutRect): void {
  lastBounds = rect
  if (!activeTabId) return
  const record = tabs.get(activeTabId)
  record?.view.setBounds({
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height)
  })
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim()
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed
  if (/^netlens:\/\//.test(trimmed)) return trimmed
  // Ressemble à un domaine (pas d'espace, contient un point ou est localhost)
  if (!/\s/.test(trimmed) && (/\./.test(trimmed) || /^localhost(:\d+)?$/.test(trimmed))) {
    return `https://${trimmed}`
  }
  // Sinon on traite l'entrée comme une recherche
  return `https://duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`
}

export async function navigate(id: string, rawUrl: string): Promise<void> {
  const record = tabs.get(id)
  if (!record) return
  const url = normalizeUrl(rawUrl)

  try {
    await record.view.webContents.loadURL(url)
  } catch {
    /* L'échec déclenche déjà did-fail-load, qui affiche la page d'erreur */
  }
}

export function goBack(id: string): void {
  tabs.get(id)?.view.webContents.navigationHistory.goBack()
}
export function goForward(id: string): void {
  tabs.get(id)?.view.webContents.navigationHistory.goForward()
}
export function reload(id: string, forceReload = false): void {
  const wc = tabs.get(id)?.view.webContents
  if (!wc) return
  if (forceReload) wc.reloadIgnoringCache()
  else wc.reload()
}

export function listTabs(): TabState[] {
  return Array.from(tabs.values()).map((t) => t.state)
}

export function getLastDocumentHeaders(id: string): Record<string, string> | null {
  return tabs.get(id)?.lastDocumentHeaders ?? null
}

export function getCertificateInfoForTab(id: string): CertificateInfo | null {
  const record = tabs.get(id)
  if (!record) return null
  try {
    return getCertificateFor(new URL(record.state.url).hostname)
  } catch {
    return null
  }
}

export function destroyAllTabs(): void {
  for (const record of tabs.values()) {
    mainWindow?.contentView.removeChildView(record.view)
    record.view.webContents.close()
  }
  tabs.clear()
}
