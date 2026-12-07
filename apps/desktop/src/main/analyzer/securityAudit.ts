import type { SecurityAuditResult, SecurityGrade, SecurityHeaderCheck } from '@shared/types'

/**
 * Audit des en-têtes de sécurité HTTP, inspiré des recommandations OWASP
 * Secure Headers. Chaque en-tête absent coûte des points ; la note finale
 * est convertie en lettre A-F, comme un bulletin scolaire — pratique pour
 * une présentation devant un jury.
 */

interface HeaderCheckDef {
  header: string
  weight: number
  validate: (value: string) => boolean
  explanation: string
}

const CHECKS: HeaderCheckDef[] = [
  {
    header: 'strict-transport-security',
    weight: 20,
    validate: (v) => /max-age=\d+/.test(v),
    explanation:
      'HSTS force le navigateur à toujours utiliser HTTPS pour ce domaine, même si l\'utilisateur tape http://'
  },
  {
    header: 'content-security-policy',
    weight: 25,
    validate: (v) => v.trim().length > 0,
    explanation:
      "La CSP restreint les sources de scripts/styles/images autorisées, ce qui atténue fortement les attaques XSS"
  },
  {
    header: 'x-frame-options',
    weight: 15,
    validate: (v) => /deny|sameorigin/i.test(v),
    explanation: "Empêche la page d'être affichée dans une <iframe> d'un autre site (anti clickjacking)"
  },
  {
    header: 'x-content-type-options',
    weight: 15,
    validate: (v) => /nosniff/i.test(v),
    explanation:
      "Empêche le navigateur de deviner un type MIME différent de celui déclaré (anti injection de script via upload)"
  },
  {
    header: 'referrer-policy',
    weight: 15,
    validate: (v) => v.trim().length > 0,
    explanation: "Contrôle les informations envoyées dans l'en-tête Referer lors d'un clic sortant"
  },
  {
    header: 'permissions-policy',
    weight: 10,
    validate: (v) => v.trim().length > 0,
    explanation: "Restreint l'accès à des API sensibles du navigateur (caméra, géolocalisation...)"
  }
]

function gradeFromScore(score: number): SecurityGrade {
  if (score >= 90) return 'A'
  if (score >= 75) return 'B'
  if (score >= 55) return 'C'
  if (score >= 35) return 'D'
  return 'F'
}

export function auditSecurityHeaders(headers: Record<string, string>): SecurityAuditResult {
  let score = 0
  const checks: SecurityHeaderCheck[] = CHECKS.map((def) => {
    const value = headers[def.header] ?? null
    const ok = value !== null && def.validate(value)
    if (ok) score += def.weight
    return { header: def.header, present: value !== null, value, ok, explanation: def.explanation }
  })

  const missing = checks.filter((c) => !c.ok).map((c) => c.header)

  return {
    grade: gradeFromScore(score),
    score,
    checks,
    apacheSnippet: buildApacheSnippet(missing),
    nginxSnippet: buildNginxSnippet(missing)
  }
}

function buildApacheSnippet(missingHeaders: string[]): string {
  const lines = ['<IfModule mod_headers.c>']
  if (missingHeaders.includes('strict-transport-security')) {
    lines.push('  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"')
  }
  if (missingHeaders.includes('content-security-policy')) {
    lines.push("  Header always set Content-Security-Policy \"default-src 'self'\"")
  }
  if (missingHeaders.includes('x-frame-options')) {
    lines.push('  Header always set X-Frame-Options "SAMEORIGIN"')
  }
  if (missingHeaders.includes('x-content-type-options')) {
    lines.push('  Header always set X-Content-Type-Options "nosniff"')
  }
  if (missingHeaders.includes('referrer-policy')) {
    lines.push('  Header always set Referrer-Policy "strict-origin-when-cross-origin"')
  }
  if (missingHeaders.includes('permissions-policy')) {
    lines.push('  Header always set Permissions-Policy "geolocation=(), camera=()"')
  }
  lines.push('</IfModule>')
  return lines.length > 2 ? lines.join('\n') : '# Tous les en-têtes recommandés sont déjà présents 🎉'
}

function buildNginxSnippet(missingHeaders: string[]): string {
  const lines: string[] = []
  if (missingHeaders.includes('strict-transport-security')) {
    lines.push('add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;')
  }
  if (missingHeaders.includes('content-security-policy')) {
    lines.push("add_header Content-Security-Policy \"default-src 'self'\" always;")
  }
  if (missingHeaders.includes('x-frame-options')) {
    lines.push('add_header X-Frame-Options "SAMEORIGIN" always;')
  }
  if (missingHeaders.includes('x-content-type-options')) {
    lines.push('add_header X-Content-Type-Options "nosniff" always;')
  }
  if (missingHeaders.includes('referrer-policy')) {
    lines.push('add_header Referrer-Policy "strict-origin-when-cross-origin" always;')
  }
  if (missingHeaders.includes('permissions-policy')) {
    lines.push('add_header Permissions-Policy "geolocation=(), camera=()" always;')
  }
  return lines.length > 0 ? lines.join('\n') : '# Tous les en-têtes recommandés sont déjà présents 🎉'
}
