

/** Commission Mobiiz par défaut sur une offre négociée, en %, intégrée au prix affiché (saisie par le chasseur). */
export const COMMISSION_DEFAUT = 2;

const arrondi = (n: number, pas: number) => Math.round(n / pas) * pas;
// Recette du 13 novembre 2026 (G7) : 7 × 1,275 fait 8,93 et non 8,92 (le calcul binaire donnait 8,9249999).
const centimes = (n: number) => Math.round(Number((n * 100).toPrecision(12))) / 100;

// ———————————————————————————————————————————————— l'observatoire des prix

/** Seuils d'affichage de « Prix observés dans ton secteur » : 2 regroupements ou 5 réponses distinctes. */
const OBSERVATOIRE_MIN_REGROUPEMENTS = 2;
const OBSERVATOIRE_MIN_REPONSES = 5;
export const OBSERVATOIRE_MOIS = 3;

/** Un prix « environ » : au 5 centimes sous 10 €, au 50 centimes sous 100 €, à l'euro au-delà. */
function arrondiObservatoire(prix: number): number {
  if (prix < 1) return Math.round(prix * 100) / 100;
  if (prix < 10) return centimes(arrondi(prix, 0.05));
  if (prix < 100) return centimes(arrondi(prix, 0.5));
  return Math.round(prix);
}

export interface ObservationPrix {
  article: string;
  prixUnitaireHt: number;
  departement: string;
  le: Date;
  type: "perso" | "groupe";
  /** Un identifiant de la réponse ou du regroupement d'origine, pour compter les sources distinctes (jamais un nom). */
  source: string;
}

/** La moyenne observée d'un article dans un département sur 3 mois, ou null sous les seuils. */
export function prixObserve(obs: readonly ObservationPrix[], article: string, departement: string, maintenant: Date): { environ: number; regroupements: number; reponses: number } | null {
  const depuis = new Date(maintenant);
  depuis.setUTCMonth(depuis.getUTCMonth() - OBSERVATOIRE_MOIS);
  const retenues = obs.filter((o) => o.article === article && o.departement === departement && o.le >= depuis && o.le <= maintenant);
  const regroupements = new Set(retenues.filter((o) => o.type === "groupe").map((o) => o.source)).size;
  const reponses = new Set(retenues.filter((o) => o.type === "perso").map((o) => o.source)).size;
  if (regroupements < OBSERVATOIRE_MIN_REGROUPEMENTS && reponses < OBSERVATOIRE_MIN_REPONSES) return null;
  const moyenne = retenues.reduce((s, o) => s + o.prixUnitaireHt, 0) / retenues.length;
  return { environ: arrondiObservatoire(moyenne), regroupements, reponses };
}

