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
  ChevronsRight,
  ScanSearch,
  FlaskConical
} from 'lucide-react'
import { useAppStore, type SidebarSection } from '@renderer/store/useAppStore'

interface Item {
  id: SidebarSection
  label: string
  hint: string
  icon: typeof Compass
}

// Regroupement par intention : on navigue, on analyse, puis on s'entraîne.
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Explorer',
    items: [
      { id: 'navigation', label: 'Navigation', hint: 'Le navigateur web', icon: Compass },
      { id: 'network', label: 'Réseau', hint: 'Requêtes en direct', icon: Network }
    ]
  },
  {
    title: 'Comprendre',
    items: [
      { id: 'dns', label: 'DNS', hint: 'Nom → adresse IP', icon: Globe2 },
      { id: 'cache', label: 'Cache', hint: 'Réutiliser les réponses', icon: Database },
      { id: 'cookies', label: 'Cookies', hint: 'Sessions et suivi', icon: Cookie },
      { id: 'proxy', label: 'Proxy', hint: 'L\'intermédiaire', icon: Waypoints }
    ]
  },
  {
    title: 'Pratiquer',
    items: [
      { id: 'lab', label: 'Lab Docker', hint: 'Serveurs de test', icon: Boxes },
      { id: 'scenarios', label: 'Scénarios', hint: 'Pas à pas guidé', icon: GraduationCap },
      { id: 'settings', label: 'Paramètres', hint: 'Thème, inspecteur', icon: Settings }
    ]
  }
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
      className={`flex h-full flex-col border-r border-border bg-bg-surface/80 backdrop-blur transition-[width] duration-200
        ${collapsed ? 'w-16' : 'w-56'}`}
    >
      {/* Logo */}
      <div className={`flex items-center gap-2.5 px-4 py-4 ${collapsed ? 'justify-center px-0' : ''}`}>
        <div className="nl-gradient-bg flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-float">
          <ScanSearch size={17} />
        </div>
        {!collapsed && (
          <div className="leading-tight">
            <div className="nl-gradient-text text-base font-bold tracking-tight">NetLens</div>
            <div className="text-[10px] text-text-subtle">Voir le réseau de l'intérieur</div>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 pb-3">
        {GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-text-subtle">
                {group.title}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ id, label, hint, icon: Icon }) => {
                const active = section === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelect(id)}
                    title={collapsed ? `${label} — ${hint}` : undefined}
                    className={`nl-focus-ring group relative flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left
                      transition-colors duration-150
                      ${active ? 'bg-accent/12 text-text' : 'text-text-muted hover:bg-bg-elevated hover:text-text'}`}
                  >
                    {active && <span className="nl-gradient-bg absolute left-0 top-1.5 h-[calc(100%-12px)] w-[3px] rounded-full" />}
                    <Icon size={17} className={`shrink-0 ${active ? 'text-accent' : ''}`} />
                    {!collapsed && (
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-sm font-medium">{label}</span>
                        <span className="block truncate text-[10.5px] text-text-subtle">{hint}</span>
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Test manuel : tout en bas, visuellement séparé du reste de la navigation */}
      <div className="border-t border-border px-2.5 py-2.5">
        <button
          type="button"
          onClick={() => handleSelect('manual')}
          title={collapsed ? 'Test manuel — DNS, HTTP, tracé de route' : undefined}
          className={`nl-focus-ring flex w-full items-center gap-3 rounded-md border px-2.5 py-2 text-left transition-colors ${
            section === 'manual'
              ? 'border-accent/50 bg-accent/12 text-text'
              : 'border-dashed border-border text-text-muted hover:border-accent/40 hover:bg-bg-elevated hover:text-text'
          }`}
        >
          <FlaskConical size={17} className={`shrink-0 ${section === 'manual' ? 'text-accent' : ''}`} />
          {!collapsed && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-medium">Test manuel</span>
              <span className="block truncate text-[10.5px] text-text-subtle">DNS, HTTP, tracé de route</span>
            </span>
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={toggleSidebar}
        className="nl-focus-ring flex items-center justify-center gap-2 border-t border-border px-4 py-3 text-xs text-text-subtle hover:text-text"
      >
        {collapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
        {!collapsed && 'Replier'}
      </button>
    </aside>
  )
}
