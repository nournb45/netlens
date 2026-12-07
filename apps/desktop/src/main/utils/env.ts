import { app } from 'electron'

/** Petit utilitaire pour distinguer développement (electron-vite dev,
 * rechargement à chaud) et production (application empaquetée). */
export const is = {
  get dev(): boolean {
    return !app.isPackaged
  }
}
