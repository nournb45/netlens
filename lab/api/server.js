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
 *
 * En plus de ces deux cookies, le « Labo cookies » (/cookies) permet de poser
 * à la demande des cookies avec chaque attribut (Max-Age, HttpOnly, SameSite,
 * Path, Domain, Secure), de lire ce que le serveur reçoit, et de simuler un
 * pixel de pistage tiers : de quoi tester tout le panneau Cookies de NetLens.
 *
 * La page est une petite boutique (catalogue, panier, connexion) avec un
 * panneau "Cookies en direct" qui montre ce que le navigateur a envoyé et ce
 * que le JavaScript de la page peut (ou non) lire : c'est la démonstration
 * concrète de ce que change l'attribut HttpOnly.
 */
const http = require('node:http')
const crypto = require('node:crypto')
const url = require('node:url')

const PORT = 3000
const carts = new Map() // cart_id -> liste d'articles
const sessions = new Map() // session_id -> nom d'utilisateur
const deletedImages = new Set() // ids d'images supprimées via DELETE /images/<id>.svg
const userCarts = new Map() // nom d'utilisateur -> panier lié au COMPTE (côté serveur)

const PRODUCTS = [
  { id: 'sneakers', nom: 'Sneakers Aero', prix: 89.9, emoji: '👟', tag: 'Nouveau', from: '#6366f1', to: '#22d3ee' },
  { id: 'casque', nom: 'Casque Studio X', prix: 129.0, emoji: '🎧', tag: 'Best-seller', from: '#ec4899', to: '#f59e0b' },
  { id: 'montre', nom: 'Montre Orbit', prix: 199.0, emoji: '⌚', tag: '', from: '#10b981', to: '#22d3ee' },
  { id: 'sac', nom: 'Sac à dos Nomad', prix: 64.5, emoji: '🎒', tag: '-20%', from: '#f59e0b', to: '#ef4444' },
  { id: 'camera', nom: 'Appareil Pocket', prix: 349.0, emoji: '📷', tag: '', from: '#8b5cf6', to: '#ec4899' },
  { id: 'casquette', nom: 'Casquette Lab', prix: 24.9, emoji: '🧢', tag: 'Petit prix', from: '#3b82f6', to: '#8b5cf6' }
]


// Image SVG d'un produit (générée à la volée : aucun fichier à stocker).
function productSvg(p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#g)"/><text x="200" y="185" font-size="120" text-anchor="middle">${p.emoji}</text>
<text x="200" y="275" font-size="22" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">${esc(p.nom)}</text></svg>`
}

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

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

const eur = (n) => n.toFixed(2).replace('.', ',') + ' €'

