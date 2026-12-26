/**
 * ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026 : « Mobiiz regroupe les besoins, consulte les négoces, compare les
 * offres et transmet les résultats. Ensuite, les artisans et les négoces traitent directement ensemble. »). Code pur :
 *
 * - le CATALOGUE est une donnée réglée dans l'admin (familles, références, rythme, minimum, départements), jamais écrite
 *   ici ; une référence est un produit que Mobiiz connaît déjà (`PRODUITS_V1`) et les valeurs qui la définissent ;
 * - le CALENDRIER : une session par famille et par département, tous les N jours, à 18 h (heure de Paris en hiver) ;
 * - le MINIMUM : N artisans différents par FAMILLE ; atteint, toutes ses références partent, même à un seul artisan ;
 *   sinon la session est reportée à la suivante ;
 * - le DÉLAI des négoces en jours ouvrés (week-ends et jours fériés exclus), la relance à mi-délai ;
 * - la COMPARAISON des offres par le code seul : prix HT × quantités, unité de comparaison, livraison, couverture complète.
 *   Une donnée manquante n'est JAMAIS un prix nul ; aucun gagnant n'est forcé ;
 * - l'OFFRE PERSONNELLE de chaque artisan, d'après ses seules quantités.
 */
import { z } from "zod";
import { normalizeText } from "../trades/trade-profile.js";
import { produitV1, type ProduitV1 } from "./achats-groupes-v1.js";

/* ------------------------------------------------------------------------------------------- les réglages */

/** Les réglages généraux des sessions (Admin › Achats groupés › Réglages), sans redéploiement. */
export const reglagesSessionsSchema = z.object({
  /** « gratuit » : participer ET voir le négoce retenu, pour tous (Greg, 29 novembre 2026). « pro » : le nom et les
   * coordonnées du négoce retenu sont réservés à Pro (le prix reste visible). Gardé pour plus tard, sans code. */
  acces: z.enum(["gratuit", "pro"]).default("gratuit"),
  /** Jours ouvrés laissés aux négoces pour répondre (relance automatique à mi-délai). */
  delaiNegocesJoursOuvres: z.number().int().min(1).max(15).default(3),
  /** Négoces consultés au plus par session (les négoces invités par les artisans d'abord). */
  maxNegoces: z.number().int().min(1).max(20).default(8),
  /** Au-delà (en m² de toiture, ou l'équivalent par article), une quantité est « inhabituelle » : confirmée d'une case,
   * jamais refusée (Greg, 18 décembre 2026). */
  seuilInhabituelM2: z.number().int().min(100).max(100000).default(3000),
  /** La pause des fêtes (Greg, 19 décembre 2026) : aucune clôture du 24 décembre au 1er janvier inclus. */
  pauseFetes: z.object({ active: z.boolean(), du: z.string().regex(/^\d{2}-\d{2}$/), au: z.string().regex(/^\d{2}-\d{2}$/) }).default({ active: true, du: "12-24", au: "01-01" }),
});
export type ReglagesSessions = z.infer<typeof reglagesSessionsSchema>;
export const REGLAGES_SESSIONS_DEFAUT: ReglagesSessions = reglagesSessionsSchema.parse({});

/** Les rythmes proposés dans l'admin (en jours). */
export const RYTHMES_SESSION = [
  { jours: 7, libelle: "Toutes les semaines" },
  { jours: 15, libelle: "Tous les 15 jours" },
  { jours: 30, libelle: "Tous les mois" },
] as const;
/**
 * RÈGLE CHANGÉE (Greg, 26 décembre 2026) : avant, 2 artisans par famille, réglable jusqu'à 1 → 3 artisans distincts AU MOINS,
 * toujours : à 2, chacun pouvait déduire la quantité de l'autre. L'admin peut demander plus, jamais moins.
 */
export const MINIMUM_ARTISANS_PLANCHER = 3;
export const MINIMUM_ARTISANS_DEFAUT = MINIMUM_ARTISANS_PLANCHER;
export const minimumEffectif = (minimum: number) => Math.max(MINIMUM_ARTISANS_PLANCHER, minimum);

/** L'unité de base de comparaison d'une référence : le prix que le négoce donne, et comment la quantité s'y ramène. */
export const UNITES_COMPARAISON = [
  { code: "mille", libelle: "au mille", court: "le mille", depuis: "piece", diviseur: 1000 },
  { code: "piece", libelle: "à la pièce", court: "la pièce", depuis: "piece", diviseur: 1 },
  { code: "m", libelle: "au mètre", court: "le mètre", depuis: "m", diviseur: 1 },
  { code: "m2", libelle: "au m²", court: "le m²", depuis: "m2", diviseur: 1 },
] as const;
export type CodeComparaison = (typeof UNITES_COMPARAISON)[number]["code"];
export const uniteComparaison = (code: string) => UNITES_COMPARAISON.find((u) => u.code === code) ?? null;

/** Les unités de comparaison possibles pour un produit (une ardoise au mille ou à la pièce ; un liteau au mètre). */
export function comparaisonsPossibles(type: string): (typeof UNITES_COMPARAISON)[number][] {
  const p = produitV1(type);
  return p ? UNITES_COMPARAISON.filter((u) => u.depuis === p.unite.code) : [];
}

