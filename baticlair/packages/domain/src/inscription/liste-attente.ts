/**
 * CHANTIER 05, LISTE D'ATTENTE PAR MÉTIER ET DÉPARTEMENT, ET INVITATIONS (Greg, 28 novembre 2026 ; cahier
 * `docs/cahiers-chatgpt/05_Admin_Stripe_parrainage.pdf`, partie 2, le message de Greg l'emporte).
 *
 * - Lancement avec les couvreurs des Côtes-d'Armor, puis la Bretagne, puis la France. Les autres métiers entrent déjà
 *   (« en rodage ») : la liste d'attente ne bloque rien, elle dit seulement à l'artisan qu'on lui écrira à l'ouverture.
 * - Un couple métier et département est OUVERT s'il est dans `OUVERTURES_DE_DEPART` ou si l'admin a prévenu ses inscrits
 *   (« Prévenir les inscrits » vaut annonce d'ouverture, après confirmation). Ouvrir ne change AUCUNE règle d'achat groupé.
 * - Rien ne part sans un choix explicite (`CONSENTEMENT_LISTE_ATTENTE`) ; un seul e-mail par inscrit et par métier ; un
 *   lien de désinscription dans chaque e-mail ; jamais une adresse d'un artisan chez un autre.
 * - Les invitations : un lien personnel que l'artisan partage lui-même (SMS, WhatsApp, e-mail). Aucune récompense, aucun
 *   point, aucun envoi à ses contacts : on note seulement qui a invité qui, pour un futur branchement.
 *
 * Code pur, sans import (le site l'importe directement).
 */

/** Les métiers au pluriel, comme l'artisan se nomme (« les plaquistes du 22 »). Identifiants de `TRADES`. */
export const METIERS_AU_PLURIEL: Readonly<Record<string, string>> = {
  roofing: "couvreurs",
  masonry: "maçons",
  drywall: "plaquistes",
  painting: "peintres",
  tiling: "carreleurs",
  flooring: "soliers et parqueteurs",
  electrical: "électriciens",
  plumbing: "plombiers",
  joinery: "menuisiers",
  hvac: "chauffagistes",
  carpentry: "charpentiers",
  waterproofing: "étancheurs",
  cladding: "bardeurs",
  facade: "façadiers",
  ceiling: "poseurs de plafonds suspendus",
  interior_joinery: "agenceurs",
  kitchen: "cuisinistes",
  solar: "installateurs photovoltaïques",
  decking: "poseurs de terrasses",
  paving: "paveurs",
  earthworks: "terrassiers",
  irrigation: "installateurs d'arrosage",
  metalwork: "serruriers et métalliers",
  general: "entreprises générales",
  other: "artisans de ton métier",
};

export const metierAuPluriel = (metier: string): string => METIERS_AU_PLURIEL[metier] ?? "artisans de ton métier";

export interface Ouverture {
  metier: string;
  /** Code du département (« 22 », « 2A »). */
  departement: string;
}

/** Ouvert dès le lancement : les couvreurs des Côtes-d'Armor. Le reste s'ouvre par une annonce de l'admin. */
export const OUVERTURES_DE_DEPART: readonly Ouverture[] = [{ metier: "roofing", departement: "22" }];

export const estOuvert = (metier: string, departement: string | null, annoncees: readonly Ouverture[] = []): boolean =>
  !!departement && [...OUVERTURES_DE_DEPART, ...annoncees].some((o) => o.metier === metier && o.departement === departement);

/**
 * Le quantitatif avec l'IA (devis, photo, voix) est-il ouvert à cette entreprise (Greg, 11 décembre 2026) ? Oui pour un métier
 * ouvert à l'inscription (les couvreurs, partout), pour un métier que l'admin a ouvert dans son département, et pour une
 * entreprise sans métier enregistré (comptes d'avant). Le reste (liste à la main, négoces, Mon site) ne dépend jamais de ceci.
 */
export const iaOuvertePour = (metiers: readonly string[], departement: string | null, annoncees: readonly Ouverture[] = [], ouvertsALInscription: readonly string[] = ["roofing"]): boolean =>
  metiers.length === 0 || metiers.some((m) => ouvertsALInscription.includes(m) || estOuvert(m, departement, annoncees));

/** La disponibilité réelle, sans date ni promesse (cahier 05, §4). */
export const PHRASE_DISPONIBILITE =
  "Mobiiz démarre avec les couvreurs des Côtes-d'Armor (22). Il s'ouvre ensuite à toute la Bretagne, puis aux autres métiers et aux autres régions.";

