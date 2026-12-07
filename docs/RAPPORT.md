# Rapport de projet — NetLens

## 1. Introduction

NetLens est un navigateur de bureau pédagogique réalisé dans le cadre d'un
cours d'administration des serveurs. L'objectif n'est pas de concurrencer
Chrome ou Firefox, mais de **rendre visible** ce qu'un navigateur fait
habituellement en coulisses : résolution DNS, établissement de la
connexion, mise en cache, gestion des cookies, dialogue avec un serveur
Apache ou Nginx. Pour cela, NetLens fait transiter tout son trafic par un
proxy HTTP local, entièrement écrit par nos soins avec les modules natifs
de Node.js, et expose chaque étape dans un panneau d'inspection inspiré des
DevTools.

## 2. Objectifs

1. Construire un navigateur fonctionnel (onglets, navigation, historique,
   favoris) au niveau de finition d'un outil professionnel.
2. Faire passer tout le trafic par un proxy local qui journalise, met en
   cache et analyse chaque requête.
3. Illustrer, de façon interactive, les notions suivantes du cours :
   DNS et son cache, connexion TCP/TLS, cache HTTP (RFC 9111), cookies,
   serveurs Apache et Nginx (reverse proxy, load balancing, en-têtes de
   sécurité).
4. Fournir un laboratoire Docker reproductible pour les démonstrations.

## 3. Architecture

### 3.1 Vue d'ensemble

NetLens est une application **Electron** à trois processus, comme toute
application Electron moderne et sécurisée :

- **Processus principal (`main`)** : Node.js pur. C'est ici que vivent le
  proxy, le résolveur DNS, le cache HTTP, le pot à cookies, la base SQLite,
  et le gestionnaire d'onglets.
- **Preload** : un pont minimal et typé (`contextBridge`), seul point de
  passage entre le monde Node.js et l'interface.
- **Renderer** : l'interface React, qui n'a accès à rien d'autre qu'à
  l'API exposée par le preload (`window.api`).

Voir [`diagrams/architecture.md`](diagrams/architecture.md) pour les
schémas Mermaid détaillés.

### 3.2 Pourquoi `WebContentsView` plutôt qu'une `<iframe>` ?

Le contenu web réel (les pages visitées) est affiché via l'API moderne
`WebContentsView` d'Electron, positionnée dynamiquement par-dessus un
"trou" calculé par l'interface React. Une `<iframe>` aurait été plus
simple, mais de nombreux sites refusent d'être embarqués (en-têtes
`X-Frame-Options` / `Content-Security-Policy: frame-ancestors`) : un vrai
navigateur ne peut pas se permettre cette limitation.

### 3.3 Le proxy, cœur du projet

Toutes les sessions d'onglets partagent la même session Electron, configurée
via `session.setProxy()` pour pointer vers notre proxy local
(`127.0.0.1:8888`). Le proxy lui-même (`src/main/proxy/server.ts`) gère
deux chemins :

- **HTTP en clair** : requêtes à URL absolue, entièrement lisibles et
  modifiables — c'est ce chemin qui alimente l'inspecteur détaillé, le
  cache et le pot à cookies.
- **HTTPS (tunnel `CONNECT`)** : le proxy ouvre un tunnel TCP brut vers la
  cible et relaie les octets chiffrés **sans les déchiffrer**. Choix
  assumé : un déchiffrement TLS (« man-in-the-middle ») aurait nécessité
  d'installer une autorité de certification locale et de modifier la
  confiance du système — hors sujet pédagogique et risqué pour un outil
  destiné à être exécuté par des élèves sur leur propre machine.

Conséquence directe : l'inspection fine (en-têtes, corps, cache) n'est
pleinement démontrable que sur du trafic HTTP en clair — d'où le
laboratoire Docker, qui sert justement du HTTP non chiffré.

### 3.4 Base de données

Une seule base SQLite (`better-sqlite3`, accès synchrone) stocke
l'historique, les favoris, le journal réseau, l'index du cache, les
cookies, la liste noire et les règles d'en-têtes. Le corps des réponses
mises en cache est stocké à part, en fichiers, pour ne pas alourdir la
base avec des blobs volumineux.

## 4. Mise en œuvre des notions du cours

| Notion | Où dans le code | Où dans l'interface |
|---|---|---|
| Résolution DNS | `src/main/dns/resolver.ts` (node:dns, serveur configurable) | Panneau DNS, outil de lookup manuel |
| Cache DNS (TTL) | `src/main/dns/cache.ts` (cache maison, hits/misses) | Panneau DNS, compte à rebours par entrée |
| Fichier hosts | `src/main/dns/hosts.ts` | Panneau DNS |
| Proxy / tunnel CONNECT | `src/main/proxy/server.ts` | Panneau Proxy, badge de source réseau |
| Cache HTTP RFC 9111 | `src/main/cache/httpCache.ts`, `store.ts` | Explorateur de cache, badges HIT/MISS/REVALIDATED |
| Cookies (Set-Cookie, attributs) | `src/main/cookies/parser.ts`, `cookieJar.ts` | Gestionnaire de cookies |
| Détection serveur / audit sécurité | `src/main/analyzer/*.ts` | Panneau Proxy → Analyse du serveur |
| Reverse proxy + cache (Nginx) | `lab/nginx/conf.d/default.conf` | Scénario guidé n°4 |
| Load balancing | `lab/nginx/nginx.conf` (upstream round-robin) | En-tête `X-Served-By` |

## 5. Difficultés rencontrées

- **Session Electron vs proxy** : comprendre que `protocol.handle` et
  `session.setProxy` s'appliquent à **une session donnée**, et que la
  session par défaut (`defaultSession`) n'est pas celle utilisée par les
  onglets (qui ont leur propre session partagée, `persist:netlens-tabs`,
  pour pouvoir configurer le proxy indépendamment de la fenêtre de
  l'application elle-même). Un oubli à cet endroit provoque un échec
  silencieux (la page d'accueil interne `netlens://home` était déléguée au
  système d'exploitation, qui ne savait pas l'ouvrir).
- **Compatibilité ABI des modules natifs** : `better-sqlite3` est compilé
  contre l'ABI Node.js du système, alors qu'Electron embarque sa PROPRE
  version de Node.js avec une ABI différente. Sans `electron-rebuild`
  (exécuté en `postinstall`), l'application plante au démarrage avec une
  erreur `NODE_MODULE_VERSION mismatch`.
- **Simplification assumée du HTTPS** : voir §3.3 — documentée plutôt que
  cachée.
- **Classification first-party/third-party des cookies** : le proxy, par
  nature, ne voit que des octets TCP et ne sait pas directement à quel
  onglet appartient une requête. La classification repose donc sur l'hôte
  de l'onglet **actuellement actif**, une approximation raisonnable pour
  un usage pédagogique mais explicitement documentée comme telle.

## 6. Conclusion

NetLens démontre, de bout en bout et de façon interactive, l'essentiel du
cycle de vie d'une requête web : résolution DNS avec son cache, connexion,
passage par un proxy, mise en cache HTTP conforme à la RFC 9111, gestion
des cookies, et dialogue avec deux serveurs web de référence (Apache,
Nginx) dans une configuration de reverse proxy réaliste. L'ensemble reste
volontairement simple dans son implémentation (mise en mémoire tampon des
corps, pas de déchiffrement TLS) pour rester lisible et modifiable par un
étudiant — c'est, précisément, l'objectif pédagogique du projet.
