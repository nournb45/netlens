import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCw, Home, Lock, LockOpen, Star, Server } from 'lucide-react'
import { useAppStore } from '@renderer/store/useAppStore'
import { IconButton } from '@renderer/components/ui/Button'
import { CertificatePopover } from './CertificatePopover'

export function AddressBar(): JSX.Element {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const tab = tabs.find((t) => t.id === activeTabId) ?? null
  const [value, setValue] = useState('')
  const [showCert, setShowCert] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (tab && tab.url !== 'netlens://home') setValue(tab.url)
    else setValue('')
  }, [tab?.url])

  useEffect(() => {
    function onKeydown(e: KeyboardEvent): void {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [])

  async function submit(): Promise<void> {
    if (!tab || !value.trim()) return
    await window.api.tabs.navigate(tab.id, value.trim())
  }

  async function addBookmark(): Promise<void> {
    if (!tab) return
    await window.api.bookmarks.add(tab.url, tab.title)
  }

  if (!tab) return <div className="h-11" />

  return (
    <div className="flex items-center gap-1.5 border-b border-border bg-bg-surface px-3 py-2">
      <IconButton icon={<ArrowLeft size={16} />} disabled={!tab.canGoBack} onClick={() => void window.api.tabs.goBack(tab.id)} title="Précédent" />
      <IconButton icon={<ArrowRight size={16} />} disabled={!tab.canGoForward} onClick={() => void window.api.tabs.goForward(tab.id)} title="Suivant" />
      <IconButton
        icon={<RotateCw size={16} className={tab.isLoading ? 'animate-spin' : ''} />}
        onClick={(e) => void window.api.tabs.reload(tab.id, e.shiftKey)}
        title="Actualiser (Ctrl+R) — Maj+clic : sans cache (Ctrl+Shift+R)"
      />
      <IconButton icon={<Home size={16} />} onClick={() => void window.api.tabs.navigate(tab.id, 'netlens://home')} title="Accueil" />

      <div className="relative ml-1 flex flex-1 items-center rounded-md border border-border bg-bg-elevated px-3 focus-within:border-accent">
        <button onClick={() => setShowCert((s) => !s)} className="mr-2 shrink-0 text-text-subtle hover:text-text" type="button">
          {tab.isSecure ? <Lock size={13} className="text-success" /> : <LockOpen size={13} className="text-warning" />}
        </button>
        {showCert && <CertificatePopover tabId={tab.id} isSecure={tab.isSecure} onClose={() => setShowCert(false)} />}
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          placeholder="Rechercher ou saisir une adresse"
          className="h-7 flex-1 bg-transparent font-mono text-[13px] text-text outline-none placeholder:text-text-subtle"
        />
        {tab.serverSoftware && (
          <span className="mr-2 flex shrink-0 items-center gap-1 rounded-sm border border-border bg-bg-surface px-1.5 py-0.5 text-[10px] font-mono text-text-muted">
            <Server size={10} />
            {tab.serverSoftware}
          </span>
        )}
      </div>

      <IconButton icon={<Star size={16} />} onClick={() => void addBookmark()} title="Ajouter aux favoris" />
    </div>
  )
}
