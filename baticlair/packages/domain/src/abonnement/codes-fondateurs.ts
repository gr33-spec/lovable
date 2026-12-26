import { PRIX_LANCEMENT_PRO_HT } from "../groupe/tarifs.js";

/**
 * CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026 ; remplace le code commun « FONDATEUR »). Chaque couvreur reçoit
 * son propre code, valable une seule fois, pour un seul compte : X mois de Mobiiz Pro offerts (1, 3, 6 ou 12 ; 3 d'office),
 * puis le prix de lancement, 19,90 € HT par mois, garanti tant qu'il reste abonné. Stripe tient la période offerte et
 * démarre seul le prélèvement ; ce fichier ne dit que les règles (format, durées, phrases).
 */

/** Les durées proposées, en mois ; 3 choisi d'office, 12 au plus. */
export const DUREES_CODE_FONDATEUR = [1, 3, 6, 12] as const;
export type DureeCodeFondateur = (typeof DUREES_CODE_FONDATEUR)[number];
export const DUREE_CODE_FONDATEUR_DEFAUT: DureeCodeFondateur = 3;
export const estDureeCodeFondateur = (m: unknown): m is DureeCodeFondateur => typeof m === "number" && (DUREES_CODE_FONDATEUR as readonly number[]).includes(m);

/**
 * Les caractères d'un code : chiffres et lettres, SANS ceux qu'on confond à l'œil ou à l'oreille (0 et O, 1, I et L).
 * 31 caractères ; 6 tirés au hasard après « MBZ- » : près de 890 millions de codes possibles (4 caractères n'en feraient
 * que 920 000, trop peu face à un robot, même freiné).
 */
export const ALPHABET_CODE_FONDATEUR = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const PREFIXE_CODE_FONDATEUR = "MBZ-";
export const LONGUEUR_CODE_FONDATEUR = 6;

/** Un code tiré de `hasard` (des octets aléatoires sûrs, fournis par l'appelant) : « MBZ-7K4QW2 ». */
export function genererCodeFondateur(hasard: (n: number) => Uint8Array): string {
  const n = ALPHABET_CODE_FONDATEUR.length;
  // Rejet des octets trop grands : chaque caractère a exactement la même chance (aucun biais du modulo).
  const limite = 256 - (256 % n);
  let corps = "";
  while (corps.length < LONGUEUR_CODE_FONDATEUR) {
    for (const o of hasard(16)) {
      if (o >= limite) continue;
      corps += ALPHABET_CODE_FONDATEUR[o % n];
      if (corps.length === LONGUEUR_CODE_FONDATEUR) break;
    }
  }
  return `${PREFIXE_CODE_FONDATEUR}${corps}`;
}

/**
 * Un code tapé à la main ou lu dans un lien, remis au propre : majuscules, sans espace ni tiret, « MBZ- » ajouté s'il manque.
 * null quand ce ne peut pas être un code (mauvaise longueur, caractère interdit) : rien n'est cherché en base.
 */
export function codeFondateurLu(saisi: unknown): string | null {
  if (typeof saisi !== "string") return null;
  let s = saisi.toUpperCase().replace(/[\s\-_.]/g, "");
  if (s.startsWith("MBZ")) s = s.slice(3);
  if (s.length !== LONGUEUR_CODE_FONDATEUR) return null;
  for (const c of s) if (!ALPHABET_CODE_FONDATEUR.includes(c)) return null;
  return `${PREFIXE_CODE_FONDATEUR}${s}`;
}

const prixLancement = () => `${PRIX_LANCEMENT_PRO_HT.toFixed(2).replace(".", ",")} € HT/mois`;
const mois = (m: number) => `${m} mois`;

/**
 * « 3 mois offerts, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif » : ce que l'artisan lit avant
 * « Activer ». RÈGLE CHANGÉE (Greg, 19 décembre 2026) : avant, « à vie ».
 */
export const phraseCodeFondateur = (m: number) => `${mois(m)} offerts, puis ${prixLancement()}, garanti tant que ton abonnement reste actif`;

/** Le message prêt à envoyer (SMS, e-mail, WhatsApp), modifiable par Greg avant l'envoi. */
export function messageCodeFondateur(c: { code: string; mois: number; lien: string }): string {
  return `Salut ! Comme promis, voici ton code pour Mobiiz : ${c.code}. Il t'offre ${mois(c.mois)} de Mobiiz Pro, puis ${prixLancement()}, garanti tant que ton abonnement reste actif. Il suffit de cliquer ici : ${c.lien}. Merci de faire partie des premiers ! Greg`;
}

/** La fin de la période offerte : le même jour, X mois plus tard (le 31 janvier + 1 mois → le 28 ou 29 février, comme Stripe). */
export function finPeriodeOfferte(debut: Date, m: number): Date {
  const d = new Date(debut.getTime());
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + m);
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(jour, dernier));
  return d;
}

/** Les phrases d'un code refusé : jamais de détail qui aiderait à deviner (un code inconnu et un code mal tapé disent pareil). */
export const PHRASES_CODE_FONDATEUR = {
  dejaUtilise: "Ce code a déjà été utilisé. Contacte Greg si besoin.",
  inconnu: "Ce code n'existe pas. Vérifie-le, ou contacte Greg.",
  tropDEssais: "Trop d'essais de code. Réessaie demain, ou contacte Greg.",
  dejaAbonne: "Tu es déjà abonné à Mobiiz Pro : ce code n'est pas utilisable sur ce compte. Contacte Greg si besoin.",
} as const;

/** Le nombre d'essais ratés permis par compte, sur 24 heures (anti-devinette, en plus du frein par appareil). */
export const ESSAIS_CODE_FONDATEUR_PAR_JOUR = 10;
