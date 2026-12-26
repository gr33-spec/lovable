/**
 * GRATUIT ET PAYANT (Greg, 25 octobre 2026, recentrage) : « gratuit, tu gagnes du temps ; payant, tu gagnes de l'argent ».
 * - Gratuit : `ANALYSES_OFFERTES` analyses offertes en tout (3 ; RÈGLE CHANGÉE le 26 décembre 2026 : avant, ce fichier disait
 *   encore 2 par mois), « Mes prix » limité aux 3 derniers mois. Les achats groupés sont gratuits pour tous.
 * - Payant : lectures illimitées (usage raisonnable), jusqu'à 5 négoces par demande, regroupements, « Mes prix »
 *   complet. (Le prix de ce mode, 49 € HT par mois ou 348 € HT par an, a été remplacé le 30 octobre 2026 par Essentiel
 *   19,90 € et Pro 39,90 € HT par mois, `tarifs.ts` ; aucun prix n'est lu dans ce fichier.)
 * - L'essai existant donne le payant. Dans une zone sous `SEUIL_ZONE_ACTIVE` artisans actifs (10), le payant est OFFERT ;
 *   quand le seuil est franchi, chaque artisan de la zone garde le payant 30 jours (préavis) avant le paywall.
 * - Les regroupements n'existent que dans les `ZONES_ACTIVES` (22 au départ) ; ailleurs, tout le reste marche.
 * Du calcul pur : l'API donne l'état (abonnement, essai, zone), ce fichier dit les droits.
 *
 * ATTENTION (relecture du 30 octobre 2026) : ces règles sont celles du MODE ANCIEN. En mode achat groupé (`automatique`,
 * celui en ligne), ce qui est gratuit et payant est dit par `tarifs.ts` (`TARIFS`) et appliqué par `DroitsService` :
 * 3 listes préparées offertes en tout, plusieurs négoces par demande, achats groupés sur abonnement (le premier offert).
 *
 * NÉGOCES PAR DEMANDE (décision de Greg, 11 novembre 2026, validée le 12) : jusqu'à `NEGOCES_PAR_DEMANDE` (5) négoces par
 * demande, pour TOUTES les formules, Découverte gratuite comprise, dans TOUS les parcours et tous les modes. Les
 * abonnements tiennent aux quotas d'analyses et de scans, pas au nombre de négoces. Au-delà, c'est une limite dite d'une
 * phrase neutre (`PHRASE_NEGOCES_PAR_DEMANDE`), jamais un paywall. Le « un seul négoce en gratuit » du 25 octobre n'existe
 * plus ; les anciens modes restent, avec la même règle.
 *
 * Fichier SANS IMPORT : le site le lit directement (les 3 analyses offertes, `ANALYSES_OFFERTES`, viennent de l'appelant).
 */

/** Le nombre de négoces d'une demande, pour tout le monde. */
export const NEGOCES_PAR_DEMANDE = 5;
const NEGOCES_PAR_DEMANDE_GRATUIT = NEGOCES_PAR_DEMANDE;
const NEGOCES_PAR_DEMANDE_PAYANT = NEGOCES_PAR_DEMANDE;
/** La phrase du refus au sixième négoce, la même partout. */
export const PHRASE_NEGOCES_PAR_DEMANDE = `Jusqu'à ${NEGOCES_PAR_DEMANDE} négoces par demande.`;
const MOIS_PRIX_GRATUIT = 3;
const SEUIL_ZONE_ACTIVE_DEFAUT = 10;
const PREAVIS_ZONE_JOURS = 30;
const ZONES_ACTIVES_DEFAUT: readonly string[] = ["22"];

/** Lit `ZONES_ACTIVES` (« 22,29,35 ») ; vide ou absente : le 22. */
export function lireZonesActives(texte: string | null | undefined): string[] {
  const zones = (texte ?? "")
    .split(/[,\s]+/)
    .map((z) => z.trim().toUpperCase())
    .filter((z) => /^(\d{2,3}|2A|2B)$/.test(z));
  return zones.length ? [...new Set(zones)] : [...ZONES_ACTIVES_DEFAUT];
}

