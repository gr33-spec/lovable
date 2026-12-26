import { z } from "zod";
import { BADGE_OFFRE_LANCEMENT, MOIS_FACTURES_A_L_ANNEE, OFFRES, PHRASE_PRIX_GARANTI, PRO_MAX_PROPOSE, prixProHt, TARIFS, type TarifPro } from "../groupe/tarifs.js";

/**
 * RÈGLE CHANGÉE (Greg, 15 novembre 2026) : les deux formules payantes sont PRO (29 € HT par mois, 290 € HT par an) et
 * PRO MAX (49 € HT par mois, 490 € HT par an) ; de Pro, l'artisan passe à Pro Max à tout moment, au prorata
 * (`prorataVersProMax`). Les anciens abonnements « essentiel », « mensuel » et « annuel » de la prévisualisation comptent
 * comme Pro (`formuleDe`). Avant : Essentiel 19,90 € et Pro 39,90 €. Ce qui suit est l'historique.
 *
 * RÈGLE CHANGÉE (Greg, 30 octobre 2026, réponses aux six décisions) : DEUX FORMULES MENSUELLES, sans engagement, ESSENTIEL
 * (19,90 € HT par mois) et PRO (39,90 € HT par mois), qui ne donnent que des outils IA de plus (les achats groupés sont
 * gratuits, `offres.ts`) ; plus d'annuel. D'Essentiel, l'artisan passe à Pro à tout moment, au prorata (`prorataVersPro`).
 * Les anciens abonnements « mensuel » et « annuel » de la prévisualisation comptent comme Essentiel (`formuleDe`) ; le
 * rappel de renouvellement ne vaut plus que pour un ancien annuel. Ce qui suit est l'historique.
 *
 * L'ABONNEMENT ARTISAN (Greg, 24 octobre 2026) : les négoces sont gratuits ; l'artisan choisit entre DEUX FORMULES
 * (Greg, 24 octobre 2026, changement de prix) : le MENSUEL, 49 € HT par mois sans engagement, et l'ANNUEL, 348 € HT par
 * an payé en une fois (29 € par mois, -40 %), renouvelé chaque année avec un rappel 30 jours avant ; les deux se
 * résilient avec effet en fin de période payée, sans remboursement au prorata. Du mensuel, l'artisan passe à l'annuel à
 * tout moment, au prorata (`prorataVersAnnuel`). Essai gratuit de l'inscription jusqu'à 30 jours après les
 * résultats de son premier cycle ; s'il ne dépose rien, 60 jours au plus après l'inscription. Prix et durées se règlent
 * dans l'admin (`ReglagesAbonnement`, gardés en base). Ce fichier ne fait que des calculs : aucune date « maintenant »
 * cachée, aucun appel extérieur. Le paiement (simulé ou Stripe) envoie ses événements à l'API, qui tient l'`EtatPaiement`.
 */