/** La quantité d'un besoin (unité du produit) dans l'unité de comparaison (4 800 pièces = 4,8 mille). */
export function quantiteComparee(quantiteProduit: number, code: string): number {
  const u = uniteComparaison(code);
  return u ? Math.round((quantiteProduit / u.diviseur) * 1000) / 1000 : quantiteProduit;
}

/**
 * La quantité demandée, EN CLAIR pour le négoce (25 décembre 2026) : « 10 053 ardoises », jamais « 10,053 (le mille) ».
 * La quantité figée est dans l'unité de comparaison (le mille) : elle est remise dans l'unité du produit. Produit ou
 * unité inconnus : le nombre seul.
 */
export function quantiteDemandeeEnClair(r: { type: string; quantite: number; uniteComparaison: string }): string {
  const base = Math.round(r.quantite * (uniteComparaison(r.uniteComparaison)?.diviseur ?? 1) * 100) / 100;
  const nombre = base.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ");
  const u = produitV1(r.type)?.unite;
  return u ? `${nombre} ${base >= 2 ? u.pluriel : u.singulier}` : nombre;
}

/* ------------------------------------------------------------------------------------------- le catalogue */

export interface ReferenceCatalogue {
  id: string;
  libelle: string;
  /** Le produit que Mobiiz connaît (`PRODUITS_V1`). */
  type: string;
  /** Les valeurs qui définissent la référence ; une caractéristique absente vaut « toutes » (l'épaisseur d'une ardoise). */
  attributs: Readonly<Record<string, string>>;
  uniteComparaison: string;
}

const norm = (v: string) => normalizeText(v).replace(/,/g, ".").replace(/\s+/g, "");

/** Une référence du catalogue convient-elle à ce besoin (même produit, mêmes valeurs pour ce que la référence fixe) ? */
export function referenceCorrespond(ref: Pick<ReferenceCatalogue, "type" | "attributs">, besoin: { type: string; attributs: Readonly<Record<string, string | undefined>> }): boolean {
  if (ref.type !== besoin.type) return false;
  return Object.entries(ref.attributs).every(([k, v]) => !!besoin.attributs[k] && norm(besoin.attributs[k]!) === norm(v));
}

type CriteresReference = Pick<ReferenceCatalogue, "type" | "attributs">;

const specialise = (a: CriteresReference, b: CriteresReference) =>
  Object.keys(a.attributs).length > Object.keys(b.attributs).length && referenceCorrespond(b, a);

/** Deux périmètres se recoupent sans priorité technique démontrable. L'unité de comparaison ne sépare pas les besoins. */
export function referencesAmbigues(a: CriteresReference, b: CriteresReference): boolean {
  return a.type === b.type
    && Object.entries(a.attributs).every(([k, v]) => b.attributs[k] === undefined || norm(v) === norm(b.attributs[k]!))
    && !specialise(a, b) && !specialise(b, a);
}

/** Les correspondances maximales. Un catalogue ancien peut encore contenir des cas ambigus. */
export function referencesDuBesoin<R extends CriteresReference>(refs: readonly R[], besoin: { type: string; attributs: Readonly<Record<string, string | undefined>> }): R[] {
  const correspondances = refs.filter((r) => referenceCorrespond(r, besoin));
  return correspondances.filter((r) => !correspondances.some((autre) => specialise(autre, r)));
}

export function referenceDuBesoin<R extends CriteresReference>(refs: readonly R[], besoin: { type: string; attributs: Readonly<Record<string, string | undefined>> }): R | null {
  const correspondances = referencesDuBesoin(refs, besoin);
  return correspondances.length === 1 ? correspondances[0]! : null;
}

/**
 * Les références qu'un besoin INCOMPLET peut encore devenir (Greg, 29 novembre 2026 : « un article À préciser ne peut pas
 * être ajouté au groupé : bouton Préciser d'abord ») : même produit, et aucune valeur écrite qui contredit la référence
 * (« ardoise 32 × 22 » peut devenir « 32 × 22 · Espagne · 1er choix », jamais « 30 × 20 »).
 */
export function referencesPossibles<R extends Pick<ReferenceCatalogue, "type" | "attributs">>(refs: readonly R[], besoin: { type: string; attributs: Readonly<Record<string, string | undefined>> }): R[] {
  return refs.filter((r) => r.type === besoin.type && Object.entries(r.attributs).every(([k, v]) => !besoin.attributs[k] || besoin.attributs[k] === "apreciser" || norm(besoin.attributs[k]!) === norm(v)));
}

/** Une référence proposée par l'admin est-elle valable ? (produit connu, valeurs parmi ses choix, unité compatible) */
export function fautesDeReference(r: { type: string; attributs: Readonly<Record<string, string>>; uniteComparaison: string; libelle: string }): string[] {
  const fautes: string[] = [];
  const p = produitV1(r.type);
  if (!p) return ["Produit inconnu de Mobiiz."];
  // Une référence sans aucune caractéristique (« Ardoise » tout court) ne se chiffre pas (recette du 25 décembre 2026).
  if (p.caracteristiques.length && !Object.keys(r.attributs).length) fautes.push(`Choisis au moins une caractéristique (ex. : ${p.caracteristiques[0]!.libelle.toLowerCase()}).`);
  for (const [k, v] of Object.entries(r.attributs)) {
    const c = p.caracteristiques.find((x) => x.attribut === k);
    if (!c) fautes.push(`« ${k} » n'est pas une caractéristique de ${p.libelle.toLowerCase()}.`);
    else if (!c.options.some((o) => o.valeur === v)) fautes.push(`${c.libelle} : « ${v} » n'est pas un choix connu.`);
  }
  if (!comparaisonsPossibles(r.type).some((u) => u.code === r.uniteComparaison)) fautes.push(`Unité de comparaison incompatible avec ${p.libelle.toLowerCase()} (${p.unite.pluriel}).`);
  if (!r.libelle.trim()) fautes.push("Le nom de la référence est vide.");
  return fautes;
}

