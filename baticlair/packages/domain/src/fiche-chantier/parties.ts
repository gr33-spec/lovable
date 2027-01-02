import type { PartiesDeMetier } from "../referential/parties-d-ouvrage.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import { partiesDuMetier } from "../referential/parties-d-ouvrage.js";
import type { Referential } from "../referential/model.js";
import type { DouteDeFiche, Modification, VueDeFiche } from "./fiche-de-chantier.js";

/**
 * LES PARTIES D'UN OUVRAGE DANS LA FICHE (Greg, 24 décembre 2026 : « pans (longueur, rampant, surface) » ; « le pan nord fait
 * 8 m, pas 10 » ou le champ modifié à la main, et la liste suit). Chaque partie tient en quatre données de la fiche, à des clés
 * stables (`param:partie_<dimension>@p<n>`) : son nom, sa longueur, sa largeur, sa surface dite. Sa surface = longueur ×
 * largeur quand les deux sont dites, sinon la surface dite. La mesure de l'ouvrage = la somme des parties quand chacune a sa
 * surface (jamais comptée deux fois : la somme REMPLACE la mesure de l'ouvrage, elle ne s'y ajoute pas).
 * Rien de propre à un métier ici : les mots (« pan », « rampant ») viennent de la déclaration du métier (`PartiesDeMetier`).
 * Une fiche sans partie se lit et se calcule exactement comme avant.
 */
export type DimensionDePartie = "nom" | "longueur" | "largeur" | "surface";
export const DIMENSIONS_DE_PARTIE: readonly DimensionDePartie[] = ["nom", "longueur", "largeur", "surface"];

export interface PartieDeFiche {
  /** Le repère stable de la partie (« p1 »). */
  id: string;
  nom: string | null;
  longueur: string | null;
  largeur: string | null;
  /** La surface dite telle quelle (« un pan de 60 m² ») ; nulle quand elle se tire de la longueur et de la largeur. */
  surfaceDite: string | null;
  /** La surface qui compte : longueur × largeur, sinon la surface dite, sinon rien. */
  surface: number | null;
}

/** Une partie dite (dictée, phrase) : ce que l'artisan en a dit, rien de plus. */
export interface PartieDite {
  nom?: string | null;
  longueur?: number | null;
  largeur?: number | null;
  surface?: number | null;
}

type Donnees = Record<string, EngineAnswer>;

const CLE = /^param:partie_(nom|longueur|largeur|surface)@(p\d+|toutes)$/;
/** Toutes les parties oubliées d'un coup (l'artisan garde une surface dite pour tout l'ouvrage). */
export const PARTIES_OUBLIEES = "param:partie_oubli@toutes";

export const cleDePartie = (dimension: DimensionDePartie, id: string) => `param:partie_${dimension}@${id}`;
export function cleDePartieLue(cle: string): { dimension: DimensionDePartie; id: string } | null {
  const m = CLE.exec(cle);
  return m ? { dimension: m[1] as DimensionDePartie, id: m[2]! } : null;
}

const brute = (v: EngineAnswer | undefined): string | null => {
  if (v === undefined || v === null) return null;
  const t = (typeof v === "string" ? v : v.value).trim();
  return t ? t : null;
};
const nombre = (t: string | null): number | null => {
  const x = t === null ? NaN : Number(t.replace(",", "."));
  return Number.isFinite(x) && x > 0 ? x : null;
};
const centieme = (x: number) => Math.round(x * 100) / 100;
export const nombreDePartie = (x: number) => String(centieme(x));

function surfaceDe(longueur: string | null, largeur: string | null, dite: string | null): number | null {
  const [a, b] = [nombre(longueur), nombre(largeur)];
  return a !== null && b !== null ? centieme(a * b) : nombre(dite);
}

/** Les parties que la fiche tient, dans l'ordre de leurs repères. */
export function partiesDeLaFiche(donnees: Readonly<Donnees>): PartieDeFiche[] {
  const ids = new Set<string>();
  for (const k of Object.keys(donnees)) {
    const c = cleDePartieLue(k);
    if (c && c.id !== "toutes" && brute(donnees[k]) !== null) ids.add(c.id);
  }
  return [...ids]
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    .map((id) => {
      const [nom, longueur, largeur, surfaceDite] = DIMENSIONS_DE_PARTIE.map((d) => brute(donnees[cleDePartie(d, id)])) as [string | null, string | null, string | null, string | null];
      return { id, nom, longueur, largeur, surfaceDite, surface: surfaceDe(longueur, largeur, surfaceDite) };
    });
}

