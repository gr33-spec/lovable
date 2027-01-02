/**
 * LA SUPERVISION (Greg, 6 novembre 2026, prompt maître points 6, 13 et 14 ; lot 6). Code pur, sans import interne.
 *
 * 1. LA FILE D'EXCEPTIONS (point 14) : « le parcours normal fonctionne automatiquement et seuls les cas exceptionnels
 *    remontent dans une file de supervision ». Onze types, fermés ; chaque exception a une clé de déduplication (le même
 *    cas ne remonte qu'une fois tant qu'il est ouvert).
 * 2. LE SCORE INTERNE DE FIABILITÉ D'UN NÉGOCE (point 13) : calculé à partir de faits objectifs seulement (taux de
 *    réponse, délai moyen, complétude des offres, familles réellement chiffrées). Jamais montré aux artisans ni publié :
 *    pas de classement accusateur ; il sert à l'admin, et dit toujours sur combien de demandes il repose.
 */

export const TYPES_EXCEPTION = [
  "document_illisible",
  "resultat_ia_incoherent",
  "adresse_incertaine",
  "entreprise_non_verifiee",
  "produit_ambigu",
  "offre_incomplete",
  "prix_incoherent",
  "doublon_incertain",
  "echec_envoi",
  "acces_croise",
  "autre",
] as const;
export type TypeException = (typeof TYPES_EXCEPTION)[number];

export const LIBELLES_EXCEPTION: Readonly<Record<TypeException, string>> = {
  document_illisible: "Document illisible",
  resultat_ia_incoherent: "Résultat IA incohérent",
  adresse_incertaine: "Adresse incertaine",
  entreprise_non_verifiee: "Entreprise non vérifiée",
  produit_ambigu: "Produit techniquement ambigu",
  offre_incomplete: "Offre incomplète",
  prix_incoherent: "Prix incohérent",
  doublon_incertain: "Doublon incertain",
  echec_envoi: "Échec d'envoi",
  acces_croise: "Suspicion d'accès croisé",
  autre: "Autre anomalie",
};

/** La gravité : ce qui touche la sécurité ou bloque un envoi passe d'abord. */
export const GRAVITE_EXCEPTION: Readonly<Record<TypeException, 1 | 2 | 3>> = {
  acces_croise: 3,
  echec_envoi: 3,
  prix_incoherent: 2,
  offre_incomplete: 2,
  entreprise_non_verifiee: 2,
  document_illisible: 2,
  resultat_ia_incoherent: 2,
  adresse_incertaine: 1,
  produit_ambigu: 1,
  doublon_incertain: 1,
  autre: 1,
};

export const estTypeException = (t: string): t is TypeException => (TYPES_EXCEPTION as readonly string[]).includes(t);

/* ------------------------------------------------------------------------------------- les prix incohérents */

/**
 * Un prix unitaire est INCOHÉRENT quand il s'écarte d'un facteur `facteur` (3 par défaut) de la médiane des autres prix
 * de la même ligne ; il faut au moins deux autres prix pour juger (sinon on ne dit rien : le doute ne fait pas une
 * exception). Un prix nul ou négatif est toujours incohérent.
 */
export function prixIncoherent(prix: number, autres: readonly number[], facteur = 3): boolean {
  if (!(prix > 0)) return true;
  const valides = autres.filter((x) => x > 0).sort((a, b) => a - b);
  if (valides.length < 2) return false;
  const m = valides.length % 2 ? valides[(valides.length - 1) / 2]! : (valides[valides.length / 2 - 1]! + valides[valides.length / 2]!) / 2;
  return prix > m * facteur || prix < m / facteur;
}

/**
 * UN PRIX « À VÉRIFIER » POUR L'ARTISAN (recette n° 2 du 14 novembre 2026 : « 620 € la pièce part sans alerte, s'affiche
 * chez l'artisan et entre dans "Mes prix" »). On ne juge jamais sans repère réel : les autres prix reçus pour la MÊME ligne
 * (les autres négoces de la demande, un prix déjà constaté). Deux repères ou plus : la règle de `prixIncoherent` (trois
 * fois la médiane, dans les deux sens). Un seul repère : seulement un prix au moins cinq fois plus HAUT (avec un seul
 * autre prix, on ne sait pas lequel des deux est faux ; le plus cher est celui qui coûte une erreur à l'artisan).
 * Aucun repère : rien n'est dit. Le prix reste affiché tel que le négoce l'a écrit : il n'est ni corrigé ni refusé.
 */
