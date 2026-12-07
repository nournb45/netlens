import { BrowserWindow } from 'electron'

/**
 * Écran de démarrage (splash screen) affiché pendant l'initialisation de
 * NetLens (ouverture de la base SQLite, démarrage du proxy...). Le contenu
 * est injecté directement en data: URL (pas de fichier séparé) pour rester
 * identique entre le mode développement et l'application empaquetée, sans
 * dépendre d'un chemin de ressource qui diffère entre les deux.
 */

const SPLASH_HTML = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8" /><style>
  html, body { margin:0; height:100%; background:#0B0E14; display:flex; align-items:center; justify-content:center;
    font-family: system-ui, sans-serif; -webkit-app-region: drag; }
  .wrap { text-align:center; color:#E5E7EB; }
  .mark { font-size:48px; margin-bottom:12px; filter: drop-shadow(0 0 24px rgba(59,130,246,.45)); }
  h1 { font-size:20px; margin:0 0 6px; letter-spacing:.02em; }
  p { font-size:12px; color:#6B7280; margin:0; }
  .bar { width:160px; height:3px; background:#1A1F2E; border-radius:2px; margin:18px auto 0; overflow:hidden; }
  .bar div { width:40%; height:100%; background:linear-gradient(90deg,#3B82F6,#22D3EE); border-radius:2px;
    animation: slide 1.1s ease-in-out infinite; }
  @keyframes slide { 0%{ transform: translateX(-150%);} 100%{ transform: translateX(350%);} }
</style></head>
<body><div class="wrap">
  <div class="mark">🔍</div>
  <h1>NetLens</h1>
  <p>Navigateur pédagogique d'analyse réseau</p>
  <div class="bar"><div></div></div>
</div></body></html>`

export function createSplashWindow(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 360,
    height: 240,
    frame: false,
    resizable: false,
    movable: false,
    show: true,
    backgroundColor: '#0B0E14',
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  void splash.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(SPLASH_HTML))
  return splash
}