/** « les plaquistes du 22 ». Sans département connu : « les plaquistes de ton département ». */
export const publicDe = (metier: string, departement: string | null): string =>
  metier === METIER_MISSIONS ? "Missions, la mise en relation entre pros du bâtiment" : `les ${metierAuPluriel(metier)} ${departement ? `du ${departement}` : "de ton département"}`;

/** Ce que l'artisan inscrit lit (Greg : « On t'écrit dès que Mobiiz ouvre pour les plaquistes du 22 »). */
export const phraseSurLaListe = (metier: string, departement: string | null): string => `On t'écrit dès que Mobiiz ouvre pour ${publicDe(metier, departement)}.`;

/** La question posée à celui qui n'est pas encore inscrit. */
export const questionListeAttente = (metier: string, departement: string | null): string => `Tu veux qu'on t'écrive quand Mobiiz ouvre pour ${publicDe(metier, departement)} ?`;

/**
 * LE CONSENTEMENT (RGPD, choix explicite, case jamais cochée d'office). La version est gardée avec l'inscription : un
 * texte changé change de version.
 */
export const CONSENTEMENT_LISTE_ATTENTE = {
  version: "2026-11-28",
  texte: "Je veux recevoir un e-mail de Mobiiz quand il ouvre pour mon métier dans mon département. Un seul e-mail pour cette ouverture, désinscription en un clic.",
} as const;

/**
 * MISSIONS AU LANCEMENT (Greg, 12 décembre 2026) : Missions n'ouvre pas, mais elle est annoncée. L'entrée du ＋ ouvre cette
 * fiche, et « Préviens-moi à l'ouverture » inscrit l'entreprise sur la liste d'attente, comme pour un métier fermé (une
 * ligne de `liste_attente_metier` au métier `missions`). Un toucher : le bouton EST le choix explicite, la phrase du
 * consentement est écrite dessous.
 */
export const METIER_MISSIONS = "missions";

export const CONSENTEMENT_MISSIONS = {
  version: "2026-12-12",
  texte: "En touchant ce bouton, tu acceptes de recevoir un e-mail de Mobiiz quand Missions ouvre. Un seul e-mail, désinscription en un clic.",
} as const;

export const FICHE_MISSIONS = {
  titre: "Missions",
  badge: "Bientôt disponible",
  lignes: ["Tu te lances à ton compte ? Trouve des missions près de chez toi.", "Carnet plein ? Trouve du renfort.", "Mise en relation entre pros du bâtiment."],
  info: "Mobiiz met les entreprises en relation, rien de plus. Vous vous arrangez entre vous : contrat, assurances, attestation de vigilance URSSAF. Ni intérim, ni recrutement.",
  bouton: "Préviens-moi à l'ouverture",
  confirmation: "C'est noté : on te prévient dès que Missions ouvre.",
  fermer: "Fermer",
} as const;

/** Combien d'e-mails part chaque lot d'une annonce (petits lots : le prestataire et son plafond du jour sont ménagés). */
export const LOT_ANNONCE = 20;

export interface AnnonceAEcrire {
  metier: string;
  departement: { code: string; nom: string };
  /** L'inscrit a déjà un compte Mobiiz : « connecte-toi », sinon « crée ton compte ». */
  aUnCompte: boolean;
  lienAction: string;
  lienDesinscription: string;
}

export const sujetAnnonce = (metier: string, departement: { code: string; nom: string }): string => `Mobiiz ouvre pour ${publicDe(metier, departement.code)}`;

/** L'e-mail d'ouverture : court, tutoyé, un seul lien d'action, le lien de désinscription en dernière ligne. */
export function texteAnnonce(a: AnnonceAEcrire): string {
  return [
    "Bonjour,",
    `Tu nous avais demandé de te prévenir : Mobiiz ouvre maintenant pour ${publicDe(a.metier, a.departement.code)} (${a.departement.nom}).`,
    a.aUnCompte ? `Ton compte est déjà prêt. Connecte-toi : ${a.lienAction}` : `Pour commencer, c'est ici : ${a.lienAction}`,
    "Tu reçois cet e-mail une seule fois, parce que tu t'es inscrit sur la liste d'attente de Mobiiz.",
    `Ne plus recevoir ces e-mails : ${a.lienDesinscription}`,
  ].join("\n\n");
}