const CSS = `
:root{--bg:#080b12;--surface:#10141f;--elev:#181d2c;--border:#242a3d;--text:#e5e7eb;--muted:#9ca3af;--subtle:#6b7280;
  --accent:#6366f1;--cyan:#22d3ee;--ok:#10b981;--warn:#f59e0b;--danger:#ef4444}
:root[data-theme=light]{--bg:#f4f6fb;--surface:#fff;--elev:#eef1f8;--border:#d9dfee;--text:#141a2e;--muted:#4b5675;--subtle:#7b86a5}
*{box-sizing:border-box}
body{margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text);line-height:1.5;
  background:radial-gradient(900px 500px at 85% -10%,rgba(99,102,241,.18),transparent 60%),
             radial-gradient(700px 420px at -5% 105%,rgba(34,211,238,.10),transparent 60%),var(--bg);background-attachment:fixed}
a{color:inherit;text-decoration:none}
code{font-family:ui-monospace,"JetBrains Mono",monospace;font-size:.85em;background:var(--elev);border:1px solid var(--border);
  padding:1px 6px;border-radius:6px;color:var(--cyan)}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
nav{position:sticky;top:0;z-index:5;backdrop-filter:blur(12px);background:rgba(8,11,18,.72);border-bottom:1px solid var(--border)}
nav .wrap{display:flex;align-items:center;gap:16px;height:64px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;letter-spacing:-.02em}
.logo i{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;font-style:normal;
  background:linear-gradient(135deg,var(--accent),var(--cyan))}
.grow{flex:1}
.search{flex:1;max-width:340px;background:var(--surface);border:1px solid var(--border);color:var(--subtle);
  padding:9px 14px;border-radius:999px;font-size:13px}
.btn{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);
  padding:9px 16px;border-radius:10px;font-size:13.5px;font-weight:600;cursor:pointer;transition:.15s}
.btn:hover{border-color:var(--accent);transform:translateY(-1px)}
.btn.primary{background:linear-gradient(135deg,var(--accent),#7c3aed);border-color:transparent;box-shadow:0 8px 24px -10px var(--accent)}
.btn.ghost{background:transparent}
.badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;
  background:var(--cyan);color:#06222a;font-size:11px;font-weight:800}
.user{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}
.avatar{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#ec4899,#f59e0b);
  color:#fff;font-weight:800;font-size:13px}
.hero{margin:36px 0 28px;border:1px solid var(--border);border-radius:20px;padding:44px 44px;position:relative;overflow:hidden;
  background:linear-gradient(135deg,rgba(99,102,241,.22),rgba(34,211,238,.10) 60%,rgba(16,20,31,.6))}
.hero:after{content:"🛍️";position:absolute;right:44px;top:50%;transform:translateY(-50%) rotate(8deg);font-size:130px;opacity:.9}
.eyebrow{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--cyan);
  background:rgba(34,211,238,.1);border:1px solid rgba(34,211,238,.3);padding:4px 10px;border-radius:999px}
.hero h1{margin:14px 0 10px;font-size:40px;line-height:1.1;letter-spacing:-.03em;max-width:520px}
.hero h1 span{background:linear-gradient(90deg,var(--accent),var(--cyan));-webkit-background-clip:text;background-clip:text;color:transparent}
.hero p{margin:0 0 22px;color:var(--muted);max-width:480px}
h2{font-size:20px;letter-spacing:-.02em;margin:34px 0 14px;display:flex;align-items:center;gap:10px}
h2 small{font-weight:500;color:var(--subtle);font-size:13px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:16px;overflow:hidden;transition:.18s}
.card:hover{transform:translateY(-3px);border-color:rgba(99,102,241,.6);box-shadow:0 18px 40px -18px rgba(99,102,241,.5)}
.thumb{position:relative;height:150px;display:grid;place-items:center;font-size:62px}
.tag{position:absolute;left:12px;top:12px;font-size:11px;font-weight:800;background:rgba(8,11,18,.7);padding:3px 9px;border-radius:999px}
.info{padding:14px 16px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px}
.info b{display:block;font-size:14.5px}
.info span{color:var(--muted);font-size:13px}
.add{width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:var(--elev);border:1px solid var(--border);
  font-size:18px;font-weight:700;transition:.15s}
.add:hover{background:var(--accent);border-color:var(--accent)}
.two{display:grid;grid-template-columns:1.1fr .9fr;gap:18px;align-items:start}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:20px}
.panel h3{margin:0 0 4px;font-size:15px}
.panel .sub{margin:0 0 14px;color:var(--muted);font-size:12.5px}
.line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid var(--border);font-size:14px}
.line:first-of-type{border-top:0}
.line .l{display:flex;align-items:center;gap:10px}
.line .e{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:var(--elev);font-size:18px}
.x{color:var(--subtle);font-size:13px}.x:hover{color:var(--danger)}
.total{display:flex;justify-content:space-between;font-weight:800;font-size:16px;padding-top:14px;border-top:1px dashed var(--border)}
.empty{color:var(--subtle);font-size:13.5px;padding:14px 0}
.ck{border:1px solid var(--border);background:var(--elev);border-radius:12px;padding:12px 14px;margin-bottom:10px}
.ck .n{display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:ui-monospace,monospace;font-size:13px;font-weight:700}
.ck .v{font-family:ui-monospace,monospace;font-size:11.5px;color:var(--muted);word-break:break-all;margin-top:2px}
.pill{font-family:Inter,system-ui,sans-serif;font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;border:1px solid}
.pill.ok{color:var(--ok);border-color:rgba(16,185,129,.4);background:rgba(16,185,129,.1)}
.pill.warn{color:var(--warn);border-color:rgba(245,158,11,.4);background:rgba(245,158,11,.1)}
.pill.off{color:var(--subtle);border-color:var(--border)}
.js{margin-top:12px;font-size:12.5px;color:var(--muted)}
.js pre{margin:6px 0 0;padding:10px 12px;background:#05070c;border:1px solid var(--border);border-radius:10px;
  font-family:ui-monospace,monospace;font-size:12px;color:var(--cyan);white-space:pre-wrap;word-break:break-all}
.hint{margin:26px 0 40px;padding:14px 18px;border:1px solid rgba(99,102,241,.3);background:rgba(99,102,241,.07);border-radius:14px;
  color:var(--muted);font-size:13.5px}
footer{border-top:1px solid var(--border);padding:22px 0;color:var(--subtle);font-size:12.5px;text-align:center}
.tabs{display:flex;gap:6px;margin:30px 0 0;flex-wrap:wrap}
.pre{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.pre a.p{display:block;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 16px;transition:.15s}
.pre a.p:hover{border-color:var(--accent);transform:translateY(-2px)}
.pre a.p b{display:block;font-size:14px;margin-bottom:3px}
.pre a.p span{display:block;font-size:12.5px;color:var(--muted)}
.pre a.p code{display:block;margin-top:8px;font-size:11px;white-space:pre-wrap;word-break:break-all}
form.f{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;align-items:end}
form.f label{display:block;font-size:12px;color:var(--muted);font-weight:600}
form.f input,form.f select{width:100%;margin-top:4px;background:var(--elev);border:1px solid var(--border);color:var(--text);padding:8px 10px;border-radius:8px;font:inherit;font-size:13px}
form.f .c{display:flex;align-items:center;gap:6px;margin-top:20px}form.f .c input{width:auto;margin:0}
.sent{border:1px solid rgba(16,185,129,.4);background:rgba(16,185,129,.08);border-radius:12px;padding:12px 16px;margin-top:18px;font-size:13px}
.sent code{display:block;margin-top:6px;white-space:pre-wrap;word-break:break-all;font-size:12px}
table.t{width:100%;border-collapse:collapse;font-size:13px}table.t td,table.t th{padding:8px 10px;border-top:1px solid var(--border);text-align:left}
table.t th{color:var(--subtle);font-size:11px;text-transform:uppercase;letter-spacing:.06em;border-top:0}
@media(max-width:860px){.grid{grid-template-columns:repeat(2,1fr)}.two{grid-template-columns:1fr}.hero:after{display:none}}

/* ===== Refonte « boutique » : sobre, lisible, professionnelle ===== */
:root{--accent:#4f46e5;--accent2:#4338ca}
:root[data-theme=light]{--bg:#f8f9fc;--surface:#fff;--elev:#f1f3f9;--border:#e4e7f0;--text:#111827;--muted:#4b5563;--subtle:#8a93a6;--cyan:#0e7490}
:root[data-theme=light] body{background:var(--bg)}
:root[data-theme=light] nav{background:rgba(255,255,255,.85)}
:root[data-theme=light] code{color:var(--accent2)}
:root[data-theme=light] .js pre{background:#0f172a;color:#67e8f9}
body{background:var(--bg)}
nav .wrap{height:68px}
.logo{font-size:18px}.logo i{background:var(--accent);color:#fff;box-shadow:0 6px 16px -6px var(--accent)}
.menu{display:flex;gap:4px}.menu a{padding:8px 12px;border-radius:8px;font-size:14px;font-weight:600;color:var(--muted)}.menu a:hover{background:var(--elev);color:var(--text)}
.btn{border-radius:10px;box-shadow:0 1px 2px rgba(16,24,40,.05)}
.btn.primary{background:var(--accent);box-shadow:0 8px 20px -10px var(--accent);color:#fff}.btn.primary:hover{background:var(--accent2);border-color:transparent}
.badge{background:var(--accent);color:#fff}
.hero{display:grid;grid-template-columns:1.2fr .8fr;align-items:center;gap:20px;border:0;border-radius:24px;padding:56px 56px;margin:32px 0 20px;
  background:linear-gradient(120deg,#1e1b4b 0%,#312e81 55%,#4f46e5 100%);color:#fff}
.hero:after{display:none}
.hero .eyebrow{color:#c7d2fe;background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.25)}
.hero h1{font-size:46px;max-width:560px;margin:16px 0 12px}
.hero h1 span{background:none;color:#a5b4fc}
.hero p{color:#c7d2fe;max-width:500px;font-size:16px}
.hero .btn.ghost{color:#fff;border-color:rgba(255,255,255,.35)}.hero .btn.ghost:hover{background:rgba(255,255,255,.1)}
.hero .btn.primary{background:#fff;color:#312e81;box-shadow:none}
.hero .art{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.hero .art div{display:grid;place-items:center;aspect-ratio:1;border-radius:18px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);font-size:54px}
.hero .art div:nth-child(2){transform:translateY(14px)}.hero .art div:nth-child(3){transform:translateY(-14px)}
.perks{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:0 0 6px}
.perk{display:flex;align-items:center;gap:12px;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 16px;font-size:13px;color:var(--muted)}
.perk b{display:block;color:var(--text);font-size:13.5px}.perk span.i{font-size:22px}
.card{border-radius:18px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.card:hover{border-color:var(--accent);box-shadow:0 18px 36px -20px rgba(79,70,229,.45)}
.thumb{height:170px}
.tag{background:var(--accent);color:#fff}
.info .stars{display:block;color:#f59e0b;font-size:12px;letter-spacing:1px}
.info .price{display:block;font-weight:800;font-size:16px;color:var(--text)}
.buy{display:inline-flex;align-items:center;gap:6px;background:var(--accent);color:#fff;font-weight:700;font-size:13px;padding:9px 14px;border-radius:10px;transition:.15s}
.buy:hover{background:var(--accent2)}
.panel{border-radius:18px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.cartwrap{display:grid;grid-template-columns:1.4fr .8fr;gap:18px;align-items:start}
.sum .row{display:flex;justify-content:space-between;font-size:14px;padding:6px 0;color:var(--muted)}
.sum .row.t{color:var(--text);font-weight:800;font-size:17px;border-top:1px solid var(--border);margin-top:6px;padding-top:12px}
.sum .btn{width:100%;justify-content:center;margin-top:14px}
details.dev{margin:36px 0 10px;border:1px dashed var(--border);border-radius:16px;background:var(--surface)}
details.dev>summary{cursor:pointer;list-style:none;padding:14px 18px;font-weight:700;font-size:13.5px;color:var(--muted);display:flex;align-items:center;gap:8px}
details.dev>summary::-webkit-details-marker{display:none}
details.dev[open]>summary{border-bottom:1px dashed var(--border)}
details.dev .inner{padding:18px}
footer{background:var(--surface);margin-top:40px}
footer .cols{display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;text-align:left}
@media(max-width:860px){.hero{grid-template-columns:1fr;padding:34px 26px}.hero .art{display:none}.perks{grid-template-columns:repeat(2,1fr)}.cartwrap{grid-template-columns:1fr}.menu{display:none}}
`