/** La somme des parties, seulement quand chacune a sa surface ; sinon rien (la mesure de l'ouvrage reste celle de la fiche). */
export function surfaceDesParties(parties: readonly PartieDeFiche[]): number | null {
  if (parties.length === 0 || parties.some((p) => p.surface === null)) return null;
  return centieme(parties.reduce((s, p) => s + p.surface!, 0));
}

/** La même valeur pour toutes les parties (le rampant commun), sinon rien. */
export function valeurCommune(parties: readonly PartieDeFiche[], dimension: "longueur" | "largeur"): string | null {
  const v = parties.map((p) => nombre(p[dimension]));
  return v.length > 0 && v.every((x) => x !== null && x === v[0]) ? nombreDePartie(v[0]!) : null;
}

/** Deux parties qui se valent (mêmes dimensions) : une correction sans nom les vise toutes. */
export const partiesIdentiques = (parties: readonly PartieDeFiche[]): boolean =>
  parties.every((p) => nombre(p.longueur) === nombre(parties[0]!.longueur) && nombre(p.largeur) === nombre(parties[0]!.largeur) && p.surface === parties[0]!.surface);

/** Les données d'une partie (une valeur nulle retire la donnée). */
export function poserUnePartie(donnees: Donnees, id: string, p: PartieDite): void {
  const poser = (d: DimensionDePartie, v: EngineAnswer | null | undefined) => {
    if (v === undefined) return;
    if (v === null) delete donnees[cleDePartie(d, id)];
    else donnees[cleDePartie(d, id)] = v;
  };
  poser("nom", p.nom === undefined ? undefined : p.nom?.trim() ? p.nom.trim() : null);
  poser("longueur", p.longueur === undefined ? undefined : p.longueur ? { value: nombreDePartie(p.longueur), unit: "m" } : null);
  poser("largeur", p.largeur === undefined ? undefined : p.largeur ? { value: nombreDePartie(p.largeur), unit: "m" } : null);
  poser("surface", p.surface === undefined ? undefined : p.surface ? { value: nombreDePartie(p.surface), unit: "m2" } : null);
}

/** Les parties dites remplacent celles de la fiche (une dictée qui redit le toit le redit en entier). */
export function remplacerLesParties(donnees: Donnees, dites: readonly PartieDite[]): void {
  oublierLesParties(donnees);
  dites.forEach((p, i) => {
    // Une surface dite ne se garde que sans longueur ni largeur : sinon elle se tire d'elles, jamais deux vérités.
    const complete = !!p.longueur && !!p.largeur;
    poserUnePartie(donnees, `p${i + 1}`, { nom: p.nom ?? null, longueur: p.longueur ?? null, largeur: p.largeur ?? null, surface: complete ? null : (p.surface ?? null) });
  });
}

export function oublierLesParties(donnees: Donnees): void {
  for (const k of Object.keys(donnees)) if (cleDePartieLue(k)) delete donnees[k];
}

/** Le nom d'une partie, comme on la dit (« Pan nord », « Pan 2 »). */
export function nomDeLaPartie(decl: PartiesDeMetier, p: PartieDeFiche): string {
  const mot = decl.mot.charAt(0).toUpperCase() + decl.mot.slice(1);
  return p.nom ? `${mot} ${p.nom}` : `${mot} ${p.id.slice(1)}`;
}

const fr = (x: number | string) => String(x).replace(".", ",");
/** Une partie en une ligne (« Pan nord : 10 m × 5 m = 50 m² »), pour un bouton ou le dossier de l'IA. */
export function partieEnClair(decl: PartiesDeMetier, p: PartieDeFiche): string {
  const mesures = p.longueur && p.largeur ? `${fr(p.longueur)} × ${fr(p.largeur)} m` : p.surface !== null ? `${fr(p.surface)} m²` : p.longueur ? `${fr(p.longueur)} m de long` : p.largeur ? `${decl.libelles.largeur.toLowerCase()} ${fr(p.largeur)} m` : "";
  return `${nomDeLaPartie(decl, p)}${mesures ? ` (${mesures})` : ""}`;
}

