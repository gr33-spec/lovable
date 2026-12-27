/**
 * LE SUIVI D'UN ACHAT GROUPÉ (Greg, 15 décembre 2026 : « l'artisan doit comprendre comment ça marche et savoir à tout
 * moment où en est sa demande »). Du code pur, testé : le compte à rebours, les étapes façon suivi de colis, la ligne qui
 * dit toujours la prochaine étape, l'état de chacun de ses négoces, et le « Comment ça marche » en 4 étapes. Toutes les
 * valeurs viennent de la session et des réglages de l'admin (délai des négoces, minimum d'artisans), jamais d'ailleurs.
 */

const PARIS = "Europe/Paris";
const MINUTE = 60_000;
const HEURE = 60 * MINUTE;
const JOUR = 24 * HEURE;

/** « lun. 15 déc. à 18 h » (heure de Paris). */
export function dateEtHeure(d: Date): string {
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, weekday: "short", day: "numeric", month: "short" }).format(d);
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).split(":");
  return `${jour} à ${Number(h)} h${m && m !== "00" ? ` ${m}` : ""}`;
}

/** « jeudi 18 h » : la prochaine échéance, dite comme au téléphone. */
export function jourEtHeure(d: Date): string {
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, weekday: "long" }).format(d);
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).split(":");
  return `${jour} ${Number(h)} h${m && m !== "00" ? ` ${m}` : ""}`;
}

/**
 * Le compte à rebours de la clôture : « Clôture dans 2 j 4 h », puis le dernier jour « Clôture dans 5 h 12 min », puis
 * « Clôture dans 8 min ». Passée : null (la session est à l'étape suivante, jamais une date seule).
 */
export function reboursCloture(cloture: Date, maintenant: Date): string | null {
  const reste = cloture.getTime() - maintenant.getTime();
  if (reste <= 0) return null;
  if (reste >= JOUR) {
    const j = Math.floor(reste / JOUR);
    const h = Math.floor((reste % JOUR) / HEURE);
    return `Clôture dans ${j} j${h ? ` ${h} h` : ""}`;
  }
  const h = Math.floor(reste / HEURE);
  const m = Math.max(1, Math.floor((reste % HEURE) / MINUTE));
  return h ? `Clôture dans ${h} h ${m} min` : `Clôture dans ${m} min`;
}

/** Le délai des négoces tel que l'admin l'a réglé, en clair : « 3 jours ouvrés ». */
export const delaiEnClair = (joursOuvres: number) => `${joursOuvres} jour${joursOuvres > 1 ? "s" : ""} ouvré${joursOuvres > 1 ? "s" : ""}`;

/** LA RÈGLE DES 3, en une phrase (Greg, 26 décembre 2026) : sur l'écran du groupé et dans « Comment ça marche ». */
export const phraseMinimumGroupe = (minimum: number) => `Il faut au moins ${minimum} artisans différents pour une demande groupée ; sinon, tu peux envoyer ta part seule à tes négoces.`;

/** « COMMENT ÇA MARCHE » : 4 étapes, une phrase chacune (plein écran la première fois, ⓘ ensuite, et l'aide). */
export function etapesExplication(r: { minimum: number; delaiJoursOuvres: number }): { titre: string; phrase: string }[] {
  return [
    { titre: "Tu ajoutes tes besoins", phrase: "C'est gratuit. Tu dis ce qu'il te faut avant l'envoi : le compte à rebours te dit le temps qui reste." },
    { titre: "Tu restes anonyme", phrase: `Les autres artisans ne voient jamais ton nom ni ta quantité. ${phraseMinimumGroupe(r.minimum)}` },
    {
      titre: "Mobiiz envoie la demande",
      phrase: `Le jour de l'envoi, Mobiiz envoie la demande groupée à tes négoces. Chaque négoce la reçoit une seule fois et répond sous ${delaiEnClair(r.delaiJoursOuvres)}.`,
    },
    { titre: "Tu reçois les réponses", phrase: "Tu reçois les réponses de tes négoces et la meilleure offre du groupe, livraison comprise. Tu commandes chez le négoce, si tu veux." },
  ];
}

/** L'onglet « Groupés », en une ligne : gratuit, anonyme, sans engagement. */
export const PHRASE_GROUPE_EN_BREF = "Gratuit et anonyme : les autres artisans ne voient jamais ton nom ni ta quantité. Tu décides à l'offre.";

/** L'état d'un négoce invité par l'artisan, dans une session (« Calipro : pas encore répondu »). */
export type EtatNegoceSession = "offre" | "refus" | "attente" | "non_parti" | "non_consulte" | "a_venir";
export const LIBELLES_ETAT_NEGOCE: Readonly<Record<EtatNegoceSession, string>> = {
  offre: "offre reçue",
  refus: "ne peut pas chiffrer",
  attente: "pas encore répondu",
  non_parti: "l'e-mail n'a pas pu partir",
  non_consulte: "pas consulté cette fois",
  a_venir: "sera consulté à la clôture",
};

export interface SessionSuivie {
  statut: string;
  clotureLe: Date;
  consultationLe: Date | null;
  reponsesAvant: Date | null;
  negocesConsultes: number;
  offresRecues: number;
  /** L'offre de l'artisan est là (session transmise, offre figée sur son besoin). */
  offreRecue: boolean;
  commandeLe: Date | null;
  artisans: number;
  minimum: number;
}

export type EtatEtape = "fait" | "en_cours" | "a_venir";
export interface EtapeSuivi {
  cle: "ouvert" | "envoye" | "attente" | "offres" | "retenu" | "commande";
  libelle: string;
  detail: string | null;
  etat: EtatEtape;
}

