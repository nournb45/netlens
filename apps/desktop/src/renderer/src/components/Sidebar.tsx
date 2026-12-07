import {
  Compass,
  Network,
  Globe2,
  Database,
  Cookie,
  Waypoints,
  Boxes,
  GraduationCap,
  Settings,
  ChevronsLeft,
  ChevronsRight
} from 'lucide-react'
import { useAppStore, type SidebarSection } from '@renderer/store/useAppStore'

const ITEMS: { id: SidebarSection; label: string; icon: typeof Compass }[] = [
  { id: 'navigation', label: 'Navigation', icon: Compass },
  { id: 'network', label: 'Réseau', icon: Network },
  { id: 'dns', label: 'DNS', icon: Globe2 },
  { id: 'cache', label: 'Cache', icon: Database },
  { id: 'cookies', label: 'Cookies', icon: Cookie },
  { id: 'proxy', label: 'Proxy', icon: Waypoints },
  { id: 'lab', label: 'Lab', icon: Boxes },
  { id: 'scenarios', label: 'Scénarios', icon: GraduationCap },
  { id: 'settings', label: 'Paramètres', icon: Settings }
]

export function Sidebar(): JSX.Element {
  const section = useAppStore((s) => s.section)
  const setSection = useAppStore((s) => s.setSection)
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const inspectorVisible = useAppStore((s) => s.inspectorVisible)
  const toggleInspector = useAppStore((s) => s.toggleInspector)

  function handleSelect(id: SidebarSection): void {
    setSection(id)
    if (id === 'network' && !inspectorVisible) toggleInspector()
  }

  return (
    <aside
      className={`flex h-full flex-col border-r border-border bg-bg-surface transition-[width] duration-200
        ${collapsed ? 'w-14' : 'w-52'}`}
    >
      <nav className="flex-1 space-y-1 px-2 py-3">
        {ITEMS.map(({ id, label, icon: Icon }) => {
          const active = section === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(id)}
              title={collapsed ? label : undefined}
              className={`nl-focus-ring flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium
                transition-colors duration-150
                ${active ? 'bg-accent/10 text-accent' : 'text-text-muted hover:bg-bg-elevated hover:text-text'}`}
            >
              <Icon size={17} className="shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </button>
          )
        })}
      </nav>
      <button
        type="button"
        onClick={toggleSidebar}
        className="nl-focus-ring flex items-center gap-2 border-t border-border px-4 py-3 text-xs text-text-subtle hover:text-text"
      >
        {collapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
        {!collapsed && 'Replier'}
      </button>
    </aside>
  )
}
