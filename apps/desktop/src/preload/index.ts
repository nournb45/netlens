import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type NetLensApi } from '@shared/ipc-contract'
import type { NetworkLogEntry, TabState } from '@shared/types'

/**
 * Pont IPC sécurisé (preload).
 *
 * Avec contextIsolation=true, sandbox=true et nodeIntegration=false, le code
 * de la page (renderer) n'a AUCUN accès direct à Node.js ou à ipcRenderer.
 * On expose ici une API minimale et strictement typée via contextBridge :
 * chaque fonction correspond à un seul canal IPC, jamais d'accès générique
 * à ipcRenderer.invoke/send depuis le renderer. C'est ce découpage qui
 * empêche une page web malveillante (chargée dans un onglet) d'atteindre
 * le système de fichiers ou le réseau en contournant notre API.
 */

function onEvent<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: NetLensApi = {
  tabs: {
    create: (url) => ipcRenderer.invoke(IpcChannels.tabCreate, url),
    close: (tabId) => ipcRenderer.invoke(IpcChannels.tabClose, tabId),
    activate: (tabId) => ipcRenderer.invoke(IpcChannels.tabActivate, tabId),
    navigate: (tabId, url, opts) => ipcRenderer.invoke(IpcChannels.tabNavigate, tabId, url, opts),
    goBack: (tabId) => ipcRenderer.invoke(IpcChannels.tabGoBack, tabId),
    goForward: (tabId) => ipcRenderer.invoke(IpcChannels.tabGoForward, tabId),
    reload: (tabId, forceReload) => ipcRenderer.invoke(IpcChannels.tabReload, tabId, forceReload),
    list: () => ipcRenderer.invoke(IpcChannels.tabList),
    updateBounds: (rect) => ipcRenderer.invoke(IpcChannels.tabUpdateBounds, rect),
    getCertificate: (tabId) => ipcRenderer.invoke(IpcChannels.tabCertificate, tabId),
    onEvent: (cb) => onEvent<TabState>(IpcChannels.tabEvent, cb)
  },
  history: {
    list: (limit) => ipcRenderer.invoke(IpcChannels.historyList, limit),
    search: (query) => ipcRenderer.invoke(IpcChannels.historySearch, query),
    clear: () => ipcRenderer.invoke(IpcChannels.historyClear)
  },
  bookmarks: {
    add: (url, title) => ipcRenderer.invoke(IpcChannels.bookmarkAdd, url, title),
    remove: (id) => ipcRenderer.invoke(IpcChannels.bookmarkRemove, id),
    list: () => ipcRenderer.invoke(IpcChannels.bookmarkList)
  },
  network: {
    list: (tabId) => ipcRenderer.invoke(IpcChannels.networkList, tabId),
    clear: () => ipcRenderer.invoke(IpcChannels.networkClear),
    exportHar: () => ipcRenderer.invoke(IpcChannels.networkExportHar),
    exportCsv: () => ipcRenderer.invoke(IpcChannels.networkExportCsv),
    sendManual: (req) => ipcRenderer.invoke(IpcChannels.manualRequestSend, req),
    onEntry: (cb) => onEvent<NetworkLogEntry>(IpcChannels.networkEvent, cb)
  },
  dns: {
    lookup: (hostname, type) => ipcRenderer.invoke(IpcChannels.dnsLookup, hostname, type),
    lookupAll: (target) => ipcRenderer.invoke(IpcChannels.dnsLookupAll, target),
    cacheStats: () => ipcRenderer.invoke(IpcChannels.dnsCacheStats),
    cacheClear: () => ipcRenderer.invoke(IpcChannels.dnsCacheClear),
    setServer: (server) => ipcRenderer.invoke(IpcChannels.dnsSetServer, server),
    hostsList: () => ipcRenderer.invoke(IpcChannels.dnsHostsList),
    hostsSave: (entries) => ipcRenderer.invoke(IpcChannels.dnsHostsSave, entries)
  },
  route: {
    trace: (url) => ipcRenderer.invoke(IpcChannels.routeTrace, url),
    traceIp: (ip, requestId) => ipcRenderer.invoke(IpcChannels.routeTraceIp, ip, requestId),
    cancelIp: (requestId) => ipcRenderer.invoke(IpcChannels.routeCancelIp, requestId)
  },
  cache: {
    list: () => ipcRenderer.invoke(IpcChannels.cacheList),
    stats: () => ipcRenderer.invoke(IpcChannels.cacheStats),
    clear: () => ipcRenderer.invoke(IpcChannels.cacheClear),
    deleteEntry: (key) => ipcRenderer.invoke(IpcChannels.cacheDeleteEntry, key),
    probe: (url) => ipcRenderer.invoke(IpcChannels.cacheProbe, url)
  },
  cookies: {
    list: () => ipcRenderer.invoke(IpcChannels.cookieList),
    upsert: (cookie) => ipcRenderer.invoke(IpcChannels.cookieUpsert, cookie),
    delete: (id) => ipcRenderer.invoke(IpcChannels.cookieDelete, id),
    clearDomain: (domain) => ipcRenderer.invoke(IpcChannels.cookieClearDomain, domain)
  },
  proxy: {
    getSettings: () => ipcRenderer.invoke(IpcChannels.proxySettingsGet),
    setSettings: (settings) => ipcRenderer.invoke(IpcChannels.proxySettingsSet, settings),
    stats: () => ipcRenderer.invoke(IpcChannels.proxyStats),
    addBlacklist: (domain) => ipcRenderer.invoke(IpcChannels.proxyAddBlacklist, domain),
    removeBlacklist: (domain) => ipcRenderer.invoke(IpcChannels.proxyRemoveBlacklist, domain),
    addHeaderRule: (rule) => ipcRenderer.invoke(IpcChannels.proxyAddHeaderRule, rule),
    removeHeaderRule: (id) => ipcRenderer.invoke(IpcChannels.proxyRemoveHeaderRule, id)
  },
  analyzer: {
    serverInfo: (tabId) => ipcRenderer.invoke(IpcChannels.analyzerServerInfo, tabId),
    securityAudit: (tabId) => ipcRenderer.invoke(IpcChannels.analyzerSecurityAudit, tabId)
  },
  settings: {
    get: () => ipcRenderer.invoke(IpcChannels.settingsGet),
    set: (patch) => ipcRenderer.invoke(IpcChannels.settingsSet, patch)
  }
}

contextBridge.exposeInMainWorld('api', api)
