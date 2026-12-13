import { useAppStore } from '@renderer/store/useAppStore'
import { parseSite, type ActiveSite } from './site'

/**
 * Site de l'onglet actif, mis à jour à chaque navigation (y compris après une
 * redirection : l'URL de l'onglet change). `following` vaut true quand le suivi
 * automatique est actif ET qu'un site web est ouvert : les panneaux peuvent alors
 * se filtrer / se pré-remplir sur `site`.
 */
export function useActiveSite(): { site: ActiveSite | null; following: boolean; follow: boolean } {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const follow = useAppStore((s) => s.followActive)
  const tab = tabs.find((t) => t.id === activeTabId)
  const site = parseSite(tab?.url)
  return { site, following: follow && site !== null, follow }
}
