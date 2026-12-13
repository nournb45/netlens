import { useAppStore, type SidebarSection } from '@renderer/store/useAppStore'

/**
 * Ouvre une URL dans un nouvel onglet NetLens puis bascule sur la vue
 * navigateur (avec l'inspecteur ouvert si demandé). Utilisé par tous les
 * boutons "Essayer" : l'utilisateur lance une démo en un clic, sans avoir à
 * deviner quelle URL taper.
 */
export async function openInTab(url: string, opts: { inspector?: boolean; section?: SidebarSection } = {}): Promise<void> {
  const store = useAppStore.getState()
  const tab = await window.api.tabs.create(url)
  store.upsertTab(tab)
  await window.api.tabs.activate(tab.id)
  store.setActiveTabId(tab.id)
  store.setSection(opts.section ?? 'navigation')
  if (opts.inspector && !useAppStore.getState().inspectorVisible) store.toggleInspector()
}
