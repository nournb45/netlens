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

## 8. Conclusion (30 s)

- Rappeler les limites assumées (HTTPS non déchiffré, mise en mémoire
  tampon des corps) et pourquoi elles sont acceptables pour un outil
  pédagogique (voir `RAPPORT.md` §3.3 et §5).
- Questions.
