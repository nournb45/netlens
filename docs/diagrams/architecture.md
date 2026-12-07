# Schémas d'architecture — NetLens

## 1. Flux d'une requête (navigateur → DNS → proxy → cache → Nginx → Apache)

```mermaid
sequenceDiagram
    participant Onglet as Onglet (WebContentsView)
    participant Proxy as Proxy NetLens (local:8888)
    participant DNS as Cache DNS (TTL)
    participant Cache as Cache HTTP (RFC 9111)
    participant Nginx as Nginx (reverse proxy + cache)
    participant Apache as Apache (apache1 / apache2)

    Onglet->>Proxy: GET http://nginx.lab:8082/apache/
    Proxy->>Cache: clé de cache connue ?
    alt Entrée fraîche (HIT)
        Cache-->>Proxy: réponse en cache
        Proxy-->>Onglet: réponse (badge HIT)
    else Pas d'entrée fraîche
        Proxy->>DNS: résoudre nginx.lab (A)
        alt TTL encore valide
            DNS-->>Proxy: IP (depuis le cache, hit)
        else TTL expiré / jamais résolu
            DNS->>DNS: requête réseau (node:dns)
            DNS-->>Proxy: IP (miss, nouvelle entrée en cache)
        end
        Proxy->>Nginx: GET /apache/
        Nginx->>Nginx: proxy_cache : connu ?
        alt Cache Nginx HIT
            Nginx-->>Proxy: réponse + X-Cache-Status: HIT
        else Cache Nginx MISS
            Nginx->>Apache: round-robin (apache1 ou apache2)
            Apache-->>Nginx: réponse + X-Served-By
            Nginx-->>Proxy: réponse + X-Cache-Status: MISS
        end
        Proxy->>Cache: réponse cacheable ? -> stockage
        Proxy-->>Onglet: réponse (badge MISS/REVALIDATED)
    end
```

## 2. Processus Electron et frontières de sécurité

```mermaid
flowchart LR
    subgraph Renderer["Renderer (React) — sandbox, contextIsolation"]
        UI[Interface NetLens]
    end
    subgraph Preload["Preload — contextBridge"]
        API["window.api (typé)"]
    end
    subgraph Main["Processus principal (Node.js)"]
        IPC[Handlers IPC validés]
        Tabs[Gestionnaire d'onglets\nWebContentsView]
        Proxy[Proxy HTTP/HTTPS]
        DNSMod[Résolveur + cache DNS]
        CacheMod[Cache HTTP RFC 9111]
        Cookies[Pot à cookies]
        DB[(SQLite)]
    end
    subgraph Onglets["Sessions d'onglets (session.setProxy)"]
        WCV[WebContentsView par onglet]
    end

    UI -->|appels typés| API --> IPC
    IPC --> Tabs --> WCV
    IPC --> Proxy
    IPC --> DNSMod
    IPC --> CacheMod
    IPC --> Cookies
    Proxy --> DNSMod
    Proxy --> CacheMod
    Proxy --> Cookies
    Proxy --> DB
    WCV -. tout le trafic .-> Proxy
```

## 3. Laboratoire Docker

```mermaid
flowchart TB
    Host["Machine hôte\n(NetLens)"]
    DNS["dns (CoreDNS)\n*.lab -> 127.0.0.1"]
    Nginx["nginx :8082\nstatique + reverse proxy + cache"]
    A1["apache1 :8081\n(+ backend LB)"]
    A2["apache2\n(backend LB uniquement)"]
    API["cookie-api :8083\nshop.lab"]

    Host -->|DNS *.lab| DNS
    Host -->|HTTP :8081| A1
    Host -->|HTTP :8082| Nginx
    Host -->|HTTP :8083| API
    Nginx -->|round-robin /apache/| A1
    Nginx -->|round-robin /apache/| A2
```
