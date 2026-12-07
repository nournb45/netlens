import { Plus, X, Loader2 } from 'lucide-react'
import { useAppStore } from '@renderer/store/useAppStore'

export function TabStrip(): JSX.Element {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)

  async function handleActivate(id: string): Promise<void> {
    await window.api.tabs.activate(id)
    useAppStore.getState().setActiveTabId(id)
    useAppStore.getState().setSection('navigation')
  }

  async function handleClose(e: React.MouseEvent, id: string): Promise<void> {
    e.stopPropagation()
    await window.api.tabs.close(id)
  }

  async function handleNewTab(): Promise<void> {
    const tab = await window.api.tabs.create()
    useAppStore.getState().upsertTab(tab)
    await handleActivate(tab.id)
  }

  return (
    <div className="flex items-center gap-1 overflow-x-auto px-2 pt-2">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId
        return (
          <div
            key={tab.id}
            onClick={() => void handleActivate(tab.id)}
            className={`group flex h-8 min-w-[140px] max-w-[200px] cursor-pointer items-center gap-2 rounded-t-md
              px-3 text-xs transition-colors duration-150
              ${active ? 'bg-bg-surface text-text' : 'bg-transparent text-text-muted hover:bg-bg-elevated/60'}`}
          >
            {tab.isLoading ? (
              <Loader2 size={12} className="shrink-0 animate-spin text-accent" />
            ) : tab.favicon ? (
              <img src={tab.favicon} alt="" className="h-3 w-3 shrink-0 rounded-sm" />
            ) : (
              <span className="h-3 w-3 shrink-0 rounded-full bg-border" />
            )}
            <span className="flex-1 truncate">{tab.title || 'Nouvel onglet'}</span>
            <button
              onClick={(e) => void handleClose(e, tab.id)}
              className="nl-focus-ring rounded-sm p-0.5 text-text-subtle opacity-0 hover:bg-border hover:text-text group-hover:opacity-100"
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
      <button
        onClick={() => void handleNewTab()}
        title="Nouvel onglet (Ctrl+T)"
        className="nl-focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-bg-elevated hover:text-text"
      >
        <Plus size={16} />
      </button>
    </div>
  )
}