const n = (t: string) => normalizeText(t);

/** La dimension qu'une clé dite nomme (« longueur », « rampant », « param:partie_largeur@p1 »), avec les mots du métier. */
export function dimensionDite(decl: PartiesDeMetier, cle: string): DimensionDePartie | null {
  const lue = cleDePartieLue(cle);
  if (lue) return lue.dimension;
  const c = n(cle).replace(/^param:/, "").replace(/^partie_/, "");
  for (const d of DIMENSIONS_DE_PARTIE) {
    if (c === d || (decl.synonymes?.[d] ?? []).some((s) => n(s) === c)) return d;
  }
  if (c === n(decl.libelles.largeur)) return "largeur";
  if (decl.donneeDeLaLargeur && c === decl.donneeDeLaLargeur) return "largeur";
  return /^(?:m2|m²|surface)$/.test(c) ? "surface" : null;
}

/** Ce que vise une partie nommée par l'artisan ou l'IA : « toutes », un repère, un nom, ou rien de dit. */
export type CibleDePartie = { genre: "toutes" } | { genre: "aucune" } | { genre: "repere"; id: string } | { genre: "nom"; nom: string };

export function cibleDite(decl: PartiesDeMetier, dite: string | null | undefined): CibleDePartie {
  const brut = n(dite ?? "").replace(/[*]/g, " toutes ");
  const mots = new RegExp(`\\b(?:${n(decl.mot)}|${n(decl.pluriel)}|le|la|les|l|du|des|de)\\b`, "g");
  const t = brut.replace(mots, " ").replace(/\s+/g, " ").trim();
  if (!t || t === "?") return { genre: "aucune" };
  if (/^(?:toutes?|tous|tous deux|chaque|chacun|ensemble)$/.test(t) || /\b(?:les|tous les|toutes les) (?:deux|2|trois|3|quatre|4)\b/.test(brut)) return { genre: "toutes" };
  const repere = /^(?:p|n|numero )?(\d+)(?:er|ere|e|eme)?$/.exec(t);
  if (repere) return { genre: "repere", id: `p${repere[1]}` };
  const rang = ["premier", "deuxieme", "troisieme", "quatrieme"].indexOf(t.replace(/^second$/, "deuxieme").replace(/^premiere$/, "premier"));
  if (rang >= 0) return { genre: "repere", id: `p${rang + 1}` };
  return { genre: "nom", nom: t };
}

export const memeNom = (a: string | null, b: string) => a !== null && n(a) === n(b);

/** L'élément dont la mesure est la somme des parties : le premier ouvrage des sections du métier mesuré en m², sans mesure d'abord. */
export function elementDesParties<E extends { id: string; quantite: string | null; unite: string | null; ouvrage: string | null }>(ref: Referential, decl: PartiesDeMetier, elements: readonly E[]): E | null {
  const candidats = elements.filter((e) => {
    const w = e.ouvrage ? ref.workItems.find((x) => x.id === e.ouvrage) : undefined;
    if (!w?.section || !decl.sections.includes(w.section)) return false;
    return /^m(?:²|2)$/i.test((e.unite ?? "").trim()) || (e.quantite === null && w.params.some((p) => p.fromLineQuantity && p.unit === "m2"));
  });
  return candidats.find((e) => e.quantite === null || e.quantite === "") ?? candidats[0] ?? null;
}

/**
 * Les parties que la fiche laisse déduire quand aucune n'est dite : N parties égales, tirées du nombre dit, de la mesure de
 * l'ouvrage et de la largeur commune (« deux pans, 100 m², rampant 5 m » : deux pans de 10 × 5 m). Elles ne s'écrivent dans
 * la fiche qu'au moment où l'artisan en corrige une.
 */
export function partiesDeduites(nombreDit: number | null, mesure: number | null, largeur: number | null): PartieDite[] | null {
  if (!nombreDit || !Number.isInteger(nombreDit) || nombreDit < 1 || nombreDit > 8 || !mesure) return null;
  const une: PartieDite = largeur ? { longueur: centieme(mesure / nombreDit / largeur), largeur } : { surface: centieme(mesure / nombreDit) };
  return Array.from({ length: nombreDit }, () => ({ ...une }));
}

