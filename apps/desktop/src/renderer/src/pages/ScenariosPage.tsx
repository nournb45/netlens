import { useState } from 'react'
import { ChevronDown, ChevronRight, PlayCircle, GraduationCap } from 'lucide-react'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { useAppStore, type SidebarSection } from '@renderer/store/useAppStore'

interface Scenario {
  title: string
  goal: string
  steps: string[]
  section: SidebarSection
  openUrl?: string
}

const SCENARIOS: Scenario[] = [
  {
    title: '1. Résolution DNS et cache TTL',
    goal: "Observer une résolution DNS et son expiration dans le cache.",
    steps: [
      "Aller dans le panneau DNS.",
      "Lancer une résolution manuelle sur apache.lab (type A).",
      "Relancer la même résolution : le badge passe sur \"servi depuis le cache\".",
      "Observer le compte à rebours du TTL jusqu'à expiration, puis une nouvelle résolution réseau."
    ],
    section: 'dns'
  },
  {
    title: '2. Apache vs Nginx',
    goal: "Comparer les en-têtes de réponse des deux serveurs du lab.",
    steps: [
      "Ouvrir http://localhost:8081/ (Apache) dans un onglet.",
      "Ouvrir l'inspecteur réseau (Ctrl+Shift+I) et regarder l'en-tête Server.",
      "Ouvrir http://localhost:8082/ (Nginx) et comparer.",
      "Consulter le panneau Proxy > Analyse du serveur pour chaque onglet."
    ],
    section: 'navigation',
    openUrl: 'http://localhost:8081/'
  },
  {
    title: '3. MISS puis HIT puis revalidation 304',
    goal: "Voir les trois états du cache HTTP sur une même ressource.",
    steps: [
      "Charger une page du lab une première fois : badge MISS dans le Cache.",
      "Recharger la même page (Ctrl+R) : badge HIT si la ressource est encore fraîche.",
      "Attendre l'expiration du max-age, puis recharger : badge REVALIDATED (304) si le contenu n'a pas changé."
    ],
    section: 'cache',
    openUrl: 'http://localhost:8081/'
  },
  {
    title: '4. Reverse proxy Nginx et X-Cache-Status',
    goal: "Observer le cache d'un reverse proxy, distinct du cache de NetLens.",
    steps: [
      "Naviguer vers http://localhost:8082/ (Nginx, devant Apache).",
      "Dans l'inspecteur, chercher l'en-tête X-Cache-Status (MISS puis HIT au rechargement).",
      "Expliquer la différence avec le cache HTTP de NetLens (deux caches indépendants, à deux niveaux)."
    ],
    section: 'navigation',
    openUrl: 'http://localhost:8082/'
  },
  {
    title: '5. Blocage d\'un domaine',
    goal: "Démontrer le filtrage par liste noire du proxy.",
    steps: [
      "Aller dans le panneau Proxy.",
      "Ajouter un domaine (ex. ads.exemple.com) à la liste noire.",
      "Naviguer vers ce domaine : la page de blocage NetLens s'affiche, la requête est journalisée comme \"bloquée\"."
    ],
    section: 'proxy'
  },
  {
    title: '6. Cookies de session',
    goal: "Analyser les cookies posés par l'API de démonstration.",
    steps: [
      "Ouvrir l'API démo du lab (http://localhost:8083/).",
      "Observer les en-têtes Set-Cookie dans l'inspecteur réseau.",
      "Consulter le panneau Cookies : attributs HttpOnly/Secure/SameSite, first vs third-party."
    ],
    section: 'cookies',
    openUrl: 'http://localhost:8083/'
  }
]

export function ScenariosPage(): JSX.Element {
  const [open, setOpen] = useState<number | null>(0)

  async function start(s: Scenario): Promise<void> {
    if (s.openUrl) {
      const tab = await window.api.tabs.create(s.openUrl)
      useAppStore.getState().upsertTab(tab)
      await window.api.tabs.activate(tab.id)
      useAppStore.getState().setActiveTabId(tab.id)
    }
    useAppStore.getState().setSection(s.section)
  }

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={GraduationCap}
        title="Scénarios guidés"
        subtitle="Six mini-expériences à suivre pas à pas : chacune te dit quoi cliquer et ce que tu dois observer. Le bouton « Lancer » ouvre directement la bonne page."
      />

      <div className="space-y-2">
        {SCENARIOS.map((s, i) => (
          <Panel key={s.title} className="overflow-visible">
            <button
              onClick={() => setOpen(open === i ? null : i)}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <div>
                <div className="flex items-center gap-2 text-sm font-medium">
                  {open === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  {s.title}
                </div>
                <p className="ml-6 text-xs text-text-muted">{s.goal}</p>
              </div>
              <Button size="sm" variant="primary" icon={<PlayCircle size={13} />} onClick={(e) => { e.stopPropagation(); void start(s) }}>
                Démarrer
              </Button>
            </button>
            {open === i && (
              <ol className="ml-10 list-decimal space-y-1 pb-4 pr-4 text-xs text-text-muted">
                {s.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            )}
          </Panel>
        ))}
      </div>
    </div>
  )
}
