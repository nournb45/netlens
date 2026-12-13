import { useEffect, useState } from 'react'
import { Moon, Sun, Trash2, Settings } from 'lucide-react'
import type { BookmarkEntry, HistoryEntry } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { useAppStore } from '@renderer/store/useAppStore'

export function SettingsPage(): JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([])

  useEffect(() => {
    void window.api.history.list(50).then(setHistory)
    void window.api.bookmarks.list().then(setBookmarks)
  }, [])

  async function update<K extends keyof NonNullable<typeof settings>>(key: K, value: NonNullable<typeof settings>[K]): Promise<void> {
    const updated = await window.api.settings.set({ [key]: value })
    setSettings(updated)
  }

  async function clearHistory(): Promise<void> {
    await window.api.history.clear()
    setHistory([])
  }
  async function removeBookmark(id: number): Promise<void> {
    await window.api.bookmarks.remove(id)
    setBookmarks((b) => b.filter((x) => x.id !== id))
  }

  if (!settings) return <></>

  return (
    <div className="nl-page space-y-5">
      <PageHeader icon={Settings} title="Paramètres" subtitle="Apparence, position de l'inspecteur et préférences de NetLens." />

      <Panel title="Apparence">
        <div className="flex items-center gap-2 p-4">
          <Button variant={settings.theme === 'dark' ? 'primary' : 'secondary'} icon={<Moon size={14} />} onClick={() => void update('theme', 'dark')}>
            Sombre
          </Button>
          <Button variant={settings.theme === 'light' ? 'primary' : 'secondary'} icon={<Sun size={14} />} onClick={() => void update('theme', 'light')}>
            Clair
          </Button>
        </div>
      </Panel>

      <Panel title="Navigation">
        <div className="space-y-3 p-4">
          <div>
            <label className="mb-1 block text-xs text-text-muted">Page d'accueil</label>
            <input
              defaultValue={settings.homepage}
              onBlur={(e) => void update('homepage', e.target.value)}
              className="h-8 w-full rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-text-muted">
              Taille maximale du cache HTTP : {(settings.cacheMaxSizeBytes / 1024 / 1024).toFixed(0)} Mo
            </label>
            <input
              type="range"
              min={10}
              max={500}
              step={10}
              value={settings.cacheMaxSizeBytes / 1024 / 1024}
              onChange={(e) => void update('cacheMaxSizeBytes', Number(e.target.value) * 1024 * 1024)}
              className="w-full"
            />
          </div>
        </div>
      </Panel>

      <Panel
        title={`Historique (${history.length})`}
        actions={
          <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => void clearHistory()}>
            Effacer
          </Button>
        }
      >
        <ul className="max-h-48 overflow-auto divide-y divide-border/60 text-xs">
          {history.map((h) => (
            <li key={h.id} className="flex justify-between px-4 py-1.5">
              <span className="truncate">{h.title || h.url}</span>
              <span className="ml-3 shrink-0 text-text-subtle">{new Date(h.visitedAt).toLocaleString('fr-FR')}</span>
            </li>
          ))}
          {history.length === 0 && <li className="px-4 py-3 text-text-subtle">Vide.</li>}
        </ul>
      </Panel>

      <Panel title={`Favoris (${bookmarks.length})`}>
        <ul className="max-h-48 overflow-auto divide-y divide-border/60 text-xs">
          {bookmarks.map((b) => (
            <li key={b.id} className="flex items-center justify-between px-4 py-1.5">
              <span className="truncate">{b.title || b.url}</span>
              <button onClick={() => void removeBookmark(b.id)} className="text-text-subtle hover:text-danger">
                <Trash2 size={12} />
              </button>
            </li>
          ))}
          {bookmarks.length === 0 && <li className="px-4 py-3 text-text-subtle">Vide.</li>}
        </ul>
      </Panel>
    </div>
  )
}
