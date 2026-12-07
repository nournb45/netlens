import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync } from 'fs'

/**
 * Base SQLite unique de l'application (historique, favoris, journal réseau,
 * index du cache HTTP, cookies, réglages). better-sqlite3 est synchrone :
 * pas besoin de Promise ici, ce qui simplifie beaucoup le code des handlers
 * IPC (pas de files d'attente à gérer pour de petites requêtes locales).
 */

let db: Database.Database | null = null

export function getDb(): Database.Database {
  if (db) return db

  const userDataDir = app.getPath('userData')
  if (!existsSync(userDataDir)) mkdirSync(userDataDir, { recursive: true })
  const dbPath = join(userDataDir, 'netlens.db')

  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function runMigrations(d: Database.Database): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      visited_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_history_visited_at ON history(visited_at DESC);

    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Journal des requêtes capturées par le proxy local : c'est le coeur
    -- pédagogique de l'inspecteur réseau (équivalent de l'onglet "Réseau"
    -- des DevTools, mais alimenté par NOTRE proxy, pas par Chromium).
    CREATE TABLE IF NOT EXISTS network_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tab_id TEXT,
      method TEXT NOT NULL,
      url TEXT NOT NULL,
      host TEXT NOT NULL,
      protocol TEXT NOT NULL,
      status INTEGER,
      resource_type TEXT NOT NULL DEFAULT 'other',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      timing_json TEXT NOT NULL DEFAULT '{}',
      source TEXT NOT NULL DEFAULT 'network',
      request_headers_json TEXT NOT NULL DEFAULT '{}',
      response_headers_json TEXT NOT NULL DEFAULT '{}',
      raw_request TEXT NOT NULL DEFAULT '',
      raw_response TEXT NOT NULL DEFAULT '',
      body_preview TEXT,
      body_path TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      blocked_reason TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_network_log_started_at ON network_log(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_network_log_tab ON network_log(tab_id);

    -- Index du cache HTTP sur disque (RFC 9111). Le corps des réponses est
    -- stocké en fichiers séparés (voir cache/store.ts) ; cette table ne
    -- contient que les métadonnées nécessaires au calcul de fraîcheur.
    CREATE TABLE IF NOT EXISTS cache_entries (
      key TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      method TEXT NOT NULL,
      status INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      stored_at TEXT NOT NULL,
      freshness_lifetime_seconds INTEGER NOT NULL,
      etag TEXT,
      last_modified TEXT,
      cache_control TEXT,
      vary TEXT,
      response_headers_json TEXT NOT NULL DEFAULT '{}',
      body_path TEXT NOT NULL,
      last_badge TEXT NOT NULL DEFAULT 'MISS',
      hit_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cookies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      domain TEXT NOT NULL,
      path TEXT NOT NULL DEFAULT '/',
      name TEXT NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      expires_at TEXT,
      http_only INTEGER NOT NULL DEFAULT 0,
      secure INTEGER NOT NULL DEFAULT 0,
      same_site TEXT NOT NULL DEFAULT 'unspecified',
      is_third_party INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_url TEXT,
      UNIQUE(domain, path, name)
    );

    CREATE TABLE IF NOT EXISTS blacklist (
      domain TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS header_rules (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      header_name TEXT NOT NULL,
      header_value TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS hosts_overrides (
      hostname TEXT PRIMARY KEY,
      ip TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proxy_stats (
      key TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0
    );
  `)
}

export function closeDb(): void {
  if (db) {
    db.close()
    db = null
  }
}