export const reglagesAbonnementSchema = z.object({
  /**
   * L'OFFRE DE LANCEMENT EN COURS (Greg, 28 novembre 2026) : l'interrupteur de l'admin. Allumée, un nouvel abonné Pro paie
   * 19,90 € HT par mois (199 € par an) ; coupée, 29,90 € (299 €). Les abonnés existants gardent toujours leur prix.
   */
  offreLancement: z.boolean().default(true),
  /**
   * Le prix de PRO HT d'un NOUVEL abonnement, en centimes par mois. RÈGLE CHANGÉE (28 novembre 2026) : il n'est plus réglé
   * à la main ; il suit l'offre de lancement (`appliquerOffre`) pour rester celui des prix Stripe.
   */
  prixMensuelProHtCentimes: z.number().int().min(100).max(100_000).default(Math.round(OFFRES.pro.prixHt * 100)),
  /** Le prix de PRO MAX HT, en centimes par mois (4 900 = 49 €). */
  prixMensuelProMaxHtCentimes: z.number().int().min(100).max(100_000).default(Math.round(OFFRES.promax.prixHt * 100)),
  /** Anciens prix d'Essentiel et de Pro (avant le 15 novembre 2026), gardés pour les réglages déjà enregistrés ; plus lus. */
  prixEssentielHtCentimes: z.number().int().min(100).max(100_000).optional(),
  prixProHtCentimes: z.number().int().min(100).max(100_000).optional(),
  /** Ancien prix du mensuel (avant le 30 octobre 2026), gardé pour les réglages déjà enregistrés ; plus lu. */
  prixHtCentimes: z.number().int().min(100).max(100_000).optional(),
  /** Ancien prix de l'annuel : lu seulement pour le rappel d'un ancien abonnement annuel. */
  prixAnnuelHtCentimes: z.number().int().min(100).max(1_000_000).default(34800),
  /** Le taux de TVA en pour cent (20). */
  tauxTva: z.number().min(0).max(30),
  /** L'essai court jusqu'à N jours après les résultats du premier cycle de l'artisan (30). */
  joursEssaiApresResultats: z.number().int().min(0).max(365),
  /** Sans aucun dépôt, l'essai s'arrête N jours après l'inscription (60). */
  joursEssaiSansDepot: z.number().int().min(1).max(365),
  /** Après un paiement refusé, l'accès reste N jours avec un bandeau (7), puis le paywall. */
  joursGrace: z.number().int().min(0).max(60),
  /** Le rappel de renouvellement de l'annuel part N jours avant l'échéance (30). */
  joursRappelAnnuel: z.number().int().min(1).max(90),
});
export type ReglagesAbonnement = z.infer<typeof reglagesAbonnementSchema>;

export const REGLAGES_ABONNEMENT_DEFAUT: ReglagesAbonnement = { offreLancement: true, prixMensuelProHtCentimes: Math.round(prixProHt("lancement") * 100), prixMensuelProMaxHtCentimes: 4900, prixAnnuelHtCentimes: 34800, tauxTva: 20, joursEssaiApresResultats: 30, joursEssaiSansDepot: 60, joursGrace: 7, joursRappelAnnuel: 30 };

const JOUR = 86_400_000;
const plusJours = (d: Date, n: number) => new Date(d.getTime() + n * JOUR);

/** Les deux formules payantes (15 novembre 2026). */
export const FORMULES = ["pro", "promax"] as const;
export type Formule = (typeof FORMULES)[number];
export const estFormule = (v: unknown): v is Formule => v === "pro" || v === "promax";
/** La formule d'un abonnement enregistré : « promax », sinon Pro (les anciens « essentiel », « mensuel » et « annuel » compris). */
export const formuleDe = (v: unknown): Formule => (v === "promax" ? "promax" : "pro");

/** Le tarif Pro d'un NOUVEL abonnement, selon l'interrupteur de l'admin. */
export const tarifEnCours = (r: Pick<ReglagesAbonnement, "offreLancement">): TarifPro => (r.offreLancement ? "lancement" : "normal");
/** Le prix HT d'un mois de Pro, en centimes, pour un tarif donné (19,90 € ou 29,90 €). */
export const prixProCentimes = (t: TarifPro) => Math.round(prixProHt(t) * 100);
/**
 * Les réglages tels qu'ils s'appliquent : le prix de Pro suit le tarif (celui de l'offre en cours, ou celui qu'un abonné a
 * gardé). Un prix de Pro enregistré à la main avant le 28 novembre 2026 n'est plus lu : il ne pourrait pas être celui de Stripe.
 */
export const appliquerOffre = (r: ReglagesAbonnement, tarif: TarifPro = tarifEnCours(r)): ReglagesAbonnement => ({ ...r, prixMensuelProHtCentimes: prixProCentimes(tarif) });

