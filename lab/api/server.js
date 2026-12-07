/**
 * API de démonstration "shop.lab" pour le gestionnaire de cookies de
 * NetLens. Volontairement écrite sans framework (node:http natif) : le
 * but est pédagogique, pas la robustesse en production.
 *
 * Cookies posés :
 *   - cart_id   : identifiant de panier, NON HttpOnly (lisible en JS, comme
 *                 un vrai cookie de panier e-commerce), SameSite=Lax
 *   - session   : jeton de session après "connexion", HttpOnly + SameSite=Strict
 *                 (invisible en JS, protège contre le vol par XSS)
 */
const http = require('node:http')
const crypto = require('node:crypto')
const url = require('node:url')

const PORT = 3000
const carts = new Map() // cart_id -> liste d'articles
const sessions = new Map() // session_id -> nom d'utilisateur

function parseCookies(header) {
  const cookies = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    cookies[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
  }
  return cookies
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${title} — shop.lab</title>
<style>
  body{font-family:system-ui,sans-serif;background:#0B0E14;color:#E5E7EB;display:flex;align-items:center;
    justify-content:center;min-height:100vh;margin:0}
  .card{background:#131722;border:1px solid #262C3D;border-radius:12px;padding:40px 48px;max-width:560px}
  h1{color:#3B82F6} a,button{color:#22D3EE;background:#1A1F2E;border:1px solid #262C3D;border-radius:8px;
    padding:8px 14px;text-decoration:none;display:inline-block;margin:4px 6px 0 0;cursor:pointer;font-size:14px}
  code{background:#1A1F2E;padding:2px 6px;border-radius:6px;color:#22D3EE}
</style></head><body><main class="card"><h1>🛍️ shop.lab</h1>${body}</main></body></html>`
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true)
  const cookies = parseCookies(req.headers.cookie)

  // --- Panier : pose un cart_id au premier passage --------------------------
  let cartId = cookies.cart_id
  const setCookies = []
  if (!cartId) {
    cartId = crypto.randomBytes(8).toString('hex')
    carts.set(cartId, [])
    setCookies.push(`cart_id=${cartId}; Path=/; Max-Age=86400; SameSite=Lax`)
  }
  const cart = carts.get(cartId) ?? []
  carts.set(cartId, cart)

  const sessionUser = cookies.session ? sessions.get(cookies.session) : null

  if (parsed.pathname === '/login') {
    const sessionId = crypto.randomBytes(16).toString('hex')
    sessions.set(sessionId, 'etudiant')
    setCookies.push(`session=${sessionId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600`)
    res.writeHead(302, { Location: '/', 'Set-Cookie': setCookies })
    res.end()
    return
  }

  if (parsed.pathname === '/logout') {
    if (cookies.session) sessions.delete(cookies.session)
    setCookies.push('session=; Path=/; HttpOnly; Max-Age=0')
    res.writeHead(302, { Location: '/', 'Set-Cookie': setCookies })
    res.end()
    return
  }

  if (parsed.pathname === '/panier/ajouter') {
    cart.push({ nom: 'Article démo', prix: 9.99, ajouteA: new Date().toISOString() })
    res.writeHead(302, { Location: '/', 'Set-Cookie': setCookies })
    res.end()
    return
  }

  if (parsed.pathname === '/api/panier') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': setCookies })
    res.end(JSON.stringify({ cartId, articles: cart }, null, 2))
    return
  }

  // --- Page d'accueil --------------------------------------------------------
  const body = `
    <p>Panier <code>${cartId}</code> — ${cart.length} article(s).</p>
    <p>${sessionUser ? `Connecté en tant que <strong>${sessionUser}</strong>` : 'Non connecté.'}</p>
    <p>
      ${sessionUser ? '<a href="/logout">Se déconnecter</a>' : '<a href="/login">Se connecter</a>'}
      <a href="/panier/ajouter">Ajouter un article au panier</a>
      <a href="/api/panier">Voir le panier (JSON)</a>
    </p>
    <p style="color:#9CA3AF;font-size:13px">
      Observez dans l'inspecteur NetLens l'en-tête <code>Set-Cookie</code> de cette réponse,
      puis l'en-tête <code>Cookie</code> renvoyé par votre navigateur aux requêtes suivantes.
      Le cookie <code>session</code> est HttpOnly (invisible en JavaScript) ; le cookie
      <code>cart_id</code> ne l'est pas.
    </p>`

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
  res.end(page('Boutique de démonstration', body))
})

server.listen(PORT, () => console.log(`[shop.lab] API de démonstration à l'écoute sur le port ${PORT}`))
