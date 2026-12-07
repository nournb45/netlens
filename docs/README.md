# NetLens — Navigateur pédagogique d'analyse réseau

NetLens est un navigateur de bureau (Electron + React) conçu pour un cours
d'administration des serveurs. Il navigue comme un vrai navigateur, mais
fait passer **tout son trafic par un proxy HTTP local écrit à la main**,
qui intercepte, journalise, met en cache et analyse chaque requête —
pour rendre visibles des notions habituellement invisibles : DNS, TCP/TLS,
cache HTTP, cookies, Apache/Nginx.

![Accueil NetLens](screenshots/accueil.png)

## Fonctionnalités principales

- **Navigation réelle** par onglets (précédent/suivant/actualiser,
  historique, favoris, indicateur de sécurité HTTPS avec détails du
  certificat).
- **Module DNS** : choix du serveur (système, 8.8.8.8, 1.1.1.1, DNS du
  lab Docker), cache TTL avec hits/misses, fichier hosts éditable, outil
  de résolution manuelle (A/AAAA/CNAME/MX/NS/TXT).
- **Inspecteur réseau** façon DevTools : en-têtes, aperçu du corps, vue
  brute HTTP/1.1, timeline en cascade (DNS → TCP → TLS → TTFB →
  téléchargement), client HTTP manuel (type Postman), export HAR/CSV.
- **Proxy local** (port 8888 par défaut) : tunnel CONNECT pour HTTPS,
  liste noire de domaines, règles de réécriture d'en-têtes, simulation de
  latence/bande passante.
- **Cache HTTP conforme RFC 9111** : Cache-Control, ETag/If-None-Match,
  Last-Modified/If-Modified-Since, éviction LRU sur disque, explorateur de
  cache avec badges HIT/MISS/REVALIDATED/STALE.
- **Gestionnaire de cookies** : attributs HttpOnly/Secure/SameSite,
  distinction first-party/third-party, blocage optionnel des cookies tiers.
- **Analyse de serveur** : détection Apache/Nginx, audit des en-têtes de
  sécurité noté A→F avec recommandations de configuration Apache/Nginx
  prêtes à copier.
- **Mode pédagogique** : bouton « Explique-moi » sur chaque panneau,
  6 scénarios guidés pour la soutenance.
- **Laboratoire Docker** (`lab/`) : Apache ×2, Nginx (site statique +
  reverse proxy avec cache + load balancing + rate limiting), DNS
  (CoreDNS, domaines `*.lab`), API de démonstration posant des cookies.

| Cache HTTP | Cookies | Proxy |
|---|---|---|
| ![Cache](screenshots/cache.png) | ![Cookies](screenshots/cookies.png) | ![Proxy](screenshots/proxy.png) |

## Installation

Prérequis : Node.js ≥ 20, npm, et (optionnel mais recommandé) Docker
Desktop pour le laboratoire.

```bash
git clone <ce dépôt>
cd netlens
npm install
```

> Sur Windows, l'installation recompile automatiquement le module natif
> `better-sqlite3` pour l'ABI d'Electron (`postinstall: electron-rebuild`).
> Si cette étape échoue, relancez `npm run postinstall -w apps/desktop`
> après avoir installé les « Build Tools for Visual Studio » (workload
> « Desktop development with C++ »).

## Lancer l'application

```bash
npm run dev
```

## Lancer le laboratoire Docker

```bash
npm run lab:up
```

Services exposés sur l'hôte :

| Service | URL | Description |
|---|---|---|
| Apache | http://localhost:8081/ | VirtualHost, Basic Auth, mod_expires |
| Nginx | http://localhost:8082/ | Site statique + reverse proxy cache (`/apache/`) |
| API cookies | http://localhost:8083/ | Pose des cookies de session et de panier |
| DNS (CoreDNS) | 127.0.0.1:5300 | Résout `apache.lab` / `nginx.lab` / `shop.lab` → 127.0.0.1 |

Pour arrêter : `npm run lab:down`.

## Tests

```bash
npm test
```

42 tests unitaires couvrent la logique de fraîcheur du cache HTTP, le
parseur de cookies, le parseur/formateur HTTP et le cache DNS à TTL.

## Empaquetage (Windows / Linux)

```bash
npm run build:win -w apps/desktop
npm run build:linux -w apps/desktop
```

Les exécutables sont générés dans `apps/desktop/release/`.

## Documentation complémentaire

- [`EXPLICATION.md`](EXPLICATION.md) — **explication pédagogique complète** en
  10 parties : ce qu'est NetLens, architecture, technologies, Docker expliqué
  depuis zéro, liens avec le cours, déploiement, analyse de bout en bout,
  sécurité, plan de soutenance et 41 questions/réponses de préparation.
- [`RAPPORT.md`](RAPPORT.md) — rapport de projet complet (architecture,
  notions du cours, difficultés rencontrées).
- [`DEMO.md`](DEMO.md) — script de démonstration de 10 minutes.
- [`diagrams/`](diagrams/) — schémas d'architecture Mermaid.
- [`../CLAUDE.md`](../CLAUDE.md) — conventions du projet.