/** Le nom proposé pour une référence (« Ardoise naturelle · 32 × 22 · Espagne · 1er choix »), avec ses seules valeurs fixées. */
export function nomDeReference(type: string, attributs: Readonly<Record<string, string>>): string {
  const p = produitV1(type);
  if (!p) return type;
  const morceaux = p.caracteristiques
    .filter((c) => attributs[c.attribut])
    .map((c) => {
      const v = attributs[c.attribut]!;
      const o = c.options.find((x) => x.valeur === v);
      return c.ecrire ? c.ecrire(v) : (o?.libelle ?? v);
    });
  return [p.libelle, ...morceaux].join(" · ");
}

/** Ce que voit l'artisan d'une famille (l'aperçu de l'admin) : son nom, ses références, la prochaine clôture. */
export interface ApercuFamille {
  nom: string;
  references: string[];
  prochaineCloture: Date | null;
  minimum: number;
}

/* -------------------------------------------------------------------------------------------- le calendrier */

const JOUR = 86_400_000;
/** 18 h à Paris en hiver (17 h UTC). Gardé pour mémoire : l'heure se calcule maintenant à Paris (`a18hParis`). */
export const HEURE_CLOTURE_UTC = 17;

/**
 * LA PAUSE DES FÊTES (Greg, 19 décembre 2026) : aucune session ne clôture entre ces deux jours (inclus, « MM-JJ ») ; la
 * session concernée passe au premier jour ouvré qui suit, puis le rythme reprend de là. Réglable dans l'admin.
 */
export interface PauseCalendrier {
  active: boolean;
  du: string;
  au: string;
}
export const PAUSE_FETES_DEFAUT: PauseCalendrier = { active: true, du: "12-24", au: "01-01" };

/** Le jour à Paris (« AAAA-MM-JJ ») d'un instant. */
export function jourParis(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** 18 h à Paris ce jour-là, été comme hiver (Greg, 19 décembre 2026 ; avant : 17 h UTC, soit 19 h l'été). */
export function a18hParis(jour: string): Date {
  const essai = new Date(`${jour}T17:00:00Z`);
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23" }).formatToParts(essai).find((x) => x.type === "hour")?.value);
  return new Date(essai.getTime() + (18 - heure) * 3_600_000);
}

const plusJours = (jour: string, n: number) => {
  const [a, m, j] = jour.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};

export function dansLaPause(jour: string, pause: PauseCalendrier | null | undefined): boolean {
  if (!pause?.active) return false;
  const md = jour.slice(5);
  return pause.du <= pause.au ? md >= pause.du && md <= pause.au : md >= pause.du || md <= pause.au;
}

/** Le jour de clôture réel : hors de la pause (premier jour ouvré après), sinon le jour lui-même. */
export function jourHorsPause(jour: string, pause: PauseCalendrier | null | undefined): string {
  if (!dansLaPause(jour, pause)) return jour;
  let j = jour;
  for (let i = 0; i < 40 && dansLaPause(j, pause); i++) j = plusJours(j, 1);
  for (let i = 0; i < 10 && !estJourOuvre(new Date(`${j}T12:00:00Z`)); i++) j = plusJours(j, 1);
  return j;
}

/** La clôture d'un jour donné : 18 h à Paris, hors de la pause. */
export const clotureDuJour = (jour: string, pause: PauseCalendrier | null | undefined = PAUSE_FETES_DEFAUT) => a18hParis(jourHorsPause(jour, pause));

/** La première clôture d'une famille activée maintenant : dans `rythme` jours, à 18 h à Paris. */
export function premiereCloture(maintenant: Date, rythmeJours: number, pause: PauseCalendrier | null | undefined = PAUSE_FETES_DEFAUT): Date {
  return clotureDuJour(plusJours(jourParis(maintenant), rythmeJours), pause);
}

/** La clôture qui suit une clôture donnée (report, ou « rejoindre la session suivante ») : `rythme` jours plus tard. */
export function clotureSuivante(cloture: Date, rythmeJours: number, pause: PauseCalendrier | null | undefined = PAUSE_FETES_DEFAUT): Date {
  return clotureDuJour(plusJours(jourParis(cloture), rythmeJours), pause);
}

/**
 * La clôture de la session ouverte à cet instant : depuis l'ancre, de `rythme` en `rythme` jours (une clôture décalée par la
 * pause fait repartir le rythme de sa nouvelle date), la première encore à venir.
 */
export function clotureEnCours(ancre: Date, rythmeJours: number, maintenant: Date, pause: PauseCalendrier | null | undefined = PAUSE_FETES_DEFAUT): Date {
  let c = clotureDuJour(jourParis(ancre), pause);
  for (let i = 0; i < 2000 && c <= maintenant; i++) c = clotureSuivante(c, rythmeJours, pause);
  return c;
}

/** Le dimanche de Pâques (algorithme de Meeus), pour les jours fériés mobiles. */
function paques(annee: number): Date {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(annee, mois - 1, jour));
}

/** Les jours fériés français (métropole), en « AAAA-MM-JJ ». */
export function joursFeries(annee: number): Set<string> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const p = paques(annee).getTime();
  return new Set([
    `${annee}-01-01`, `${annee}-05-01`, `${annee}-05-08`, `${annee}-07-14`, `${annee}-08-15`, `${annee}-11-01`, `${annee}-11-11`, `${annee}-12-25`,
    iso(new Date(p + 1 * JOUR)), // lundi de Pâques
    iso(new Date(p + 39 * JOUR)), // Ascension
    iso(new Date(p + 50 * JOUR)), // lundi de Pentecôte
  ]);
}

