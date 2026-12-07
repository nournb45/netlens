# CLAUDE.md — Conventions du projet NetLens

Ce fichier résume les conventions à respecter pour travailler sur NetLens,
qu'on soit un humain ou un assistant IA.

## Qu'est-ce que NetLens ?

Un navigateur de bureau pédagogique (Electron + React) qui fait passer tout
son trafic par un **proxy HTTP local écrit à la main**, pour enseigner les
notions réseau du cours : DNS, cache HTTP (RFC 9111), proxy, cookies,
Apache/Nginx. Voir `docs/RAPPORT.md` pour le contexte complet.

## Arborescence

```
netlens/
├── apps/desktop/        # Application Electron + React (le navigateur)
│   ├── src/main/        # Processus principal (proxy, DNS, cache, cookies, DB...)
│   ├── src/preload/     # Pont IPC sécurisé (contextBridge)
│   ├── src/renderer/    # Interface React
│   ├── src/shared/      # Types + contrat IPC partagés entre les 3 mondes
│   └── tests/           # Tests unitaires Vitest
├── lab/                 # Laboratoire Docker (Apache, Nginx, DNS, API cookies)
└── docs/                # Documentation (README, RAPPORT, DEMO, diagrammes)
```

## Règle d'or : pas de bibliothèque de proxy/DNS/cache toute faite

Le cœur pédagogique du projet (proxy HTTP/HTTPS, résolution + cache DNS,
logique de fraîcheur du cache HTTP, parseur de cookies) est écrit à la main
avec les modules natifs Node.js (`http`, `net`, `dns`, `zlib`). N'introduis
pas de bibliothèque toute faite pour ces responsabilités (ex. `http-proxy`,
`node-cache`, `tough-cookie`) : cela viderait le projet de son intérêt
pédagogique. Les bibliothèques d'UI (React, Tailwind, lucide-react,
Recharts, zustand) et d'infrastructure (better-sqlite3, electron-vite,
electron-builder) restent bien sûr autorisées.

## Style de code

- TypeScript strict partout (`tsconfig.node.json` / `tsconfig.web.json`).
- Commentaires **en français**, qui expliquent la notion réseau sous-jacente
  (pas juste ce que fait la ligne, mais pourquoi — ex. "on envoie
  If-None-Match pour demander au serveur si la ressource a changé").
- Alias d'import : `@main/*`, `@preload/*`, `@renderer/*`, `@shared/*`
  (voir `electron.vite.config.ts` et les `tsconfig.*.json`).
- Pas de `nodeIntegration`, pas de contournement de `contextIsolation`/
  `sandbox`. Toute nouvelle capacité exposée au renderer passe par
  `src/shared/ipc-contract.ts` + un handler validé dans
  `src/main/ipc/handlers.ts`.

## Commandes utiles

```bash
npm install          # installe tout (workspaces npm)
npm run dev           # lance l'application en mode développement
npm run build         # build + vérification TypeScript
npm test              # tests unitaires (Vitest)
npm run lint          # ESLint
npm run lab:up        # démarre le laboratoire Docker
npm run lab:down      # arrête le laboratoire Docker
```

## Pièges connus (à ne pas réintroduire)

- **Le paquet `apps/desktop` ne doit PAS passer en `"type": "module"`.**
  Electron refuse de charger un script preload en modules ES lorsque le
  renderer est en bac à sable (`sandbox: true`) : le preload doit rester
  compilé en CommonJS (`out/preload/index.js`). Sinon `window.api` reste
  indéfini et la fenêtre s'affiche entièrement vide, sans erreur côté
  processus principal. (C'est pour cette raison que `postcss.config.cjs`
  est en CommonJS.)
- **La CSP est injectée par un plugin Vite** (`electron.vite.config.ts`),
  pas écrite en dur dans `index.html` : stricte au build, assouplie en
  développement, car Vite insère un script *inline* (préambule React Fast
  Refresh) qu'une CSP stricte bloquerait — là aussi, fenêtre vide.
- En développement, les erreurs du renderer sont remontées dans le
  terminal (`[renderer:...]`, voir `src/main/index.ts`) : c'est le premier
  endroit où regarder si la fenêtre est vide.

## Base de données / état

Une seule base SQLite (`better-sqlite3`), créée dans
`app.getPath('userData')/netlens.db` au premier lancement (voir
`src/main/db/database.ts`). Le cache HTTP stocke ses corps de réponse sur
disque à côté (`.../cache/*.bin`), indexés par la table `cache_entries`.

## Limites connues (documentées, pas des bugs)

- Le trafic HTTPS passe par un tunnel `CONNECT` **non déchiffré** : seules
  les métadonnées de connexion sont observables, pas les en-têtes/corps.
  L'inspecteur détaillé (en-têtes, cache, cookies) est donc surtout
  démontré sur le trafic HTTP en clair du laboratoire Docker.
- Le corps des réponses HTTP est entièrement mis en mémoire tampon avant
  d'être relayé (simplicité > performance, acceptable pour un outil
  pédagogique ; plafond de 20 Mo au-delà duquel la mise en cache est
  désactivée pour cette réponse).
- La classification first-party/third-party des cookies se base sur
  l'hôte de l'onglet actif au moment de la requête, pas sur un identifiant
  d'onglet propagé de bout en bout dans le proxy.