// Thème de la requête en cours (cookie « theme »). Le rendu est synchrone : une variable de module suffit.
let reqTheme = 'light'

function navBar({ sessionUser, cartCount }) {
  return `<nav><div class="wrap">
  <a class="logo" href="/"><i>🛍️</i> shop.lab</a>
  <div class="menu"><a href="/#catalogue">Catalogue</a><a href="/#panier">Mon panier</a><a href="/cookies">Labo cookies</a><a href="/admin/">Espace admin</a></div>
  <div class="grow"></div>
  ${
    sessionUser
      ? `<div class="user"><span class="avatar">${esc(sessionUser[0].toUpperCase())}</span>${esc(sessionUser)}</div><a class="btn" href="/logout">Se déconnecter</a>`
      : `<a class="btn" href="/login">Se connecter</a>`
  }
  <a class="btn primary" href="/#panier">🛒 Panier <span class="badge" style="background:#fff;color:#4338ca">${cartCount}</span></a>
  <a class="btn ghost" href="/preferences?theme=${reqTheme === 'dark' ? 'light' : 'dark'}" id="themeBtn" title="Changer d'apparence (clair / sombre)">${reqTheme === 'dark' ? '☀️' : '🌙'}</a>
</div></nav>`
}

function page({ cartId, cart, sessionUser, cookiesReceived }) {
  const total = cart.reduce((s, a) => s + a.prix, 0)

  const cards = PRODUCTS.map(
    (p) => `
    <article class="card">
      <div class="thumb" style="background:linear-gradient(135deg,${p.from}33,${p.to}22)">
        ${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}${
          deletedImages.has(p.id)
            ? '<span style="font-size:13px;color:var(--muted)">🗑️ Image supprimée</span>'
            : `<img src="/images/${p.id}.svg" alt="${esc(p.nom)}" style="width:100%;height:100%;object-fit:cover">`
        }
      </div>
      <div class="info">
        <div><b>${esc(p.nom)}</b><span class="stars">★★★★★ <span style="color:var(--subtle)">(${40 + p.nom.length * 3})</span></span><span class="price">${eur(p.prix)}</span></div>
        <a class="buy" href="/panier/ajouter?p=${p.id}">Ajouter</a>
      </div>
    </article>`
  ).join('')

  const cartLines = cart.length
    ? cart
        .map(
          (a, i) => `
      <div class="line">
        <div class="l"><span class="e">${esc(a.emoji)}</span><div><div>${esc(a.nom)}</div><div class="x" style="color:var(--muted)">${eur(a.prix)}</div></div></div>
        <a class="x" href="/panier/retirer?i=${i}" title="Retirer">✕</a>
      </div>`
        )
        .join('') +
      `<div class="total"><span>Total</span><span>${eur(total)}</span></div>
       <p style="margin:14px 0 0"><a class="btn ghost" href="/panier/vider">Vider le panier</a></p>`
    : `<div class="empty">Votre panier est vide. Ajoutez un article depuis le catalogue.</div>`

  const known = {
    cart_id: { http: false, note: 'SameSite=Lax · lisible par JavaScript' },
    session: { http: true, note: 'HttpOnly · SameSite=Strict · invisible en JavaScript' }
  }
  const received = Object.entries(cookiesReceived)
  const cookieCards = received.length
    ? received
        .map(([name, value]) => {
          const k = known[name]
          return `
      <div class="ck">
        <div class="n">${esc(name)} ${
          k ? (k.http ? '<span class="pill ok">HttpOnly</span>' : '<span class="pill warn">lisible en JS</span>') : '<span class="pill off">inconnu</span>'
        }</div>
        <div class="v">${esc(value)}</div>
        ${k ? `<div class="v" style="color:var(--subtle)">${esc(k.note)}</div>` : ''}
      </div>`
        })
        .join('')
    : `<div class="empty">Aucun cookie reçu : c'est votre première visite. Rechargez la page, le navigateur renverra <code>cart_id</code>.</div>`

  return `<!DOCTYPE html><html lang="fr" data-theme="${reqTheme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>shop.lab — Boutique en ligne</title><style>${CSS}</style></head><body>
${navBar({ sessionUser, cartCount: cart.length })}

<main class="wrap">
  <section class="hero">
    <div>
      <span class="eyebrow">Nouvelle collection</span>
      <h1>Des essentiels bien pensés, <span>livrés chez vous.</span></h1>
      <p>Sneakers, audio, accessoires : une sélection d'articles de qualité, livraison offerte dès 60 € et retours gratuits sous 30 jours.</p>
      <a class="btn primary" href="#catalogue">Découvrir le catalogue</a>
      <a class="btn ghost" href="#panier">Voir mon panier</a>
    </div>
    <div class="art"><div>👟</div><div>🎧</div><div>⌚</div><div>🎒</div></div>
  </section>

  <div class="perks">
    <div class="perk"><span class="i">🚚</span><div><b>Livraison offerte</b>dès 60 € d'achat</div></div>
    <div class="perk"><span class="i">↩️</span><div><b>Retours gratuits</b>sous 30 jours</div></div>
    <div class="perk"><span class="i">🔒</span><div><b>Paiement sécurisé</b>cartes et virement</div></div>
    <div class="perk"><span class="i">💬</span><div><b>Support 7j/7</b>réponse sous 24 h</div></div>
  </div>

  <h2 id="catalogue">Catalogue <small>${PRODUCTS.length} articles</small></h2>
  <div class="grid">${cards}</div>

  <h2 id="panier">Mon panier <small>${cart.length} article(s)${sessionUser ? ' · compte ' + esc(sessionUser) : ' · invité'}</small></h2>
  <div class="cartwrap">
    <div class="panel">${cartLines}</div>
    <div class="panel sum">
      <h3>Récapitulatif</h3>
      <div class="row"><span>Sous-total</span><span>${eur(total)}</span></div>
      <div class="row"><span>Livraison</span><span>${total === 0 ? '—' : total >= 60 ? 'Offerte' : eur(4.9)}</span></div>
      <div class="row t"><span>Total</span><span>${eur(total === 0 ? 0 : total >= 60 ? total : total + 4.9)}</span></div>
      <a class="btn primary" href="${cart.length ? '#panier' : '#catalogue'}">${cart.length ? 'Passer la commande' : 'Voir le catalogue'}</a>
      ${sessionUser ? '' : '<p class="sub" style="margin:12px 0 0">Connectez-vous pour retrouver ce panier sur votre compte.</p>'}
    </div>
  </div>

  <details class="dev">
    <summary>🧰 Outils développeur — cookies échangés avec ce serveur</summary>
    <div class="inner">
      <p class="sub">Panier n°<code>${esc(cartId)}</code> : le contenu est stocké côté serveur, seul l'identifiant voyage dans le cookie <code>cart_id</code>. En-tête <code>Cookie</code> reçu pour cette page :</p>
      ${cookieCards}
      <div class="js">
        Ce que le JavaScript de la page peut lire (<code>document.cookie</code>) :
        <pre id="jsck">…</pre>
        <span style="color:var(--subtle)">Le cookie <code>session</code> n'y apparaît jamais : c'est l'effet de <b>HttpOnly</b>.</span>
      </div>
    </div>
  </details>
</main>
<footer><div class="wrap cols"><span><b>shop.lab</b> · Boutique en ligne</span><span>Livraison · Retours · CGV · Confidentialité · Cookies</span><span>© 2026 shop.lab</span></div></footer>
<script>document.getElementById('jsck').textContent = document.cookie || '(aucun cookie lisible)'</script>
</body></html>`
}


