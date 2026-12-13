import { isIP } from 'node:net'

/**
 * Valide une cible DNS saisie par l'utilisateur : soit une adresse IP (on
 * fera une résolution inverse), soit un nom de domaine syntaxiquement correct
 * (étiquettes de 1 à 63 caractères alphanumériques ou tiret, 253 au total).
 */
export function isValidDnsTarget(target: string): boolean {
  if (isIP(target) !== 0) return true
  if (target.length === 0 || target.length > 253) return false
  return /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*\.?$/i.test(target)
}