/** Ce que le code lit d'une modification qui vise une partie. */
export type LectureDePartie = { genre: "autre" } | { genre: "refus" } | { genre: "valides"; modifications: Modification[] } | { genre: "doute"; doute: DouteDeFiche };

const UNITE: Record<DimensionDePartie, string | null> = { nom: null, longueur: "m", largeur: "m", surface: "m2" };

/**
 * UNE MODIFICATION QUI VISE UNE PARTIE, RELUE PAR LE CODE : la dimension existe, la valeur est un nombre, la partie visée est
 * trouvée (son repère, son nom, « toutes ») ; elle rend les modifications aux clés stables de la fiche. Une partie nommée
 * pour la première fois prend la première partie sans nom quand elles se valent ; une correction sans nom vise toutes les
 * parties quand elles se valent ; sinon c'est UNE question, avec les parties en boutons (jamais un choix en silence).
 */
export function lireLaModificationDePartie(ref: Referential, vue: VueDeFiche, m: Modification): LectureDePartie {
  if (m.type !== "donnee") return { genre: "autre" };
  const lue = cleDePartieLue(m.cle);
  const visee = typeof m.partie === "string" && m.partie.trim() !== "";
  if (m.cle === PARTIES_OUBLIEES) return { genre: "valides", modifications: [{ type: "donnee", cle: PARTIES_OUBLIEES, valeur: "oui", unite: null }] };
  if (!lue && !visee) return { genre: "autre" };
  const decl = partiesDuMetier(ref.trade);
  if (!decl) return { genre: "refus" };
  const dimension = dimensionDite(decl, m.cle);
  if (!dimension) return { genre: "refus" };
  const dite = m.valeur.trim().replace(/\s*(?:m|m²|m2|ml|m[eè]tres?)$/i, "");
  const valeur = dimension === "nom" ? m.valeur.trim().slice(0, 40) : /^\d+(?:[.,]\d+)?$/.test(dite) && Number(dite.replace(",", ".")) > 0 ? nombreDePartie(Number(dite.replace(",", "."))) : null;
  if (!valeur) return { genre: "refus" };
  const cible: CibleDePartie = lue ? (lue.id === "toutes" ? { genre: "toutes" } : { genre: "repere", id: lue.id }) : cibleDite(decl, m.partie);

  // Les parties de la fiche ; sinon celles qu'elle laisse déduire, écrites avec la correction.
  const creation: Modification[] = [];
  let parties: PartieDeFiche[] = [...(vue.parties ?? [])];
  const ecrire = (id: string, p: PartieDite) => {
    const d: Record<string, EngineAnswer> = {};
    poserUnePartie(d, id, p);
    for (const [cle, v] of Object.entries(d)) creation.push({ type: "donnee", cle, valeur: typeof v === "string" ? v : v!.value, unite: typeof v === "string" ? null : v!.unit });
    parties = partiesDeLaFiche({ ...Object.fromEntries(parties.flatMap((x) => DIMENSIONS_DE_PARTIE.flatMap((dim) => { const val = dim === "nom" ? x.nom : dim === "surface" ? x.surfaceDite : x[dim]; return val === null ? [] : [[cleDePartie(dim, x.id), val] as const]; }))), ...d });
  };
  if (parties.length === 0) (vue.partiesDeduites ?? []).forEach((p, i) => ecrire(`p${i + 1}`, p));
  const suivante = () => `p${Math.max(0, ...parties.map((p) => Number(p.id.slice(1)))) + 1}`;
  const poser = (ids: readonly string[], nom?: string): Modification[] => [
    ...creation,
    ...(nom ? [{ type: "donnee" as const, cle: cleDePartie("nom", ids[0]!), valeur: nom, unite: null }] : []),
    ...ids.map((id) => ({ type: "donnee" as const, cle: cleDePartie(dimension, id), valeur, unite: UNITE[dimension] })),
  ];
  const fr = (x: string) => x.replace(".", ",");
  const ceQuiChange = `${decl.libelles[dimension === "nom" ? "longueur" : dimension].toLowerCase()} ${fr(valeur)} ${dimension === "surface" ? "m²" : "m"}`;
  const boutons = (candidates: readonly PartieDeFiche[], nom?: string) => candidates.slice(0, 4).map((p) => ({ label: partieEnClair(decl, p), modifications: poser([p.id], nom) }));

  switch (cible.genre) {
    case "toutes":
      return parties.length ? { genre: "valides", modifications: poser(parties.map((p) => p.id)) } : { genre: "refus" };
    case "repere": {
      if (parties.some((p) => p.id === cible.id)) return { genre: "valides", modifications: poser([cible.id]) };
      return cible.id === suivante() && !lue ? { genre: "valides", modifications: poser([cible.id]) } : { genre: "refus" };
    }
    case "nom": {
      const nommee = parties.find((p) => memeNom(p.nom, cible.nom));
      if (nommee) return { genre: "valides", modifications: poser([nommee.id]) };
      const sansNom = parties.filter((p) => !p.nom);
      if (sansNom.length === 0) return { genre: "valides", modifications: poser([suivante()], cible.nom) };
      if (partiesIdentiques(sansNom)) return { genre: "valides", modifications: poser([sansNom[0]!.id], cible.nom) };
      return { genre: "doute", doute: { question: `Le ${decl.mot} ${cible.nom}, c'est lequel ?`, boutons: boutons(sansNom, cible.nom) } };
    }
    case "aucune": {
      if (parties.length === 0) return { genre: "refus" };
      if (parties.length === 1 || partiesIdentiques(parties)) return { genre: "valides", modifications: poser(parties.map((p) => p.id)) };
      const tous = { label: `Tous les ${decl.pluriel}`, modifications: poser(parties.map((p) => p.id)) };
      return { genre: "doute", doute: { question: `Quel ${decl.mot} : ${ceQuiChange} ?`, boutons: [...boutons(parties.slice(0, 3)), tous] } };
    }
  }
}