export function prixAVerifier(prix: number, reperes: readonly number[]): boolean {
  const valides = reperes.filter((x) => Number.isFinite(x) && x > 0);
  if (!(prix > 0) || valides.length === 0) return false;
  if (valides.length === 1) return prix >= valides[0]! * 5;
  return prixIncoherent(prix, valides);
}

/**
 * UN PRIX UNITAIRE À CONFIRMER PAR LE NÉGOCE QUI LE SAISIT (recette du 1er janvier 2027 : 450 € l'ardoise, total de
 * 1 125 350 € HT, parti sans un mot). « Avertir sans imposer » : une question, jamais un refus, et aucun prix de référence
 * inventé. Le critère ne lit que SA saisie : la ligne se compte à la pièce (pas au mètre, au m², au kilo…), il en faut au
 * moins 100, et le prix d'UNE pièce atteint à lui seul le total de toutes ses autres lignes chiffrées réunies. C'est la
 * signature d'un prix tapé pour le mille, la boîte ou le lot à la place de l'unité. Sans autre ligne chiffrée, il n'y a
 * aucun repère : rien n'est dit.
 */
export const PIECES_MIN_PRIX_A_CONFIRMER = 100;
const UNITE_DE_MESURE = /^(m|ml|m2|m²|m3|m³|mm|cm|kg|g|l|t|h|heure|heures|jour|jours)$/i;
export function prixUnitairesAConfirmer(lignes: readonly { cle: string; quantite: number; unite: string }[], prix: Readonly<Record<string, number>>): string[] {
  const total = (l: { cle: string; quantite: number }) => (prix[l.cle] ?? 0) * (l.quantite > 0 ? l.quantite : 0);
  const chiffrees = lignes.filter((l) => Number.isFinite(prix[l.cle]) && prix[l.cle]! > 0);
  return chiffrees
    .filter((l) => !UNITE_DE_MESURE.test(l.unite.trim()) && l.quantite >= PIECES_MIN_PRIX_A_CONFIRMER)
    .filter((l) => {
      const autres = chiffrees.filter((a) => a.cle !== l.cle);
      const reste = autres.reduce((s, a) => s + total(a), 0);
      return autres.length > 0 && reste > 0 && prix[l.cle]! >= reste;
    })
    .map((l) => l.cle);
}

/* ---------------------------------------------------------------------------------- le score de fiabilité */

export interface FaitsNegoce {
  /** Demandes reçues (envoyées à ce négoce). */
  sollicitations: number;
  /** Réponses exploitables (une offre, des prix ou un devis). */
  reponses: number;
  /** « Je ne peux pas chiffrer » : une réponse honnête, comptée à part (elle n'est pas un silence). */
  refus: number;
  /** Délai de chaque réponse, en heures. */
  delaisHeures: readonly number[];
  /** Lignes demandées dans les demandes auxquelles il a répondu, et lignes qu'il a chiffrées. */
  lignesDemandees: number;
  lignesChiffrees: number;
  /** Familles des lignes qu'il a réellement chiffrées. */
  familles: readonly string[];
}

export interface ScoreFiabilite {
  /** 0 à 100 ; null tant que le négoce a moins de `MIN_SOLLICITATIONS` demandes (pas de jugement sur trop peu). */
  score: number | null;
  tauxReponse: number;
  delaiMoyenHeures: number | null;
  completude: number | null;
  familles: string[];
  base: string;
}

export const MIN_SOLLICITATIONS = 3;

/**
 * Le score : 50 % taux de réponse (un refus motivé compte moitié : il vaut mieux qu'un silence), 30 % complétude des
 * offres, 20 % délai (plein sous 24 h, nul à 7 jours et au-delà). Des faits, pas une opinion ; et dit avec sa base.
 */