// ---------------------------------------------------------------------------
// Labo cookies : poser, observer et supprimer des cookies à la demande.
// ---------------------------------------------------------------------------
const PRESETS = [
  { t: 'Cookie de session', d: 'Sans Max-Age ni Expires : disparaît à la fermeture du navigateur.', q: 'name=ck_session&value=abc123' },
  { t: 'Cookie persistant (60 s)', d: 'Max-Age=60 : survit à un rechargement, expire tout seul après une minute.', q: 'name=ck_persistant&value=60s&maxAge=60' },
  { t: 'Expire dans 10 s', d: 'Pour voir un cookie disparaître du panneau Cookies pendant que tu regardes.', q: 'name=ck_ephemere&value=10s&maxAge=10' },
  { t: 'HttpOnly', d: "Invisible pour document.cookie, mais bien renvoyé au serveur.", q: 'name=ck_httponly&value=secret&maxAge=3600&httpOnly=1' },
  { t: 'SameSite=Strict', d: "Jamais envoyé lors d'une navigation venant d'un autre site.", q: 'name=ck_strict&value=1&maxAge=3600&sameSite=Strict' },
  { t: 'SameSite=None + Secure', d: "Autorisé en contexte tiers, mais exige HTTPS : sur ce site HTTP un navigateur strict le refuse.", q: 'name=ck_none&value=1&maxAge=3600&sameSite=None&secure=1' },
  { t: 'Path=/admin', d: "Envoyé UNIQUEMENT aux URL commençant par /admin. Visite / puis /admin/ pour comparer.", q: 'name=ck_admin&value=ok&maxAge=3600&path=/admin' },
  { t: 'Domain refusé (autre-site.lab)', d: "Un site ne peut pas poser un cookie pour un autre domaine : le navigateur l'ignore.", q: 'name=ck_domaine&value=x&maxAge=3600&domain=autre-site.lab' },
  { t: 'Domain=shop.lab', d: "Cookie de domaine explicite (valable aussi pour les sous-domaines).", q: 'name=ck_domaine_ok&value=x&maxAge=3600&domain=shop.lab' }
]

