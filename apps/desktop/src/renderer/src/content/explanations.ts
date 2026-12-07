/**
 * Mode pédagogique : fiches "Explique-moi" affichées par le composant
 * <ExplainTag topic="..."/> sur chaque panneau. Centralisées ici pour
 * rester faciles à relire/corriger avant la soutenance.
 */
export interface Explanation {
  title: string
  body: string
}

export const EXPLANATIONS: Record<string, Explanation> = {
  dns: {
    title: 'Qu\'est-ce que la résolution DNS ?',
    body:
      "Le DNS (Domain Name System) traduit un nom de domaine (ex. apache.lab) en adresse IP (ex. 127.0.0.1). " +
      "Chaque requête vers un nouveau domaine déclenche normalement cette résolution AVANT toute connexion TCP. " +
      "NetLens affiche ce temps de résolution séparément dans la timeline (phase DNS)."
  },
  dnsCache: {
    title: 'Pourquoi mettre le DNS en cache ?',
    body:
      "Résoudre un nom de domaine coûte un aller-retour réseau. Pour éviter de le refaire à chaque requête, " +
      "le résultat est gardé en mémoire pendant sa durée de vie (TTL, Time To Live), fournie par le serveur DNS. " +
      "Une fois le TTL expiré, l'entrée est considérée périmée et une nouvelle résolution est nécessaire."
  },
  hostsFile: {
    title: 'Le fichier "hosts"',
    body:
      "Avant même d'interroger un serveur DNS, le système consulte un fichier local associant certains noms à " +
      "des IP fixes. NetLens reproduit ce mécanisme : toute entrée activée ici est utilisée EN PRIORITÉ, sans " +
      "aucune requête réseau."
  },
  proxy: {
    title: "Qu'est-ce qu'un proxy HTTP ?",
    body:
      "Un proxy est un intermédiaire entre le client (le navigateur) et le serveur. Le client lui envoie sa " +
      "requête, le proxy la relaie au serveur, puis renvoie la réponse. Cela permet d'observer, de filtrer, de " +
      "mettre en cache ou de modifier le trafic — exactement ce que fait NetLens."
  },
  connectTunnel: {
    title: 'Le tunnel CONNECT (HTTPS via proxy)',
    body:
      "Pour du HTTPS, le navigateur ne peut pas laisser le proxy lire ses requêtes (elles sont chiffrées de bout " +
      "en bout). Il lui envoie donc d'abord \"CONNECT hote:443\", et le proxy ouvre un tunnel TCP brut vers ce " +
      "serveur. Ensuite, tous les octets chiffrés (TLS) circulent sans que le proxy puisse les lire — c'est " +
      "exactement ce que fait NetLens, par choix de sécurité (pas de déchiffrement \"man-in-the-middle\")."
  },
  cacheControl: {
    title: 'Cache-Control et la fraîcheur',
    body:
      "L'en-tête Cache-Control indique combien de temps une réponse peut être réutilisée sans revalidation " +
      "(max-age, en secondes). no-store interdit tout stockage. no-cache autorise le stockage MAIS impose une " +
      "revalidation avant chaque réutilisation (un piège classique : no-cache ne veut pas dire \"pas de cache\" !)."
  },
  etag: {
    title: 'ETag et revalidation conditionnelle',
    body:
      "Un ETag est une empreinte (hash) du contenu d'une ressource. Quand le cache devient périmé, le client " +
      "renvoie cette empreinte via If-None-Match. Si le serveur constate qu'elle n'a pas changé, il répond " +
      "304 Not Modified (sans renvoyer le corps) : c'est une revalidation réussie, beaucoup plus rapide qu'un " +
      "nouveau téléchargement complet."
  },
  cacheBadges: {
    title: 'HIT, MISS, REVALIDATED, STALE',
    body:
      "MISS : la ressource n'était pas en cache, on va la chercher sur le réseau. " +
      "HIT : la ressource était en cache ET fraîche, aucune requête réseau n'a été nécessaire. " +
      "REVALIDATED : la ressource était périmée, mais le serveur a confirmé qu'elle n'avait pas changé (304). " +
      "STALE : la ressource en cache est périmée et n'a pas encore été revalidée."
  },
  cookies: {
    title: "Qu'est-ce qu'un cookie ?",
    body:
      "Un cookie est une petite donnée que le serveur demande au navigateur de conserver (en-tête Set-Cookie), " +
      "puis de renvoyer à chaque requête vers ce domaine (en-tête Cookie). C'est le mécanisme de base qui permet " +
      "à HTTP, protocole sans état, de maintenir une session (panier, connexion utilisateur...)."
  },
  cookieAttributes: {
    title: 'Attributs des cookies',
    body:
      "HttpOnly : invisible depuis le JavaScript de la page (protège contre le vol par XSS). " +
      "Secure : envoyé uniquement en HTTPS. " +
      "SameSite=Strict/Lax/None : contrôle l'envoi du cookie lors d'une navigation venant d'un autre site " +
      "(protection contre les attaques CSRF)."
  },
  thirdPartyCookies: {
    title: 'Cookies first-party vs third-party',
    body:
      "Un cookie first-party est posé par le domaine que vous visitez réellement. Un cookie third-party est posé " +
      "par un domaine différent (souvent un traceur publicitaire chargé en arrière-plan). De plus en plus de " +
      "navigateurs bloquent ces derniers par défaut, comme NetLens peut le faire ici."
  },
  securityHeaders: {
    title: "En-têtes de sécurité HTTP",
    body:
      "Des en-têtes comme Content-Security-Policy, Strict-Transport-Security ou X-Frame-Options ne chiffrent " +
      "rien : ils indiquent AU NAVIGATEUR des règles de prudence à appliquer (quelles sources de script " +
      "autoriser, forcer HTTPS, interdire l'affichage en iframe...). Leur absence n'empêche pas le site de " +
      "fonctionner, mais l'expose davantage à certaines attaques côté client."
  },
  serverDetection: {
    title: 'Détection du logiciel serveur',
    body:
      "L'en-tête Server (et parfois X-Powered-By, Via, X-Cache) est une information DÉCLARATIVE envoyée par le " +
      "serveur lui-même. Elle est pratique pour le diagnostic, mais reste falsifiable : un administrateur peut " +
      "la masquer ou la modifier volontairement pour des raisons de sécurité."
  },
  reverseProxyCache: {
    title: "Cache d'un reverse proxy (Nginx)",
    body:
      "Un reverse proxy comme Nginx, placé devant un serveur d'application (ici Apache), peut mettre en cache " +
      "les réponses pour éviter de solliciter le serveur d'origine à chaque requête identique. L'en-tête " +
      "X-Cache-Status (HIT/MISS/BYPASS) indique si Nginx a servi la réponse depuis SON PROPRE cache."
  },
  bandwidthThrottle: {
    title: 'Simulation de latence et de bande passante',
    body:
      "Pour comprendre l'impact du réseau sur l'expérience utilisateur, NetLens peut volontairement retarder " +
      "les réponses (latence) et limiter le débit de téléchargement (bande passante), pour reproduire des " +
      "conditions \"3G\" ou \"4G\" même sur un réseau local rapide."
  },
  blacklist: {
    title: 'Liste noire de domaines',
    body:
      "Le proxy peut refuser de relayer certaines requêtes selon le domaine demandé — c'est le principe de base " +
      "d'un bloqueur de publicité/traqueurs : on bloque avant même que la connexion ne soit établie."
  }
}