export function estJourOuvre(d: Date): boolean {
  const jour = d.getUTCDay();
  return jour !== 0 && jour !== 6 && !joursFeries(d.getUTCFullYear()).has(d.toISOString().slice(0, 10));
}

/** `n` jours ouvrés après un instant, à la même heure (3 jours ouvrés après un vendredi soir : le mercredi soir). */
export function ajouterJoursOuvres(depart: Date, n: number): Date {
  let d = new Date(depart.getTime());
  let restants = n;
  while (restants > 0) {
    d = new Date(d.getTime() + JOUR);
    if (estJourOuvre(d)) restants--;
  }
  return d;
}

/** La relance automatique : à mi-délai entre l'envoi de la consultation et l'échéance. */
export const relanceAMiDelai = (envoi: Date, echeance: Date) => new Date(envoi.getTime() + Math.round((echeance.getTime() - envoi.getTime()) / 2));

/* -------------------------------------------------------------------------------------------- le minimum */

/**
 * Le minimum se compte par FAMILLE (Greg, 29 novembre 2026 ; 3 au moins depuis le 26 décembre 2026) : des entreprises DIFFÉRENTES,
 * toutes références confondues. Atteint : toutes les références de la famille partent, même celles d'un seul artisan.
 */
export function familleAtteintMinimum(participations: readonly { companyId: string }[], minimum: number): { atteint: boolean; artisans: number } {
  const artisans = new Set(participations.map((p) => p.companyId)).size;
  return { atteint: artisans >= minimumEffectif(minimum), artisans };
}

export const phraseReport = (prochaine: Date) =>
  `Pas assez d'artisans cette fois : pas de demande groupée. Tu peux envoyer ta part tout de suite à tes négoces, comme une demande normale. Sinon, ton besoin est gardé pour la session du ${dateCourte(prochaine)}.`;

/**
 * Assez d'artisans, mais AUCUN négoce à consulter (25 décembre 2026) : la vérité, et le besoin passe au groupé suivant,
 * comme quand il manque des artisans. Avant : la session partait « en consultation » chez 0 négoce, et l'écran disait
 * « Devis attendus d'ici … ».
 */
export const PHRASE_AUCUN_NEGOCE = "Aucun négoce à consulter pour cette session.";
export const phraseReportSansNegoce = (prochaine: Date) => `${PHRASE_AUCUN_NEGOCE.slice(0, -1)} : invite tes négoces, ton besoin passe au groupé du ${dateCourte(prochaine)}.`;

/* ------------------------------------------------------------------------------------- la liste des négoces */

/**
 * Les négoces consultés : d'abord ceux invités par les participants (les plus invités d'abord), puis l'annuaire de Mobiiz
 * pour ce département ; une seule consultation par adresse e-mail, même si dix artisans invitent le même négoce ; au plus
 * `max`. Le lien entre chaque artisan et les négoces qu'il a invités est gardé ailleurs (les invitations).
 */
export function negocesAConsulter(
  invitations: readonly { companyId: string; email: string; nom: string; telephone?: string | null }[],
  annuaire: readonly { email: string; nom: string; negoceId?: string | null }[],
  max: number,
): { email: string; nom: string; telephone: string | null; negoceId: string | null; invitePar: number }[] {
  const cle = (e: string) => e.trim().toLowerCase();
  const parEmail = new Map<string, { email: string; nom: string; telephone: string | null; negoceId: string | null; invitants: Set<string>; ordre: number }>();
  invitations.forEach((i, ordre) => {
    const k = cle(i.email);
    if (!k.includes("@")) return;
    const x = parEmail.get(k) ?? { email: i.email.trim(), nom: i.nom.trim() || i.email.trim(), telephone: i.telephone?.trim() || null, negoceId: null, invitants: new Set<string>(), ordre };
    x.invitants.add(i.companyId);
    parEmail.set(k, x);
  });
  const invites = [...parEmail.values()].sort((a, b) => b.invitants.size - a.invitants.size || a.ordre - b.ordre);
  const liste = invites.map((x) => ({ email: x.email, nom: x.nom, telephone: x.telephone, negoceId: x.negoceId, invitePar: x.invitants.size }));
  for (const n of annuaire) {
    if (liste.length >= max) break;
    const k = cle(n.email);
    if (!k.includes("@") || liste.some((x) => cle(x.email) === k)) continue;
    liste.push({ email: n.email.trim(), nom: n.nom.trim(), telephone: null, negoceId: n.negoceId ?? null, invitePar: 0 });
  }
  return liste.slice(0, Math.max(1, max));
}