const NAME_RE = /^[A-Za-z0-9_-]{1,40}$/
const VALUE_RE = /^[A-Za-z0-9_.~ -]{0,100}$/
const PATH_RE = /^\/[A-Za-z0-9_./-]{0,60}$/
const DOMAIN_RE = /^[a-z0-9.-]{1,60}$/

/** Construit l'en-tête Set-Cookie à partir de paramètres validés (aucune injection d'en-tête possible). */
function buildSetCookie(q) {
  const name = String(q.name ?? '')
  const value = String(q.value ?? '')
  if (!NAME_RE.test(name)) return { error: 'Nom invalide (lettres, chiffres, _ et - ; 40 max).' }
  if (!VALUE_RE.test(value)) return { error: 'Valeur invalide (lettres, chiffres, espace, . _ ~ - ; 100 max).' }
  const parts = [`${name}=${encodeURIComponent(value)}`]
  parts.push(`Path=${q.path ? q.path : '/'}`)
  if (q.path && !PATH_RE.test(String(q.path))) return { error: 'Path invalide (doit commencer par /).' }
  if (q.maxAge !== undefined && q.maxAge !== '') {
    const n = Number(q.maxAge)
    if (!Number.isInteger(n) || n < 0 || n > 31536000) return { error: 'Max-Age invalide (0 à 31 536 000 secondes).' }
    parts.push(`Max-Age=${n}`)
  }
  if (q.domain) {
    if (!DOMAIN_RE.test(String(q.domain))) return { error: 'Domain invalide.' }
    parts.push(`Domain=${q.domain}`)
  }
  if (q.sameSite) {
    if (!['Lax', 'Strict', 'None'].includes(q.sameSite)) return { error: 'SameSite invalide.' }
    parts.push(`SameSite=${q.sameSite}`)
  }
  if (q.httpOnly) parts.push('HttpOnly')
  if (q.secure) parts.push('Secure')
  return { header: parts.join('; ') }
}