const eurosFr = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 }).replace(/\u202f/g, "\u00a0")} €`;

/** Sur une nouvelle demande : « Ton dernier prix : X €. Prix observé dans le 22 : environ Y €. » (ce qui existe des deux). */
export function phrasePrixRepere(dernier: number | null, observe: number | null, departement: string | null): string | null {
  const parts = [];
  if (dernier !== null) parts.push(`Ton dernier prix : ${eurosFr(dernier)}.`);
  if (observe !== null && departement) parts.push(`Prix observé dans le ${departement} : environ ${eurosFr(observe)}.`);
  return parts.length ? parts.join(" ") : null;
}

// ———————————————————————————————————————————————— la vérification des négoces

/** Codes NAF du commerce de matériaux (config `NAF_MATERIAUX`, ceux-ci par défaut, à faire relire par Greg). */
export const NAF_MATERIAUX_DEFAUT: readonly string[] = ["46.73A", "46.73B", "46.74A", "46.74B", "47.52A", "47.52B", "46.13Z", "46.90Z"];

/** Les messageries grand public : un e-mail chez elles ne prouve rien sur l'entreprise. */
const DOMAINES_GRAND_PUBLIC: readonly string[] = [
  "gmail.com", "googlemail.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "neuf.fr", "laposte.net", "bbox.fr",
  "hotmail.fr", "hotmail.com", "outlook.fr", "outlook.com", "live.fr", "live.com", "yahoo.fr", "yahoo.com", "icloud.com", "me.com", "aol.com", "gmx.fr", "numericable.fr",
];

const plat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const MOTS_VIDES = new Set(["sarl", "sas", "sasu", "eurl", "sa", "ets", "etablissements", "societe", "groupe", "negoce", "materiaux", "les", "des", "and", "et"]);

/** Le domaine de l'e-mail correspond-il à l'entreprise ? (« point-p.fr » pour « POINT P », « bigmat-ploubalay.fr » pour « BIGMAT »). */
function domaineDeLEntreprise(email: string, nomEntreprise: string): boolean {
  const domaine = (email.split("@")[1] ?? "").toLowerCase();
  if (!domaine || DOMAINES_GRAND_PUBLIC.includes(domaine)) return false;
  const etiquette = plat(domaine.split(".").slice(0, -1).join(""));
  const nom = plat(nomEntreprise);
  if (!etiquette || !nom) return false;
  if (nom.includes(etiquette) || etiquette.includes(nom)) return true;
  const mots = nomEntreprise
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((m) => m.length >= 4 && !MOTS_VIDES.has(m));
  return mots.some((m) => etiquette.includes(m));
}

export type VerificationNegoce = { statut: "valide" } | { statut: "a_verifier"; raison: "domaine" } | { statut: "refuse"; raison: "inconnue" | "fermee" | "activite" };

/** Le verdict à l'inscription : entreprise inconnue, fermée ou hors matériaux = refus ; sinon validé si le domaine colle. */
export function verifierNegoce(
  entreprise: { trouvee: boolean; active: boolean; naf: string | null; nom: string } | null,
  email: string,
  naf: readonly string[] = NAF_MATERIAUX_DEFAUT,
): VerificationNegoce {
  if (!entreprise || !entreprise.trouvee) return { statut: "refuse", raison: "inconnue" };
  if (!entreprise.active) return { statut: "refuse", raison: "fermee" };
  const code = (entreprise.naf ?? "").toUpperCase().replace(/^(\d{2})\.?(\d{2})([A-Z])$/, "$1.$2$3");
  if (!naf.includes(code)) return { statut: "refuse", raison: "activite" };
  return domaineDeLEntreprise(email, entreprise.nom) ? { statut: "valide" } : { statut: "a_verifier", raison: "domaine" };
}

export const PHRASES_REFUS_NEGOCE: Readonly<Record<"inconnue" | "fermee" | "activite", string>> = {
  inconnue: "Ce SIRET ne correspond à aucune entreprise connue.",
  fermee: "Cette entreprise est fermée d'après le registre.",
  activite: "Cette entreprise n'a pas une activité de commerce de matériaux.",
};

// ———————————————————————————————————————————————— « Préviens ton négoce »

export const PREVIENS_TITRE = "Ton négoce ne connaît pas encore Mobiiz : un SMS et il verra ta demande.";
/**
 * RÈGLE CHANGÉE (Greg, 13 décembre 2026) : avant, « Salut, je t'envoie ma demande de prix par Mobiiz, tu vas recevoir un
 * mail de …, c'est bien moi. » → le SMS porte le LIEN DIRECT de réponse (propre au négoce) et dit de regarder les spams.
 * Il part du téléphone de l'artisan (app Messages) : Mobiiz n'envoie rien.
 */
export const previensSms = (lien: string | null) =>
  lien
    ? `Bonjour, je viens de t'envoyer une demande de prix par Mobiiz. Si tu ne la vois pas, regarde tes spams. Le lien direct : ${lien}`
    : "Bonjour, je viens de t'envoyer une demande de prix par Mobiiz. Si tu ne la vois pas, regarde tes spams.";
const PREVIENS_SMS = previensSms(null);
/** L'écran ne s'affiche que pour un négoce qui n'a jamais répondu sur Mobiiz et que l'artisan n'a pas déjà prévenu. */
export const afficherPreviens = (n: { aDejaReponduSurMobiiz: boolean; prevenuLe: Date | null }) => !n.aDejaReponduSurMobiiz && !n.prevenuLe;
export const lienSms = (telephone: string | null, texte = PREVIENS_SMS) => `sms:${(telephone ?? "").replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(texte)}`;