/* -------------------------------------------------------------------------------------------- les offres */

export const DISPONIBILITES = ["stock", "delai"] as const;
export const offreLigneSchema = z.object({
  referenceId: z.string().min(1),
  /** Prix HT dans l'unité de comparaison de la référence (au mille, au mètre…). */
  prixUnitaireHt: z.number().positive().max(1_000_000).nullable(),
  /** L'unité de vente et le conditionnement, tels que le négoce les écrit (c'est lui qui les donne, jamais Mobiiz). */
  conditionnement: z.string().trim().max(120).default(""),
  disponibilite: z.enum(DISPONIBILITES).nullable(),
  delaiJours: z.number().int().min(0).max(120).nullable().default(null),
});
export const offreNegoceSchema = z.object({
  siret: z.string().trim().regex(/^\d{14}$/),
  lignes: z.array(offreLigneSchema).min(1).max(50),
  livraison: z.object({
    /**
     * Frais HT par livraison sur chantier ; 0 = franco, dit par le négoce. Absent : inconnu (jamais compté comme 0). Depuis le
     * 12 décembre 2026, le prix se donne par code postal (`fraisParCodePostal`) ; ce champ reste pour les offres d'avant et
     * vaut pour un code postal que le négoce n'a pas chiffré à part.
     */
    fraisParLivraisonHt: z.number().min(0).max(100_000).nullable().default(null),
    /**
     * LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : la livraison est toujours à chiffrer, sur une ligne à part, par code
     * postal de chantier (dans un groupé, chaque artisan peut avoir le sien). 0 = franco.
     */
    fraisParCodePostal: z.record(z.string().regex(/^\d{5}$/), z.number().min(0).max(100_000)).default({}),
    /** La ville du dépôt du négoce, montrée à l'artisan avec l'offre (où il peut venir chercher). */
    villeDepot: z.string().trim().max(80).default(""),
    /** Franco à partir de ce montant HT par commande (facultatif). */
    francoAPartirDeHt: z.number().min(0).max(10_000_000).nullable().default(null),
    retraitPossible: z.boolean().default(true),
    conditions: z.string().trim().max(600).default(""),
  }),
  /** Jusqu'à quand le tarif reste applicable (AAAA-MM-JJ). */
  validiteJusquau: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalHt: z.number().positive().max(100_000_000).nullable(),
  /** « Mon tarif s'applique aussi à un artisan qui commande seul. » */
  applicableIndividuellement: z.boolean().default(false),
  /** « Les informations saisies correspondent à mon devis PDF joint. » */
  confirmeConforme: z.literal(true),
});
export type OffreNegoceSaisie = z.infer<typeof offreNegoceSchema>;
/** La livraison d'une offre telle qu'on la relit : une offre d'avant le 12 décembre 2026 n'a ni prix par code postal ni ville. */
export type LivraisonLue = Omit<OffreNegoceSaisie["livraison"], "fraisParCodePostal" | "villeDepot"> & { fraisParCodePostal?: Record<string, number>; villeDepot?: string };

export interface VolumeReference {
  referenceId: string;
  libelle: string;
  /** La quantité totale dans l'unité de comparaison. */
  quantite: number;
  uniteComparaison: string;
}

export interface AnalyseOffre {
  complete: boolean;
  /** Fiable : complète et sans incohérence (le total dit correspond au détail). */
  fiable: boolean;
  manques: string[];
  alertes: string[];
  /** Le coût global comparable (HT), seulement si l'offre est complète ; jamais avec une donnée manquante prise pour 0. */
  coutGlobalHt: number | null;
  detailHt: number | null;
}

const arrondi2 = (n: number) => Math.round(n * 100) / 100;
export const TOLERANCE_TOTAL = 0.02;

/**
 * L'analyse d'une offre par le code (Greg : « Une donnée manquante ne doit jamais être considérée comme un prix nul ») :
 * chaque référence chiffrée, la disponibilité dite, la livraison connue s'il y a des livraisons, la validité à venir, le
 * PDF déposé. Le coût global = Σ prix × quantité totale + frais × nombre de livraisons (franco si le seuil est atteint
 * pour la commande de chaque chantier n'est pas connu ici : les frais comptent pour chaque livraison, au pire).
 */
