import { create } from 'zustand'
import type { AppSettings, NetworkLogEntry, TabState } from '@shared/types'

export type SidebarSection =
  | 'navigation'
  | 'network'
  | 'dns'
  | 'cache'
  | 'cookies'
  | 'proxy'
  | 'lab'
  | 'scenarios'
  | 'settings'
  | 'manual'

interface AppState {
  tabs: TabState[]
  activeTabId: string | null
  section: SidebarSection
  sidebarCollapsed: boolean
  inspectorVisible: boolean
  inspectorHeight: number
  inspectorWidth: number
  settings: AppSettings | null
  networkLog: NetworkLogEntry[]
  selectedNetworkEntryId: number | null
  /** true : les panneaux se calent automatiquement sur le site de l'onglet actif */
  followActive: boolean

  setTabs: (tabs: TabState[]) => void
  upsertTab: (tab: TabState) => void
  removeTab: (id: string) => void
  setActiveTabId: (id: string | null) => void
  setSection: (section: SidebarSection) => void
  toggleSidebar: () => void
  toggleInspector: () => void
  setInspectorHeight: (h: number) => void
  setInspectorWidth: (w: number) => void
  setSettings: (settings: AppSettings) => void
  setNetworkLog: (entries: NetworkLogEntry[]) => void
  appendNetworkEntry: (entry: NetworkLogEntry) => void
  clearNetworkLog: () => void
  selectNetworkEntry: (id: number | null) => void
  setFollowActive: (follow: boolean) => void
}

export const useAppStore = create<AppState>((set) => ({
  tabs: [],
  activeTabId: null,
  section: 'navigation',
  sidebarCollapsed: false,
  inspectorVisible: false,
  inspectorHeight: 320,
  inspectorWidth: 480,
  settings: null,
  networkLog: [],
  selectedNetworkEntryId: null,
  followActive: true,

  setTabs: (tabs) => set({ tabs }),
  upsertTab: (tab) =>
    set((state) => {
      const idx = state.tabs.findIndex((t) => t.id === tab.id)
      if (idx === -1) return { tabs: [...state.tabs, tab] }
      const next = [...state.tabs]
      next[idx] = tab
      return { tabs: next }
    }),
  removeTab: (id) => set((state) => ({ tabs: state.tabs.filter((t) => t.id !== id) })),
  setActiveTabId: (id) => set({ activeTabId: id }),
  setSection: (section) => set({ section }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  toggleInspector: () => set((state) => ({ inspectorVisible: !state.inspectorVisible })),
  setInspectorHeight: (h) => set({ inspectorHeight: h }),
  setInspectorWidth: (w) => set({ inspectorWidth: w }),
  setSettings: (settings) => set({ settings }),
  setNetworkLog: (entries) => set({ networkLog: entries }),
  appendNetworkEntry: (entry) =>
    set((state) => ({ networkLog: [...state.networkLog.slice(-499), entry] })),
  clearNetworkLog: () => set({ networkLog: [], selectedNetworkEntryId: null }),
  selectNetworkEntry: (id) => set({ selectedNetworkEntryId: id }),
  setFollowActive: (follow) => set({ followActive: follow })
}))