/**
 * Le suivi façon colis : Ouvert → Envoyé aux négoces → Réponses attendues avant → Offres reçues → Négoce retenu → Commandé,
 * avec la ligne qui dit la prochaine étape. `null` pour une session reportée ou annulée (son besoin vit ailleurs).
 */
export function suiviSession(s: SessionSuivie, maintenant: Date): { etapes: EtapeSuivi[]; prochaine: string; enCours: string } {
  const ouverte = s.statut === "ouverte" && s.clotureLe.getTime() > maintenant.getTime();
  const consultee = !!s.consultationLe;
  const finDelai = !!s.reponsesAvant && s.reponsesAvant.getTime() <= maintenant.getTime();
  const apres = ["analyse", "transmise", "sans_offre"].includes(s.statut);
  // Une session partie sans aucun négoce (avant le 25 décembre 2026) : jamais « Devis attendus d'ici … ».
  const sansNegoce = consultee && s.negocesConsultes === 0 && (s.statut === "consultation" || s.statut === "analyse");
  const etat = (fait: boolean, enCours: boolean): EtatEtape => (fait ? "fait" : enCours ? "en_cours" : "a_venir");
  const rebours = reboursCloture(s.clotureLe, maintenant);
  const etapes: EtapeSuivi[] = [
    { cle: "ouvert", libelle: "Ouvert", detail: ouverte ? rebours : `Clos le ${dateEtHeure(s.consultationLe ?? s.clotureLe)}`, etat: etat(!ouverte, ouverte) },
    {
      cle: "envoye",
      libelle: "Envoyé aux négoces",
      detail: sansNegoce ? "Aucun négoce à consulter" : consultee ? `${dateEtHeure(s.consultationLe!)} · ${s.negocesConsultes} négoce${s.negocesConsultes > 1 ? "s" : ""}` : null,
      etat: etat(consultee, !ouverte && !consultee),
    },
    { cle: "attente", libelle: "Réponses attendues avant", detail: s.reponsesAvant ? dateEtHeure(s.reponsesAvant) : null, etat: etat(consultee && (finDelai || apres), consultee && !finDelai && !apres) },
    {
      cle: "offres",
      libelle: "Offres reçues",
      detail: consultee ? `${s.offresRecues} sur ${s.negocesConsultes}` : null,
      etat: etat(apres || (consultee && s.negocesConsultes > 0 && s.offresRecues >= s.negocesConsultes), consultee && !apres && s.offresRecues > 0),
    },
    { cle: "retenu", libelle: "Négoce retenu", detail: null, etat: etat(s.offreRecue, s.statut === "analyse") },
    { cle: "commande", libelle: "Commandé", detail: s.commandeLe ? dateEtHeure(s.commandeLe) : null, etat: etat(!!s.commandeLe, s.offreRecue && !s.commandeLe) },
  ];
  // Clôture passée, mais la session n'est pas encore traitée (la tâche passe toutes les quelques minutes).
  const enCloture = s.statut === "ouverte" && !ouverte;
  if (enCloture) etapes[1]!.etat = "a_venir";
  const enCours = enCloture ? "Clôture en cours" : etapes.find((e) => e.etat === "en_cours")?.libelle ?? (s.commandeLe ? "Commandé" : etapes.filter((e) => e.etat === "fait").at(-1)?.libelle ?? "Ouvert");
  let prochaine: string;
  if (enCloture) prochaine = "Clôture en cours : Mobiiz vérifie s'il y a assez d'artisans.";
  else if (ouverte) {
    const manque = Math.max(0, s.minimum - s.artisans);
    prochaine = manque > 0 ? `${rebours}. Il faut encore ${manque} artisan${manque > 1 ? "s" : ""} pour que le groupé parte.` : `${rebours}. Le groupé part à la clôture.`;
  } else if (sansNegoce) prochaine = "Aucun négoce à consulter pour cette session : invite tes négoces pour le prochain groupé.";
  else if (s.statut === "consultation" && s.reponsesAvant && !finDelai) prochaine = `Devis attendus d'ici ${jourEtHeure(s.reponsesAvant)}.`;
  else if (s.statut === "consultation" || s.statut === "analyse") prochaine = "Mobiiz vérifie les offres reçues. Ton offre arrive ici.";
  else if (s.statut === "transmise" && s.offreRecue && !s.commandeLe) prochaine = "Ton offre est là : commande directement chez le négoce.";
  else if (s.commandeLe) prochaine = `Commandé le ${dateEtHeure(s.commandeLe)}.`;
  else if (s.statut === "sans_offre") prochaine = "Aucune offre complète cette fois.";
  else prochaine = "La session est close.";
  return { etapes, prochaine, enCours };
}

/** À mi-délai (une seule fois) : le négoce invité qui n'a pas encore répondu. */
export const phraseNegoceSilencieux = (nom: string) => `Ton fournisseur ${nom} n'a pas encore répondu. Demande-lui de regarder ses spams.`;
/** À la fin du délai. */
export const phraseNegoceHorsDelai = (nom: string) => `${nom} n'a pas répondu à temps.`;
/** L'e-mail n'est pas parti (refusé à l'envoi) : ce que Mobiiz sait vraiment, jamais une supposition. */
export const phraseNegoceNonParti = (nom: string) => `L'e-mail n'a pas pu partir chez ${nom} : vérifie son adresse.`;
/** Le SMS « regarde tes spams » (envoyé depuis le téléphone de l'artisan, jamais par Mobiiz). */
export const smsNegoceGroupe = "Bonjour, Mobiiz t'a envoyé une demande de prix groupée de la part de plusieurs artisans, dont moi. Si tu ne la vois pas, regarde tes spams (e-mail « Demande de prix groupée »).";

/** Pas assez d'artisans à la clôture : jamais un besoin perdu en silence. */
export const PHRASE_PAS_ASSEZ = "Pas assez d'artisans cette fois.";