export function analyserOffre(o: { lignes: readonly z.infer<typeof offreLigneSchema>[]; livraison: LivraisonLue; validiteJusquau: string; totalHt: number | null; pdf: boolean }, volumes: readonly VolumeReference[], livraisons: readonly (string | null)[], aujourdhui: Date): AnalyseOffre {
  const manques: string[] = [];
  const alertes: string[] = [];
  let detail = 0;
  for (const v of volumes) {
    const l = o.lignes.find((x) => x.referenceId === v.referenceId);
    if (!l || l.prixUnitaireHt === null || !(l.prixUnitaireHt > 0)) {
      manques.push(`Prix manquant : ${v.libelle}`);
      continue;
    }
    if (!l.disponibilite) manques.push(`Disponibilité manquante : ${v.libelle}`);
    if (l.disponibilite === "delai" && (l.delaiJours === null || l.delaiJours === undefined)) manques.push(`Délai manquant : ${v.libelle}`);
    detail += l.prixUnitaireHt * v.quantite;
  }
  // Une livraison par chantier (son code postal) : chacune doit avoir son prix, jamais pris pour 0.
  const fraisLivraisons = livraisons.map((cp) => fraisLivraisonPour(o.livraison, cp));
  const sansPrix = [...new Set(livraisons.filter((cp, i) => fraisLivraisons[i] === null).map((cp) => cp ?? "sans code postal"))];
  if (sansPrix.length) manques.push(`Frais de livraison manquants : ${sansPrix.join(", ")}`);
  if (!o.pdf) manques.push("Devis PDF manquant");
  if (o.totalHt === null) manques.push("Montant total manquant");
  if (o.validiteJusquau < aujourdhui.toISOString().slice(0, 10)) manques.push("Offre déjà expirée");
  const complete = manques.length === 0;
  const detailHt = complete ? arrondi2(detail) : null;
  // Le total d'un devis compte les livraisons, ou pas : les deux sont justes (26 décembre 2026 ; avant, dès trois chantiers,
  // un total livraison comprise était « à vérifier » et l'offre n'était plus proposée).
  const livraisonHt = fraisLivraisons.reduce<number>((t, f) => t + (f ?? 0), 0);
  const juste = (attendu: number) => Math.abs(o.totalHt! - attendu) <= Math.max(1, attendu * TOLERANCE_TOTAL);
  if (complete && o.totalHt !== null && detailHt !== null && !juste(detailHt) && !juste(detailHt + livraisonHt))
    alertes.push(`Le total dit (${euros(o.totalHt)}) ne correspond pas au détail (${euros(detailHt)}).`);
  const coutGlobalHt = complete ? arrondi2(detail + fraisLivraisons.reduce<number>((t, f) => t + (f ?? 0), 0)) : null;
  return { complete, fiable: complete && alertes.length === 0, manques, alertes, coutGlobalHt, detailHt };
}

/**
 * Le classement : seules les offres complètes ET fiables, du coût global le plus bas au plus haut (à égalité, la première
 * déposée). Aucune offre complète : aucun gagnant n'est forcé.
 */
export function classerOffres<T extends { id: string; deposeLe: Date; analyse: AnalyseOffre; ecartee?: boolean }>(offres: readonly T[]): { classees: T[]; gagnante: T | null } {
  const classees = offres
    .filter((o) => !o.ecartee && o.analyse.fiable && o.analyse.coutGlobalHt !== null)
    .sort((a, b) => a.analyse.coutGlobalHt! - b.analyse.coutGlobalHt! || a.deposeLe.getTime() - b.deposeLe.getTime());
  return { classees, gagnante: classees[0] ?? null };
}

/** Deux réponses du même établissement (même SIREN) : signalées à l'admin, qui garde l'une des deux. */
export function doublonsSiren<T extends { id: string; siret: string }>(offres: readonly T[]): T[][] {
  const groupes = new Map<string, T[]>();
  for (const o of offres) groupes.set(o.siret.slice(0, 9), [...(groupes.get(o.siret.slice(0, 9)) ?? []), o]);
  return [...groupes.values()].filter((g) => g.length > 1);
}

/* ---------------------------------------------------------------------------------- l'offre de l'artisan */

export interface LigneOffrePerso {
  referenceId: string;
  libelle: string;
  quantite: number;
  uniteComparaison: string;
  prixUnitaireHt: number;
  totalHt: number;
  conditionnement: string;
  disponibilite: string;
}
/** Le code postal d'un lieu de chantier (« Paimpol (22500) », « 22500 », « 3 rue X, 22500 Paimpol ») ; null sans code. */
export function codePostalDe(lieu: string | null | undefined): string | null {
  return /(?:^|\D)(\d{5})(?!\d)/.exec(lieu ?? "")?.[1] ?? null;
}

/** Le prix de la livraison d'un négoce pour un code postal : le sien s'il l'a chiffré, sinon son prix unique d'avant. */
export function fraisLivraisonPour(l: Pick<LivraisonLue, "fraisParLivraisonHt" | "fraisParCodePostal">, cp: string | null): number | null {
  const propre = cp ? l.fraisParCodePostal?.[cp] : undefined;
  return propre ?? l.fraisParLivraisonHt ?? null;
}

/** La phrase de la demande au négoce sur le retrait (Greg, 12 décembre 2026). */
export const PHRASE_RETRAIT_FACTURE = "Si l'artisan vient chercher sa commande au dépôt, la livraison est retirée de sa facture.";

/**
 * DEUX ÉCRITURES DU MÊME LIEU (recette du 25 décembre 2026) : « Quimper (29000) » et « 29000 » sont le même chantier, pas
 * deux livraisons. Un code postal écrit seul prend l'écriture complète du même code quand il n'y en a QU'UNE dans la
 * liste ; avec deux communes du même code (« Paimpol (22500) », « Kerfot (22500) »), il reste à part : on ne devine pas.
 * La règle de prix ne change pas (une livraison par lieu). Rend, pour chaque lieu tel qu'écrit, le lieu à retenir.
 */
