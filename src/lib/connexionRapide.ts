/**
 * Connexion rapide — développement local uniquement.
 *
 * Les comptes viennent de VITE_CONNEXION_RAPIDE, à renseigner dans
 * `.env.development.local` (ignoré par git, et lu par Vite en `npm run dev`
 * seulement). Hors développement, la liste est toujours vide : ni les boutons
 * ni les identifiants n'entrent dans le build de production.
 */
export interface CompteRapide {
  role: string
  nom?: string
  telephone: string
  motDePasse: string
}

export function comptesRapides(): CompteRapide[] {
  if (!import.meta.env.DEV) return []
  try {
    const brut = JSON.parse(import.meta.env.VITE_CONNEXION_RAPIDE || '[]')
    return Array.isArray(brut)
      ? brut.filter((c): c is CompteRapide => !!c && typeof c.telephone === 'string' && typeof c.motDePasse === 'string')
      : []
  } catch {
    console.warn('VITE_CONNEXION_RAPIDE illisible : attendu un tableau JSON.')
    return []
  }
}