/** L'encart d'invitation de l'accueil (cahier 05, §4, mot pour mot). */
export const PHRASE_INVITATION = "Tu connais d'autres artisans ? Invite-les à découvrir Mobiiz. Plus on est, moins on paie.";

/**
 * Le message que l'artisan partage lui-même (e-mail, SMS, WhatsApp). Ni prix, ni promesse, ni date, NI SLOGAN : RÈGLE
 * CHANGÉE (recette « nouvel artisan », 25 décembre 2026 ; règle de Greg du 12 décembre : aucun slogan dans un e-mail) :
 * avant, « … comparer ses négoces et acheter en groupe. Plus on est, moins on paie. ».
 */
export const messageInvitation = (lien: string): string =>
  `Je t'invite à découvrir Mobiiz, l'appli faite par des artisans pour les artisans : préparer sa liste de matériaux, demander ses prix à ses négoces et acheter en groupe. ${lien}`;

/** Un code d'invitation : 10 caractères, minuscules et chiffres (sans 0, o, 1, l, pour se lire sans erreur). */
export const ALPHABET_INVITATION = "23456789abcdefghijkmnpqrstuvwxyz";
export const codeInvitationValide = (code: string): boolean => /^[23456789abcdefghijkmnpqrstuvwxyz]{10}$/.test(code);

/** Une invitation n'est comptée que pour une entreprise créée depuis moins d'un jour (jamais un compte ancien rattaché après coup). */
export const DELAI_SUIVI_INVITATION_MS = 24 * 60 * 60 * 1000;

/**
 * LA LISTE D'ATTENTE SANS OUVERTURE (Greg, 6 décembre 2026 ; RÈGLE CHANGÉE : avant, une inscription en attente était
 * gardée sans limite jusqu'à l'ouverture) : 12 mois au plus. Au 11e mois, un e-mail « Tu veux qu'on te garde sur la
 * liste ? » avec un bouton ; un clic garde 12 mois de plus (et un nouvel e-mail au 11e mois suivant) ; sans clic,
 * l'inscription est effacée au 12e mois. Une période commence à l'inscription (ou à la réinscription), puis à chaque clic.
 */
export const GARDE_LISTE_ATTENTE_MOIS = 12;
export const RAPPEL_LISTE_ATTENTE_MOIS = 11;

/** La date `mois` mois après `debut` (même jour, ramené au dernier jour du mois s'il n'existe pas). */
export function moisApres(debut: Date, mois: number): Date {
  const d = new Date(debut.getTime());
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + mois);
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(jour, dernier));
  return d;
}

/** La date d'effacement d'une inscription en attente, d'après le début de sa période. */
export const effacementListeAttente = (debutPeriode: Date): Date => moisApres(debutPeriode, GARDE_LISTE_ATTENTE_MOIS);

export const SUJET_GARDE_LISTE_ATTENTE = "Tu veux qu'on te garde sur la liste ?";
export const BOUTON_GARDE_LISTE_ATTENTE = "Oui, garde-moi sur la liste";

export interface RappelGardeAEcrire {
  metier: string;
  departement: string | null;
  /** « 6 décembre 2027 » : le jour où l'inscription sera effacée sans clic. */
  effacementLe: string;
  lienGarder: string;
  lienDesinscription: string;
}

/** L'e-mail du 11e mois, en paragraphes (le bouton est le lien du 3e). Court, tutoyé, aucune promesse de date d'ouverture. */
export function paragraphesRappelGarde(r: RappelGardeAEcrire): string[] {
  return [
    "Bonjour,",
    `Il y a bientôt un an, tu nous as demandé de te prévenir quand Mobiiz ouvre pour ${publicDe(r.metier, r.departement)}. Ce n'est pas encore le cas.`,
    `Tu veux qu'on te garde sur la liste ? Un clic suffit, on te garde 12 mois de plus : ${r.lienGarder}`,
    `Sans réponse de ta part, ton inscription sera effacée le ${r.effacementLe}.`,
    `Ne plus recevoir ces e-mails : ${r.lienDesinscription}`,
  ];
}

export const texteRappelGarde = (r: RappelGardeAEcrire): string => paragraphesRappelGarde(r).join("\n\n");

/** La phrase de la page ouverte par le bouton. */
export const phraseGardeSurLaListe = (effacementLe: string): string =>
  `C'est noté : on te garde sur la liste. On t'écrit dès que Mobiiz ouvre pour ton métier. Sans nouvelle de notre part, on te reposera la question avant le ${effacementLe}.`;
