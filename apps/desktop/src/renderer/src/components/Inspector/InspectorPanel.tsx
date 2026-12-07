import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, PanelBottom, PanelRight, Trash2, X } from 'lucide-react'
import { useAppStore } from '@renderer/store/useAppStore'
import { IconButton } from '@renderer/components/ui/Button'
import { NetworkTable } from './NetworkTable'
import { RequestDetail } from './RequestDetail'
import { ManualClient } from './ManualClient'

type Tab = 'network' | 'manual'

export function InspectorPanel(): JSX.Element {
  const [tab, setTab] = useState<Tab>('network')
  const inspectorHeight = useAppStore((s) => s.inspectorHeight)
  const inspectorWidth = useAppStore((s) => s.inspectorWidth)
  const setInspectorHeight = useAppStore((s) => s.setInspectorHeight)
  const setInspectorWidth = useAppStore((s) => s.setInspectorWidth)
  const toggleInspector = useAppStore((s) => s.toggleInspector)
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)
  const dragRef = useRef<{ startPos: number; startSize: number } | null>(null)
  const dock = settings?.inspectorDock === 'right' ? 'right' : 'bottom'

  const onDragMove = useCallback(
    (e: MouseEvent) => {
      if (!dragRef.current) return
      if (dock === 'bottom') {
        const delta = dragRef.current.startPos - e.clientY
        setInspectorHeight(Math.min(window.innerHeight - 160, Math.max(160, dragRef.current.startSize + delta)))
      } else {
        const delta = dragRef.current.startPos - e.clientX
        setInspectorWidth(Math.min(window.innerWidth - 320, Math.max(280, dragRef.current.startSize + delta)))
      }
    },
    [dock, setInspectorHeight, setInspectorWidth]
  )

  useEffect(() => {
    function onUp(): void {
      dragRef.current = null
    }
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onDragMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [onDragMove])

  function startDrag(e: React.MouseEvent): void {
    dragRef.current = { startPos: dock === 'bottom' ? e.clientY : e.clientX, startSize: dock === 'bottom' ? inspectorHeight : inspectorWidth }
  }

  async function setDock(next: 'bottom' | 'right'): Promise<void> {
    const updated = await window.api.settings.set({ inspectorDock: next })
    setSettings(updated)
  }

  async function exportHar(): Promise<void> {
    const path = await window.api.network.exportHar()
    window.alert(`Journal exporté (HAR) :\n${path}`)
  }
  async function exportCsv(): Promise<void> {
    const path = await window.api.network.exportCsv()
    window.alert(`Journal exporté (CSV) :\n${path}`)
  }
  async function clearLog(): Promise<void> {
    await window.api.network.clear()
    useAppStore.getState().clearNetworkLog()
  }

  const sizeStyle = dock === 'bottom' ? { height: inspectorHeight } : { width: inspectorWidth }

  return (
    <div
      className={`flex shrink-0 bg-bg-surface ${dock === 'bottom' ? 'flex-col' : 'flex-row'}`}
      style={sizeStyle}
    >
      <div
        onMouseDown={startDrag}
        className={`shrink-0 bg-transparent hover:bg-accent/30
          ${dock === 'bottom' ? 'h-1.5 w-full cursor-row-resize' : 'h-full w-1.5 cursor-col-resize'}`}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <div className="flex gap-1">
          <TabButton active={tab === 'network'} onClick={() => setTab('network')}>
            Requêtes
          </TabButton>
          <TabButton active={tab === 'manual'} onClick={() => setTab('manual')}>
            Client manuel
          </TabButton>
        </div>
        <div className="flex items-center gap-1">
          <IconButton icon={<PanelBottom size={14} />} active={dock === 'bottom'} onClick={() => void setDock('bottom')} title="Ancrer en bas" />
          <IconButton icon={<PanelRight size={14} />} active={dock === 'right'} onClick={() => void setDock('right')} title="Ancrer à droite" />
          <IconButton icon={<Download size={14} />} onClick={() => void exportHar()} title="Exporter en HAR" />
          <IconButton icon={<Download size={14} />} onClick={() => void exportCsv()} title="Exporter en CSV" />
          <IconButton icon={<Trash2 size={14} />} onClick={() => void clearLog()} title="Vider le journal" />
          <IconButton icon={<X size={14} />} onClick={toggleInspector} title="Fermer (Ctrl+Shift+I)" />
        </div>
      </div>

      {tab === 'network' ? (
        <div className={`flex min-h-0 flex-1 ${dock === 'bottom' ? 'flex-row' : 'flex-col'}`}>
          <div className={dock === 'bottom' ? 'w-1/2 min-w-0 border-r border-border' : 'h-1/2 min-h-0 border-b border-border'}>
            <NetworkTable />
          </div>
          <div className={dock === 'bottom' ? 'w-1/2 min-w-0' : 'h-1/2 min-h-0'}>
            <RequestDetail />
          </div>
        </div>
      ) : (
        <ManualClient />
      )}
      </div>
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors
        ${active ? 'bg-accent/10 text-accent' : 'text-text-muted hover:bg-bg-elevated hover:text-text'}`}
    >
      {children}
    </button>
  )
}
