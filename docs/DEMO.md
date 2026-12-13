# Script de démonstration (10 minutes)

Préparation avant la soutenance :

```bash
npm run lab:up     # démarre le laboratoire Docker (laisser tourner)
npm run dev        # lance NetLens
```

Vérifier au préalable que `http://localhost:8081/`, `:8082/` et `:8083/`
répondent (panneau **Lab** → « Vérifier l'état »).

---

## 1. Introduction (1 min)

- Ouvrir NetLens, montrer le tableau de bord d'accueil (`netlens://home`) :
  requêtes, taux de hit du cache, cache DNS.
- Une phrase de contexte : « NetLens fait passer tout son trafic par un
  proxy local écrit à la main, pour rendre visible ce qu'un navigateur
  cache habituellement. »

## 2. DNS et son cache (1 min 30) — Scénario guidé n°1

- Panneau **DNS** → résolution manuelle de `apache.lab` (type A).
- Relancer la même résolution : badge "servi depuis le cache".
- Montrer le compte à rebours du TTL dans la liste des entrées en cache.

## 3. Apache vs Nginx (1 min 30) — Scénario n°2

- Onglet → `http://localhost:8081/` (Apache). Ouvrir l'inspecteur
  (**Ctrl+Shift+I**), montrer l'en-tête `Server: Apache`.
- Onglet → `http://localhost:8082/` (Nginx). Comparer l'en-tête `Server`.
- Panneau **Proxy** → section « Analyse du serveur » : note de sécurité
  A→F, recommandations Apache/Nginx.

## 4. Cache HTTP : MISS → HIT → 304 (2 min) — Scénario n°3

- Recharger `http://localhost:8081/` une première fois : panneau **Cache**,
  badge `MISS`.
- Recharger (**Ctrl+R**) : badge `HIT` (ressource encore fraîche, 30s de
  `Cache-Control` sur `text/html` dans ce lab).
- Attendre ~30s, recharger à nouveau : badge `REVALIDATED` (304) si le
  contenu n'a pas changé — expliquer `If-Modified-Since`.

## 5. Reverse proxy Nginx (1 min 30) — Scénario n°4

- Onglet → `http://localhost:8082/apache/`.
- Inspecteur → en-tête `X-Cache-Status` (MISS puis HIT au rechargement) et
  `X-Served-By` (alterne entre `apache1`/`apache2` : load balancing).
- Recharger rapidement plusieurs fois pour illustrer la limitation de
  débit (`limit_req`, 5 req/s).

## 6. Blocage d'un domaine (1 min) — Scénario n°5

- Panneau **Proxy** → ajouter `ads.exemple.com` à la liste noire.
- Naviguer vers ce domaine : page de blocage NetLens, requête journalisée
  comme « bloquée ».

## 7. Cookies (1 min 30) — Scénario n°6

- Onglet → `http://localhost:8083/` (shop.lab). Cliquer « Se connecter »
  puis « Ajouter un article au panier ».
- Inspecteur → en-tête `Set-Cookie` sur la réponse de connexion.
- Panneau **Cookies** : attributs `HttpOnly` (session) vs cookie de panier
  non protégé, distinction first/third-party.
- Page **Labo cookies** (`http://shop.lab:8083/cookies`) : 9 modèles de
  cookies (session, Max-Age, HttpOnly, SameSite, Path, Domain…), un
  formulaire pour fabriquer le sien, un compteur, un cookie de thème, une
  zone `/admin/` (cookie limité par `Path`) et un pixel tiers. Chaque clic
  montre l'en-tête `Set-Cookie` exact envoyé et ce que le serveur reçoit.

## 8. Tracé de route (1 min 30) — bouton « Test manuel »

- Ouvrir une page du lab (`http://nginx.lab:8082/apache/`) : les panneaux
  DNS, Réseau, Cache, Cookies et Proxy se calent **automatiquement** sur
  l'hôte (bandeau « Site actif », bouton Détacher / Rattacher).
- Tout en bas de la barre latérale : **Test manuel** → onglet **Tracé de route**.
- Saisir `http://google.com` : le schéma montre Navigateur → cache DNS →
  serveur DNS → proxy → redirections (HTTP → HTTPS → www) → TLS → serveur
  → réponse, avec durée et données réelles à chaque étape.
- Saisir `http://nginx.lab:8082/apache/` : on voit le reverse proxy Nginx
  (en-têtes `Server`, `X-Cache-Status`, `X-Served-By`) devant Apache.
- Cliquer « Lancer le traceroute » : routeurs traversés (annulable ; les
  `*` sont des routeurs silencieux, pas une erreur). Les étapes que le
  client ne peut pas voir sont marquées « non observable ».
- Onglet **Test du cache** : sonde une URL (HTTPS compris) avec 2 accès +
  1 requête conditionnelle, sur la page et sur un fichier statique, et
  donne un verdict par couche (Nginx, CDN, Redis/application, statique) :
  MISS → HIT → REVALIDATED. Une couche sans en-tête est « non observable »
  (ajouter `X-Cache-Status` côté Nginx, `X-Redis-Cache` côté application).
- Onglet DNS complet : un schéma « chemin de résolution » ordonne
  cache → CNAME → A → AAAA → connexion.
- Onglets voisins : **DNS complet** (A, AAAA, CNAME, MX, NS, TXT, SOA, CAA,
  PTR) et **Requêtes HTTP** (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS).

## 9. Conclusion (30 s)

- Rappeler les limites assumées (HTTPS non déchiffré, mise en mémoire
  tampon des corps) et pourquoi elles sont acceptables pour un outil
  pédagogique (voir `RAPPORT.md` §3.3 et §5).
- Questions.