/**
 * LE DOUTE QU'OUVRENT DES MODIFICATIONS SUR LES PARTIES, avant de rien appliquer : une partie visée sans qu'on sache laquelle,
 * ou une mesure dite pour tout l'ouvrage qui contredit la somme de ses parties (« 120 m² » quand les pans font 90 m²) : UNE
 * question à boutons, jamais un choix en silence.
 */
export function douteDesParties(ref: Referential, vue: VueDeFiche, mods: readonly Modification[]): DouteDeFiche | null {
  const decl = partiesDuMetier(ref.trade);
  if (!decl) return null;
  for (const m of mods) {
    const l = lireLaModificationDePartie(ref, vue, m);
    if (l.genre === "doute") return l.doute;
  }
  const conflit = mesureContraire(ref, vue, mods);
  if (!conflit) return null;
  const fr = (x: number) => String(x).replace(".", ",");
  const reste = mods.filter((m) => m !== conflit.mesure);
  return {
    question: `Tes ${decl.pluriel} font ${fr(conflit.somme)} m² en tout, et tu dis ${fr(conflit.dite)} m². Je garde quoi ?`,
    boutons: [
      { label: `${fr(conflit.dite)} m²`, modifications: [{ type: "donnee", cle: PARTIES_OUBLIEES, valeur: "oui", unite: null }, ...mods] },
      { label: `${fr(conflit.somme)} m², mes ${decl.pluriel}`, modifications: reste },
    ],
  };
}

/** La mesure dite pour tout l'ouvrage qui contredit la somme de ses parties (sans que le même tour touche aux parties). */
export function mesureContraire(ref: Referential, vue: VueDeFiche, mods: readonly Modification[]): { mesure: Modification; dite: number; somme: number } | null {
  const decl = partiesDuMetier(ref.trade);
  const somme = surfaceDesParties(vue.parties ?? []);
  if (!decl || somme === null) return null;
  if (mods.some((m) => m.type === "donnee" && (cleDePartieLue(m.cle) || m.cle === PARTIES_OUBLIEES || (typeof m.partie === "string" && m.partie.trim() !== "")))) return null;
  const element = elementDesParties(ref, decl, vue.elements);
  const mesure = element ? mods.find((m) => m.type === "mesure" && m.element === element.id && (!m.unite || /^m(?:²|2)$/i.test(m.unite.trim()))) : undefined;
  if (!mesure || mesure.type !== "mesure") return null;
  const dite = Number(mesure.quantite.replace(",", "."));
  return Number.isFinite(dite) && Math.abs(dite - somme) > 0.05 ? { mesure, dite, somme } : null;
}
