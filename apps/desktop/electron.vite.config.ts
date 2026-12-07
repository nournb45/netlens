import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// Content-Security-Policy du renderer (exigence de sécurité Electron).
//
// En PRODUCTION : aucune source externe, aucun script inline — le bundle
// est le seul code exécutable de la page.
const CSP_PROD =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; font-src 'self' data:; connect-src 'self'"

// En DÉVELOPPEMENT : Vite injecte lui-même un <script type="module"> INLINE
// (préambule React Fast Refresh) et ouvre un WebSocket pour le HMR. Une CSP
// stricte bloquerait ce script et la fenêtre resterait vide. On autorise
// donc 'unsafe-inline'/'unsafe-eval' et le serveur de dev local — uniquement
// ici, jamais dans l'application distribuée.
const CSP_DEV =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
  "style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; " +
  "connect-src 'self' ws: http://localhost:*"

/** Remplace le marqueur <!--NETLENS_CSP--> de index.html par la bonne
 * politique selon le mode (dev ou build). */
function cspPlugin(): Plugin {
  let isBuild = false
  return {
    name: 'netlens-csp',
    configResolved(config) {
      isBuild = config.command === 'build'
    },
    transformIndexHtml(html) {
      const csp = isBuild ? CSP_PROD : CSP_DEV
      return html.replace(
        '<!--NETLENS_CSP-->',
        `<meta http-equiv="Content-Security-Policy" content="${csp}" />`
      )
    }
  }
}

// Configuration electron-vite : trois cibles de build distinctes
// (main = processus principal Node.js, preload = pont IPC, renderer = interface React)
// C'est ce découpage qui permet de respecter contextIsolation/sandbox tout en
// gardant un seul outil de build pour les trois mondes.
export default defineConfig({
  main: {
    resolve: {
      alias: {
        '@main': resolve('src/main'),
        '@shared': resolve('src/shared')
      }
    },
    // better-sqlite3 est un module natif : on ne doit pas tenter de le bundler avec esbuild,
    // externalizeDepsPlugin le laisse en require() Node classique.
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts')
        }
      }
    }
  },
  preload: {
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    },
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts')
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react(), cspPlugin()]
  }
})
