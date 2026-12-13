import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { BrowserWindow, WebContentsView, session, type Session } from 'electron'
import { getDb } from '@main/db/database'
import { updateLatestHistoryTitle } from '@main/db/repositories'
import { detectServer } from '@main/analyzer/serverDetect'
import { installCertificateObserver, getCertificateFor } from '@main/security/certStore'
import { proxyEvents, setActiveTopHost } from '@main/proxy/server'
import { installBrowserObserver } from '@main/network/browserObserver'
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
  installBrowserObserver(sharedSession)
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
    // Même en « Direct », les noms du labo (*.lab) n'existent que dans le DNS de NetLens :
    // un fichier PAC envoie uniquement ces hôtes au proxy, tout le reste part en direct.
    // On y ajoute localhost / 127.0.0.1 : c'est là que tournent Apache (8081) et le labo.
    const pac = 'function FindProxyForURL(u,h){return /(\\.lab|^localhost|^127\\.0\\.0\\.1)$/.test(h)?"PROXY 127.0.0.1:' + port + '":"DIRECT"}'
    void sharedSession.setProxy({
      mode: 'pac_script',
      pacScript: 'data:application/x-ns-proxy-autoconfig;charset=utf-8,' + encodeURIComponent(pac),
      proxyBypassRules: '<-loopback>'
    })
  } else {
    // Modes "netlens" et "upstream" pointent TOUJOURS vers notre proxy local :
    // le chaînage vers un proxy amont (mode "upstream") est géré À L'INTÉRIEUR
    // de notre proxy (voir proxy/server.ts), pas au niveau de Chromium.
    // '<-loopback>' : par défaut Chromium NE passe PAS par le proxy pour localhost / 127.0.0.1 ;
    // sans cette règle, les pages du labo (localhost:8081) contourneraient NetLens.
    sharedSession.setProxy({ proxyRules: `http=127.0.0.1:${port};https=127.0.0.1:${port}`, proxyBypassRules: '<-loopback>' })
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

  // Quand le focus est DANS la page web, les touches n'arrivent pas à l'interface React :
  // on intercepte ici Cmd/Ctrl+R (Maj = rechargement sans cache) et F5.
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const mod = input.meta || input.control
    if ((mod && input.key.toLowerCase() === 'r') || input.key === 'F5') {
      event.preventDefault()
      reload(id, input.shift)
    }
  })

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
    // did-navigate arrive avant le titre : on complète la ligne d'historique dès qu'il est connu.
    if (/^https?:/.test(record.state.url)) updateLatestHistoryTitle(record.state.url, title)
    emitTabEvent(record)
  })
  wc.on('page-favicon-updated', (_e, favicons) => {
    record.state.favicon = favicons[0] ?? null
    emitTabEvent(record)
  })
  // On fixe l'hôte « principal » dès le DÉBUT de la navigation : sinon la toute première
  // réponse (et ses Set-Cookie) serait comparée à l'hôte de la page PRÉCÉDENTE et un
  // cookie de shop.lab serait classé à tort « 3rd-party ».
  wc.on('did-start-navigation', (details) => {
    if (!details.isMainFrame || details.isSameDocument || activeTabId !== id) return
    try {
      if (/^https?:/.test(details.url)) setActiveTopHost(new URL(details.url).hostname)
    } catch {
      /* URL invalide : on garde l'hôte précédent */
    }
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
  // window.open / liens target=_blank : on refuse la fenêtre native et on ouvre un onglet NetLens.
  wc.setWindowOpenHandler(({ url: openedUrl }) => {
    if (/^https?:\/\//i.test(openedUrl)) {
      const opened = createTab(openedUrl)
      activateTab(opened.id)
      const rec = tabs.get(opened.id)
      if (rec) {
        rec.state.focus = true
        emitTabEvent(rec)
        rec.state.focus = false
      }
    }
    return { action: 'deny' }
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
  record.view.setBounds(toWindowBounds(lastBounds))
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
  record?.view.setBounds(toWindowBounds(rect))
}

/**
 * Le renderer mesure le « trou » en pixels CSS, mais la vue native est positionnée en pixels
 * de la FENÊTRE. Si l'interface est zoomée (Cmd +/-), un pixel CSS vaut `zoomFactor` pixels
 * de fenêtre : sans cette conversion la page web est décalée et dépasse de l'écran.
 */
function toWindowBounds(rect: LayoutRect): Electron.Rectangle {
  const z = mainWindow?.webContents.getZoomFactor() ?? 1
  return {
    x: Math.round(rect.x * z),
    y: Math.round(rect.y * z),
    width: Math.round(rect.width * z),
    height: Math.round(rect.height * z)
  }
}

function normalizeUrl(input: string): string {
  let trimmed = input.trim()
  // "netlens://" est réservé à nos pages internes (seule "home" existe). Si
  // l'utilisateur a accolé ce préfixe à un nom de domaine (ex. une saisie
  // "netlens://facebook.com"), on l'ignore et on traite le reste comme une
  // saisie normale, sinon le protocole répondrait "page introuvable".
  if (/^netlens:\/\//i.test(trimmed)) {
    if (/^netlens:\/\/home\/?$/i.test(trimmed)) return 'netlens://home'
    trimmed = trimmed.replace(/^netlens:\/\//i, '').replace(/\/+$/, '')
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed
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