export function lieuxUnifies(lieux: readonly (string | null | undefined)[]): (lieu: string | null | undefined) => string {
  const nommes = new Map<string, Map<string, string>>();
  for (const brut of lieux) {
    const lieu = (brut ?? "").trim();
    const cp = codePostalDe(lieu);
    if (!cp || lieu === cp) continue;
    const m = nommes.get(cp) ?? new Map<string, string>();
    if (!m.has(lieu.toLowerCase())) m.set(lieu.toLowerCase(), lieu);
    nommes.set(cp, m);
  }
  return (brut) => {
    const lieu = (brut ?? "").trim();
    if (!/^\d{5}$/.test(lieu)) return lieu;
    const m = nommes.get(lieu);
    return m && m.size === 1 ? [...m.values()][0]! : lieu;
  };
}

/** Une livraison de l'offre d'un artisan : un lieu (le sien, jamais montré à un autre), ses frais (0 = franco). */
export interface LivraisonOffrePerso {
  lieu: string;
  fraisHt: number | null;
}
export interface OffrePerso {
  lignes: LigneOffrePerso[];
  /** Le total des frais de livraison (somme des livraisons). */
  livraisonHt: number | null;
  /**
   * Greg, 5 décembre 2026 : une ligne de livraison par lieu (deux chantiers, deux livraisons, même prix unitaire).
   * Absent sur une offre figée avant ce jour.
   */
  livraisons?: LivraisonOffrePerso[];
  /** Retrait au dépôt ou livraison sur chantier (le choix de l'artisan). */
  reception: string;
  totalHt: number;
  tvaHt: number;
  totalTtc: number;
}

/** Ce qui manque dans la réponse d'un négoce, pour les seuls articles de CET artisan. */
export interface ReponseDeMonNegoce {
  nom: string;
  partielle: boolean;
  /** « Prix manquant : … », « Livraison à voir avec lui ». Jamais ce qui concerne un autre artisan. */
  manques: string[];
  applicableIndividuellement: boolean;
  validiteJusquau: string;
  /** Ce que le négoce a chiffré pour lui ; `null` : rien de ce qu'il demandait. */
  offre: OffrePerso | null;
}

/**
 * LA RÉPONSE D'UN DE SES NÉGOCES, MÊME PARTIELLE (Greg, 26 décembre 2026) : l'artisan la voit toujours, marquée « partielle »
 * quand un de SES articles n'a pas de prix ou que sa livraison n'est pas chiffrée. RÈGLE CHANGÉE : avant, une réponse
 * incomplète n'était montrée à personne.
 */
export function reponseDeMonNegoce(
  o: { nom: string; applicableIndividuellement: boolean; validiteJusquau: string; lignes: readonly z.infer<typeof offreLigneSchema>[]; livraison: LivraisonLue },
  besoins: Parameters<typeof offrePersonnelle>[1],
): ReponseDeMonNegoce {
  const chiffre = (b: { referenceId: string }) => (o.lignes.find((l) => l.referenceId === b.referenceId)?.prixUnitaireHt ?? null) !== null;
  const offre = offrePersonnelle(o, besoins.filter(chiffre));
  const manques = [...new Set(besoins.filter((b) => !chiffre(b)).map((b) => `Prix manquant : ${b.libelle}`))];
  if (offre && offre.livraisonHt === null) manques.push("Livraison à voir avec lui");
  return { nom: o.nom, partielle: manques.length > 0, manques, applicableIndividuellement: o.applicableIndividuellement, validiteJusquau: o.validiteJusquau, offre };
}

/**
 * L'offre d'UN artisan, d'après ses seules quantités : ses références, le prix du négoce, la livraison si l'artisan se fait
 * livrer (offerte au-delà du franco dit par le négoce). Jamais une quantité ni un nom d'un autre artisan.
 */
