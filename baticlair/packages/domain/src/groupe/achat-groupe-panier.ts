

/**
 * L'ACHAT GROUPÉ PAR MÉTIER (Greg, 27 octobre 2026, 2e message : « Feu vert, avec des changements importants ») : du code
 * pur. Un achat groupé = un métier + une zone + une période ; il contient un panier de lignes (chaque ligne : une référence
 * du catalogue confirmée par l'artisan, sa quantité). L'artisan s'engage ; le négoce répond ligne par ligne ; chaque
 * artisan est comparé sur SES lignes ; l'admin valide avant de publier ; puis Mobiiz s'efface.
 */

const JOUR = 86_400_000;
const DELAI_COMMANDE_JOURS_DEFAUT = 5;

/* --------------------------------------------------------------------------- le métier et le titre (A1) */

/** Le libellé court du métier d'un achat groupé (une famille groupable). */
const LIBELLES_METIER_ACHAT: Readonly<Record<string, string>> = { couverture: "Couverture", charpente: "Charpente", second_oeuvre: "Second œuvre" };
export const libelleMetier = (famille: string) => LIBELLES_METIER_ACHAT[famille] ?? famille.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const commandeAvantLe = (publieLe: Date, delaiCommandeJours = DELAI_COMMANDE_JOURS_DEFAUT) => new Date(publieLe.getTime() + delaiCommandeJours * JOUR);
export const exclu = (fin: Date | null, maintenant: Date) => !!fin && fin.getTime() > maintenant.getTime();

/**
 * S'engager dans un achat groupé : TOUJOURS PERMIS (Greg, 30 octobre 2026, décision 1 : « achats groupés gratuits ») ; plus
 * de « premier offert » ni d'abonnement demandé. L'engagement lui-même (commander ses quantités chez le moins cher) ne change
 * pas. Les paramètres restent, pour les appels existants.
 */
export function droitAchatGroupe(_a: { abonne: boolean; engagementsPasses: number }): { ok: boolean; offert: boolean; phrase: string | null } {
  return { ok: true, offert: false, phrase: null };
}

/**
 * « 2 400 ardoises », arrondi par tranche quand il y a moins de `seuil` entreprises (« plus de 2 000 ardoises ») : un total
 * fait d'une ou deux entreprises ne doit jamais redonner la quantité exacte d'un concurrent.
 */
export function tranche(n: number): number {
  if (n < 10) return Math.floor(n);
  const pas = 10 ** Math.floor(Math.log10(n));
  return Math.floor(n / pas) * pas;
}