function labPage({ cookies, cart, sessionUser, sent, error, visits }) {
  const rows = Object.entries(cookies)
  const received = rows.length
    ? `<table class="t"><tr><th>Nom</th><th>Valeur</th></tr>${rows
        .map(([n, v]) => `<tr><td><code>${esc(n)}</code></td><td style="font-family:ui-monospace,monospace;word-break:break-all">${esc(v)}</td></tr>`)
        .join('')}</table>`
    : '<div class="empty">Aucun cookie reçu pour cette requête. Pose-en un avec un des modèles ci-dessus.</div>'
  const presets = PRESETS.map((p) => {
    const r = buildSetCookie(Object.fromEntries(new URLSearchParams(p.q)))
    return `<a class="p" href="/cookies/set?${p.q}"><b>${esc(p.t)}</b><span>${esc(p.d)}</span><code>Set-Cookie: ${esc(r.header)}</code></a>`
  }).join('')
  return `<!DOCTYPE html><html lang="fr" data-theme="${reqTheme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Labo cookies — shop.lab</title><style>${CSS}</style></head><body>
${navBar({ sessionUser, cartCount: cart.length })}
<main class="wrap">
  <section class="hero" style="padding:32px 36px">
    <span class="eyebrow">Laboratoire</span>
    <h1 style="font-size:34px">Labo <span>cookies</span></h1>
    <p>Chaque bouton ci-dessous demande au serveur d'envoyer un en-tête <code>Set-Cookie</code> précis. Ouvre le panneau <b>Cookies</b> de NetLens (et l'inspecteur Réseau) pour voir le cookie apparaître avec ses attributs.</p>
  </section>

  ${error ? `<div class="sent" style="border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.08)">⚠ ${esc(error)}</div>` : ''}
  ${sent ? `<div class="sent">✅ Le serveur vient d'envoyer :<code>Set-Cookie: ${esc(sent)}</code><span style="color:var(--muted)">Regarde la réponse <b>302</b> de <code>/cookies/set</code> dans l'inspecteur : l'en-tête y est. Le navigateur le stocke, puis le renvoie dans l'en-tête <code>Cookie</code> des requêtes suivantes (tableau plus bas).</span></div>` : ''}

  <h2>1. Modèles prêts à l'emploi <small>un clic = un cookie</small></h2>
  <div class="pre">${presets}</div>

  <h2>2. Fabriquer son propre cookie</h2>
  <div class="panel">
    <form class="f" action="/cookies/set" method="get">
      <label>Nom<input name="name" value="mon_cookie" required></label>
      <label>Valeur<input name="value" value="bonjour"></label>
      <label>Max-Age (s)<input name="maxAge" placeholder="vide = session"></label>
      <label>Path<input name="path" placeholder="/"></label>
      <label>Domain<input name="domain" placeholder="(vide)"></label>
      <label>SameSite<select name="sameSite"><option value="">(non précisé)</option><option>Lax</option><option>Strict</option><option>None</option></select></label>
      <label class="c"><input type="checkbox" name="httpOnly" value="1"> HttpOnly</label>
      <label class="c"><input type="checkbox" name="secure" value="1"> Secure</label>
      <button class="btn primary" type="submit">Poser le cookie</button>
    </form>
  </div>

  <h2>3. Autres expériences</h2>
  <div class="pre">
    <a class="p" href="/visits"><b>Compteur de visites</b><span>Un cookie <code>visits</code> compte tes passages : l'état est stocké CHEZ le client, pas sur le serveur. Visites : <b>${visits}</b></span></a>
    <a class="p" href="/admin/"><b>Page /admin/</b><span>Compare avec le cookie <code>ck_admin</code> (Path=/admin) : il n'est envoyé qu'ici.</span></a>
    <a class="p" href="/preferences?theme=${reqTheme === 'dark' ? 'light' : 'dark'}"><b>Changer le thème</b><span>Pose un cookie <code>theme</code> d'un an : le serveur adapte la page à ta préférence.</span></a>
    <a class="p" href="/login?user=alice"><b>Se connecter (alice)</b><span>Pose <code>session</code> (HttpOnly + Strict). Va voir qu'il manque dans <code>document.cookie</code>.</span></a>
    <a class="p" href="/cookies/clear"><b>Tout supprimer</b><span>Renvoie <code>Max-Age=0</code> pour chaque cookie reçu : le navigateur les efface.</span></a>
    <a class="p" href="/cookies/echo"><b>Écho JSON</b><span>Ce que le serveur voit dans l'en-tête <code>Cookie</code>, en JSON.</span></a>
  </div>

  <h2>4. Cookie tiers (pixel de pistage)</h2>
  <div class="panel">
    <p class="sub">Cette image 1×1 est chargée depuis <code>localhost:8083</code> alors que la page vient de <code>shop.lab</code> : pour le navigateur ce sont deux sites différents, donc le cookie <code>tracker_id</code> est <b>tiers</b>. Active « Bloquer les cookies tiers » dans le panneau Cookies de NetLens puis recharge : il disparaît.</p>
    <img src="http://localhost:8083/pixel.gif" width="1" height="1" alt="" style="opacity:.01">
    <span class="pill off">pixel chargé depuis localhost:8083</span>
  </div>

  <h2>5. Ce que le serveur a reçu <small>en-tête Cookie de cette requête</small></h2>
  <div class="panel">${received}
    <div class="js">Ce que <code>document.cookie</code> peut lire dans cette page :<pre id="jsck">…</pre>
    <span style="color:var(--subtle)">Les cookies HttpOnly n'y figurent jamais ; ceux avec un autre Path non plus.</span></div>
  </div>

  <div class="hint">💡 <b>Scénario conseillé :</b> (1) « Tout supprimer ». (2) Pose « Expire dans 10 s » et « HttpOnly ». (3) Compare le panneau Cookies de NetLens, <code>document.cookie</code> ci-dessus et le tableau serveur. (4) Attends 10 s et recharge : le cookie a disparu.</div>
</main>
<footer>shop.lab · Labo cookies · aucune donnée réelle</footer>
<script>document.getElementById('jsck').textContent = document.cookie || '(aucun cookie lisible)'</script>
</body></html>`
}

