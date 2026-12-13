import { getDb } from './database'
import type { BookmarkEntry, HistoryEntry } from '@shared/types'

/** Historique et favoris : CRUD simple au-dessus de SQLite. */

export function listHistory(limit = 200): HistoryEntry[] {
  const rows = getDb()
    .prepare('SELECT id, url, title, visited_at as visitedAt FROM history ORDER BY id DESC LIMIT ?')
    .all(limit) as HistoryEntry[]
  return rows
}

/** Historique dédoublonné : une ligne par URL (la visite la plus récente), récent d'abord. */
export function listRecentSites(limit = 500): HistoryEntry[] {
  return getDb()
    .prepare(
      `SELECT id, url, title, visited_at as visitedAt FROM history
       WHERE id IN (SELECT MAX(id) FROM history GROUP BY url)
       ORDER BY id DESC LIMIT ?`
    )
    .all(limit) as HistoryEntry[]
}

export function deleteHistoryUrl(url: string): void {
  getDb().prepare('DELETE FROM history WHERE url = ?').run(url)
}

export function updateLatestHistoryTitle(url: string, title: string): void {
  getDb()
    .prepare('UPDATE history SET title = ? WHERE id = (SELECT MAX(id) FROM history WHERE url = ?)')
    .run(title, url)
}

export function searchHistory(query: string): HistoryEntry[] {
  const rows = getDb()
    .prepare(
      'SELECT id, url, title, visited_at as visitedAt FROM history WHERE url LIKE ? OR title LIKE ? ORDER BY id DESC LIMIT 100'
    )
    .all(`%${query}%`, `%${query}%`) as HistoryEntry[]
  return rows
}

export function clearHistory(): void {
  getDb().prepare('DELETE FROM history').run()
}

export function listBookmarks(): BookmarkEntry[] {
  return getDb()
    .prepare('SELECT id, url, title, created_at as createdAt FROM bookmarks ORDER BY id DESC')
    .all() as BookmarkEntry[]
}

export function addBookmark(url: string, title: string): BookmarkEntry {
  const db = getDb()
  const result = db
    .prepare(
      `INSERT INTO bookmarks (url, title) VALUES (?, ?)
       ON CONFLICT(url) DO UPDATE SET title = excluded.title`
    )
    .run(url, title)
  const id = result.lastInsertRowid
    ? Number(result.lastInsertRowid)
    : (db.prepare('SELECT id FROM bookmarks WHERE url = ?').get(url) as { id: number }).id
  return db.prepare('SELECT id, url, title, created_at as createdAt FROM bookmarks WHERE id = ?').get(id) as BookmarkEntry
}

export function removeBookmark(id: number): void {
  getDb().prepare('DELETE FROM bookmarks WHERE id = ?').run(id)
}