/** Le prix HT d'un mois de la formule, en centimes. */
export const prixDeFormule = (f: Formule, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => (f === "promax" ? r.prixMensuelProMaxHtCentimes : r.prixMensuelProHtCentimes);

/**
 * MENSUEL OU ANNUEL (RÈGLE CHANGÉE, Greg, 12 novembre 2026, dossier de corrections UX, point 13) : chaque formule se
 * paie au mois ou à l'année. L'annuel est facturé DIX mois pour douze mois de service, payé en une fois : deux mois
 * offerts, et aucune autre remise. Pro : 290 € HT par an (24,17 € HT par mois en équivalent arrondi) ; Pro Max : 490 €
 * HT par an (40,83 €). Le plafond caché reste celui de la formule, chaque mois.
 */
export const PERIODICITES = ["mensuel", "annuel"] as const;
export type Periodicite = (typeof PERIODICITES)[number];
export const estPeriodicite = (v: unknown): v is Periodicite => v === "mensuel" || v === "annuel";
/** La périodicité d'un abonnement enregistré : « annuel », sinon mensuel (tout ce qui existait avant). */
export const periodiciteDe = (v: unknown): Periodicite => (v === "annuel" ? "annuel" : "mensuel");
/** Le nombre de mois facturés pour une année de service. */
export const MOIS_FACTURES_PAR_AN = MOIS_FACTURES_A_L_ANNEE;

/** Le prix HT d'une ANNÉE de la formule, en centimes : dix mois. */
export const prixAnnuelDeFormule = (f: Formule, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => prixDeFormule(f, r) * MOIS_FACTURES_PAR_AN;
/** Ce qui est réellement facturé à chaque échéance (le mois, ou l'année en une fois), HT, en centimes. */
export const prixDeLAbonnement = (f: Formule, p: Periodicite, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => (p === "annuel" ? prixAnnuelDeFormule(f, r) : prixDeFormule(f, r));
/** L'équivalent par mois de l'annuel, arrondi au centime (information : il n'est jamais facturé tel quel). */
export const equivalentMensuelDeLAnnuel = (f: Formule, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => Math.round(prixAnnuelDeFormule(f, r) / 12);
/** Ce que l'annuel fait économiser sur douze mois payés au mois : exactement deux mois. */
export const economieDeLAnnuel = (f: Formule, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => prixDeFormule(f, r) * 12 - prixAnnuelDeFormule(f, r);

/** La fin d'une période qui commence le `debut` : un mois plus tard, ou un an pour l'annuel (et pour un ancien « annuel »). */
export function finDePeriode(debut: Date, f: Formule | "annuel", periodicite: Periodicite = "mensuel"): Date {
  const n = new Date(debut);
  if (f === "annuel" || periodicite === "annuel") n.setUTCFullYear(n.getUTCFullYear() + 1);
  else n.setUTCMonth(n.getUTCMonth() + 1);
  return n;
}

/** Ce que l'API sait du paiement de l'entreprise (tenu par les événements, simulés ou Stripe). */
export type StatutPaiement = "aucun" | "actif" | "echec" | "resilie";
export interface EtatPaiement {
  statut: StatutPaiement;
  /** La fin de la période payée (le prochain renouvellement). */
  periodeFin: Date | null;
  /** Le premier paiement refusé de la série (la grâce court de là). */
  echecLe: Date | null;
  /** La résiliation demandée : l'accès reste jusqu'à `periodeFin`, rien n'est plus prélevé. */
  resiliationDemandeeLe: Date | null;
  /** La formule payée (Pro par défaut). */
  formule?: Formule;
  /** Au mois ou à l'année (mensuel par défaut). */
  periodicite?: Periodicite;
}
export const PAIEMENT_AUCUN: EtatPaiement = { statut: "aucun", periodeFin: null, echecLe: null, resiliationDemandeeLe: null, formule: "pro" };

/** Les dates qui font l'essai : l'inscription, le premier dépôt dans un regroupement, les résultats de ce cycle. */
export interface DatesEssai {
  inscritLe: Date;
  premierDepotLe: Date | null;
  /** Les résultats du cycle du premier dépôt ; null tant qu'ils ne sont pas publiés. */
  premiersResultatsLe: Date | null;
}

/**
 * La fin de l'essai. Sans dépôt : inscription + 60 jours. Avec un dépôt : résultats de ce cycle + 30 jours, même au-delà
 * des 60 jours (« prolongation de l'essai ») ; `null` tant que les résultats ne sont pas sortis (l'essai continue).
 */
export function finDEssai(d: DatesEssai, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT): Date | null {
  if (!d.premierDepotLe) return plusJours(d.inscritLe, r.joursEssaiSansDepot);
  return d.premiersResultatsLe ? plusJours(d.premiersResultatsLe, r.joursEssaiApresResultats) : null;
}

export type Acces = "essai" | "abonne" | "grace" | "bloque";
export interface EtatAbonnement {
  acces: Acces;
  essaiFinLe: Date | null;
  /** Les jours d'essai qui restent (arrondis au-dessus), null hors essai ou avant les résultats. */
  joursEssai: number | null;
  graceFinLe: Date | null;
  joursGrace: number | null;
  /**
   * La grâce vient d'un paiement réellement REFUSÉ (recette n° 2 du 14 novembre 2026 : « "Paiement refusé" en rouge alors
   * que rien n'a été refusé, entre la fin du mois et le renouvellement »). Faux pendant qu'un renouvellement arrive :
   * l'accès est le même, mais rien ne se dit « refusé ».
   */
  paiementRefuse: boolean;
  /** La fin de la période payée. */
  periodeFin: Date | null;
  resiliationProgrammee: boolean;
  /** Jusqu'à quand l'artisan a eu accès : une liste déposée avant garde ses résultats visibles. Null : accès en cours. */
  accesJusquau: Date | null;
}

const joursAvant = (fin: Date, maintenant: Date) => Math.max(0, Math.ceil((fin.getTime() - maintenant.getTime()) / JOUR));

/** L'état de l'abonnement à un instant : abonné, en grâce, en essai, ou bloqué par le paywall. */
export function etatAbonnement(dates: DatesEssai, paiement: EtatPaiement, maintenant: Date, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT): EtatAbonnement {
  const essaiFinLe = finDEssai(dates, r);
  const base = { essaiFinLe, joursEssai: null, graceFinLe: null, joursGrace: null, paiementRefuse: false, periodeFin: paiement.periodeFin, // Recette n° 2 du 14 novembre 2026 (G4) : une résiliation demandée pendant un paiement refusé se voit aussi (avant :
    // seulement sur un abonnement actif, donc l'écran restait sur « Paiement refusé » avec son bouton « Résilier »).
    resiliationProgrammee: (paiement.statut === "actif" || paiement.statut === "echec") && !!paiement.resiliationDemandeeLe, accesJusquau: null };
  const periodeEnCours = !!paiement.periodeFin && paiement.periodeFin > maintenant;
  if ((paiement.statut === "actif" || paiement.statut === "resilie") && periodeEnCours) return { ...base, acces: "abonne" };
  // Un RENOUVELLEMENT refusé ou pas encore arrivé : la grâce, puis le paywall. Un PREMIER paiement refusé (aucune période
  // jamais payée) n'ouvre rien (RÈGLE CHANGÉE, Greg, 26 décembre 2026 ; avant : 7 jours de Pro).
  let graceFinLe: Date | null = null;
  if (paiement.statut === "echec" && paiement.periodeFin) graceFinLe = plusJours(paiement.echecLe ?? paiement.periodeFin, r.joursGrace);
  else if (paiement.statut === "actif" && paiement.periodeFin && !paiement.resiliationDemandeeLe) graceFinLe = plusJours(paiement.periodeFin, r.joursGrace);
  if (graceFinLe && graceFinLe > maintenant) return { ...base, acces: "grace", graceFinLe, joursGrace: joursAvant(graceFinLe, maintenant), paiementRefuse: paiement.statut === "echec" };
  if (essaiFinLe === null || essaiFinLe > maintenant) return { ...base, acces: "essai", joursEssai: essaiFinLe ? joursAvant(essaiFinLe, maintenant) : null };
  const fins = [essaiFinLe, graceFinLe, paiement.periodeFin].filter((d): d is Date => !!d);
  return { ...base, acces: "bloque", graceFinLe, accesJusquau: new Date(Math.max(...fins.map((d) => d.getTime()))) };
}

/** Ce que le paywall bloque sans abonnement actif (Greg, point 3). Le reste (historique, bons, factures, données, compte, partage, négoces) reste ouvert. */
export const ACTIONS_PAYANTES = ["deposer", "voir_resultats", "commander", "recommander"] as const;
export type ActionPayante = (typeof ACTIONS_PAYANTES)[number];

/**
 * L'action est-elle permise ? Bloqué, seule reste la vue des résultats d'une liste déposée pendant l'accès (« elle reste
 * dans son cycle et ses résultats restent visibles ») : `deposeeLe` est la date du dépôt de la liste concernée.
 */
export function actionPermise(etat: EtatAbonnement, action: ActionPayante, deposeeLe?: Date | null): boolean {
  if (etat.acces !== "bloque") return true;
  return action === "voir_resultats" && !!deposeeLe && !!etat.accesJusquau && deposeeLe < etat.accesJusquau;
}

/** « 29 € », « 34,80 € » : un montant en centimes, sans décimales quand il est rond. */
export function eurosDeCentimes(c: number): string {
  const e = c / 100;
  return `${e.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(e) ? 0 : 2, maximumFractionDigits: 2 })} €`;
}

/** « 29 € » : le prix d'entrée (Pro), par mois. */
export const prixDes = (r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => eurosDeCentimes(appliquerOffre(r).prixMensuelProHtCentimes);

/** L'écran du paywall, mot pour mot. */
export const phrasePaywall = (r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) => `Ton essai est terminé. Continue dès ${prixDes(r)} HT par mois.`;

/** Une formule telle que le paywall et /tarifs la montrent. */
export interface OffreAbonnement {
  formule: Formule;
  titre: string;
  /** Un badge court (« Offre de lancement ») ; null. */
  badge: string | null;
  /** La ligne du prix, en gros. */
  prix: string;
  /** Le prix normal, barré, pendant l'offre de lancement ; null sinon. */
  prixBarre?: string | null;
  /** « Ton prix de lancement est garanti tant que tu restes abonné. » pendant l'offre ; null sinon. */
  garantie?: string | null;
  /** Ce qui suit, en petit. */
  details: string[];
  /** La formule mise en avant (Pro). */
  enAvant: boolean;
  /** La même formule payée à l'année (Greg, 12 novembre 2026) : ce qui est facturé, son équivalent par mois, l'économie. */
  annuel: { prix: string; prixBarre?: string | null; equivalent: string; economie: string; details: string[] };
}

/**
 * LES FORMULES PROPOSÉES : Pro, mis en avant (et Pro Max seulement quand `PRO_MAX_PROPOSE`, masqué au lancement) ; leurs
 * points viennent de `TARIFS`. Pendant l'offre de lancement, Pro porte le badge, le prix normal barré et la garantie.
 * Aucun nombre d'analyses n'est dit : le plafond est caché.
 */
export function offresAbonnement(reglages: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT, o: { proMax?: boolean } = {}): OffreAbonnement[] {
  const proMax = o.proMax ?? PRO_MAX_PROPOSE;
  const r = appliquerOffre(reglages);
  const lancement = reglages.offreLancement;
  const normal = appliquerOffre(reglages, "normal");
  return FORMULES.filter((f) => f === "pro" || proMax).map((f) => {
    const points = TARIFS[f].points.filter((p) => p !== "Sans engagement");
    const offre = lancement && f === "pro";
    return { formule: f, titre: OFFRES[f].nom, badge: offre ? BADGE_OFFRE_LANCEMENT : null, prix: `${eurosDeCentimes(prixDeFormule(f, r))} HT par mois`,
      prixBarre: offre ? `${eurosDeCentimes(prixDeFormule(f, normal))} HT par mois` : null,
      garantie: offre ? PHRASE_PRIX_GARANTI : null,
      details: [...points, "Sans engagement, résiliable quand tu veux"],
      enAvant: f === "pro",
      annuel: {
        prix: `${eurosDeCentimes(prixAnnuelDeFormule(f, r))} HT par an`,
        prixBarre: offre ? `${eurosDeCentimes(prixAnnuelDeFormule(f, normal))} HT par an` : null,
        equivalent: `soit ${eurosDeCentimes(equivalentMensuelDeLAnnuel(f, r))} HT par mois`,
        economie: `2 mois offerts : ${eurosDeCentimes(economieDeLAnnuel(f, r))} HT de moins que douze mois payés au mois`,
        details: [...points, PHRASE_ANNUEL],
      },
    };
  });
}
/** Ce que l'annuel engage, dit en une phrase partout où il se choisit. */
export const PHRASE_ANNUEL = "Payé en une fois, renouvelé chaque année ; tu peux arrêter le renouvellement quand tu veux, l'année payée reste acquise.";
export const BOUTON_CONTINUER = "Je continue";
export const LIEN_PAS_MAINTENANT = "Pas maintenant";

/**
 * L'économie réelle du premier cycle : l'écart entre le prix le plus cher reçu et celui que l'artisan a choisi (ou le moins
 * cher s'il n'a pas choisi), sur les négoces qui ont tout chiffré. Null sans deux prix comparables.
 */
export function ecartDuCycle(totauxHt: readonly number[], choisiHt: number | null): number | null {
  if (totauxHt.length === 0) return null;
  const haut = Math.max(...totauxHt);
  const bas = choisiHt ?? Math.min(...totauxHt);
  const ecart = Math.round(haut - bas);
  return ecart > 0 ? ecart : null;
}

const eurosRonds = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
/** « Sur ton premier cycle : 340 € d'écart avec le prix le plus cher reçu » ; null sans écart. */
export const phraseEconomiePremierCycle = (ecart: number | null) => (ecart ? `Sur ton premier cycle : ${eurosRonds(ecart)} d'écart avec le prix le plus cher reçu` : null);

/** Le bandeau de l'app pendant l'essai : « Essai gratuit : encore 12 jours » ; null hors essai ou avant les premiers résultats. */
export function bandeauEssai(etat: EtatAbonnement): string | null {
  if (etat.acces !== "essai" || etat.joursEssai === null) return null;
  if (etat.joursEssai <= 1) return "Essai gratuit : dernier jour";
  return `Essai gratuit : encore ${etat.joursEssai} jours`;
}

const dateCourte = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(d);

/** Le bandeau de la grâce (paiement refusé). */
export function bandeauGrace(etat: EtatAbonnement): string | null {
  // Un renouvellement en cours (aucun refus) ne dit rien : seul un paiement réellement refusé a son bandeau.
  if (etat.acces !== "grace" || !etat.graceFinLe || !etat.paiementRefuse) return null;
  return `Ton paiement n'est pas passé. Mets à jour ta carte avant le ${dateCourte(etat.graceFinLe)} pour garder l'accès.`;
}

/** Le premier paiement n'est pas passé, mot pour mot (écran et e-mail). */
export const PHRASE_PREMIER_PAIEMENT_REFUSE = "Ton paiement n'est pas passé. Rien n'a été prélevé et Pro n'est pas ouvert.";
export const BOUTON_REESSAYER_PAIEMENT = "Réessayer le paiement";

/** Le bandeau du paiement simulé, mot pour mot. */
export const BANDEAU_MODE_TEST = "Mode test : aucun paiement réel";

/** Les montants d'une facture, en centimes : la TVA arrondie au centime, TTC = HT + TVA. */
export function montantsFacture(prixHtCentimes: number, tauxTva: number): { ht: number; tva: number; ttc: number } {
  const tva = Math.round((prixHtCentimes * tauxTva) / 100);
  return { ht: prixHtCentimes, tva, ttc: prixHtCentimes + tva };
}

/**
 * Le numéro d'une facture : une seule suite continue, sans trou ni remise à zéro (« F-000001 ») ; en paiement simulé, une
 * suite à part préfixée « TEST » (« TEST-000001 »), pour qu'aucune facture de test ne prenne un numéro réel.
 */
export type SerieFacture = "F" | "TEST";
export const numeroFacture = (serie: SerieFacture, rang: number) => `${serie}-${String(rang).padStart(6, "0")}`;

/** Les rappels de fin d'essai (7 jours avant, la veille, le jour même), chacun envoyé une fois. */
export type RappelEssai = "j7" | "j1" | "j0";
export function rappelEssaiDu(essaiFinLe: Date | null, maintenant: Date): RappelEssai | null {
  if (!essaiFinLe) return null;
  const reste = essaiFinLe.getTime() - maintenant.getTime();
  if (reste <= 0) return reste > -JOUR ? "j0" : null;
  if (reste <= JOUR) return "j1";
  if (reste <= 7 * JOUR) return "j7";
  return null;
}

/** L'e-mail de rappel, avec l'économie réelle du premier cycle quand il y en a une. */
export function emailRappelEssai(rappel: RappelEssai, c: { ecart: number | null; lien: string; reglages?: ReglagesAbonnement; nomApp: string }): { objet: string; texte: string } {
  const r = c.reglages ?? REGLAGES_ABONNEMENT_DEFAUT;
  const quand = rappel === "j7" ? "dans 7 jours" : rappel === "j1" ? "demain" : "aujourd'hui";
  const objet = rappel === "j0" ? `Ton essai ${c.nomApp} se termine aujourd'hui` : `Ton essai ${c.nomApp} se termine ${quand}`;
  const economie = phraseEconomiePremierCycle(c.ecart);
  const texte = [
    "Bonjour,",
    "",
    `Ton essai gratuit se termine ${quand}.`,
    ...(economie ? [`${economie}.`] : []),
    `Pour continuer à déposer tes listes et voir les prix : ${phraseDeuxFormules(r)}`,
    "",
    `Continuer : ${c.lien}`,
  ].join("\n");
  return { objet, texte };
}

/** « Pro à 29 € HT par mois, ou Pro Max à 49 € HT par mois, sans engagement. » */
export const phraseDeuxFormules = (r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT) =>
  PRO_MAX_PROPOSE
    ? `${OFFRES.pro.nom} à ${eurosDeCentimes(appliquerOffre(r).prixMensuelProHtCentimes)} HT par mois, ou ${OFFRES.promax.nom} à ${eurosDeCentimes(r.prixMensuelProMaxHtCentimes)} HT par mois, sans engagement.`
    : `${OFFRES.pro.nom} à ${eurosDeCentimes(appliquerOffre(r).prixMensuelProHtCentimes)} HT par mois, sans engagement.`;

/**
 * LE PASSAGE DE PRO À PRO MAX, À TOUT MOMENT, AU PRORATA (15 novembre 2026 ; avant : d'Essentiel à Pro, 30 octobre) : comme
 * Stripe le fait, le mois de Pro Max commence le jour du passage ; ce qui reste du mois de Pro déjà payé est déduit (au
 * jour près, arrondi au centime), et l'artisan paie la différence tout de suite.
 */
export function prorataVersProMax(periode: { debut: Date; fin: Date }, maintenant: Date, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT, payeCentimes = r.prixMensuelProHtCentimes): { creditCentimes: number; aPayerHtCentimes: number; debut: Date; fin: Date } {
  const total = periode.fin.getTime() - periode.debut.getTime();
  const reste = Math.min(total, Math.max(0, periode.fin.getTime() - maintenant.getTime()));
  const creditCentimes = total > 0 ? Math.round((payeCentimes * reste) / total) : 0;
  return { creditCentimes, aPayerHtCentimes: Math.max(0, r.prixMensuelProMaxHtCentimes - creditCentimes), debut: maintenant, fin: finDePeriode(maintenant, "promax") };
}

/**
 * LE RAPPEL DE RENOUVELLEMENT DE L'ANNUEL (Greg, 24 octobre 2026) : 30 jours avant l'échéance, une fois par année ; jamais
 * pour un abonnement dont la résiliation est demandée.
 */
export function rappelRenouvellementDu(p: { formule: string; statut: StatutPaiement; periodeFin: Date | null; resiliationDemandeeLe: Date | null }, maintenant: Date, r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT): boolean {
  if (p.formule !== "annuel" || p.statut !== "actif" || !p.periodeFin || p.resiliationDemandeeLe) return false;
  const reste = p.periodeFin.getTime() - maintenant.getTime();
  return reste > 0 && reste <= r.joursRappelAnnuel * JOUR;
}

/** L'e-mail du rappel de renouvellement : la date, le montant, comment arrêter, sans remboursement au prorata. */
export function emailRenouvellementAnnuel(c: { echeance: Date; reglages?: ReglagesAbonnement; lien: string; nomApp: string; /** Le montant HT réellement prélevé (l'annuel de la formule) ; absent : l'ancien annuel. */ htCentimes?: number }): { objet: string; texte: string } {
  const r = c.reglages ?? REGLAGES_ABONNEMENT_DEFAUT;
  const le = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" }).format(c.echeance);
  const m = montantsFacture(c.htCentimes ?? r.prixAnnuelHtCentimes, r.tauxTva);
  return {
    objet: `Ton abonnement annuel ${c.nomApp} se renouvelle le ${le}`,
    texte: [
      "Bonjour,",
      "",
      `Ton abonnement annuel ${c.nomApp} se renouvelle automatiquement le ${le} : ${eurosDeCentimes(m.ht)} HT (${eurosDeCentimes(m.ttc)} TTC) pour un an, prélevés sur ta carte.`,
      `Pour l'arrêter, résilie avant cette date dans « Mon abonnement » : tu gardes l'accès jusqu'au ${le}, rien ne sera plus prélevé. Une année commencée n'est pas remboursée au prorata.`,
      "",
      `Mon abonnement : ${c.lien}`,
    ].join("\n"),
  };
}

/**
 * L'ARGUMENT DES TARIFS (landing, /tarifs) : une possibilité, jamais une moyenne garantie. (L'économie moyenne des cycles de
 * l'ancienne commande du mois est supprimée avec elle, le 30 novembre 2026.)
 */
export function argumentTarif(r: ReglagesAbonnement = REGLAGES_ABONNEMENT_DEFAUT): string {
  // Greg, 28 novembre 2026 : les achats groupés sont 100 % gratuits ; Pro inclut les analyses.
  return `Gratuit pour tes listes, tes négoces et les achats groupés. Dès ${prixDes(r)} HT par mois pour l'analyse de tes devis, photos et listes.`;
}

/**
 * LE REVENU MENSUEL RÉCURRENT (Greg, 24 octobre 2026, tableau de bord) : la somme, sur les abonnés en cours, du prix
 * mensuel du mensuel et du prix annuel DIVISÉ PAR 12 de l'annuel (en centimes, HT) ; et la part d'abonnés annuels.
 */
export function revenuMensuelRecurrent(abonnes: readonly { formule: string; htCentimes: number }[]): { centimes: number; mensuels: number; annuels: number; partAnnuels: number | null } {
  const centimes = Math.round(abonnes.reduce((t, a) => t + (a.formule === "annuel" ? a.htCentimes / 12 : a.htCentimes), 0));
  const annuels = abonnes.filter((a) => a.formule === "annuel").length;
  return { centimes, mensuels: abonnes.length - annuels, annuels, partAnnuels: abonnes.length ? Math.round((annuels / abonnes.length) * 100) : null };
}
