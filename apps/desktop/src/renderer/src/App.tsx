import { useEffect } from 'react'
import { useAppStore } from '@renderer/store/useAppStore'
import { Sidebar } from '@renderer/components/Sidebar'
import { TopBar } from '@renderer/components/TopBar/TopBar'
import { ContentHole } from '@renderer/components/ContentHole'
import { InspectorPanel } from '@renderer/components/Inspector/InspectorPanel'
import { StatusBar } from '@renderer/components/StatusBar'
import { DnsPage } from '@renderer/pages/DnsPage'
import { CachePage } from '@renderer/pages/CachePage'
import { CookiesPage } from '@renderer/pages/CookiesPage'
import { ProxyPage } from '@renderer/pages/ProxyPage'
import { LabPage } from '@renderer/pages/LabPage'
import { ScenariosPage } from '@renderer/pages/ScenariosPage'
import { ManualTestPage } from '@renderer/pages/ManualTestPage'
import { SiteBanner } from '@renderer/components/SiteBanner'
import { SettingsPage } from '@renderer/pages/SettingsPage'

export default function App(): JSX.Element {
  const section = useAppStore((s) => s.section)
  const setSection = useAppStore((s) => s.setSection)
  const setTabs = useAppStore((s) => s.setTabs)
  const upsertTab = useAppStore((s) => s.upsertTab)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const setActiveTabId = useAppStore((s) => s.setActiveTabId)
  const setSettings = useAppStore((s) => s.setSettings)
  const settings = useAppStore((s) => s.settings)
  const setNetworkLog = useAppStore((s) => s.setNetworkLog)
  const appendNetworkEntry = useAppStore((s) => s.appendNetworkEntry)
  const inspectorVisible = useAppStore((s) => s.inspectorVisible)
  const toggleInspector = useAppStore((s) => s.toggleInspector)

  // Chargement initial + abonnement aux évènements poussés depuis le main process
  useEffect(() => {
    void (async () => {
      const [tabs, loadedSettings, log] = await Promise.all([
        window.api.tabs.list(),
        window.api.settings.get(),
        window.api.network.list()
      ])
      setTabs(tabs)
      if (tabs[0]) {
        await window.api.tabs.activate(tabs[0].id)
        setActiveTabId(tabs[0].id)
      }
      setSettings(loadedSettings)
      setNetworkLog(log)
      document.documentElement.setAttribute('data-theme', loadedSettings.theme)
    })()

    const unsubTabs = window.api.tabs.onEvent((tab) => {
      upsertTab(tab)
      if (tab.focus) {
        setActiveTabId(tab.id)
        setSection('navigation')
      }
    })
    const unsubNetwork = window.api.network.onEntry((entry) => appendNetworkEntry(entry))
    return () => {
      unsubTabs()
      unsubNetwork()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (settings?.theme) document.documentElement.setAttribute('data-theme', settings.theme)
  }, [settings?.theme])

  // Raccourcis clavier globaux
  useEffect(() => {
    async function onKeydown(e: KeyboardEvent): Promise<void> {
      const ctrl = e.ctrlKey || e.metaKey
      if (!ctrl) return

      if (e.key.toLowerCase() === 't') {
        e.preventDefault()
        const tab = await window.api.tabs.create()
        upsertTab(tab)
        await window.api.tabs.activate(tab.id)
        setActiveTabId(tab.id)
        setSection('navigation')
      } else if (e.key.toLowerCase() === 'w' && activeTabId) {
        e.preventDefault()
        await window.api.tabs.close(activeTabId)
      } else if (e.key.toLowerCase() === 'r' && activeTabId) {
        e.preventDefault()
        await window.api.tabs.reload(activeTabId, e.shiftKey)
      } else if (e.key.toUpperCase() === 'I' && e.shiftKey) {
        e.preventDefault()
        setSection('navigation')
        toggleInspector()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [activeTabId, setSection, toggleInspector, upsertTab, setActiveTabId])

  const showBrowserLayout = section === 'navigation' || section === 'network'

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-bg text-text">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {showBrowserLayout ? (
            <div className={`flex min-h-0 flex-1 ${settings?.inspectorDock === 'right' ? 'flex-row' : 'flex-col'}`}>
              <div className="min-h-0 min-w-0 flex-1">
                <ContentHole />
              </div>
              {inspectorVisible && <InspectorPanel />}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto p-6">
              {['dns', 'cache', 'cookies', 'proxy'].includes(section) && <SiteBanner />}
              {section === 'dns' && <DnsPage />}
              {section === 'cache' && <CachePage />}
              {section === 'cookies' && <CookiesPage />}
              {section === 'proxy' && <ProxyPage />}
              {section === 'lab' && <LabPage />}
              {section === 'scenarios' && <ScenariosPage />}
              {section === 'settings' && <SettingsPage />}
              {section === 'manual' && <ManualTestPage />}
            </div>
          )}
        </main>
      </div>
      <StatusBar />
    </div>
  )
}
