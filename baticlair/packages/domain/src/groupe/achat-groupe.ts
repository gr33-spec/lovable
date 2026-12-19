
import { SEUIL_ANONYMAT_DEFAUT } from "./regroupements.js";
import { phraseCarteGroupe } from "./ton.js";

/* ------------------------------------------------------------------------------- la carte (point 8) */

const ETATS_ACHAT_GROUPE = ["seul", "regroupe", "regroupe_total", "consultation", "validation", "offre", "pas_assez", "commande", "desiste", "sorti", "non_commande", "retire"] as const;
type EtatAchatGroupe = (typeof ETATS_ACHAT_GROUPE)[number];

export interface EtatCarte {
  etat: EtatAchatGroupe;
  /** La phrase de l'état, en clair (une seule à la fois). */
  titre: string;
  /** La date clé affichée. */
  dateCle: string | null;
  /** « On te prévient dès qu'il y a du nouveau. » tant que rien n'est à faire. */
  sousTitre: string | null;
}

const jourFr = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d).replace(/^1 /, "1er ");
const PREVIENT = "On te prévient dès qu'il y a du nouveau.";

/**
 * L'état d'une participation, tel que l'artisan le lit : jamais un nom, jamais une commune ; le nombre d'entreprises sans
 * chiffre sous le seuil ; le total seulement à partir du seuil d'anonymat.
 */
export function etatCarte(
  a: { statut: string; clotureLe: Date | null; reponseAvantLe: Date | null; entreprises: number; total: string | null },
  b: { statut: string },
  seuilAnonymat = SEUIL_ANONYMAT_DEFAUT,
): EtatCarte {
  if (b.statut === "retire") return { etat: "retire", titre: "Tu t'es retiré de cet achat groupé", dateCle: null, sousTitre: null };
  if (b.statut === "desiste") return { etat: "desiste", titre: "Tu t'es désisté de cet achat groupé", dateCle: null, sousTitre: null };
  if (b.statut === "sorti") return { etat: "sorti", titre: "Tu es sorti de cet achat groupé", dateCle: null, sousTitre: null };
  if (b.statut === "non_commande") return { etat: "non_commande", titre: "Commande pas passée à temps", dateCle: null, sousTitre: null };
  if (b.statut === "accepte") return { etat: "commande", titre: "Commandé", dateCle: null, sousTitre: "Ton bon de commande est parti chez le négoce." };
  if (a.statut === "pas_assez") return { etat: "pas_assez", titre: "Pas assez de volume cette fois", dateCle: null, sousTitre: "Envoie ta demande à tes négoces en un clic : rien n'est perdu." };
  if (a.statut === "offre_recue" || a.statut === "publie") return { etat: "offre", titre: "Offre reçue", dateCle: null, sousTitre: "Compare et commande si ça te va." };
  // Achat groupé par métier (27 octobre 2026) : à l'échéance, l'admin vérifie les offres avant de les publier.
  if (a.statut === "validation") return { etat: "validation", titre: "Offres reçues, vérification en cours", dateCle: null, sousTitre: PREVIENT };
  if (a.statut === "consultation")
    return { etat: "consultation", titre: `Négoces consultés, réponse le ${a.reponseAvantLe ? jourFr(a.reponseAvantLe) : "bientôt"}`, dateCle: a.reponseAvantLe ? jourFr(a.reponseAvantLe) : null, sousTitre: PREVIENT };
  const cloture = a.clotureLe ? jourFr(a.clotureLe) : null;
  // Greg, 1er novembre 2026 : « Ne plus afficher « Seul jusqu'au… » ».
  if (a.entreprises <= 1) return { etat: "seul", titre: `Inscriptions ouvertes jusqu'au ${cloture ?? "…"}`, dateCle: cloture, sousTitre: PREVIENT };
  // Lot final (ton) : « 7 artisans du secteur · 3 200 pièces au total », le nombre seulement à partir du seuil d'anonymat.
  if (a.entreprises >= seuilAnonymat && a.total) return { etat: "regroupe_total", titre: phraseCarteGroupe(a.entreprises, a.total, seuilAnonymat), dateCle: cloture, sousTitre: PREVIENT };
  return { etat: "regroupe", titre: "Avec d'autres artisans du secteur", dateCle: cloture, sousTitre: PREVIENT };
}

/* -------------------------------------------------------------------------------------- les alertes (point 2) */

const REGLAGES_ALERTES = ["toutes", "resume", "aucune"] as const;
export type ReglageAlertes = (typeof REGLAGES_ALERTES)[number];

/* -------------------------------------------------------------------------- l'anti-fraude (point 9) */

/** Les codes d'activité du bâtiment (section F de la NAF : 41, 42, 43). */
export const estActiviteBatiment = (naf: string | null | undefined) => !!naf && /^4[123]\./.test(naf.trim());
/** Le commerce de gros de matériaux : un négoce ne s'inscrit pas comme artisan. */
export const estCommerceDeGros = (naf: string | null | undefined) => !!naf && /^(46\.|47\.52)/.test(naf.trim());
export const PHRASE_ACTIVITE_REFUSEE = "Les achats groupés sont réservés aux entreprises du bâtiment (code d'activité 41, 42 ou 43).";