export const zoneActive = (zone: string | null | undefined, zones: readonly string[]) => !!zone && zones.includes(zone);


/**
 * Le payant offert d'une zone : tant qu'elle compte moins de `seuil` artisans actifs ; une fois le seuil franchi (date
 * gardée par l'API), encore `PREAVIS_ZONE_JOURS` jours. Rend aussi la fin du préavis pour le dire à l'artisan.
 */
export function payantOffertDansLaZone(z: { artisansActifs: number; seuilFranchiLe: Date | null }, maintenant: Date, seuil = SEUIL_ZONE_ACTIVE_DEFAUT): { offert: boolean; preavisJusquau: Date | null } {
  if (!z.seuilFranchiLe) return { offert: z.artisansActifs < seuil, preavisJusquau: null };
  const fin = new Date(z.seuilFranchiLe.getTime() + PREAVIS_ZONE_JOURS * 86_400_000);
  return { offert: maintenant < fin, preavisJusquau: maintenant < fin ? fin : null };
}

type RaisonPayant = "abonne" | "essai" | "zone_offerte";

interface EtatArtisan {
  /** Abonnement payé et en cours (ou en grâce). */
  abonne: boolean;
  /** Essai en cours. */
  essai: boolean;
  /** Le payant est offert dans sa zone (`payantOffertDansLaZone`). */
  zoneOfferte: boolean;
  /** Sa zone fait partie des `ZONES_ACTIVES`. */
  zoneActive: boolean;
}

export interface Droits {
  formule: "payant" | "gratuit";
  raison: RaisonPayant | null;
  /** Les analyses offertes en tout à un compte gratuit ; null pour un abonné (son plafond est celui de sa formule). */
  analysesOffertes: number | null;
  negocesParDemande: number;
  /** Profondeur de « Mes prix » en mois ; null = tout l'historique. */
  historiqueMois: number | null;
}

export function droitsDe(e: EtatArtisan, o: { analysesOffertes: number }): Droits {
  const raison: RaisonPayant | null = e.abonne ? "abonne" : e.essai ? "essai" : e.zoneOfferte ? "zone_offerte" : null;
  if (raison) return { formule: "payant", raison, analysesOffertes: null, negocesParDemande: NEGOCES_PAR_DEMANDE_PAYANT, historiqueMois: null };
  return { formule: "gratuit", raison: null, analysesOffertes: o.analysesOffertes, negocesParDemande: NEGOCES_PAR_DEMANDE_GRATUIT, historiqueMois: MOIS_PRIX_GRATUIT };
}

/** Au sixième négoce, une limite pour tous, jamais un paywall. Les achats groupés n'ont plus aucun droit à vérifier : gratuits. */
export function verifierDroit(d: Droits, geste: { type: "envoi"; negoces: number }): { ok: true } | { ok: false; refus: "negoces"; phrase: string } {
  return geste.negoces <= d.negocesParDemande ? { ok: true } : { ok: false, refus: "negoces", phrase: PHRASE_NEGOCES_PAR_DEMANDE };
}

/** Le début de la fenêtre de « Mes prix » (null = tout). */
export function debutHistorique(d: Droits, maintenant: Date): Date | null {
  if (d.historiqueMois === null) return null;
  const debut = new Date(maintenant);
  debut.setUTCMonth(debut.getUTCMonth() - d.historiqueMois);
  return debut;
}

/** « Ton abonnement est offert dans le 22 jusqu'au 25 novembre » (préavis), ou null. */
export function phrasePreavis(zone: string, preavisJusquau: Date | null): string | null {
  if (!preavisJusquau) return null;
  const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(preavisJusquau);
  return `Le ${zone} compte maintenant assez d'artisans : l'abonnement t'est offert jusqu'au ${date}, ensuite tu choisis gratuit ou payant.`;
}