export function offrePersonnelle(
  o: { lignes: readonly z.infer<typeof offreLigneSchema>[]; livraison: LivraisonLue },
  besoins: readonly { referenceId: string; libelle: string; quantiteComparee: number; uniteComparaison: string; reception: string; lieu?: string }[],
): OffrePerso | null {
  // Greg, 5 décembre 2026 : UNE ligne par article, un seul total, même si la quantité vient de plusieurs chantiers.
  const parReference = new Map<string, (typeof besoins)[number] & { quantiteComparee: number }>();
  for (const b of besoins) {
    const deja = parReference.get(b.referenceId);
    parReference.set(b.referenceId, deja ? { ...deja, quantiteComparee: deja.quantiteComparee + b.quantiteComparee } : { ...b });
  }
  const lignes: LigneOffrePerso[] = [];
  const prixDe = new Map<string, number>();
  for (const b of parReference.values()) {
    const l = o.lignes.find((x) => x.referenceId === b.referenceId);
    if (!l || l.prixUnitaireHt === null) return null;
    prixDe.set(b.referenceId, l.prixUnitaireHt);
    const quantite = Math.round(b.quantiteComparee * 1000) / 1000;
    lignes.push({
      referenceId: b.referenceId,
      libelle: b.libelle,
      quantite,
      uniteComparaison: b.uniteComparaison,
      prixUnitaireHt: l.prixUnitaireHt,
      totalHt: arrondi2(l.prixUnitaireHt * quantite),
      conditionnement: l.conditionnement,
      disponibilite: l.disponibilite === "delai" && l.delaiJours !== null ? `Sous ${l.delaiJours} jour${l.delaiJours > 1 ? "s" : ""}` : l.disponibilite === "stock" ? "En stock" : "",
    });
  }
  if (!lignes.length) return null;
  const marchandise = arrondi2(lignes.reduce((s, l) => s + l.totalHt, 0));
  // Une livraison par lieu (même lieu écrit deux fois = une livraison) ; le franco se juge sur ce que porte CHAQUE livraison.
  const lieux = new Map<string, { lieu: string; marchandise: number }>();
  const unifie = lieuxUnifies(besoins.filter((b) => b.reception === "livraison").map((b) => b.lieu));
  for (const b of besoins) {
    if (b.reception !== "livraison") continue;
    const lieu = unifie(b.lieu);
    const cle = lieu.toLowerCase();
    const x = lieux.get(cle) ?? { lieu, marchandise: 0 };
    x.marchandise += (prixDe.get(b.referenceId) ?? 0) * b.quantiteComparee;
    lieux.set(cle, x);
  }
  const seuil = o.livraison.francoAPartirDeHt;
  const livraisons: LivraisonOffrePerso[] = [...lieux.values()].map((x) => ({
    lieu: x.lieu,
    fraisHt: seuil !== null && seuil !== undefined && arrondi2(x.marchandise) >= seuil ? 0 : fraisLivraisonPour(o.livraison, codePostalDe(x.lieu)),
  }));
  const livre = livraisons.length > 0;
  const inconnu = livraisons.some((l) => l.fraisHt === null || l.fraisHt === undefined);
  const livraisonHt = !livre ? 0 : inconnu ? null : arrondi2(livraisons.reduce((s, l) => s + (l.fraisHt ?? 0), 0));
  const totalHt = arrondi2(marchandise + (livraisonHt ?? 0));
  const tvaHt = arrondi2(totalHt * 0.2);
  return { lignes, livraisonHt, livraisons, reception: livre ? "livraison" : "retrait", totalHt, tvaHt, totalTtc: arrondi2(totalHt + tvaHt) };
}

/**
 * « JE VIENS CHERCHER AU DÉPÔT » (Greg, 12 décembre 2026) : après le choix du négoce, l'artisan peut retirer sa commande au
 * dépôt ; la livraison sort de son offre (ligne et total). Le choix se défait jusqu'à la commande (`offreLivree` garde
 * l'offre livrée d'origine).
 */
export function offreAuDepot(o: OffrePerso): OffrePerso {
  const totalHt = arrondi2(o.lignes.reduce((t, l) => t + l.totalHt, 0));
  const tvaHt = arrondi2(totalHt * 0.2);
  return { ...o, livraisonHt: 0, livraisons: [], reception: "retrait", totalHt, tvaHt, totalTtc: arrondi2(totalHt + tvaHt) };
}

/** La référence Mobiiz que l'artisan donne au négoce : session et participation, sans nom (« MZ-22-S14-7F3A »). */
export const referenceMobiiz = (departement: string, sessionNumero: number, participationId: string) =>
  `MZ-${departement}-S${sessionNumero}-${participationId.replace(/-/g, "").slice(-4).toUpperCase()}`;

/* ------------------------------------------------------------------------------------------- les textes */

const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, " ")} €`;
export const eurosHt = (n: number) => `${euros(n)} HT`;
export function dateCourte(d: Date): string {
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
}

/** Ce que le négoce doit savoir avant de chiffrer (Greg, 29 novembre 2026, point 4), mot pour mot dans le formulaire. */
export const INFORMATIONS_NEGOCE = [
  "Les quantités communiquées représentent un potentiel d'achat collectif.",
  "Mobiiz ne garantit aucun volume de commandes.",
  "Certains artisans peuvent finalement ne pas acheter.",
  "Le tarif retenu doit rester applicable aux participants pendant sa durée de validité, malgré les éventuels désistements.",
  "Votre offre pourra être communiquée aux artisans qui vous ont invité, même si elle n'est pas retenue.",
  "La livraison est toujours à chiffrer, sur une ligne à part, pour chaque code postal de chantier.",
  PHRASE_RETRAIT_FACTURE,
] as const;

export const PHRASE_SANS_OFFRE = "Aucune offre complète cette fois. Les réponses de tes négoces restent visibles. Tu peux passer ton besoin à la session suivante d'un toucher.";
export const PHRASE_COMMANDE_DECLAREE = "Merci ! Ça nous aide à mesurer ce que rapportent les achats groupés.";

/** Les statuts d'une session et leur phrase pour l'artisan. */
export const STATUTS_SESSION = ["ouverte", "reportee", "consultation", "analyse", "transmise", "sans_offre", "annulee"] as const;
export type StatutSession = (typeof STATUTS_SESSION)[number];
export const LIBELLES_SESSION: Readonly<Record<StatutSession, string>> = {
  ouverte: "Session ouverte",
  reportee: "Reportée à la session suivante",
  consultation: "Négoces consultés",
  analyse: "Offres en cours de comparaison",
  transmise: "Offre disponible",
  sans_offre: "Aucune offre complète",
  annulee: "Session annulée",
};

export type { ProduitV1 };