function adminPage({ cookies, cart, sessionUser }) {
  const has = 'ck_admin' in cookies
  return `<!DOCTYPE html><html lang="fr" data-theme="${reqTheme}"><head><meta charset="utf-8"><title>/admin — shop.lab</title><style>${CSS}</style></head><body>
${navBar({ sessionUser, cartCount: cart.length })}
<main class="wrap" style="padding-top:30px"><div class="panel"><h3>Zone /admin</h3>
<p class="sub">Les cookies avec <code>Path=/admin</code> ne sont envoyés qu'à cette zone.</p>
<p>${has ? '✅ Le cookie <code>ck_admin</code> a bien été reçu ici.' : '❌ Cookie <code>ck_admin</code> absent. Pose-le depuis le <a href="/cookies" style="color:var(--cyan)">Labo cookies</a> (modèle « Path=/admin »), puis reviens.'}</p>
<p class="sub">Cookies reçus : ${Object.keys(cookies).map((n) => `<code>${esc(n)}</code>`).join(' ') || 'aucun'}</p>
<a class="btn" href="/cookies">← Labo cookies</a></div></main></body></html>`
}

// 1×1 GIF transparent
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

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
  const anonCart = carts.get(cartId) ?? []
  carts.set(cartId, anonCart)

  const sessionUser = cookies.session ? sessions.get(cookies.session) : null
  // Connecté : le panier appartient au COMPTE (stocké côté serveur sous le nom d'utilisateur),
  // il survit à la déconnexion et se retrouve depuis un autre navigateur.
  // Déconnecté : on retombe sur le panier anonyme, identifié par le seul cookie cart_id.
  if (sessionUser && !userCarts.has(sessionUser)) userCarts.set(sessionUser, [])
  const cart = sessionUser ? userCarts.get(sessionUser) : anonCart

  const redirect = (location) => {
    res.writeHead(302, { Location: location, 'Set-Cookie': setCookies })
    res.end()
  }


  // --- Thème : cookie de préférence --------------------------------------------
  reqTheme = cookies.theme === 'dark' ? 'dark' : 'light'

  const redirectTo = (location, extra = []) => {
    res.writeHead(302, { Location: location, 'Set-Cookie': [...setCookies, ...extra] })
    res.end()
  }

  if (parsed.pathname === '/preferences') {
    const theme = parsed.query.theme === 'light' ? 'light' : 'dark'
    return redirectTo(req.headers.referer && req.headers.referer.startsWith('http') ? new url.URL(req.headers.referer).pathname : '/', [
      `theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`
    ])
  }

  if (parsed.pathname === '/visits') {
    const n = (Number.parseInt(cookies.visits, 10) || 0) + 1
    return redirectTo('/cookies', [`visits=${n}; Path=/; Max-Age=86400; SameSite=Lax`])
  }

  // --- Images des produits : GET / DELETE / restauration ---------------------
  // GET    /images/sneakers.svg  -> 200 (puis 304 si l'ETag est renvoyé) ou 404 si supprimée
  // DELETE /images/sneakers.svg  -> 204 No Content (404 si elle n'existe déjà plus)
  const imgMatch = /^\/images\/([a-z]+)\.svg$/.exec(parsed.pathname)
  if (imgMatch) {
    const prod = PRODUCTS.find((p) => p.id === imgMatch[1])
    const json = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(obj, null, 2))
    }
    if (!prod) return json(404, { erreur: 'Image inconnue', disponibles: PRODUCTS.map((p) => `/images/${p.id}.svg`) })
    if (req.method === 'DELETE') {
      if (deletedImages.has(prod.id)) return json(404, { erreur: 'Image déjà supprimée', image: parsed.pathname })
      deletedImages.add(prod.id)
      res.writeHead(204)
      return res.end()
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (deletedImages.has(prod.id)) return json(404, { erreur: 'Image supprimée', restaurer: 'POST /images/restore' })
      const svg = productSvg(prod)
      const etag = '"' + crypto.createHash('md5').update(svg).digest('hex').slice(0, 12) + '"'
      const headers = { 'Content-Type': 'image/svg+xml', ETag: etag, 'Cache-Control': 'public, max-age=30' }
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers)
        return res.end()
      }
      res.writeHead(200, headers)
      return res.end(req.method === 'HEAD' ? undefined : svg)
    }
    res.writeHead(405, { Allow: 'GET, HEAD, DELETE' })
    return res.end()
  }

  if (parsed.pathname === '/images/restore' && (req.method === 'POST' || req.method === 'GET')) {
    const n = deletedImages.size
    deletedImages.clear()
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify({ restaurees: n }))
  }

  if (parsed.pathname === '/api/images') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify(PRODUCTS.map((p) => ({ url: `/images/${p.id}.svg`, supprimee: deletedImages.has(p.id) })), null, 2))
  }

  if (parsed.pathname === '/pixel.gif') {
    res.writeHead(200, {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store',
      'Set-Cookie': [...setCookies, `tracker_id=${crypto.randomBytes(6).toString('hex')}; Path=/; Max-Age=31536000`]
    })
    return res.end(PIXEL)
  }

  if (parsed.pathname === '/cookies/set') {
    const r = buildSetCookie(parsed.query)
    if (r.error) return redirectTo(`/cookies?error=${encodeURIComponent(r.error)}`)
    return redirectTo(`/cookies?sent=${encodeURIComponent(r.header)}`, [r.header])
  }

  if (parsed.pathname === '/cookies/clear') {
    // Pour supprimer un cookie, on le ré-émet avec Max-Age=0 ; le Path doit correspondre à celui d'origine.
    const kill = []
    for (const name of Object.keys(cookies)) {
      kill.push(`${name}=; Path=/; Max-Age=0`)
      kill.push(`${name}=; Path=/admin; Max-Age=0`)
    }
    return redirectTo('/cookies', kill)
  }

  if (parsed.pathname === '/cookies/echo') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': setCookies })
    return res.end(JSON.stringify({ enTeteCookie: req.headers.cookie ?? null, cookies }, null, 2))
  }

  if (parsed.pathname === '/cookies' || parsed.pathname === '/cookies/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
    return res.end(
      labPage({
        cookies,
        cart,
        sessionUser,
        sent: typeof parsed.query.sent === 'string' ? parsed.query.sent.slice(0, 300) : '',
        error: typeof parsed.query.error === 'string' ? parsed.query.error.slice(0, 200) : '',
        visits: Number.parseInt(cookies.visits, 10) || 0
      })
    )
  }

  if (parsed.pathname === '/admin' || parsed.pathname.startsWith('/admin/')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
    return res.end(adminPage({ cookies, cart, sessionUser }))
  }

  if (parsed.pathname === '/login' && !parsed.query.user) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
    return res.end(`<!doctype html><meta charset="utf-8"><title>Connexion — shop.lab</title><style>${CSS}</style>
<div class="wrap" style="max-width:560px;margin:60px auto"><h1>Se connecter</h1>
<p class="sub">Chaque compte a son propre panier, stocké côté serveur. Le cookie <code>session</code> dit seulement « qui es-tu ». Connecte-toi avec deux comptes successivement et compare les cookies et les paniers.</p>
<div class="pre"><a class="p" href="/login?user=etudiant"><b>etudiant</b></a><a class="p" href="/login?user=alice"><b>alice</b></a><a class="p" href="/login?user=bob"><b>bob</b></a></div></div>`)
  }

  if (parsed.pathname === '/login') {
    const sessionId = crypto.randomBytes(16).toString('hex')
    const who = String(parsed.query.user ?? 'etudiant').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 20) || 'etudiant'
    sessions.set(sessionId, who)
    // Fusion : les articles ajoutés avant connexion (panier anonyme) rejoignent le panier du compte.
    const mine = userCarts.get(who) ?? []
    mine.push(...anonCart.splice(0))
    userCarts.set(who, mine)
    setCookies.push(`session=${sessionId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600`)
    return redirect('/')
  }

  if (parsed.pathname === '/logout') {
    if (cookies.session) sessions.delete(cookies.session)
    setCookies.push('session=; Path=/; HttpOnly; Max-Age=0')
    return redirect('/')
  }

  if (parsed.pathname === '/panier/ajouter') {
    const product = PRODUCTS.find((p) => p.id === parsed.query.p) ?? PRODUCTS[0]
    cart.push({ nom: product.nom, prix: product.prix, emoji: product.emoji, ajouteA: new Date().toISOString() })
    return redirect('/#panier')
  }

  if (parsed.pathname === '/panier/retirer') {
    const i = Number(parsed.query.i)
    if (Number.isInteger(i) && i >= 0 && i < cart.length) cart.splice(i, 1)
    return redirect('/#panier')
  }

  if (parsed.pathname === '/panier/vider') {
    cart.length = 0
    return redirect('/#panier')
  }

  if (parsed.pathname === '/api/panier') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': setCookies })
    res.end(JSON.stringify({ cartId, articles: cart }, null, 2))
    return
  }

  // --- Route inconnue : un vrai 404 (et non la page d'accueil avec un 200) ----
  // Utile pour observer dans NetLens la différence entre 200 et 404 : un
  // serveur qui répond 200 à tout fausse le cache, les liens cassés et le SEO.
  if (parsed.pathname !== '/' && parsed.pathname !== '/index.html') {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
    res.end(`<!DOCTYPE html><html lang="fr" data-theme="${reqTheme}"><head><meta charset="utf-8"><title>404 — shop.lab</title><style>${CSS}</style></head>
<body><main class="wrap" style="text-align:center;padding:12vh 24px">
  <div style="font-size:72px">🧭</div>
  <h1 style="font-size:56px;margin:8px 0;letter-spacing:-.03em">404</h1>
  <p style="color:var(--muted)">La page <code>${esc(parsed.pathname)}</code> n'existe pas sur shop.lab.</p>
  <p><a class="btn primary" href="/">Retour à la boutique</a></p>
  <p style="color:var(--subtle);font-size:13px">Routes valides : <code>/</code> <code>/cookies</code> <code>/admin/</code> <code>/login</code> <code>/logout</code> <code>/panier/ajouter?p=…</code> <code>/api/panier</code></p>
</main></body></html>`)
    return
  }

  // --- Page d'accueil --------------------------------------------------------
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookies })
  res.end(page({ cartId, cart, sessionUser, cookiesReceived: cookies }))
})

server.listen(PORT, () => console.log(`[shop.lab] API de démonstration à l'écoute sur le port ${PORT}`))
