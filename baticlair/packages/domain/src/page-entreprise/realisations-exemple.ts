import type { RealisationPublique } from "./page.js";

/**
 * RÉALISATIONS D'EXEMPLE (Greg, 29 novembre 2026 : « un effet wahou en voyant le site »). Tant qu'une entreprise n'a mis
 * aucun chantier, l'aperçu de son site (éditeur, « Voir mon site ») montre deux ou trois chantiers de son métier, avec de
 * vraies photos libres de droits, chacun marqué « Exemple ». Ils ne sont JAMAIS publiés : ce ne sont pas ses chantiers,
 * les montrer à ses clients serait trompeur. Le premier chantier de l'artisan les remplace tous.
 * Photos : Wikimedia Commons, licence qui autorise l'usage commercial (sources et auteurs dans
 * `docs/photos-par-defaut.md`, « Réalisations d'exemple ») ; fichiers `apps/web/public/site/exemples/<id>[-800].webp|avif`.
 */
export interface ExempleRealisation {
  id: string;
  metier: string;
  titre: string;
  largeur: number;
  hauteur: number;
}

export const REALISATIONS_EXEMPLE: readonly ExempleRealisation[] = [];

const DOSSIER = "/site/exemples";

/** Les exemples du métier principal (rien pour une entreprise de plusieurs métiers sans exemple du premier). */
export function realisationsExemple(metiers: readonly string[]): RealisationPublique[] {
  const metier = metiers.find((m) => REALISATIONS_EXEMPLE.some((e) => e.metier === m));
  if (!metier) return [];
  return REALISATIONS_EXEMPLE.filter((e) => e.metier === metier).map((e) => ({
    id: `exemple:${e.id}`,
    titre: e.titre,
    exemple: true,
    photos: [
      {
        id: `exemple:${e.id}`,
        legende: null,
        largeur: e.largeur,
        hauteur: e.hauteur,
        variantes: [
          { largeur: 800, avif: `${DOSSIER}/${e.id}-800.avif`, webp: `${DOSSIER}/${e.id}-800.webp` },
          { largeur: Math.min(1920, e.largeur), avif: `${DOSSIER}/${e.id}.avif`, webp: `${DOSSIER}/${e.id}.webp` },
        ],
        partage: null,
      },
    ],
  }));
}
