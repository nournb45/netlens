# NetLens — Explication complète du projet

> Document d'étude destiné à la préparation de la soutenance.
> Tout ce qui suit est basé sur le code réel du dépôt. Les fonctionnalités
> non implémentées sont explicitement signalées comme telles.
>
> **Comment lire ce document** : les parties 1, 2 et 9 suffisent pour présenter.
> Les parties 3 à 8 servent à répondre aux questions. La partie 10 est à
> relire la veille.

## Sommaire

1. [Ce qu'est NetLens](#partie-1--ce-quest-netlens)
2. [Architecture globale](#partie-2--architecture-globale)
3. [Technologies utilisées](#partie-3--technologies-utilisées)
4. [Docker dans NetLens](#partie-4--docker-dans-netlens)
5. [Liens avec l'administration des serveurs web](#partie-5--liens-avec-ladministration-des-serveurs-web)
6. [Déploiement et hébergement](#partie-6--déploiement-et-hébergement)
7. [Analyse d'une fonctionnalité de bout en bout](#partie-7--analyse-dune-fonctionnalité-de-bout-en-bout)
8. [Sécurité et performances](#partie-8--sécurité-et-performances)
9. [Plan de soutenance](#partie-9--plan-de-soutenance)
10. [Questions du professeur](#partie-10--questions-du-professeur)

### Chiffres clés du projet

| Indicateur | Valeur |
|---|---|
| Fichiers TypeScript/TSX écrits | 62 |
| Lignes de code (hors configuration) | ~6 600 |
| Module le plus important | `proxy/server.ts` (630 lignes) |
| Canaux IPC | 46 question/réponse + 2 notifications |
| Tables SQLite | 9 |
| Tests unitaires | 42 (4 fichiers) |
| Conteneurs Docker | 5 |
| Fiches pédagogiques | 16 |

---

# PARTIE 1 — Ce qu'est NetLens

## 1.1 Définition

NetLens est une **application de bureau** (un logiciel installé sur l'ordinateur,
comme VLC) qui se comporte comme un navigateur web, mais dont la particularité
est de **faire passer la totalité de son trafic par un proxy HTTP écrit par nous**,
en Node.js.

> **Proxy** : un intermédiaire. Au lieu que le navigateur parle directement au
> serveur, il parle à un programme local qui relaie la demande, récupère la
> réponse et la renvoie. Comme tout passe par lui, il peut tout observer,
> tout mesurer, tout modifier.

**Phrase d'accroche pour l'oral :**
> « NetLens est un navigateur de bureau doublé d'un analyseur réseau. Tout ce
> qu'il télécharge passe par un proxy HTTP écrit à la main, ce qui rend visibles
> les mécanismes du protocole HTTP. »

## 1.2 Est-ce un vrai navigateur ?

**Oui** — mais il faut être précis, car c'est là qu'un professeur creuse.

NetLens affiche de vraies pages avec le **vrai moteur Chromium** (celui de
Google Chrome), intégré via Electron. Du JavaScript s'exécute, le CSS est
appliqué, les formulaires fonctionnent. Ce n'est ni une simulation ni une capture.

Preuve — `apps/desktop/src/main/browser/tabManager.ts` (ligne 105) :

```ts
const view = new WebContentsView({
  webPreferences: {
    session: sharedSession,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true
  }
})
```

`WebContentsView` encapsule une instance complète de Chromium : **un onglet
NetLens = un Chromium**.

### Ce que nous avons écrit vs ce que nous réutilisons

| Couche | Auteur | Détail |
|---|---|---|
| Moteur de rendu HTML/CSS/JS | **Chromium** (réutilisé) | Réécrire un moteur de rendu = plusieurs années de travail |
| Interface du navigateur | **Nous** | React + TypeScript, ~2 500 lignes |
| Proxy HTTP/HTTPS | **Nous** | 630 lignes, modules Node natifs uniquement |
| Cache HTTP (RFC 9111) | **Nous** | `cache/httpCache.ts` + `cache/store.ts` |
| Cache DNS à TTL | **Nous** | `dns/cache.ts` |
| Parseur de cookies | **Nous** | `cookies/parser.ts` |
| Pile TCP/TLS | **Node.js + OS** | via `node:net`, `node:http` |

**Réponse type :** « C'est un vrai navigateur : il embarque Chromium via
Electron. Ce que nous avons écrit, c'est la coquille du navigateur et surtout
toute la couche d'analyse réseau : proxy, cache HTTP, cache DNS, cookies. »

## 1.3 Différence avec Chrome / Firefox / Edge

| Critère | Chrome / Firefox | NetLens |
|---|---|---|
| But | Naviguer confortablement | **Comprendre** la navigation |
| Chemin du trafic | Direct vers les serveurs | Via **notre** proxy sur le port 8888 |
| Cache HTTP | Interne, invisible | **Notre** cache : chaque entrée, sa fraîcheur, son ETag |
| DNS | Géré par l'OS, invisible | **Notre** cache : TTL décompté, hits/misses, choix du serveur |
| Outils | DevTools, lecture seule | Inspecteur **+ action** : bloquer, réécrire, simuler une 3G |
| Taille | ~30 M de lignes | ~6 600 lignes écrites par nous |

**Analogie :** Chrome est une voiture ; NetLens est une voiture avec un capot
en verre et des capteurs partout. On roule vraiment, mais on voit le moteur.

## 1.4 Le problème résolu

**Les notions du cours sont invisibles en pratique.** Quand on tape une URL
dans Chrome :

- la résolution DNS dure quelques millisecondes et n'est affichée nulle part ;
- le cache décide seul de réutiliser une ressource, sans expliquer pourquoi ;
- `Cache-Control`, `ETag`, `Set-Cookie` existent mais il faut savoir où chercher ;
- un reverse proxy comme Nginx est totalement transparent.

L'étudiant apprend `max-age`, `If-None-Match`, `SameSite` **en théorie**, sans
jamais les voir agir. NetLens matérialise chaque étape.

## 1.5 Objectif dans le module

NetLens est **le client** d'une démonstration client-serveur complète ; le
laboratoire Docker (`lab/`) en est **le serveur**. Il permet de montrer en direct :

1. Qu'Apache et Nginx ne renvoient pas les mêmes en-têtes ;
2. Qu'un reverse proxy a **son propre** cache (`X-Cache-Status`) ;
3. Qu'un load balancer répartit les requêtes (`X-Served-By: apache1`/`apache2`) ;
4. Que la configuration serveur (`mod_expires`, `proxy_cache`, `limit_req`) a un
   effet **mesurable** côté client.

→ **NetLens sert à prouver visuellement l'effet de la configuration serveur.**

## 1.6 Comment on l'utilise

```bash
npm run lab:up   # terminal 1 : démarre les serveurs de démonstration
npm run dev      # terminal 2 : ouvre la fenêtre NetLens
```

```
┌──────────────────────────────────────────────────────────┐
│ Onglets                                                   │
│ ← → ⟳ ⌂ [barre d'adresse       ] 🔒 [Apache] ☆           │
├──────────┬───────────────────────────────────────────────┤
│ Sidebar  │                                                │
│ Navigat. │     Contenu de la page (Chromium)              │
│ Réseau   │                                                │
│ DNS      ├───────────────────────────────────────────────┤
│ Cache    │     Inspecteur (Ctrl+Shift+I)                  │
│ Cookies  │     Requêtes │ Client manuel                   │
│ Proxy    │                                                │
├──────────┴───────────────────────────────────────────────┤
│ Mode: NetLens │ Requêtes: 13 │ Cache hit: 0% │ Latence…  │
└──────────────────────────────────────────────────────────┘
```

## 1.7 Fonctionnalités réellement implémentées

### A. Navigation

| Élément | Fonctionnement | Fichier |
|---|---|---|
| Onglets multiples | Chaque onglet = un `WebContentsView` dans une `Map` ; l'onglet inactif reçoit une taille 0×0 (invisible mais vivant, historique préservé) | `main/browser/tabManager.ts` |
| Précédent / Suivant | `webContents.navigationHistory.goBack()` | `tabManager.ts:242` |
| Actualiser / forcer | `reload()` ou `reloadIgnoringCache()` | `tabManager.ts` |
| Barre d'adresse intelligente | `normalizeUrl()` : point ou schéma → URL ; sinon → recherche DuckDuckGo | `tabManager.ts:219` |
| Historique / Favoris | Insertion SQLite sur l'événement `did-navigate` | `main/db/repositories.ts` |
| Badge sécurité + certificat | `session.setCertificateVerifyProc()` observe le certificat **sans modifier la décision** (renvoie `-3` = vérification standard Chromium) | `main/security/certStore.ts` |
| Page d'accueil | Protocole `netlens://home`, HTML **généré à la volée côté main** avec les stats réelles | `main/browser/homeDashboard.ts` |
| Pages d'erreur | Traduit les codes Chromium : `-105` → « Domaine introuvable (DNS) », `-102` → « Connexion refusée » | `main/browser/errorPages.ts` |

### B. Le proxy (cœur du projet)

| Élément | Fonctionnement | Fichier |
|---|---|---|
| Proxy HTTP | `http.createServer()` reçoit des requêtes à **URL absolue** (`GET http://site.com/ HTTP/1.1`) | `proxy/server.ts:146` |
| Tunnel CONNECT | Sur `CONNECT site:443`, socket TCP brut vers la cible, relais **sans déchiffrement** | `proxy/server.ts:490` |
| 3 modes | `direct` / `netlens` / `upstream` (chaînage vers un autre proxy) | `tabManager.ts:73-78` |
| Liste noire | Comparaison du domaine avant connexion ; si bloqué → page HTML + journal `source: blocked` | `proxy/rules.ts` |
| Réécriture d'en-têtes | Règles `set`/`remove` sur requête ou réponse | `proxy/rules.ts` |
| Simulation réseau | Latence = `setTimeout` ; bande passante = `Transform` stream retardant chaque morceau | `proxy/throttle.ts` |
| Statistiques | Compteurs persistés en SQLite (`proxy_stats`) | `proxy/stats.ts` |

### C. Module DNS

| Élément | Fonctionnement | Fichier |
|---|---|---|
| Résolveur paramétrable | `dns.Resolver` dédié : système, `8.8.8.8`, `1.1.1.1`, lab (`127.0.0.1:5300`) | `dns/resolver.ts` |
| 6 types | A, AAAA, CNAME, MX, NS, TXT | `dns/resolver.ts` |
| **Cache TTL écrit à la main** | `Map` clé `hostname\|TYPE`, `cachedAt` + `ttlSeconds` issus de la réponse, compteurs hits/misses | `dns/cache.ts` |
| Repli système | Si la requête DNS ne donne rien → `dns.lookup()` (fichier hosts de l'OS) | `dns/resolver.ts` + `dns/cache.ts` |
| Fichier hosts applicatif | Table SQLite consultée **avant** toute requête réseau | `dns/hosts.ts` |

> **Point clé :** `node:dns` ne met **rien** en cache ; chaque appel part sur le
> réseau. Le cache est donc 100 % notre code.

### D. Cache HTTP (RFC 9111)

| Élément | Fonctionnement | Fichier |
|---|---|---|
| `Cache-Control` | Extrait `max-age`, `no-store`, `no-cache`, `private`, `public`, `must-revalidate` | `cache/httpCache.ts` |
| Fraîcheur | `max-age` → `Expires - Date` → heuristique 10 % depuis `Last-Modified` | `httpCache.ts` |
| Revalidation | Si périmé : `If-None-Match` + `If-Modified-Since` ; un **304** réutilise le corps stocké | `httpCache.ts` + `server.ts` |
| Stockage + LRU | Corps en `userData/cache/<sha256>.bin`, index SQLite, éviction du `last_accessed_at` le plus ancien | `cache/store.ts` |
| Badges | HIT / MISS / REVALIDATED / STALE / BYPASS | `cache/store.ts` |

**Vérifié en conditions réelles** (mesures relevées après deux requêtes) :

| Ressource | Badge | Fraîcheur | 1ʳᵉ requête | 2ᵉ requête |
|---|---|---|---|---|
| `/assets/style.css` | HIT | 3600 s | `source: network` | `source: cache` |
| `/apache/` | HIT | 30 s | `source: network` | `source: cache` |

### E. Cookies

Parseur `Set-Cookie` écrit à la main (RFC 6265) : `Domain`, `Path`, `Expires`,
`Max-Age`, `HttpOnly`, `Secure`, `SameSite` — `cookies/parser.ts`.
Le pot à cookies (`cookies/cookieJar.ts`) range en SQLite, classe
first/third-party, et le proxy peut **supprimer les `Set-Cookie` tiers**.

### F. Analyse serveur

`analyzer/serverDetect.ts` lit `Server`, `Via`, `X-Cache-Status`,
`Content-Encoding`. `analyzer/securityAudit.ts` note 6 en-têtes sur 100 points
(CSP 25, HSTS 20, X-Frame-Options 15, X-Content-Type-Options 15,
Referrer-Policy 15, Permissions-Policy 10), convertit en lettre A→F et
**génère les extraits de configuration** Apache et Nginx manquants.

### G. Inspecteur et outils

Table filtrable, vue détaillée à 4 onglets (En-têtes / Aperçu / **Brute** /
Timing), timeline en cascade, client HTTP manuel type Postman
(`network/manualClient.ts`), export **HAR** et **CSV** (`network/export.ts`).

### H. Mode pédagogique

16 fiches « Explique-moi » (`renderer/src/content/explanations.ts`) et
6 scénarios guidés (`renderer/src/pages/ScenariosPage.tsx`).

## 1.8 ⚠️ Ce qui n'est PAS implémenté

Tableau à connaître pour ne pas se faire piéger :

| Point | Réalité | Quoi répondre |
|---|---|---|
| Réorganiser les onglets (glisser-déposer) | Non implémenté | « Ouverture/fermeture oui, réordonnancement non priorisé » |
| Détection HTTP/2 | Non réelle — `detectServer()` reçoit `'1.1'` en dur | « Le proxy parle HTTP/1.1 ; détecter HTTP/2 supposerait d'implémenter ALPN » |
| `Vary` dans la clé de cache | Affiché mais pas appliqué (fonction écrite et testée, clé réelle = méthode + URL) | « Simplification assumée, documentée dans `CLAUDE.md` » |
| Coloration syntaxique du corps | Non — `<pre>` monospace | « Il faudrait une bibliothèque type Shiki » |
| Aperçu des images | Non — « Aperçu binaire non affiché » | Idem |
| Chaîne de redirections | Non — les 3xx sont des lignes séparées | « Chaque redirection est journalisée, sans vue de chaîne dédiée » |
| Inspection du contenu HTTPS | **Impossible par conception** | Voir ci-dessous |

### LE point à maîtriser absolument

> **Pourquoi ne voit-on pas les en-têtes des sites HTTPS ?**
>
> Parce que HTTPS chiffre de bout en bout entre le navigateur et le serveur.
> Le proxy reçoit seulement `CONNECT serveur:443`, puis relaie des octets
> chiffrés illisibles. Pour les lire il faudrait une attaque de l'intercepteur
> (*man-in-the-middle*) : générer une autorité de certification locale et
> l'installer dans le magasin de confiance du système. **Nous avons
> délibérément refusé** : c'est risqué sur la machine d'un étudiant et cela
> affaiblit la sécurité du poste. C'est précisément pour cela que le
> laboratoire Docker sert du HTTP en clair.

---

# PARTIE 2 — Architecture globale

## 2.1 Pourquoi trois processus ?

Electron impose un modèle à **trois mondes**, pour des raisons de sécurité :

| Monde | Nom | A accès à… | N'a PAS accès à… |
|---|---|---|---|
| Processus principal | `main` | Tout Node.js : fichiers, réseau, SQLite | — |
| Pont | `preload` | `ipcRenderer` uniquement | Le DOM |
| Interface | `renderer` | Le DOM, React | **Rien de Node.js** |

Pourquoi ? Parce que l'interface côtoie du contenu web. Si une page pouvait
appeler `fs.readFile()`, elle lirait vos documents. Les réglages de
`main/index.ts` verrouillent cela :

```ts
webPreferences: {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,   // mondes JS page / preload isolés
  nodeIntegration: false,   // aucune API Node depuis la page
  sandbox: true             // bac à sable OS natif de Chromium
}
```

**Conséquence :** l'interface ne peut rien faire seule. Pour résoudre un nom de
domaine, elle doit **demander** au processus principal via l'IPC.

> **IPC** = *Inter-Process Communication*. Ici : 46 canaux question/réponse
> + 2 canaux de notification.

## 2.2 Rôle de chaque dossier

```
netlens/
├── package.json              → monorepo : workspaces npm + raccourcis lab:up/down
├── CLAUDE.md                 → conventions + pièges à ne pas réintroduire
│
├── apps/desktop/             → L'APPLICATION
│   ├── electron.vite.config.ts  → compile les 3 mondes + injecte la CSP
│   ├── electron-builder.yml     → empaquetage (.exe Windows, AppImage Linux)
│   ├── build/                   → icônes
│   └── src/
│       ├── shared/           → LE CONTRAT : types + noms des canaux IPC
│       ├── main/             → LE CERVEAU (Node.js)
│       │   ├── proxy/        → proxy, filtrage, throttling, stats
│       │   ├── dns/          → résolveur, cache TTL, hosts
│       │   ├── cache/        → RFC 9111 + stockage disque LRU
│       │   ├── cookies/      → parseur + pot à cookies
│       │   ├── analyzer/     → détection serveur + audit sécurité
│       │   ├── browser/      → onglets, accueil, erreurs, splash
│       │   ├── db/           → SQLite
│       │   ├── network/      → client manuel, journaux, export
│       │   ├── security/     → certificats TLS
│       │   └── ipc/          → 46 handlers validés
│       ├── preload/          → LE PONT (contextBridge)
│       ├── renderer/         → L'INTERFACE (React)
│       └── tests/            → 42 tests Vitest
│
├── lab/                      → LES SERVEURS (Docker)
└── docs/                     → documentation
```

**Règle d'organisation :** chaque dossier de `main/` = **une notion du cours**.
« Où est géré le cache HTTP ? » → `src/main/cache/`.

## 2.3 Fichiers les plus importants

| Fichier | Lignes | Rôle |
|---|---|---|
| `main/proxy/server.ts` | 630 | Proxy complet : réception, filtrage, cache, DNS, relais, journalisation, CONNECT |
| `main/ipc/handlers.ts` | 248 | Les 46 portes d'entrée, chacune validant ses arguments |
| `shared/types.ts` | 317 | Tous les types métier |
| `main/browser/tabManager.ts` | 278 | Cycle de vie des onglets, branchement du proxy |
| `main/cache/store.ts` | 262 | Stockage disque, index SQLite, LRU |
| `main/cache/httpCache.ts` | 172 | Logique pure RFC 9111 (donc testable) |
| `shared/ipc-contract.ts` | 166 | Noms des canaux + forme de `window.api` |
| `main/db/database.ts` | 147 | Schéma SQLite (9 tables) |

## 2.4 Diagramme d'architecture réelle

```mermaid
flowchart TB
    User(["👤 Utilisateur"])

    subgraph App["Application NetLens"]
        subgraph R["RENDERER — React (bac à sable)"]
            UI["Interface"]
            Store["État global (zustand)"]
        end
        subgraph P["PRELOAD"]
            Bridge["window.api (contextBridge)"]
        end
        subgraph M["MAIN — Node.js"]
            IPC["46 handlers + validation"]
            TabMgr["tabManager"]
            Proxy["PROXY 127.0.0.1:8888"]
            DNSc["Cache DNS"]
            Cachec["Cache HTTP"]
            CookieJ["Pot à cookies"]
            DB[("SQLite — 9 tables")]
        end
        subgraph Chrome["CHROMIUM (1 vue par onglet)"]
            WCV["Rendu réel"]
        end
    end

    subgraph Lab["LAB DOCKER (localhost)"]
        Nginx["Nginx :8082"]
        Ap1["Apache :8081"]
        Ap2["Apache (backend)"]
        CoreDNS["CoreDNS :5300"]
        API["API cookies :8083"]
    end

    Web(["🌐 Internet HTTPS"])

    User --> UI
    UI <--> Store
    UI --> Bridge
    Bridge <--> IPC
    IPC --> TabMgr & Proxy & DNSc & Cachec & CookieJ
    TabMgr --> WCV
    WCV ==>|TOUT le trafic| Proxy
    Proxy --> DNSc & Cachec & CookieJ & DB
    Proxy -->|HTTP clair| Nginx & Ap1 & API
    Proxy -->|tunnel CONNECT| Web
    DNSc -->|UDP 5300| CoreDNS
    Nginx -->|round-robin| Ap1 & Ap2
    Proxy -.->|événement| IPC
```

### Chaque composant en mots simples

| Composant | Explication |
|---|---|
| **Renderer** | La vitrine. Dessine boutons et tableaux, ne sait qu'afficher et demander. |
| **Preload** | Le guichet. Seul passage entre vitrine et arrière-boutique, avec une liste fixe de services. |
| **Main** | L'arrière-boutique. Il a les clés : réseau, disque, base. |
| **WebContentsView** | Un Chromium miniature, posé **par-dessus** l'interface React à l'emplacement d'un « trou ». |
| **Proxy** | Le péage obligatoire. Note la plaque, l'heure, le poids ; peut refuser l'entrée. |
| **Cache DNS** | Un carnet d'adresses avec dates de péremption. |
| **Cache HTTP** | Un entrepôt de colis déjà livrés, étiquetés « bon jusqu'au… ». |
| **SQLite** | Le registre papier : tout est consigné et survit au redémarrage. |

### La subtilité : le « trou » dans l'interface

Chromium ne s'affiche **pas dans** React — il est dessiné **au-dessus**. React
laisse un rectangle vide et transmet ses coordonnées.

`renderer/src/components/ContentHole.tsx` :

```tsx
const report = (): void => {
  const rect = el.getBoundingClientRect()     // mesure le rectangle vide
  void window.api.tabs.updateBounds({         // l'envoie au processus principal
    x: rect.left, y: rect.top,
    width: rect.width, height: rect.height
  })
}
const observer = new ResizeObserver(report)   // re-mesure à chaque changement
```

Côté main, `tabManager.updateBounds()` applique `view.setBounds({...})`. C'est
pour cela que l'inspecteur « pousse » la page : React recalcule, Chromium suit.

## 2.5 Parcours complet d'une requête

```mermaid
sequenceDiagram
    participant U as Utilisateur
    participant UI as React
    participant Pre as Preload
    participant Tab as tabManager
    participant WCV as Chromium
    participant Px as Proxy :8888
    participant D as Cache DNS
    participant C as Cache HTTP
    participant N as Nginx
    participant A as Apache

    U->>UI: URL + Entrée
    UI->>Pre: window.api.tabs.navigate(tabId, url)
    Pre->>Tab: IPC "tabs:navigate" (validé)
    Tab->>WCV: webContents.loadURL(url)
    Note over WCV: session configurée<br/>setProxy → 127.0.0.1:8888
    WCV->>Px: GET http://localhost:8082/apache/

    Px->>Px: 1. liste noire ?
    Px->>C: 2. entrée fraîche ?
    alt HIT
        C-->>Px: corps stocké
        Px-->>WCV: réponse (zéro octet réseau)
    else MISS / périmé
        Px->>D: 3. résoudre le nom
        D-->>Px: IP (hit ou miss TTL)
        Px->>N: 4. GET (+ If-None-Match si revalidation)
        N->>A: round-robin apache1/apache2
        A-->>N: 200 + X-Served-By
        N-->>Px: 200 + X-Cache-Status
        Px->>C: 5. cacheable ? → stockage
        Px-->>WCV: réponse relayée
    end

    Px->>Tab: 6. événement "entry"
    Tab-->>UI: IPC push "network:event"
    UI->>U: nouvelle ligne dans l'inspecteur
```

Les 6 étapes correspondent exactement à `handlePlainHttpRequest`
(`proxy/server.ts:146-240`).

## 2.6 Les 3 mécanismes de communication

| Mécanisme | Sens | Usage | Exemple |
|---|---|---|---|
| `invoke` / `handle` | Interface → Main → réponse | Question avec réponse | `window.api.dns.lookup('apache.lab','A')` |
| `send` (push) | Main → Interface | Notification spontanée | Nouvelle requête → `network:event` |
| `EventEmitter` | Main → Main | Découplage interne | `proxyEvents.emit('entry', …)` |

Le troisième est un vrai choix d'architecte : le proxy **ne connaît ni**
l'interface **ni** les onglets. Il annonce « j'ai journalisé une requête ».
Deux modules écoutent indépendamment : `tabManager` (badge serveur) et
`handlers.ts` (transmission à l'interface). On pourrait en ajouter un
troisième sans toucher au proxy → **découplage par événements**.

## 2.7 Le contrat partagé

Un seul fichier empêche les trois mondes de diverger —
`src/shared/ipc-contract.ts` :

```ts
export const IpcChannels = {
  dnsLookup: 'dns:lookup',
  cacheStats: 'cache:stats',
  // … 46 canaux
} as const
```

Sans cela, une faute de frappe (`'dns:lookupp'`) ne planterait pas : l'appel
partirait dans le vide et l'interface attendrait indéfiniment. Centralisés dans
une constante typée, les noms deviennent vérifiables à la compilation.

Même logique pour `shared/types.ts` : `NetworkLogEntry` est écrit une fois et
utilisé par le proxy (producteur), le preload (transport) et React (affichage).

---

# PARTIE 3 — Technologies utilisées

## 3.1 Tableau de synthèse

| Technologie | Version | Catégorie | Indispensable ? |
|---|---|---|---|
| TypeScript | 5.7 | Langage | **Oui** |
| Node.js | 20.18.3 (fourni par Electron) | Exécution | **Oui** |
| Electron | 33.4.11 | Application de bureau | **Oui** |
| Chromium | fourni par Electron | Moteur de rendu | **Oui** |
| React | 18.3 | Interface | **Oui** |
| Vite + electron-vite | 5.4 / 2.3 | Compilation | **Oui** |
| better-sqlite3 | 12.11 | Base de données | **Oui** |
| Tailwind CSS | 3.4 | Style | Secondaire |
| zustand | 5.0 | État global | Secondaire |
| Recharts | 2.15 | Graphiques | Secondaire |
| lucide-react | 0.468 | Icônes | Secondaire |
| Vitest | 2.1 | Tests | Secondaire |
| ESLint + Prettier | 8.57 / 3.4 | Qualité | Secondaire |
| electron-builder | 25.1 | Empaquetage | Secondaire |
| Docker + Compose | — | Laboratoire | **Oui** (pour la démo) |
| Apache httpd | 2.4 | Serveur web (lab) | **Oui** (pour la démo) |
| Nginx | 1.27 | Reverse proxy (lab) | **Oui** (pour la démo) |
| CoreDNS | 1.11.3 | Serveur DNS (lab) | **Oui** (pour la démo) |

## 3.2 Les technologies indispensables, en détail

### TypeScript

**Définition :** JavaScript auquel on ajoute des types. Le code est vérifié
**avant** l'exécution, puis converti en JavaScript.

**Rôle :** tout le projet est écrit en TypeScript strict. C'est lui qui garantit
que les trois mondes (main, preload, renderer) parlent le même langage.

**Pourquoi ce choix :** sur un projet qui traverse trois processus, une erreur
de nom de champ ne produirait aucune erreur visible — juste un affichage vide.
TypeScript transforme ces erreurs silencieuses en erreurs de compilation.

**Exemple concret** — `shared/types.ts` :

```ts
export interface TimingBreakdown {
  dns: number       // -1 si servi depuis le cache DNS
  connect: number
  tls: number       // 0 pour HTTP en clair
  ttfb: number      // Time To First Byte
  download: number
  total: number
}
```

Si le proxy produisait `{ dns, connect }` sans `ttfb`, la compilation échouerait.

### Node.js

**Définition :** environnement qui exécute du JavaScript en dehors d'un
navigateur, avec accès aux fichiers et au réseau.

**Rôle :** c'est lui qui fait tourner le proxy, le DNS, le cache. Les modules
natifs utilisés : `http`, `net`, `dns`, `zlib`, `crypto`, `fs`, `path`,
`events`, `stream`.

**Particularité :** nous n'installons pas Node séparément — **Electron embarque
sa propre version** (20.18.3 pour Electron 33). C'est important : cela explique
pourquoi `better-sqlite3` doit être recompilé (voir partie 8).

### Electron

**Définition :** cadre logiciel qui permet de créer une application de bureau
avec des technologies web. Il combine Chromium (affichage) et Node.js (système).

**Rôle :** c'est le socle entier de NetLens. Il fournit :

| API Electron | Utilisation dans NetLens | Fichier |
|---|---|---|
| `BrowserWindow` | La fenêtre de l'application | `main/index.ts` |
| `WebContentsView` | Un Chromium par onglet | `tabManager.ts` |
| `session.setProxy()` | **Branche le proxy sur tout le trafic** | `tabManager.ts:78` |
| `session.setCertificateVerifyProc()` | Observer les certificats TLS | `security/certStore.ts` |
| `protocol.handle()` | Le schéma `netlens://` | `browser/netlensProtocol.ts` |
| `contextBridge` | Le pont sécurisé | `preload/index.ts` |
| `ipcMain` / `ipcRenderer` | Communication entre processus | `ipc/handlers.ts` |

**Pourquoi ce choix :** c'est **la seule façon raisonnable** d'avoir à la fois
un vrai moteur de rendu web ET un accès bas niveau aux sockets TCP. Une
application web classique (dans un navigateur) ne peut pas ouvrir de socket ni
écouter sur un port.

**La ligne la plus importante du projet** — `tabManager.ts:78` :

```ts
sharedSession.setProxy({ proxyRules: `http=127.0.0.1:${port};https=127.0.0.1:${port}` })
```

C'est elle qui fait que **tout** le trafic des onglets passe par notre proxy.

### React

**Définition :** bibliothèque pour construire des interfaces à partir de
composants réutilisables, qui se redessinent quand les données changent.

**Rôle :** toute l'interface (barre d'onglets, panneaux, inspecteur).

**Pourquoi ce choix :** l'inspecteur reçoit des requêtes en continu ; sans React
il faudrait manipuler le DOM à la main à chaque nouvelle ligne. Avec React, on
modifie les données et l'affichage suit.

**Exemple** — `components/Inspector/NetworkTable.tsx` : la table est rendue par
une simple boucle sur `networkLog` ; quand une requête arrive, le tableau se
met à jour seul.

### Vite et electron-vite

**Définition :** Vite est un outil de compilation très rapide ; electron-vite
l'adapte aux trois cibles d'Electron.

**Rôle :** compiler TypeScript → JavaScript pour `main`, `preload` et
`renderer`, chacun avec ses propres règles.

**Exemple** — `electron.vite.config.ts` contient aussi notre plugin de CSP :

```ts
function cspPlugin(): Plugin {
  let isBuild = false
  return {
    name: 'netlens-csp',
    configResolved(config) { isBuild = config.command === 'build' },
    transformIndexHtml(html) {
      const csp = isBuild ? CSP_PROD : CSP_DEV
      return html.replace('<!--NETLENS_CSP-->',
        `<meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    }
  }
}
```

Stricte au build, assouplie en développement (Vite injecte un script *inline*).

### better-sqlite3 (base de données)

**Définition :** SQLite est une base de données contenue dans **un seul
fichier**, sans serveur à installer. `better-sqlite3` est le pilote Node.

**Rôle :** persister historique, favoris, journal réseau, index du cache,
cookies, liste noire, règles d'en-têtes, réglages, compteurs.

**Pourquoi ce choix plutôt que MySQL/PostgreSQL :** une application de bureau ne
peut pas exiger qu'un serveur de base de données soit installé. SQLite est un
fichier dans `userData`, zéro configuration. Et `better-sqlite3` est
**synchrone**, ce qui simplifie énormément le code.

**Les 9 tables** (`main/db/database.ts`) :

| Table | Contenu |
|---|---|
| `history` | Pages visitées |
| `bookmarks` | Favoris |
| `network_log` | Journal des requêtes (cœur de l'inspecteur) |
| `cache_entries` | Index du cache HTTP |
| `cookies` | Pot à cookies |
| `blacklist` | Domaines bloqués |
| `header_rules` | Règles de réécriture |
| `hosts_overrides` | Fichier hosts applicatif |
| `settings` | Réglages (une ligne JSON) |
| `proxy_stats` | Compteurs |

**Exemple de requête** :

```ts
db.prepare('INSERT INTO history (url, title) VALUES (?, ?)').run(url, title)
```

Les `?` sont des **requêtes préparées** : la valeur ne peut jamais être
interprétée comme du SQL → protection contre l'injection SQL.

## 3.3 « Framework backend » : il n'y en a pas (et c'est volontaire)

Question piège probable. **NetLens n'utilise ni Express, ni Fastify, ni NestJS.**

Le « backend » de NetLens, c'est le processus principal Electron, et son serveur
HTTP est créé directement avec le module natif :

```ts
server = http.createServer((req, res) => { void handlePlainHttpRequest(req, res) })
server.on('connect', (req, clientSocket, head) => { handleConnectTunnel(...) })
server.listen(port, '127.0.0.1')
```

**Pourquoi pas Express ?** Deux raisons :

1. **Pédagogique** : Express masquerait exactement ce qu'on veut montrer (le
   parsing des en-têtes, la gestion de `CONNECT`, le relais d'octets).
2. **Technique** : Express est fait pour des serveurs d'*origine* (routes vers
   des ressources locales). Un proxy reçoit des requêtes à URL **absolue** et
   doit gérer la méthode `CONNECT`, qu'Express ne gère pas nativement.

Même logique pour l'API du lab (`lab/api/server.js`) : `node:http` pur, zéro
dépendance → image Docker construite en quelques secondes.

## 3.4 Les technologies secondaires

| Techno | Rôle | Remplaçable par |
|---|---|---|
| **Tailwind CSS** | Styles via classes utilitaires (`flex items-center gap-2`) ; thème clair/sombre via variables CSS | CSS classique |
| **zustand** | État global partagé entre composants (onglets, réglages, journal) sans « forage de props » | Context API de React |
| **Recharts** | Le camembert HIT/MISS/REVALIDATED du panneau Cache | Chart.js, ou rien |
| **lucide-react** | Icônes SVG de l'interface | Emojis, SVG manuels |
| **Vitest** | Les 42 tests unitaires | Jest |
| **electron-builder** | Génère `.exe` (NSIS) et `.AppImage`/`.deb` | electron-forge |

## 3.5 Comment les technologies communiquent

```mermaid
flowchart LR
    TS["TypeScript"] -->|compilé par| Vite["electron-vite"]
    Vite -->|produit| Main["out/main/index.js"]
    Vite -->|produit| Pre["out/preload/index.js"]
    Vite -->|produit| Rend["out/renderer/"]
    Main -->|exécuté par| Node["Node.js d'Electron"]
    Rend -->|affiché par| Chr["Chromium d'Electron"]
    Pre -.->|contextBridge| Chr
    Node -->|better-sqlite3| SQL[("SQLite")]
    Node -->|http/net/dns| Res["Serveurs web"]
    Res -->|Docker| Lab["Apache / Nginx / CoreDNS"]
```

**En une phrase :** TypeScript est compilé par electron-vite en trois paquets ;
Node exécute le proxy qui parle aux serveurs du lab via les modules natifs et
stocke tout dans SQLite ; Chromium affiche l'interface React, qui ne dialogue
avec Node que par le pont preload.

---

# PARTIE 4 — Docker dans NetLens

## 4.1 Précision essentielle

> **Docker ne sert PAS à exécuter NetLens.** NetLens est une application de
> bureau : on la lance avec `npm run dev` ou en double-cliquant sur le `.exe`.
>
> **Docker sert à exécuter les SERVEURS que NetLens observe** : Apache, Nginx,
> CoreDNS et l'API de démonstration.

C'est la distinction la plus importante de cette partie. Si on disait « NetLens
tourne dans Docker », ce serait faux.

```mermaid
flowchart LR
    subgraph Host["Machine hôte (Windows)"]
        NL["NetLens<br/>(application de bureau)"]
    end
    subgraph Docker["Docker (5 conteneurs)"]
        A1["apache1"]
        A2["apache2"]
        NX["nginx"]
        DNS["coredns"]
        API["cookie-api"]
    end
    NL -->|HTTP :8081| A1
    NL -->|HTTP :8082| NX
    NL -->|HTTP :8083| API
    NL -->|DNS :5300| DNS
    NX --> A1 & A2
```

## 4.2 Docker depuis zéro

### Qu'est-ce que Docker ?

Un outil qui permet d'**emballer un logiciel avec tout ce dont il a besoin**
(système de fichiers, bibliothèques, configuration) pour qu'il s'exécute
identiquement sur n'importe quelle machine.

**Le problème qu'il résout :** « ça marche sur ma machine ». Avant Docker,
installer Apache + Nginx + un serveur DNS demandait des heures de configuration,
différente sur chaque OS. Avec Docker : une commande.

### Image vs conteneur

| | Image | Conteneur |
|---|---|---|
| **Définition** | Un modèle figé, en lecture seule | Une instance en cours d'exécution |
| **Analogie** | Une recette de cuisine | Le plat effectivement cuisiné |
| **Autre analogie** | Une classe (programmation) | Un objet instancié |
| **Nombre** | 1 image | N conteneurs à partir de la même image |
| **Modifiable ?** | Non | Oui (mais perdu à la suppression) |

**Dans NetLens :** l'image `lab-apache1` est construite une fois ; les
conteneurs `netlens-apache1` et `netlens-apache2` en sont deux exécutions
indépendantes (avec des arguments de construction différents).

### Qu'est-ce que Docker Compose ?

Lancer 5 conteneurs à la main demanderait 5 longues commandes `docker run`, plus
la création du réseau. **Docker Compose** décrit tout cela dans un fichier YAML
et démarre l'ensemble avec une seule commande.

## 4.3 Les fichiers Docker du projet

| Fichier | Rôle |
|---|---|
| `lab/docker-compose.yml` | Orchestre les 5 services, le réseau et les ports |
| `lab/apache/Dockerfile` | Construit l'image Apache personnalisée |
| `lab/nginx/Dockerfile` | Construit l'image Nginx personnalisée |
| `lab/api/Dockerfile` | Construit l'image de l'API cookies |
| *(CoreDNS)* | **Pas de Dockerfile** — image officielle utilisée telle quelle |
| `.dockerignore` | **Absent du projet** — voir note ci-dessous |

> **Note d'honnêteté sur `.dockerignore` :** le projet n'en contient pas. Ce
> fichier sert à exclure des fichiers du *contexte de build* (ce qui est envoyé
> au démon Docker). Ici l'impact est nul car les contextes sont minuscules
> (`lab/apache/` ≈ 6 fichiers, `lab/api/` ≈ 2 fichiers). Sur un projet avec un
> dossier `node_modules`, son absence ralentirait fortement les builds. **Savoir
> le dire est un bon point ; prétendre qu'il existe serait une erreur.**

## 4.4 Le Dockerfile Apache, ligne par ligne

```dockerfile
FROM httpd:2.4
```
**Image de base.** On part de l'image officielle Apache 2.4 (Debian + Apache
déjà compilé). On ne réinstalle rien.

```dockerfile
ARG INSTANCE_NAME=apache1
ENV INSTANCE_NAME=${INSTANCE_NAME}
```
**`ARG`** = variable disponible **pendant la construction** ;
**`ENV`** = variable disponible **pendant l'exécution**.
C'est ce mécanisme qui permet de construire deux images différentes (apache1 et
apache2) à partir du **même** Dockerfile.

```dockerfile
COPY httpd.conf /usr/local/apache2/conf/httpd.conf
```
**Remplace la configuration principale** par la nôtre (celle qui active
`mod_headers`, `mod_expires`, `mod_deflate`, l'authentification Basic).

```dockerfile
COPY vhost.conf.template /tmp/vhost.conf.template
RUN sed "s/__INSTANCE_NAME__/${INSTANCE_NAME}/g" /tmp/vhost.conf.template \
      > /usr/local/apache2/conf/extra/netlens-vhost.conf
```
**Le cœur de l'astuce.** `sed` remplace le marqueur `__INSTANCE_NAME__` par
`apache1` ou `apache2` au moment de la construction. Résultat dans le VirtualHost :

```apache
Header always set X-Served-By "apache1"
```

C'est **cet en-tête** qui rend le load balancing visible dans l'inspecteur.

```dockerfile
COPY .htpasswd /usr/local/apache2/conf/.htpasswd
COPY errors /usr/local/apache2/htdocs/errors
EXPOSE 80
```
Le fichier de mots de passe (utilisateur `etudiant` / mot de passe `netlens`),
les pages d'erreur, et la **déclaration** du port 80. Attention : `EXPOSE` est
purement **documentaire** — il ne publie rien. C'est `ports:` dans le compose
qui publie réellement.

## 4.5 docker-compose.yml expliqué

```yaml
services:
  apache1:
    build:
      context: ./apache          # dossier contenant le Dockerfile
      args:
        INSTANCE_NAME: apache1   # valeur injectée dans ARG
    container_name: netlens-apache1
    ports:
      - '8081:80'                # port hôte 8081 → port conteneur 80
    volumes:
      - ./sites/apache-site:/usr/local/apache2/htdocs:ro
    networks:
      lab:
        ipv4_address: 172.28.0.11
```

| Directive | Signification |
|---|---|
| `build.context` | Où trouver le `Dockerfile` et les fichiers à copier |
| `build.args` | Valeurs des `ARG` → permet deux images depuis un Dockerfile |
| `ports: '8081:80'` | **Gauche = hôte, droite = conteneur.** `localhost:8081` atteint le port 80 du conteneur |
| `volumes: …:ro` | Monte un dossier de l'hôte dans le conteneur, **en lecture seule** (`ro`). Modifier le HTML ne nécessite pas de reconstruire l'image |
| `ipv4_address` | IP fixe dans le réseau Docker, nécessaire pour que CoreDNS puisse y renvoyer |

### Le réseau

```yaml
networks:
  lab:
    name: netlens-lab
    driver: bridge
    ipam:
      config:
        - subnet: 172.28.0.0/24
```

**`bridge`** = réseau privé virtuel entre conteneurs. Dedans, chaque conteneur
peut joindre les autres **par leur nom de service** : la configuration Nginx dit
simplement `server apache1:80;` — Docker fournit un DNS interne qui traduit
`apache1` en `172.28.0.11`.

> **Notion importante :** `apache1:80` fonctionne **entre conteneurs**, mais pas
> depuis Windows. Depuis l'hôte, il faut passer par le port publié :
> `localhost:8081`.

### Tableau des ports

| Service | Port conteneur | Port hôte | Accès depuis NetLens |
|---|---|---|---|
| apache1 | 80 | **8081** | `http://localhost:8081/` |
| apache2 | 80 | *(non publié)* | uniquement via Nginx |
| nginx | 80 | **8082** | `http://localhost:8082/` |
| cookie-api | 3000 | **8083** | `http://localhost:8083/` |
| dns (CoreDNS) | 53 (UDP+TCP) | **5300** | serveur DNS « Lab » |

**Pourquoi apache2 n'est pas publié ?** Parce qu'il n'existe que comme
*backend* du load balancer. On y accède uniquement à travers Nginx — c'est
exactement l'architecture d'une vraie production.

**Pourquoi le DNS sur 5300 et non 53 ?** Le port 53 est un port privilégié
(< 1024) souvent déjà occupé par le résolveur du système. 5300 évite tout
conflit et ne demande pas de droits administrateur.

## 4.6 Que se passe-t-il quand on lance `docker compose up` ?

```mermaid
flowchart TD
    A["docker compose up --build"] --> B["Lecture du docker-compose.yml"]
    B --> C["Création du réseau netlens-lab (172.28.0.0/24)"]
    C --> D["Pour chaque service avec build :<br/>lecture du Dockerfile"]
    D --> E["Téléchargement des images de base<br/>httpd:2.4, nginx:1.27, node:20-alpine"]
    E --> F["Exécution des instructions COPY / RUN<br/>→ création des couches de l'image"]
    F --> G["Images finales : lab-apache1, lab-apache2,<br/>lab-nginx, lab-cookie-api"]
    G --> H["Téléchargement de coredns/coredns:1.11.3<br/>(pas de build)"]
    H --> I["Création des conteneurs<br/>+ attribution des IP fixes"]
    I --> J["Montage des volumes (sites, configs DNS)"]
    J --> K["Publication des ports 8081, 8082, 8083, 5300"]
    K --> L["Démarrage : httpd-foreground, nginx, node server.js, coredns"]
    L --> M["Services joignables depuis NetLens"]
```

### Étapes expliquées simplement

1. **Réseau** — Docker crée un réseau privé virtuel. Les conteneurs s'y voient.
2. **Construction** — chaque instruction du Dockerfile crée une « couche ». Si
   rien n'a changé, Docker réutilise le cache → les builds suivants sont rapides.
3. **Conteneurs** — Docker instancie chaque image et lui attribue son IP.
4. **Volumes** — les dossiers de l'hôte sont rattachés aux conteneurs.
5. **Ports** — Docker ouvre les ports sur Windows et les redirige.
6. **Démarrage** — chaque conteneur lance son processus principal et reste
   vivant tant que ce processus tourne.

### Les commandes du projet

```bash
npm run lab:up
# = docker compose -f lab/docker-compose.yml up --build
```

| Élément | Signification |
|---|---|
| `docker compose` | La commande Compose (v2, intégrée à Docker) |
| `-f lab/docker-compose.yml` | Chemin du fichier (sinon Compose cherche dans le dossier courant) |
| `up` | Créer et démarrer les conteneurs |
| `--build` | **Reconstruire les images** avant de démarrer (sinon Docker réutiliserait d'anciennes images) |

```bash
npm run lab:down
# = docker compose -f lab/docker-compose.yml down -v
```

| Élément | Signification |
|---|---|
| `down` | Arrêter **et supprimer** les conteneurs et le réseau |
| `-v` | Supprimer aussi les volumes anonymes (ici : le cache de Nginx) |

### Commandes utiles pour la démonstration

```bash
docker compose -f lab/docker-compose.yml ps        # état des conteneurs
docker compose -f lab/docker-compose.yml logs nginx  # journaux de Nginx
docker exec -it netlens-nginx nginx -t             # tester la config Nginx
docker exec -it netlens-apache1 httpd -M           # modules Apache chargés
```

## 4.7 Parcours complet : du code source à l'accès

| Étape | Ce qui se passe | Commande / fichier |
|---|---|---|
| 1. Code source | `lab/apache/httpd.conf`, `vhost.conf.template`, pages HTML | — |
| 2. Construction | Docker lit le Dockerfile et empile les couches | `docker compose build` |
| 3. Image | `lab-apache1` existe localement | `docker images` |
| 4. Conteneur | Instance démarrée, IP `172.28.0.11` | `docker compose up` |
| 5. Service | `httpd-foreground` écoute sur le port 80 interne | — |
| 6. Publication | Docker redirige `localhost:8081` → `172.28.0.11:80` | `ports:` |
| 7. Accès | NetLens demande `http://localhost:8081/` | via son proxy |

---

# PARTIE 5 — Liens avec l'administration des serveurs web

Légende : ✅ **réellement utilisé** · ⚙️ **configuré/partiel** · 🔮 **amélioration future**

| Notion | Statut | Où et comment |
|---|---|---|
| **HTTP** | ✅ | Partout : proxy, cache, en-têtes, méthodes, codes de statut |
| **HTTPS** | ✅ tunnel / ❌ inspection | Tunnel `CONNECT` sans déchiffrement (choix assumé) |
| **Architecture client-serveur** | ✅ | NetLens = client, lab = serveurs |
| **Serveur web** | ✅ | Apache 2.4 (`lab/apache/`), Nginx 1.27 (`lab/nginx/`), **et notre proxy est lui-même un serveur HTTP** |
| **Reverse proxy** | ✅ | `proxy_pass` vers `apache_backend` sur `/apache/` |
| **Nginx** | ✅ | Site statique + reverse proxy + cache + load balancing + rate limiting |
| **Apache** | ✅ | VirtualHost, `mod_headers`, `mod_expires`, `mod_deflate`, Basic Auth, pages d'erreur |
| **Gestion des ports** | ✅ | 8081/8082/8083/5300 publiés, 8888 pour le proxy (loopback) |
| **DNS** | ✅ | CoreDNS + résolveur et cache TTL écrits par nous |
| **Certificats SSL/TLS** | ⚙️ observation seule | Certificats **observés** (`setCertificateVerifyProc`) mais le lab est en HTTP ; pas de certificat généré |
| **Sécurité des communications** | ⚙️ | Audit des en-têtes, CSP, bac à sable, proxy en loopback ; mais lab en clair |
| **Gestion des requêtes** | ✅ | Pipeline complet dans `handlePlainHttpRequest` |
| **Logs et surveillance** | ✅ | `network_log` SQLite + export HAR/CSV ; `access_log` Nginx avec `upstream_cache_status` ; `CustomLog` Apache |
| **Docker / déploiement** | ✅ lab / ❌ application | Docker pour les serveurs ; l'application est empaquetée par electron-builder |
| **Load balancing** | ✅ | `upstream apache_backend` round-robin, vérifiable via `X-Served-By` |
| **Rate limiting** | ✅ | `limit_req_zone … rate=5r/s` + `burst=10` |
| **Compression** | ✅ | `mod_deflate` (Apache) et `gzip` (Nginx) |
| **Authentification HTTP** | ✅ | Basic Auth sur `/prive/` (`etudiant` / `netlens`) |
| **HTTP/2** | 🔮 | Non implémenté : le proxy parle HTTP/1.1 |
| **HTTPS dans le lab** | 🔮 | Il faudrait générer un certificat auto-signé |
| **Supervision (Prometheus/Grafana)** | 🔮 | Les compteurs existent mais ne sont pas exportés |

## 5.1 Les notions illustrées de façon mesurable

### Reverse proxy et cache à deux niveaux

C'est la démonstration la plus riche du projet, car **deux caches indépendants**
se superposent :

```mermaid
flowchart LR
    B["Navigateur"] --> P["Cache NetLens<br/>(client)"]
    P --> N["Cache Nginx<br/>(reverse proxy)"]
    N --> A["Apache<br/>(origine)"]
```

Résultat mesuré : au 2ᵉ chargement, **notre** cache répond et la requête
n'atteint jamais Nginx — on voit alors l'en-tête `X-Cache-Status: MISS`
*stocké* lors du 1ᵉʳ appel. Pour observer le HIT de Nginx, il faut forcer le
rechargement (`Ctrl+Shift+R`), qui envoie `Cache-Control: no-cache` et
court-circuite notre cache.

> **C'est un excellent point de soutenance** : il montre qu'on a compris que
> chaque couche a son propre cache, et que l'un peut masquer l'autre.

### Load balancing — mesure réelle

5 requêtes successives sur `/apache/` en contournant les caches :

```
X-Served-By: apache1
X-Served-By: apache2
X-Served-By: apache1
X-Served-By: apache2
X-Served-By: apache1
```

L'alternance prouve le round-robin de `upstream apache_backend`.

### Authentification — mesure réelle

| Requête | Code |
|---|---|
| `curl http://localhost:8081/prive/` | **401** Unauthorized |
| `curl -u etudiant:netlens http://localhost:8081/prive/` | **200** OK |

---

# PARTIE 6 — Déploiement et hébergement

## 6.1 La distinction fondamentale

> **On n'« héberge » pas NetLens : on le distribue.**

NetLens est une application de bureau. Elle ne s'exécute pas sur un serveur pour
être consultée via un navigateur — elle s'installe sur un ordinateur.

Trois choses différentes peuvent être « déployées » :

| Élément | Nature | Mode de distribution |
|---|---|---|
| **L'application NetLens** | Exécutable de bureau | `.exe` (Windows) / `.AppImage`, `.deb` (Linux) via electron-builder |
| **Le laboratoire** | Conteneurs Docker | Render, VPS, ou local |
| **La documentation** | Site statique | Vercel, Netlify, GitHub Pages |

**Pourquoi NetLens ne peut pas être « hébergé » comme un site :**

1. Il ouvre un **serveur TCP** (port 8888) et des **sockets bruts** — impossible
   depuis un navigateur ;
2. Il lance des **processus Chromium natifs** via Electron ;
3. Il écrit dans un **fichier SQLite local** ;
4. Son intérêt est d'analyser **votre** trafic, depuis **votre** machine.

## 6.2 Render

**Ce que c'est :** plateforme d'hébergement qui sait exécuter des conteneurs
Docker et des services persistants.

| Question | Réponse |
|---|---|
| Héberger l'application NetLens ? | **Non.** Pas d'interface graphique ni de bureau. |
| Héberger le laboratoire ? | **Oui, partiellement.** Apache, Nginx, l'API cookies sont déployables. |
| Déployer avec Docker ? | **Oui** — Render prend un `Dockerfile` et construit l'image. |
| Exposer les ports ? | **Un seul port HTTP par service**, fourni via `$PORT`. Il faudrait adapter les configs qui écoutent en dur sur 80. |
| Variables d'environnement ? | Oui, via le tableau de bord ou `render.yaml`. |
| Connecter frontend/backend ? | Sans objet : notre « frontend » est l'application de bureau. |

**Limites concrètes pour le lab :**

- **Le serveur DNS (CoreDNS) ne fonctionnerait pas** : Render n'expose que du
  HTTP/HTTPS, pas d'UDP sur le port 53.
- **Le réseau interne entre conteneurs** devrait être refait (Render ne connaît
  pas notre `docker-compose.yml` ; chaque service est isolé).
- **Les IP fixes** `172.28.0.x` disparaîtraient.
- Le **plan gratuit met les services en veille** après inactivité → premier
  chargement très lent, ce qui fausserait les mesures de latence.

**Verdict :** utile pour montrer Apache/Nginx accessibles depuis Internet, mais
**le lab perd sa cohérence** (plus de DNS, plus de réseau privé). Pour une
démonstration pédagogique, le lancer en local reste nettement meilleur.

## 6.3 Vercel

**Ce que c'est :** plateforme optimisée pour les sites statiques et les
fonctions *serverless* (petits bouts de code exécutés à la demande, puis
détruits).

| Question | Réponse |
|---|---|
| Héberger NetLens ? | **Non.** |
| Composants compatibles ? | **Uniquement la documentation** (`docs/` en site statique). |
| Exécuter Chromium ? | **Non** en pratique : les fonctions serverless ont une limite de taille et de durée ; un moteur de navigateur dépasse largement ce cadre. |
| Processus persistants ? | **Non.** C'est la limite rédhibitoire : une fonction vit quelques secondes. Notre proxy doit **rester à l'écoute en permanence**. |
| Conteneurs Docker ? | **Non.** Vercel n'exécute pas d'images Docker arbitraires. |
| Ports personnalisés ? | **Non.** Pas de port 8888, pas d'UDP 53. |

**Verdict : totalement inadapté à NetLens et à son laboratoire.** Convient
seulement pour publier la documentation.

**Pourquoi c'est intéressant à expliquer :** cela montre qu'on comprend la
différence entre le **modèle serverless** (sans état, éphémère, orienté requête)
et un **service persistant** (processus de longue durée qui écoute un port).

## 6.4 Tableau comparatif

| Critère | Render | Vercel | VPS avec Docker |
|---|---|---|---|
| Compatible avec l'application NetLens | ❌ | ❌ | ❌ *(aucun n'affiche une app de bureau)* |
| Héberger la documentation | ✅ | ✅ **idéal** | ✅ |
| Héberger Apache/Nginx du lab | ✅ | ❌ | ✅ **idéal** |
| Exécuter Docker | ✅ (par service) | ❌ | ✅ (compose complet) |
| `docker-compose` multi-services | ⚠️ à réécrire | ❌ | ✅ tel quel |
| Serveur DNS (UDP 53) | ❌ | ❌ | ✅ |
| Ports arbitraires | ⚠️ limité | ❌ | ✅ |
| Processus persistants | ✅ | ❌ | ✅ |
| Réseau privé entre conteneurs | ⚠️ limité | ❌ | ✅ |
| Moteur de navigateur côté serveur | ❌ | ❌ | ⚠️ possible mais hors sujet |
| Facilité de déploiement | ✅ simple | ✅ très simple | ⚠️ demande de l'administration |
| Coût | Gratuit (avec veille) | Gratuit | ~5 €/mois |

## 6.5 Architecture de déploiement recommandée

```mermaid
flowchart TB
    subgraph U["Poste de l'utilisateur"]
        App["NetLens (.exe / .AppImage)<br/>installé via electron-builder"]
        Lab["Laboratoire Docker<br/>docker compose up"]
        App -->|proxy local 8888| Lab
    end
    subgraph Cloud["Internet (optionnel)"]
        Doc["Documentation statique<br/>Vercel / GitHub Pages"]
        Rel["Binaires téléchargeables<br/>GitHub Releases"]
    end
    U -.->|téléchargement| Rel
    U -.->|consultation| Doc
```

**Justification du choix :**

1. **L'application reste locale** — c'est une contrainte technique (sockets,
   Chromium, SQLite) **et** fonctionnelle : elle analyse le trafic de *votre*
   machine. L'héberger n'aurait aucun sens.
2. **Le lab reste local** — c'est le seul moyen de garder le DNS (UDP), le
   réseau privé et des mesures de latence réalistes. En prime, la démonstration
   fonctionne même sans connexion Internet le jour de la soutenance.
3. **Seuls la documentation et les binaires vont en ligne** — ce sont les deux
   seuls éléments qui bénéficient réellement d'un hébergement.

**Phrase à retenir pour l'oral :**
> « NetLens ne s'héberge pas, il se distribue : c'est une application de bureau
> empaquetée par electron-builder. Ce qui pourrait être hébergé, c'est le
> laboratoire — sur un VPS avec Docker, parce que Render ne supporte pas l'UDP
> du DNS et que Vercel, en serverless, ne peut pas garder un processus vivant. »

---

# PARTIE 7 — Analyse d'une fonctionnalité de bout en bout

Fonctionnalité choisie : **la résolution DNS manuelle avec cache TTL**.
Elle traverse les trois processus et illustre le mécanisme complet.

## 7.1 Ce que fait l'utilisateur

Panneau **DNS** → saisit `apache.lab` → choisit le type **A** → clique
« Résoudre ».

## 7.2 Étape 1 — Le frontend (React)

**Fichier :** `apps/desktop/src/renderer/src/pages/DnsPage.tsx` (ligne 38)

```tsx
async function runLookup(): Promise<void> {
  setLoading(true)                                        // 1
  try {
    const r = await window.api.dns.lookup(hostname.trim(), type)  // 2
    setResult(r)                                          // 3
    await refreshCache()                                  // 4
  } finally {
    setLoading(false)                                     // 5
  }
}
```

| Ligne | Explication |
|---|---|
| 1 | Passe en état « chargement » → le bouton se désactive |
| 2 | **Le seul lien avec le monde extérieur.** `window.api` vient du preload ; React n'a aucun accès direct à Node |
| 3 | Stocke le résultat dans l'état React → le tableau se redessine automatiquement |
| 4 | Rafraîchit les statistiques du cache (hits/misses) |
| 5 | `finally` garantit la sortie de l'état « chargement » même en cas d'erreur |

## 7.3 Étape 2 — Le pont (preload)

**Fichier :** `apps/desktop/src/preload/index.ts` (ligne 56)

```ts
dns: {
  lookup: (hostname, type) => ipcRenderer.invoke(IpcChannels.dnsLookup, hostname, type),
  // …
}
```

Une seule ligne, mais c'est la **frontière de sécurité**. `ipcRenderer.invoke`
envoie un message au processus principal et retourne une promesse.

> **Pourquoi ne pas exposer `ipcRenderer` directement à React ?** Parce que la
> page pourrait alors appeler **n'importe quel** canal, y compris ceux que nous
> n'avons pas prévus. En exposant une liste figée de fonctions, la surface
> d'attaque est réduite au strict nécessaire.

## 7.4 Étape 3 — Le handler (processus principal)

**Fichier :** `apps/desktop/src/main/ipc/handlers.ts` (ligne 146)

```ts
ipcMain.handle(IpcChannels.dnsLookup, (_e, hostname: unknown, type: unknown) => {
  assert(typeof hostname === 'string' && hostname.length > 0, 'hostname invalide')  // 1
  assert(VALID_DNS_TYPES.includes(type as DnsRecordType), 'type invalide')          // 2
  return dnsCache.lookupWithCache(hostname, type as DnsRecordType)                  // 3
})
```

| Ligne | Explication |
|---|---|
| 1-2 | **Validation.** Les arguments arrivent typés `unknown` : on ne fait confiance à rien. Un type inventé (`'XYZ'`) est rejeté avant tout traitement |
| 3 | Délègue à la logique métier, qui ne connaît rien à l'IPC |

`assert` est une *fonction d'assertion* TypeScript :

```ts
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`IPC invalide : ${message}`)
}
```

Le `asserts condition` indique au compilateur qu'après cet appel, la condition
est vraie — `hostname` devient donc un `string` aux yeux de TypeScript.

## 7.5 Étape 4 — La logique métier

**Fichier :** `apps/desktop/src/main/dns/cache.ts` (ligne 41)

```ts
export async function lookupWithCache(hostname, type): Promise<DnsLookupResult> {
  const start = performance.now()

  // 1. Le fichier hosts applicatif a toujours priorité, comme sur un vrai OS
  if (type === 'A') {
    const override = resolveHostsOverride(hostname)
    if (override) return { /* … */ server: 'hosts (local)', fromCache: true }
  }

  // 2. Le cache TTL
  const key = cacheKey(hostname, type)             // "apache.lab|A"
  const cached = store.get(key)
  if (cached && !isExpired(cached)) {
    hitCount++                                      // ← HIT
    return { /* … */ fromCache: true, records: cached.records }
  }

  // 3. Sinon, vraie résolution réseau
  missCount++                                       // ← MISS
  let records = await queryRecordType(hostname, type)

  // 4. Repli sur le résolveur système si le DNS pur n'a rien donné
  if (records.length === 0 && type === 'A') {
    const systemAddress = await lookupViaSystem(hostname)
    if (systemAddress) records = [{ type: 'A', value: systemAddress }]
  }

  // 5. Mise en cache avec le TTL fourni par le serveur
  const ttlSeconds = records.every(r => typeof r.ttl === 'number')
    ? Math.min(...records.map(r => r.ttl as number))
    : DEFAULT_TTL_SECONDS
  store.set(key, { records, cachedAt: Date.now(), ttlSeconds: Math.max(ttlSeconds, 1) })

  return { /* … */ fromCache: false, records }
}
```

**Les cinq idées à expliquer :**

1. **Priorité au fichier hosts** — comme sur un vrai système d'exploitation.
2. **Clé composite** `hostname|TYPE` : une entrée A et une entrée MX pour le
   même domaine sont deux entrées distinctes.
3. **Le TTL vient du serveur**, pas de nous. On prend le **minimum** des TTL
   des enregistrements : l'entrée expire dès que l'un d'eux expire.
4. **Les compteurs** `hitCount`/`missCount` alimentent le panneau DNS.
5. **Le repli `dns.lookup()`** — voir l'encadré ci-dessous.

> ### La distinction `dns.resolve()` vs `dns.lookup()`
>
> | | `dns.resolve4()` | `dns.lookup()` |
> |---|---|---|
> | Interroge | Un serveur DNS précis, sur le réseau | Le résolveur du **système d'exploitation** |
> | Fichier hosts | **Ignoré** | **Consulté en premier** |
> | `localhost` | **Échoue** (n'existe dans aucun DNS) | Fonctionne |
>
> Ce détail a causé un vrai bug dans le projet : toutes les URL
> `localhost:8081` échouaient en **502** parce que le proxy n'utilisait que
> `dns.resolve4()`. **C'est une excellente anecdote à raconter en soutenance :
> elle montre qu'on a compris que `localhost` n'est pas un nom DNS.**

## 7.6 Étape 5 — Le retour

La promesse remonte : `lookupWithCache` → `ipcMain.handle` → `ipcRenderer.invoke`
→ `await` dans `runLookup` → `setResult(r)` → React redessine.

L'objet transporté est typé dans `shared/types.ts` :

```ts
export interface DnsLookupResult {
  hostname: string
  server: string          // "lab (127.0.0.1:5300)" ou "résolveur système (hosts)"
  resolutionMs: number
  fromCache: boolean      // pilote le badge HIT/MISS affiché
  records: DnsRecord[]
  error?: string
}
```

## 7.7 Étape 6 — L'affichage

`DnsPage.tsx` :

```tsx
<span className={result.fromCache ? 'text-accent-secondary' : 'text-warning'}>
  {result.fromCache ? 'Servi depuis le cache DNS' : 'Résolution réseau (miss)'}
</span>
```

Le même booléen pilote la couleur et le texte — l'étudiant **voit** la
différence entre un hit et un miss.

## 7.8 Schéma récapitulatif

```mermaid
sequenceDiagram
    participant U as Utilisateur
    participant D as DnsPage.tsx
    participant P as preload/index.ts
    participant H as ipc/handlers.ts
    participant C as dns/cache.ts
    participant R as dns/resolver.ts
    participant S as Serveur DNS

    U->>D: clic « Résoudre »
    D->>P: window.api.dns.lookup('apache.lab','A')
    P->>H: ipcRenderer.invoke('dns:lookup', …)
    H->>H: validation des arguments
    H->>C: lookupWithCache('apache.lab','A')
    C->>C: hosts applicatif ? cache TTL ?
    alt HIT
        C-->>H: fromCache: true (hitCount++)
    else MISS
        C->>R: queryRecordType()
        R->>S: requête DNS (UDP)
        S-->>R: 127.0.0.1, TTL 60
        R-->>C: records
        C->>C: store.set(clé, TTL) — missCount++
        C-->>H: fromCache: false
    end
    H-->>P: DnsLookupResult
    P-->>D: promesse résolue
    D->>U: tableau + badge HIT/MISS
```

---

# PARTIE 8 — Sécurité et performances

## 8.1 Mécanismes de sécurité réellement présents

### Isolation du renderer

```ts
contextIsolation: true,   // mondes JS séparés
nodeIntegration: false,   // pas d'API Node dans la page
sandbox: true             // bac à sable OS de Chromium
```

Ce sont les trois réglages recommandés par Electron. Sans eux, une page
malveillante pourrait lire le disque.

### Content-Security-Policy

Injectée par un plugin Vite (`electron.vite.config.ts`), **stricte en
production** :

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data:; font-src 'self' data:; connect-src 'self'
```

`script-src 'self'` interdit tout script injecté ou distant.

### Validation de toutes les entrées IPC

Les 46 handlers valident leurs arguments (`assert`) avant traitement. Les
arguments arrivent en `unknown` — **rien n'est présumé**.

### Requêtes SQL préparées

Toutes les requêtes utilisent `?` ou `@param` :

```ts
db.prepare('SELECT * FROM cookies WHERE domain = ?').get(domain)
```

→ injection SQL impossible.

### Certificats TLS non contournés

```ts
callback(-3)  // -3 = utiliser la vérification standard de Chromium
```

On **observe** le certificat sans jamais accepter un certificat invalide. Un
site au certificat expiré échoue normalement et affiche notre page d'erreur.

### Ouverture de liens externes maîtrisée

```ts
mainWindow.webContents.setWindowOpenHandler(({ url }) => {
  void shell.openExternal(url)
  return { action: 'deny' }      // jamais de fenêtre Electron non contrôlée
})
```

## 8.2 Trois failles trouvées et corrigées pendant le développement

> **À raconter en soutenance.** Trouver et corriger ses propres failles vaut
> mieux que prétendre qu'il n'y en a jamais eu.

### Faille 1 — Open proxy (sécurité, sérieuse)

**Le problème :** `server.listen(port)` sans adresse fait écouter Node sur
**toutes les interfaces réseau**. Vérification :

```
LocalAddress  LocalPort
::            8888        ← écoute sur TOUTES les interfaces
```

N'importe quelle machine du réseau Wi-Fi pouvait configurer `<votre-ip>:8888`
comme proxy et **naviguer à travers votre poste** : trafic attribué à votre IP,
historique pollué, et un attaquant pouvait atteindre des services internes.

**La correction :**

```ts
server.listen(port, '127.0.0.1')
```

**Vérification après correction :**

```
LocalAddress  LocalPort
127.0.0.1     8888        ← boucle locale uniquement
```

**La leçon :** un proxy n'a besoin d'être joignable que par l'application
elle-même. Toujours préciser l'interface d'écoute.

### Faille 2 — `localhost` irrésolvable (fonctionnelle)

Décrite en partie 7.5 : le proxy n'utilisait que `dns.resolve4()`, qui ignore le
fichier hosts. Toutes les URL `localhost:8081` du lab échouaient en 502.
Corrigé par un repli sur `dns.lookup()`.

### Faille 3 — Callback `lookup` incompatible Node ≥ 18

**Le problème :** depuis Node 18, `net.connect` appelle la fonction `lookup`
personnalisée avec `{ all: true }` (mécanisme *autoSelectFamily*) et attend un
**tableau** d'adresses. Nous renvoyions une chaîne → Node lisait
`adresses[0].address` sur une chaîne → `Invalid IP address: undefined`.

**Pourquoi c'était passé inaperçu :** le tunnel `CONNECT` (HTTPS) n'utilise pas
ce callback — il appelle `net.connect(port, ip)` directement. Donc **le HTTPS
fonctionnait et masquait la panne du HTTP**.

**La correction :**

```ts
lookup: ((hostname, opts, cb) => {
  const address = dnsResult.records[0]?.value
  if (!address) { cb(new Error(`DNS : aucune adresse IPv4 pour ${hostname}`)); return }
  if (opts?.all) cb(null, [{ address, family: 4 }])   // convention Node ≥ 18
  else cb(null, address, 4)                            // convention historique
})
```

**La leçon :** un chemin de code qui fonctionne (HTTPS) peut masquer un chemin
cassé (HTTP). D'où l'importance de tester **chaque** chemin — ici avec
`curl -x http://127.0.0.1:8888`.

## 8.3 Problèmes connus non corrigés (et comment les corriger)

Les citer prouve une lecture critique de son propre code.

| # | Problème | Impact | Correction proposée |
|---|---|---|---|
| 1 | **Écriture SQLite synchrone à chaque requête** (`insertLogEntry`) | Sous forte charge, chaque requête attend une écriture disque | Regrouper les écritures par lots (toutes les 100 ms) dans une transaction |
| 2 | **`isBlacklisted()` et `listHeaderRules()` interrogent SQLite à chaque requête** | Deux requêtes SQL par requête HTTP, alors que les données changent rarement | Charger en mémoire au démarrage, invalider lors d'une modification |
| 3 | **Corps entièrement mis en mémoire tampon** (plafond 20 Mo) | Une grosse réponse occupe la mémoire ; pas de vrai *streaming* | Relayer en flux et ne bufferiser que pour la mise en cache |
| 4 | **Pas de réutilisation de connexion (keep-alive)** vers l'origine | Une poignée de main TCP par requête → latence accrue | Utiliser un `http.Agent({ keepAlive: true })` |
| 5 | **Le journal stocke les en-têtes bruts**, dont `Cookie` et `Authorization` | Des secrets en clair dans le fichier SQLite | Masquer ces en-têtes à l'enregistrement, ou chiffrer la base |
| 6 | **Pas de purge automatique du journal** | `network_log` grossit indéfiniment | Garder les N derniers jours (l'affichage est déjà limité à 500 lignes) |
| 7 | **La classification first/third-party** se base sur l'onglet actif | Approximation si plusieurs onglets chargent en parallèle | Propager un identifiant d'onglet jusqu'au proxy |

## 8.4 Mécanismes de performance déjà présents

| Mécanisme | Effet mesuré |
|---|---|
| **Cache HTTP** | 1 612 octets économisés sur un simple test à deux requêtes |
| **Cache DNS** | Évite un aller-retour réseau par requête vers un domaine déjà vu |
| **Éviction LRU** | Empêche le cache disque de croître sans limite |
| **Limite d'affichage** | `listNetworkLog()` plafonne à 500 entrées → interface réactive |
| **Index SQLite** | `idx_network_log_started_at`, `idx_history_visited_at` |
| **Plafond de 20 Mo** | Évite qu'un très gros fichier sature la mémoire |

## 8.5 Gestion des erreurs

| Cas | Traitement | Fichier |
|---|---|---|
| Domaine introuvable | Page d'erreur expliquant le DNS | `browser/errorPages.ts` |
| Connexion refusée | Page suggérant de vérifier le service | idem |
| Certificat invalide | Page expliquant le refus de connexion | idem |
| Origine injoignable (proxy) | **502** + message explicite dans le corps | `proxy/server.ts` |
| Domaine bloqué | **403** + page de blocage | `proxy/server.ts` |
| Corps illisible/compressé | `[impossible de décoder le corps]` | `proxy/server.ts` |
| Erreur du renderer (dev) | Affichée dans le terminal (`[renderer:…]`) | `main/index.ts` |

---

# PARTIE 9 — Plan de soutenance

Durée visée : **15 minutes de présentation + 10 minutes de démonstration**.

## Diapositive 1 — Présentation et objectif

**Afficher :** logo NetLens, titre, sous-titre « Navigateur pédagogique
d'analyse réseau », capture de l'accueil.

**Dire :** « NetLens est un navigateur de bureau que j'ai développé pour rendre
visibles les mécanismes du protocole HTTP. Il embarque le moteur Chromium, mais
tout son trafic passe par un proxy que j'ai écrit moi-même en Node.js. »

**Maîtriser :** la différence entre réutiliser un moteur de rendu et écrire la
couche réseau.

## Diapositive 2 — Problématique

**Afficher :** deux colonnes — « Ce qu'on apprend » (`max-age`, `ETag`,
`SameSite`, reverse proxy) / « Ce qu'on voit » (une page qui s'affiche).

**Dire :** « Les notions du cours sont invisibles en pratique. Je voulais un
outil qui les matérialise et permette d'agir dessus. »

**Maîtriser :** savoir citer trois notions invisibles dans un navigateur
classique.

## Diapositive 3 — Fonctionnalités

**Afficher :** les 7 panneaux en icônes + une capture de l'inspecteur.

**Dire :** parcourir rapidement : navigation, DNS, cache, cookies, proxy, lab,
scénarios. Insister sur « tout est mesuré, rien n'est simulé ».

**Maîtriser :** pour chaque panneau, savoir quel fichier le gère.

## Diapositive 4 — Architecture

**Afficher :** le diagramme des trois processus (partie 2.4).

**Dire :** « Electron impose trois processus pour des raisons de sécurité : le
renderer affiche mais n'a aucun pouvoir, le preload est un guichet à liste fixe,
et le processus principal détient le réseau et la base. »

**Maîtriser :** `contextIsolation`, `sandbox`, `nodeIntegration`, et pourquoi
`window.api` est nécessaire.

## Diapositive 5 — Technologies

**Afficher :** le tableau indispensable/secondaire (partie 3.1).

**Dire :** justifier **trois** choix : Electron (seul moyen d'avoir Chromium +
sockets), SQLite (zéro installation), pas d'Express (masquerait la pédagogie).

**Maîtriser :** savoir dire que le proxy n'utilise **que** des modules natifs.

## Diapositive 6 — Docker

**Afficher :** le schéma du lab (5 conteneurs, ports, réseau).

**Dire :** « Docker n'exécute pas NetLens — il exécute les serveurs que NetLens
observe. Une commande démarre Apache en double, Nginx en reverse proxy avec
cache et load balancing, un serveur DNS et une API à cookies. »

**Maîtriser :** image vs conteneur, `ports: '8081:80'` (gauche = hôte),
communication par nom de service, rôle de `--build`.

## Diapositive 7 — Administration et réseau

**Afficher :** le tableau des notions avec leur statut (partie 5).

**Dire :** présenter le cache à deux niveaux (client + reverse proxy) comme
exemple phare, et montrer la mesure d'alternance `X-Served-By`.

**Maîtriser :** reverse proxy, round-robin, `limit_req`, Basic Auth.

## Diapositive 8 — Déploiement

**Afficher :** le tableau Render / Vercel / VPS.

**Dire :** « NetLens ne s'héberge pas, il se distribue : electron-builder
produit un `.exe` et un `.AppImage`. Le lab pourrait aller sur un VPS, mais pas
sur Vercel : le serverless ne garde pas de processus vivant, et Render ne gère
pas l'UDP du DNS. »

**Maîtriser :** serverless vs service persistant ; pourquoi l'UDP pose problème.

## Diapositive 9 — Démonstration

**Afficher :** rien — basculer sur l'application. Suivre `docs/DEMO.md`.

Ordre recommandé (10 min) :
1. Accueil et tableau de bord *(1 min)*
2. DNS : résolution, puis cache, puis TTL *(1 min 30)*
3. Apache vs Nginx dans l'inspecteur *(1 min 30)*
4. Cache : MISS → HIT → 304 *(2 min)*
5. Reverse proxy : `X-Cache-Status` et `X-Served-By` *(1 min 30)*
6. Blocage d'un domaine *(1 min)*
7. Cookies : `HttpOnly` vs cookie de panier *(1 min 30)*

> **Conseil :** lancer `npm run lab:up` **avant** d'entrer en salle, et vérifier
> l'état dans le panneau Lab.

## Diapositive 10 — Conclusion et perspectives

**Afficher :** chiffres clés + 3 perspectives.

**Dire :** « 6 600 lignes, 42 tests, 5 conteneurs. J'ai aussi trouvé et corrigé
trois défauts réels pendant le développement, dont une faille d'open proxy. »

**Perspectives à annoncer :**
1. HTTPS dans le lab avec certificat auto-signé, pour démontrer TLS ;
2. Support HTTP/2 (nécessite ALPN) ;
3. Mise en cache en flux plutôt qu'en mémoire tampon.

---

# PARTIE 10 — Questions du professeur

## Général

**1. En une phrase, qu'est-ce que NetLens ?**
*Court :* un navigateur de bureau dont tout le trafic passe par un proxy HTTP
écrit à la main, pour rendre visibles DNS, cache, cookies et en-têtes HTTP.
*Approfondi :* application Electron à trois processus ; les onglets sont des
`WebContentsView` (Chromium) dont la session est configurée via
`session.setProxy()` vers notre proxy local sur 127.0.0.1:8888.

**2. Est-ce un vrai navigateur ou une simulation ?**
*Court :* un vrai : il embarque le moteur Chromium et affiche de vraies pages.
*Approfondi :* nous n'avons pas écrit de moteur de rendu — ce serait des années
de travail. Nous avons écrit la coquille et toute la couche réseau : proxy,
cache HTTP, cache DNS, parseur de cookies, soit environ 6 600 lignes.

**3. Pourquoi ne pas avoir fait une application web ?**
*Court :* une page web ne peut ni ouvrir de socket TCP, ni écouter un port, ni
intercepter le trafic d'un autre site.
*Approfondi :* le bac à sable du navigateur l'interdit par conception. Il fallait
un accès système : Electron fournit Node.js et Chromium dans le même programme.

**4. Qu'est-ce qui est réutilisé et qu'est-ce qui est à vous ?**
*Court :* Chromium et Node.js sont réutilisés ; le proxy, les caches et
l'interface sont à nous.
*Approfondi :* voir le tableau de la partie 1.2. Règle du projet (documentée
dans `CLAUDE.md`) : aucune bibliothèque toute faite pour le proxy, le DNS, le
cache ou les cookies.

**5. Combien de temps et combien de code ?**
*Court :* 62 fichiers TypeScript, ~6 600 lignes, 42 tests, 5 conteneurs Docker.

## Architecture

**6. Pourquoi trois processus ?**
*Court :* sécurité. L'interface côtoie du contenu web et ne doit avoir aucun
pouvoir système.
*Approfondi :* `contextIsolation` sépare les mondes JS, `sandbox` active le bac
à sable de l'OS, `nodeIntegration: false` retire les API Node. Le preload expose
une liste figée de fonctions via `contextBridge`.

**7. Comment l'interface demande-t-elle quelque chose au système ?**
*Court :* par IPC, à travers `window.api` exposé par le preload.
*Approfondi :* 46 canaux `invoke`/`handle` + 2 canaux de notification. Les noms
sont centralisés dans `shared/ipc-contract.ts` pour que toute faute de frappe
devienne une erreur de compilation.

**8. Comment la page web s'affiche-t-elle dans votre interface React ?**
*Court :* elle ne s'affiche pas *dans* React : Chromium est dessiné par-dessus,
à l'emplacement d'un rectangle vide.
*Approfondi :* `ContentHole.tsx` mesure le rectangle avec `getBoundingClientRect()`
et un `ResizeObserver`, puis transmet les coordonnées ; `tabManager.updateBounds()`
applique `view.setBounds()`.

**9. Que se passe-t-il quand on ferme un onglet ?**
*Court :* la vue est détachée de la fenêtre puis détruite.
*Approfondi :* `closeTab()` appelle `removeChildView()` puis `webContents.close()`,
retire l'entrée de la `Map` et active un autre onglet si celui fermé était actif.

**10. Pourquoi une base de données dans un navigateur ?**
*Court :* pour que l'historique, les favoris, le cache et le journal survivent au
redémarrage.
*Approfondi :* SQLite via `better-sqlite3`, 9 tables, fichier unique dans
`userData`. Synchrone, donc pas de gestion de file d'attente.

## Technologies

**11. Pourquoi Electron plutôt que Qt, .NET ou Tauri ?**
*Court :* Electron fournit Chromium et Node.js ensemble, ce qui est exactement
le besoin.
*Approfondi :* Tauri utilise le moteur système (WebView2/WebKit) et son backend
est en Rust — il aurait fallu réécrire tout le proxy en Rust. Qt/.NET
n'embarquent pas de moteur web complet aussi facilement.

**12. Pourquoi TypeScript ?**
*Court :* parce que le code traverse trois processus et qu'un objet mal formé ne
produirait aucune erreur visible.
*Approfondi :* les types de `shared/types.ts` sont partagés par le producteur
(proxy), le transport (preload) et l'affichage (React).

**13. Pourquoi pas Express pour le proxy ?**
*Court :* Express masquerait précisément ce qu'on veut montrer, et ne gère pas
nativement `CONNECT`.
*Approfondi :* un proxy reçoit des URL **absolues** et doit gérer un tunnel TCP ;
`http.createServer` + l'événement `connect` suffisent.

**14. Qu'est-ce que `better-sqlite3` et pourquoi faut-il le recompiler ?**
*Court :* c'est un module **natif** (en C++), compilé pour une version précise
de Node ; Electron embarque sa propre version.
*Approfondi :* erreur typique `NODE_MODULE_VERSION 137 vs 130`. Le script
`postinstall` lance `electron-rebuild` pour recompiler contre l'ABI d'Electron.

**15. À quoi sert zustand ?**
*Court :* à partager l'état (onglets, réglages, journal) entre composants
éloignés sans passer les données de parent en enfant.

## Docker

**16. NetLens tourne-t-il dans Docker ?**
*Court :* **non.** Docker exécute les serveurs que NetLens observe.
*Approfondi :* NetLens est une application de bureau, avec une interface
graphique et un accès au système ; un conteneur n'a pas d'écran.

**17. Différence entre image et conteneur ?**
*Court :* l'image est le modèle figé, le conteneur est l'exécution.
*Approfondi :* analogie classe/objet. Ici une image Apache, deux conteneurs
(apache1 et apache2) construits avec des `build.args` différents.

**18. Que signifie `ports: '8081:80'` ?**
*Court :* le port 8081 de ma machine est redirigé vers le port 80 du conteneur.
*Approfondi :* gauche = hôte, droite = conteneur. Sans cette publication, le
service ne serait joignable que depuis le réseau Docker.

**19. Comment les conteneurs se parlent-ils ?**
*Court :* par leur nom de service, sur un réseau privé `bridge`.
*Approfondi :* Docker fournit un DNS interne : `server apache1:80;` dans la
configuration Nginx est résolu en `172.28.0.11`. Ce nom ne fonctionne **pas**
depuis Windows.

**20. Pourquoi deux instances d'Apache ?**
*Court :* pour démontrer le load balancing de Nginx.
*Approfondi :* `upstream apache_backend` alterne en round-robin ; l'en-tête
`X-Served-By`, injecté à la construction par `sed`, rend l'alternance visible.

**21. Pourquoi le DNS sur le port 5300 ?**
*Court :* pour éviter tout conflit avec le port 53 du système et ne pas exiger
de droits administrateur.

**22. Avez-vous un `.dockerignore` ?**
*Court :* non — les contextes de build sont minuscules, donc l'impact est nul.
*Approfondi :* il servirait à exclure des fichiers du contexte envoyé au démon ;
sur un projet avec `node_modules`, son absence ralentirait fortement les builds.

## HTTP / HTTPS

**23. Pourquoi ne voyez-vous pas les en-têtes des sites HTTPS ?**
*Court :* parce que HTTPS est chiffré de bout en bout ; le proxy ne voit qu'un
`CONNECT` puis des octets illisibles.
*Approfondi :* pour les lire il faudrait une interception TLS avec une autorité
de certification locale installée dans le magasin de confiance — risqué et
contraire à l'esprit du projet. D'où le lab en HTTP clair.

**24. Expliquez `no-cache` et `no-store`.**
*Court :* `no-store` interdit de stocker ; `no-cache` autorise à stocker mais
impose de revalider avant chaque réutilisation.
*Approfondi :* implémentés dans `parseCacheControl()` ;
`computeFreshnessState()` renvoie toujours `stale` si `no-cache` est présent.

**25. Que fait exactement un 304 ?**
*Court :* le serveur confirme que la ressource n'a pas changé ; le corps n'est
pas renvoyé et le client réutilise sa copie.
*Approfondi :* déclenché par `If-None-Match` (ETag) ou `If-Modified-Since`.
Chez nous, `touchRevalidated()` met à jour la date de stockage et passe le badge
à REVALIDATED.

**26. Comment calculez-vous la fraîcheur ?**
*Court :* `max-age` d'abord, sinon `Expires - Date`, sinon 10 % du temps écoulé
depuis `Last-Modified`, plafonné à 24 h.
*Approfondi :* `computeFreshnessLifetime()`, conforme à la RFC 9111 §4.2.1 et
couvert par les tests unitaires.

**27. Qu'est-ce que le TTFB ?**
*Court :* *Time To First Byte* — le délai entre l'envoi de la requête et le
premier octet de réponse.
*Approfondi :* mesure surtout le temps de traitement serveur. Affiché dans la
timeline en cascade, à côté de DNS, TCP, TLS et téléchargement.

## Nginx et Apache

**28. Quelle différence entre un serveur web et un reverse proxy ?**
*Court :* un serveur web sert ses propres fichiers ; un reverse proxy relaie
vers d'autres serveurs.
*Approfondi :* dans le lab, Nginx fait les deux : site statique sur `/`, reverse
proxy avec cache sur `/apache/`.

**29. Comment prouvez-vous que le cache de Nginx fonctionne ?**
*Court :* par l'en-tête `X-Cache-Status`, qui passe de MISS à HIT.
*Approfondi :* attention — notre propre cache peut servir la copie au 2ᵉ appel
et rejouer l'en-tête stocké. Il faut forcer le rechargement (`Ctrl+Shift+R`,
qui envoie `Cache-Control: no-cache`) pour atteindre réellement Nginx.

**30. Qu'est-ce que `mod_expires` ?**
*Court :* un module Apache qui génère automatiquement `Cache-Control` et
`Expires` selon le type de fichier.
*Approfondi :* dans notre VirtualHost : 1 h pour CSS/JS, 1 jour pour les images,
30 s pour le HTML — valeur courte choisie exprès pour que la démonstration du
304 tienne dans le temps d'une soutenance.

**31. Comment fonctionne le rate limiting ?**
*Court :* `limit_req_zone` limite à 5 requêtes/seconde par IP, avec une rafale
tolérée de 10.
*Approfondi :* au-delà, Nginx renvoie 503. Protection de base contre le déni de
service applicatif.

## Ports et réseau

**32. Sur quel port écoute votre proxy, et sur quelle interface ?**
*Court :* port 8888, **uniquement sur 127.0.0.1**.
*Approfondi :* initialement il écoutait sur toutes les interfaces — c'était un
*open proxy* exploitable depuis le réseau local. Corrigé en précisant
l'interface d'écoute. (Voir partie 8.2 — bon sujet à raconter.)

**33. Pourquoi `localhost` posait-il problème ?**
*Court :* parce que `localhost` n'existe dans aucun serveur DNS : il vient du
fichier hosts du système.
*Approfondi :* `dns.resolve4()` interroge un serveur DNS et ignore le fichier
hosts ; `dns.lookup()` passe par le résolveur du système. Nous avons ajouté un
repli sur `dns.lookup()`.

**34. Que se passe-t-il si le port 8888 est déjà pris ?**
*Court :* le serveur émet une erreur `EADDRINUSE` ; le port est configurable
dans les réglages.
*Approfondi :* amélioration possible : détecter l'erreur et proposer
automatiquement le port suivant.

## Hébergement

**35. Peut-on héberger NetLens sur Vercel ?**
*Court :* non. Vercel est serverless : pas de processus persistant, pas de
conteneur, pas de port arbitraire.
*Approfondi :* notre proxy doit rester à l'écoute en permanence, ce qui est
l'opposé du modèle serverless. Vercel ne convient qu'à la documentation.

**36. Et sur Render ?**
*Court :* on pourrait y héberger Apache et Nginx, mais pas le serveur DNS ni
l'application.
*Approfondi :* Render n'expose que du HTTP/HTTPS — pas d'UDP sur le port 53. Le
réseau privé et les IP fixes du compose disparaîtraient aussi.

**37. Comment distribuez-vous l'application ?**
*Court :* avec electron-builder : un installateur NSIS pour Windows, AppImage et
`.deb` pour Linux.
*Approfondi :* `npmRebuild: true` recompile `better-sqlite3` contre l'ABI
d'Electron au moment de l'empaquetage.

## Limites et critique

**38. Quelles sont les limites de votre projet ?**
*Court :* pas d'inspection HTTPS, pas d'HTTP/2, `Vary` non appliqué dans la clé
de cache, corps mis en mémoire tampon.
*Approfondi :* toutes documentées dans `CLAUDE.md`, avec leur justification.

**39. Qu'amélioreriez-vous en priorité ?**
*Court :* le relais en flux plutôt qu'en mémoire tampon, et la mise en cache
mémoire des règles de filtrage.
*Approfondi :* voir le tableau de la partie 8.3 — sept points identifiés et
chiffrés.

**40. Comment avez-vous testé votre projet ?**
*Court :* 42 tests unitaires sur la logique pure, plus des tests manuels avec
`curl` à travers le proxy.
*Approfondi :* les tests couvrent la fraîcheur du cache, le parseur de cookies,
le formateur HTTP et le cache DNS (avec simulation du résolveur). Les tests
manuels ont révélé les trois défauts de la partie 8.2.

**41. Si le professeur demande : « montrez-moi la ligne la plus importante »**
*Réponse :* `tabManager.ts:78`

```ts
sharedSession.setProxy({ proxyRules: `http=127.0.0.1:${port};https=127.0.0.1:${port}` })
```

*Pourquoi :* c'est elle qui branche tout le trafic des onglets sur notre proxy.
Sans elle, NetLens ne serait qu'un navigateur ordinaire avec une jolie interface.

---

## Test manuel et tracé de route

Le bouton **Test manuel** (bas de la barre latérale) regroupe trois outils.

1. **DNS complet** : interroge tous les types d'enregistrements d'un nom
   (A, AAAA, CNAME, MX, NS, TXT, SOA, CAA ; PTR pour une adresse IP) avec
   le serveur au choix. « Aucun enregistrement » n'est pas une erreur : le
   nom n'a simplement pas ce type.
2. **Requêtes HTTP** : on compose une requête (méthode, en-têtes, corps) et
   on lit la réponse annotée. Case « via proxy NetLens » : la requête
   traverse le proxy local (visible dans Réseau, cache possible). En HTTPS
   elle part toujours en direct, car un proxy ne verrait qu'un tunnel.
3. **Tracé de route** : NetLens suit lui-même les redirections (10 max,
   boucles détectées, cibles internes refusées sauf localhost / lab) et
   reconstitue le trajet : cache DNS → serveur DNS (+ CNAME) → proxy →
   redirections → intermédiaires (CDN / reverse proxy, devinés via les
   en-têtes `Via`, `cf-ray`, `X-Cache`…) → TLS → origine → réponse. Un
   `traceroute` système optionnel ajoute les sauts IP (TTL des paquets).

Ce qui est « non observable » (par ex. le détail interne d'un CDN) est
signalé comme tel plutôt qu'inventé. Un traceroute montre des routeurs,
pas des serveurs web : les deux chemins sont complémentaires.

Le **suivi du site actif** : à chaque navigation, les panneaux se filtrent
sur l'hôte de l'onglet (comparaison sur les deux derniers libellés du nom).
Pour un site HTTPS, un message explique que seul le tunnel CONNECT est
visible, au lieu d'un tableau vide sans explication.