export function scoreFiabilite(f: FaitsNegoce): ScoreFiabilite {
  const n = Math.max(0, f.sollicitations);
  const tauxReponse = n ? Math.min(1, (f.reponses + 0.5 * f.refus) / n) : 0;
  const delaiMoyenHeures = f.delaisHeures.length ? Math.round((f.delaisHeures.reduce((s, x) => s + x, 0) / f.delaisHeures.length) * 10) / 10 : null;
  const completude = f.lignesDemandees > 0 ? Math.min(1, f.lignesChiffrees / f.lignesDemandees) : null;
  const noteDelai = delaiMoyenHeures === null ? 0 : delaiMoyenHeures <= 24 ? 1 : delaiMoyenHeures >= 168 ? 0 : 1 - (delaiMoyenHeures - 24) / 144;
  const score = n < MIN_SOLLICITATIONS ? null : Math.round(100 * (0.5 * tauxReponse + 0.3 * (completude ?? 0) + 0.2 * noteDelai));
  const familles = [...new Set(f.familles)].sort();
  const base = `${n} demande${n > 1 ? "s" : ""}, ${f.reponses} réponse${f.reponses > 1 ? "s" : ""}${f.refus ? `, ${f.refus} « ne peut pas chiffrer »` : ""}`;
  return { score, tauxReponse: Math.round(tauxReponse * 100) / 100, delaiMoyenHeures, completude: completude === null ? null : Math.round(completude * 100) / 100, familles, base };
}

/* ---------------------------------------------------------------------------------- les familles configurables */

export interface FamilleConfiguree {
  code: string;
  libelle: string;
  ordre: number;
  /** Proposée dans les achats groupés et les filtres. */
  active: boolean;
}

/** Un code de famille : minuscules, chiffres et « _ », 2 à 40 caractères (« couverture », « second_oeuvre »). */
export const codeFamilleValide = (code: string) => /^[a-z][a-z0-9_]{1,39}$/.test(code);

/** Les familles actives, dans l'ordre choisi ; leurs libellés par code (un code inconnu garde son code lisible). */
export function famillesActives(familles: readonly FamilleConfiguree[]): { codes: string[]; libelles: Record<string, string> } {
  const triees = [...familles].sort((a, b) => a.ordre - b.ordre || a.code.localeCompare(b.code));
  return { codes: triees.filter((f) => f.active).map((f) => f.code), libelles: Object.fromEntries(triees.map((f) => [f.code, f.libelle])) };
}

/* ---------------------------------------------------------------------------------- les doublons incertains */

export interface FicheNegoce {
  nom: string;
  email: string;
  telephone?: string | null;
  siret?: string | null;
}

const DOMAINES_GENERIQUES = new Set(["gmail.com", "orange.fr", "wanadoo.fr", "free.fr", "hotmail.fr", "hotmail.com", "outlook.fr", "outlook.com", "yahoo.fr", "yahoo.com", "laposte.net", "sfr.fr", "icloud.com"]);
const MOTS_VIDES = new Set(["sa", "sas", "sarl", "eurl", "et", "de", "des", "du", "la", "le", "les", "negoce", "materiaux", "bois", "agence"]);
const motsDuNom = (s: string) =>
  new Set(
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((m) => m.length > 1 && !MOTS_VIDES.has(m)),
  );
const chiffres = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").replace(/^33/, "0");

/**
 * DOUBLON INCERTAIN (Greg, 7 novembre 2026, point 14) : un négoce ajouté ressemble en partie à un négoce déjà connu sans
 * correspondance certaine (l'e-mail diffère) : même téléphone, même SIRET, ou même domaine d'e-mail professionnel, ou
 * noms très proches. Rend la raison, sinon null. Ne fusionne JAMAIS rien : c'est une exception à examiner.
 */
export function doublonIncertain(nouveau: FicheNegoce, existants: readonly FicheNegoce[]): { avec: string; raison: string } | null {
  const email = nouveau.email.trim().toLowerCase();
  const domaine = email.split("@")[1] ?? "";
  const mots = motsDuNom(nouveau.nom);
  for (const e of existants) {
    const autre = e.email.trim().toLowerCase();
    if (autre === email) continue; // même e-mail : un vrai doublon, déjà refusé ailleurs, pas « incertain »
    if (chiffres(nouveau.telephone).length >= 9 && chiffres(nouveau.telephone) === chiffres(e.telephone)) return { avec: e.nom, raison: "même téléphone, e-mail différent" };
    if (chiffres(nouveau.siret).length === 14 && chiffres(nouveau.siret) === chiffres(e.siret)) return { avec: e.nom, raison: "même SIRET, e-mail différent" };
    const leurs = motsDuNom(e.nom);
    const communs = [...mots].filter((m) => leurs.has(m)).length;
    const proche = communs > 0 && communs / Math.max(mots.size, leurs.size) >= 0.6;
    if (proche && domaine && !DOMAINES_GENERIQUES.has(domaine) && autre.endsWith(`@${domaine}`)) return { avec: e.nom, raison: "nom proche et même domaine d'e-mail" };
    if (proche) return { avec: e.nom, raison: "nom très proche, e-mail différent" };
  }
  return null;
}
