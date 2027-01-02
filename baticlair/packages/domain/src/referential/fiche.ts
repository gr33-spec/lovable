import { normalizeText } from "../trades/trade-profile.js";
import type { SiteFact } from "./context.js";
import type { Question } from "./engine.js";
import { baseOf, type ParamDef, type Referential, type WorkItemType } from "./model.js";
import { readDimension, type QuotePlan } from "./plan.js";
import { parseRefUnit, sameDim } from "./units.js";
import { messageSansPente, parleDePente, sansPente } from "../lecture/sans-pente.js";

/**
 * §51 (fondateur, 2026-10-10) : LE MOTEUR VOIT LE CHANTIER AVANT DE COMPTER. Temps un : l'IA lit le devis entier et
 * construit la FICHE DE CHANTIER (type d'ouvrage, matériau, surface, dimensions, nombre d'éléments, accessoires), chaque
 * donnée avec son origine : lue au devis, déduite (avec la règle) ou manquante. Rien n'y entre qui ne vienne du devis ou
 * des réponses (règle numéro un). Temps deux : les questions viennent des trous de la fiche, une par donnée manquante,
 * jamais sur une donnée lue ou déduite. Temps trois : le calcul reste du code, ligne par ligne, mais chaque ligne puise
 * dans la fiche : les bacs, les pattes et les bandes d'un même toit sortent du même rampant et de la même largeur.
 */
export type FicheOrigine = "devis" | "deduite" | "reponse" | "manquante";

export interface FicheDonnee {
  /** Nom de la donnée (« rampant », « nombre de descentes ») ; la clé du paramètre quand elle en a un (« param:… »). */
  cle: string;
  /** Ce qu'on lit à l'écran : « Rampant ». */
  libelle: string;
  /** « 7 m », « joint debout », « Quartz-Zinc 0,65 mm » ; null pour une donnée manquante. */
  valeur: string | null;
  origine: FicheOrigine;
  /** Donnée déduite : la règle, en clair (« largeur = surface ÷ rampant »). */
  regle?: string | null;
  /** Où elle est écrite (« Devis, ligne 1 : « rampant de 7 m » »), ou la réponse de l'artisan. */
  preuve?: string | null;
  /** Donnée manquante : la question qui la demande (une seule par donnée). */
  question?: string | null;
  /** Ses boutons quand le choix est fermé (§51.2 : boutons et « Autre », jamais une case libre pour un choix fermé). */
  boutons?: { label: string; valeur: string }[] | null;
}

export interface FicheChantier {
  donnees: FicheDonnee[];
}

/**
 * Les données d'un TOIT, partagées par tous ses ouvrages : la pente, le rampant, la zone, les descentes, le zinc. Une
 * donnée de pièce (le développé d'une bande, son façonnage) reste à sa ligne : la fiche ne la prête jamais à une autre.
 */
export const FICHE_PARAMS_CHANTIER = ["surface_au_sol", "longueur_toit", "pans_du_toit", "longueur_rampant", "nb_pans", "zone", "nb_descentes", "diametre_descente", "hauteur_descente", "epaisseur_zinc", "aspect_zinc", "entraxe_supports", "gouttiere_du_toit", "faitage_du_toit"] as const;

const singular = (t: string) =>
  normalizeText(t)
    .split(" ")
    .map((w) => w.replace(/s$/, ""))
    .join(" ")
    .replace(/^(?:nombre|nb) (?:de |d )?/, "nb ")
    .trim();

/**
 * La donnée d'une fiche de métier que NOMME un mot du devis ou du modèle (« rampant », « nombre de descentes », « longueur
 * des bacs »), parmi `defs`. Retour de Greg du 18 novembre 2026 (D-2026-024, « bacs de 4 m ») : « Si l'information fait
 * partie du devis, il ne faut évidemment pas poser la question ». Les mots sont ceux de la fiche du métier (`textLabels`) ;
 * un nom écrit avec une précision entre parenthèses (« rampant (longueur des bacs) ») est essayé entier, puis par morceau.
 */
/** Les noms d'une donnée de la fiche, au singulier : calculés une fois (la fiche ne change pas). */
const NOMS = new WeakMap<ParamDef, string[]>();
function nomsDeLaDonnee(p: ParamDef): string[] {
  let n = NOMS.get(p);
  if (!n) NOMS.set(p, (n = [p.key.replace(/_/g, " "), p.label, ...(p.textLabels ?? [])].map(singular)));
  return n;
}

export function paramParNom(defs: readonly ParamDef[], name: string): ParamDef | null {
  const morceaux = [name, ...name.split(/[()]/)].map((m) => singular(m.replace(/_/g, " "))).filter((m, i, all) => m.length > 0 && all.indexOf(m) === i);
  for (const n of morceaux) {
    const def = defs.find((p) => {
      const names = nomsDeLaDonnee(p);
      return names.includes(n) || names.some((x) => x.length > 3 && (n === `nb ${x}` || `${n}` === x.replace(/^longueur (?:du |de la |des )?/, "")));
    });
    if (def) return def;
  }
  return null;
}

/** Le paramètre du référentiel que nomme une donnée de la fiche (« rampant », « nombre de descentes »), parmi ceux d'un toit. */
// La vitesse (Greg, 23 novembre 2026 : « moins de 2 secondes par réponse ») : la fiche est refaite à chaque réponse et
// rapproche plusieurs fois les mêmes noms ; la fiche du métier ne change pas, la réponse d'un nom est gardée.
const PARAM_PAR_NOM = new WeakMap<Referential, Map<string, ParamDef | null>>();
export function paramOfDonnee(ref: Referential, name: string): ParamDef | null {
  let deja = PARAM_PAR_NOM.get(ref);
  if (!deja) PARAM_PAR_NOM.set(ref, (deja = new Map()));
  if (deja.has(name)) return deja.get(name)!;
  // Le nom le plus précis d'abord : la donnée qui porte ce mot dans ses propres mots (« longueur des bacs » du joint debout).
  const defs = ref.workItems.flatMap((w) => w.params).filter((p) => (FICHE_PARAMS_CHANTIER as readonly string[]).includes(p.key));
  const trouve = paramParNom(defs, name);
  deja.set(name, trouve);
  return trouve;
}

const ORIGINES: Record<string, FicheOrigine> = { lue: "devis", lu: "devis", devis: "devis", "lue au devis": "devis", deduite: "deduite", deduit: "deduite", manquante: "manquante", manquant: "manquante", reponse: "reponse" };

/** La fiche telle que l'IA la rend (format technique du §51.1) : une entrée par donnée, son origine, sa règle si déduite. */
export function parseFiche(raw: unknown): FicheChantier | null {
  if (!Array.isArray(raw)) return null;
  const donnees: FicheDonnee[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = typeof o.donnee === "string" ? o.donnee.trim() : "";
    const origine = ORIGINES[normalizeText(typeof o.origine === "string" ? o.origine : "")];
    if (!name || !origine || name.length > 60) continue;
    const valeur = typeof o.valeur === "string" && o.valeur.trim() ? o.valeur.trim().slice(0, 120) : null;
    // Une donnée lue ou déduite sans valeur n'est qu'un trou.
    const kept: FicheOrigine = valeur === null ? "manquante" : origine === "manquante" ? "manquante" : origine;
    donnees.push({
      cle: normalizeText(name).replace(/\s+/g, "_"),
      libelle: name.charAt(0).toUpperCase() + name.slice(1),
      valeur: kept === "manquante" ? null : valeur,
      origine: kept,
      regle: kept === "deduite" && typeof o.regle === "string" ? o.regle.trim().slice(0, 160) : null,
      preuve: typeof o.preuve === "string" ? o.preuve.trim().slice(0, 200) : null,
    });
  }
  return { donnees };
}

/** Une fiche déjà lue (« { donnees: [...] } », telle qu'enregistrée avec la lecture) : relue sans rien recalculer, sa clé comprise. */
export function parseFicheEnregistree(raw: unknown): FicheChantier | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Array.isArray((raw as { donnees?: unknown }).donnees)) return null;
  const donnees: FicheDonnee[] = [];
  for (const item of (raw as { donnees: unknown[] }).donnees) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const cle = typeof o.cle === "string" ? o.cle.trim().slice(0, 80) : "";
    const libelle = typeof o.libelle === "string" ? o.libelle.trim().slice(0, 60) : "";
    const origine = ORIGINES[normalizeText(typeof o.origine === "string" ? o.origine : "")];
    if (!cle || !libelle || !origine) continue;
    const valeur = typeof o.valeur === "string" && o.valeur.trim() ? o.valeur.trim().slice(0, 120) : null;
    const kept: FicheOrigine = valeur === null ? "manquante" : origine;
    donnees.push({
      cle,
      libelle,
      valeur: kept === "manquante" ? null : valeur,
      origine: kept,
      regle: typeof o.regle === "string" ? o.regle.trim().slice(0, 160) : null,
      preuve: typeof o.preuve === "string" ? o.preuve.trim().slice(0, 200) : null,
      ...(typeof o.question === "string" && o.question.trim() ? { question: o.question.trim().slice(0, 200) } : {}),
      ...(Array.isArray(o.boutons) && o.boutons.length > 0
        ? {
            boutons: o.boutons
              .flatMap((b) => (b && typeof b === "object" && typeof (b as { label?: unknown }).label === "string" ? [{ label: String((b as { label: string }).label).slice(0, 60), valeur: String((b as { valeur?: unknown }).valeur ?? (b as { label: string }).label).slice(0, 60) }] : []))
              .slice(0, 5),
          }
        : {}),
    });
  }
  return { donnees };
}

/** « 1 » → « Quartz-Zinc » : la valeur codée d'un paramètre nommé, lue dans le texte de la fiche. */
function codedValue(def: ParamDef, text: string): string | null {
  const t = ` ${normalizeText(text)} `;
  const hits = (def.textValues ?? []).filter((v) => v.keywords.some((k) => t.includes(` ${normalizeText(k)} `) || t.includes(normalizeText(k))));
  return hits.length === 1 ? hits[0]!.value : null;
}

/**
 * Temps trois (§51.3) : les données d'un toit (lues ou déduites, ou répondues) deviennent des faits DU CHANTIER, sans
 * ouvrage ni ligne : chaque ouvrage du toit puise dans les mêmes. Une donnée de la fiche dont le devis donne une autre
 * valeur sur une ligne reste une contradiction (une question), jamais tranchée en silence.
 */
export function ficheFacts(ref: Referential, fiche: FicheChantier | null | undefined): SiteFact[] {
  const facts: SiteFact[] = [];
  for (const d of fiche?.donnees ?? []) {
    if (d.origine === "manquante" || !d.valeur) continue;
    const def = paramOfDonnee(ref, d.libelle) ?? paramOfDonnee(ref, d.cle.replace(/_/g, " "));
    if (!def) continue;
    const evidence = `Fiche de chantier : « ${d.libelle} : ${d.valeur} »${d.origine === "deduite" ? ` (déduit : ${d.regle ?? "règle non dite"})` : d.origine === "reponse" ? " (ta réponse)" : d.preuve ? ` (${d.preuve})` : ""}`;
    const origin = d.origine === "reponse" ? "artisan" : "devis";
    if (def.unit === "u" && def.textValues?.length) {
      const coded = codedValue(def, d.valeur);
      if (coded) {
        facts.push({ key: def.key, value: coded, unit: "u", evidence, origin });
        continue;
      }
    }
    const bare = /^\s*\d+(?:[.,]\d+)?\s*$/.test(d.valeur) && def.unit === "u" ? { value: d.valeur.trim().replace(",", "."), unit: "u" } : null;
    // « Descentes : zinc Ø100 » dit un diamètre, jamais 100 descentes (passe du 24 décembre 2026, P01 et P06 à la vraie IA : le
    // nombre lu sur la ligne était mis en doute, puis redemandé). Un compte ne se lit que sans diamètre ni format.
    if (!bare && def.unit === "u" && /[Øø]|\bdiam|\d\s*[x×]\s*\d/iu.test(d.valeur)) continue;
    // « 0,65 » pour l'épaisseur du zinc : dans l'unité du paramètre.
    const first = /(\d+(?:[.,]\d+)?)\s*(mm|cm|m²|m2|ml|m|°|%)?/.exec(d.valeur);
    const found = bare ?? readDimension(d.valeur) ?? (first ? (first[2] ? readDimension(`${first[1]} ${first[2]}`) : def.unit === "mm" || def.unit === "u" ? { value: first[1]!.replace(",", "."), unit: def.unit } : null) : null);
    if (!found) continue;
    try {
      if (!sameDim(parseRefUnit(found.unit).dim, parseRefUnit(def.unit).dim)) continue;
    } catch {
      continue;
    }
    facts.push({ key: def.key, value: found.value, unit: found.unit, evidence, origin });
  }
  return facts;
}

const shown = (v: string, unit: string) => `${v.replace(".", ",")}${unit === "u" ? "" : unit === "m2" ? " m²" : unit === "°" ? "°" : ` ${unit}`}`;

/** La valeur dite d'une réponse (« 2 » → « je commande façonné »), comme sur les boutons. */
function answerText(def: ParamDef, value: string | { value: string; unit: string }): string {
  const v = typeof value === "string" ? value : value.value;
  const said = def.display?.[v] ?? def.choices?.find((c) => c.value === v)?.label;
  // « 0,65 » pour l'épaisseur : l'unité se dit (« 0,65 mm »).
  if (said) return /^[\d.,]+$/.test(said) && def.unit !== "u" ? shown(said.replace(",", "."), def.unit) : said;
  return typeof value === "string" ? value : shown(value.value, value.unit);
}

type Answer = string | { value: string; unit: string } | null;

/**
 * LA FICHE À L'ÉCRAN (§51, §50.7) : ce que l'IA a lu et déduit, complété par ce que le code lit dans les lignes (une
 * donnée que l'IA aurait omise ne disparaît pas), les réponses de l'artisan, puis les trous : une donnée manquante par
 * question ouverte du calcul, jamais une deuxième pour la même donnée.
 */
export function ficheChantier(input: {
  ref: Referential;
  ai: FicheChantier | null | undefined;
  plan: QuotePlan;
  answers: Readonly<Record<string, Answer>>;
  /** Les questions encore ouvertes du calcul (écran des questions). */
  questions: readonly Question[];
  /** Le nom lisible de chaque ligne du devis (« ligne 1 ») pour les preuves, à la place de son identifiant. */
  lignes?: ReadonlyMap<string, string>;
}): FicheChantier {
  const { ref, plan } = input;
  // Une donnée corrigée sur le document sans libellé propre (« longueur rampant ») reprend le nom du référentiel.
  // Plus jamais de pente dans la fiche d'un toit (Greg, 25 décembre 2026), même lue au devis ou gardée d'avant.
  const sansLaPente = (d: FicheDonnee) => ref.trade !== "roofing" || !(parleDePente(d.cle) || parleDePente(d.libelle));
  const donnees: FicheDonnee[] = (input.ai?.donnees ?? []).filter(sansLaPente).flatMap((d) => {
    const valeur = ref.trade === "roofing" && d.valeur ? messageSansPente(sansPente(d.valeur)) : d.valeur;
    return d.valeur && !valeur ? [] : [{ ...d, valeur }];
  }).map((d) => {
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === d.cle);
    return def && d.libelle === d.cle.replace(/_/g, " ") ? { ...d, libelle: def.label } : { ...d };
  });
  const keyOf = (d: FicheDonnee) => paramOfDonnee(ref, d.libelle)?.key ?? paramOfDonnee(ref, d.cle.replace(/_/g, " "))?.key ?? d.cle;
  const has = (key: string) => donnees.some((d) => keyOf(d) === key && d.origine !== "manquante");
  // Ce que le code a lu dans les lignes du devis pour le toit (rampant, pente, épaisseur…), si l'IA ne l'a pas dit.
  for (const key of FICHE_PARAMS_CHANTIER) {
    if (has(key)) continue;
    for (const inputWork of plan.inputs) {
      const p = inputWork.params[key];
      const def = ref.workItems.find((w) => w.id === baseOf(inputWork.workItemId))?.params.find((x) => x.key === key);
      if (!p || !def || p.origin !== "devis" || !/«/.test(p.evidence ?? "")) continue;
      const preuve = [...(input.lignes ?? new Map<string, string>())].reduce((t, [id, name]) => t.split(id).join(name), p.evidence ?? "");
      donnees.push({ cle: key, libelle: def.label, valeur: def.textValues?.length ? answerText(def, p.value) : shown(p.value, p.unit), origine: "devis", preuve: preuve || null });
      break;
    }
  }
  // Faux couvreur G1-r13 (5 décembre 2026) : une liste dictée n'a pas de fiche lue par l'IA, et le bref du PDF disait
  // « zinc naturel, deux pans… » sans l'ouvrage ni sa surface : le négoce ne voyait ni le joint debout ni les 204 m². Sans
  // fiche de l'IA, l'ouvrage mesuré en m² (un seul) et sa surface ouvrent le bref, tels que le calcul les prend.
  if ((input.ai?.donnees ?? []).length === 0 && !has("ouvrage") && !has("surface")) {
    const mesures = plan.inputs.flatMap((w) => {
      const p = w.params.surface;
      const work = ref.workItems.find((x) => x.id === baseOf(w.workItemId));
      return p && work && (p.unit === "m2" || p.unit === "m²") && Number(p.value) > 0 ? [{ work, p }] : [];
    });
    if (mesures.length === 1) {
      const { work, p } = mesures[0]!;
      donnees.unshift(
        { cle: "ouvrage", libelle: "Ouvrage", valeur: work.label.replace(/\s*\(.*$/, "").trim(), origine: "devis", preuve: null },
        { cle: "surface", libelle: "Surface", valeur: shown(p.value, p.unit), origine: "devis", preuve: null },
      );
    }
  }
  // Les réponses de l'artisan : la donnée prend sa valeur, origine « ta réponse ».
  for (const [key, value] of Object.entries(input.answers)) {
    const m = /^param:([a-z0-9_]+)(?:@(.+))?$/.exec(key);
    if (!m || value === null) continue;
    // Faux couvreur G1-r16 : une réponse sans ouvrage (« param:faconnage ») se lit avec l'ouvrage du chantier qui la porte
    // (le joint debout : « en bobines »), jamais avec le premier ouvrage de la fiche (les pièces pliées : « en feuilles »).
    const duPlan = plan.inputs.map((i) => ref.workItems.find((w) => w.id === baseOf(i.workItemId))).find((w) => w?.params.some((p) => p.key === m[1]));
    const work: WorkItemType | undefined = m[2] ? ref.workItems.find((w) => w.id === baseOf(m[2])) : (duPlan ?? ref.workItems.find((w) => w.params.some((p) => p.key === m[1])));
    const def = work?.params.find((p) => p.key === m[1]);
    // La fiche dit le chantier : les données du toit et le façonnage ; un réglage de pièce (diamètre de crochet) reste à sa ligne.
    if (!def || !([...FICHE_PARAMS_CHANTIER, "faconnage"] as string[]).includes(def.key)) continue;
    const cle = m[2] ? key.slice("param:".length) : m[1]!;
    const libelle = m[2] && !(FICHE_PARAMS_CHANTIER as readonly string[]).includes(def.key) ? `${def.label} (${work!.label.replace(/\s*\(.*$/, "")})` : def.label;
    // La réponse écrite et relue (« les bacs façonnés, la bande je la plie ») dit déjà la donnée : elle reste, en clair.
    if (donnees.some((d) => d.origine === "reponse" && (d.cle !== cle || d.valeur !== answerText(def, value)) && normalizeText(d.libelle) === normalizeText(def.label))) continue;
    const at = donnees.findIndex((d) => keyOf(d) === cle || d.cle === cle);
    const entry: FicheDonnee = { cle, libelle: at >= 0 ? donnees[at]!.libelle : libelle, valeur: answerText(def, value), origine: "reponse", preuve: "Ta réponse" };
    if (at >= 0) donnees[at] = entry;
    else donnees.push(entry);
  }
  // Les trous : une donnée manquante par question ouverte, et une seule (§51.2) ; une donnée lue n'en a pas.
  for (const q of input.questions) {
    const m = /^param:([a-z0-9_]+)(?:@(.+))?$/.exec(q.key);
    // Les consommables (oui / non) ne sont pas une donnée du chantier.
    if (!m || m[1] === "consommables") continue;
    const cle = m[2] ? q.key.slice("param:".length) : m[1]!;
    if (donnees.some((d) => (keyOf(d) === cle || d.cle === cle) && d.origine === "manquante")) continue;
    if (has(cle)) continue;
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === m[1]);
    donnees.push({ cle, libelle: def?.label ?? q.text, valeur: null, origine: "manquante", question: q.text });
  }
  // Un trou déclaré par l'IA mais comblé depuis (réponse, lecture du code) ne reste pas.
  return { donnees: donnees.filter((d) => d.origine !== "manquante" || !donnees.some((x) => x !== d && x.origine !== "manquante" && keyOf(x) === keyOf(d))) };
}

/**
 * §51.2 : la relecture d'une réponse « Autre » par l'IA. Elle met la fiche à jour (une donnée changée ou ajoutée,
 * origine « ta réponse »), range ce qu'elle a compris dans les réponses du calcul, et peut ouvrir UNE donnée manquante
 * de plus (une question avant de calculer).
 */
export interface FicheRelecture {
  donnees: FicheDonnee[];
  /** Les réponses comprises : clé de question → valeur (« param:faconnage@couverture-zinc-joint-debout » → « 2 »). */
  reponses: { question: string; valeur: string; unite?: string | null }[];
  /** La donnée que la réponse ouvre, s'il y en a une : sa question, et ses boutons quand le choix est fermé. */
  manque?: { donnee: string; question: string; boutons?: { label: string; valeur: string }[] } | null;
}

export function appliquerRelecture(fiche: FicheChantier | null | undefined, relecture: FicheRelecture): FicheChantier {
  const donnees = [...(fiche?.donnees ?? [])];
  for (const d of relecture.donnees) {
    const at = donnees.findIndex((x) => x.cle === d.cle || normalizeText(x.libelle) === normalizeText(d.libelle));
    const entry = { ...d, origine: d.origine === "manquante" ? ("manquante" as const) : ("reponse" as const) };
    if (at >= 0) donnees[at] = entry;
    else donnees.push(entry);
  }
  if (relecture.manque) {
    const cle = normalizeText(relecture.manque.donnee).replace(/\s+/g, "_");
    const boutons = relecture.manque.boutons ?? [];
    if (!donnees.some((d) => d.cle === cle)) donnees.push({ cle, libelle: relecture.manque.donnee, valeur: null, origine: "manquante", question: relecture.manque.question, ...(boutons.length > 0 ? { boutons } : {}) });
  }
  return { donnees };
}

/** §51.5 : la fiche du modèle, complétée par son bref en phrases (« bref-1 »…), chacune une ligne du document (§50.8). */
export function ficheAvecBref(fiche: FicheChantier, bref: readonly string[]): FicheChantier {
  return { donnees: [...bref.map((texte, i) => ({ cle: `bref-${i + 1}`, libelle: "", valeur: texte, origine: "devis" as const })), ...fiche.donnees.filter((d) => !/^bref-\d+$/.test(d.cle))] };
}

/** La clé d'une ligne de la fiche dans le bref (`bref:<clé>`), stable quand l'artisan la réécrit. */
export const ficheBriefKey = (d: Pick<FicheDonnee, "cle">) => `fiche-${d.cle.replace(/[^a-z0-9@_-]+/gi, "-")}`.slice(0, 60);

/**
 * §50.7 et §51 : une ligne de la fiche corrigée ou retirée sur le document (`bref:fiche-<donnée>`) l'est pour le calcul
 * aussi : la valeur réécrite devient la réponse de l'artisan (« Rampant : 6,5 m »), une ligne vidée n'existe plus.
 */
export function ficheCorrigee(fiche: FicheChantier | null | undefined, answers: Readonly<Record<string, unknown>>): FicheChantier | null {
  if (!fiche && !Object.keys(answers).some((k) => k.startsWith("bref:fiche-"))) return null;
  fiche ??= { donnees: [] };
  const donnees = fiche.donnees.flatMap((d) => {
    const said = answers[`bref:${ficheBriefKey(d)}`];
    if (typeof said !== "string") return [d];
    const text = said.trim();
    if (!text) return [];
    const valeur = text.includes(":") ? text.slice(text.indexOf(":") + 1).trim() : text;
    return [{ ...d, valeur, origine: "reponse" as const, preuve: "Ta correction" }];
  });
  // Une donnée du toit lue par le code (pas par l'IA) et corrigée sur le document : la correction vaut pour le calcul.
  for (const [key, said] of Object.entries(answers)) {
    const cle = key.startsWith("bref:fiche-") ? key.slice("bref:fiche-".length) : null;
    if (!cle || typeof said !== "string" || !said.trim() || !(FICHE_PARAMS_CHANTIER as readonly string[]).includes(cle) || donnees.some((d) => d.cle === cle)) continue;
    const text = said.trim();
    donnees.push({ cle, libelle: cle.replace(/_/g, " "), valeur: text.includes(":") ? text.slice(text.indexOf(":") + 1).trim() : text, origine: "reponse", preuve: "Ta correction" });
  }
  return { donnees };
}

/** Les lignes de la fiche que le document montre (et que reçoit le fournisseur) : les données connues, sans les choix par pièce. */
export function ficheDocument(fiche: FicheChantier): { cle: string; texte: string }[] {
  // §51.5 : quand le modèle a écrit le bref en phrases (« bref-1 », « bref-2 »…), ce sont elles, et elles seules, que le
  // document montre ; la fiche structurée reste derrière, pour le calcul.
  const phrases = fiche.donnees.filter((d) => /^bref-\d+$/.test(d.cle) && d.valeur && d.origine !== "manquante");
  if (phrases.length > 0) return phrases.map((d) => ({ cle: ficheBriefKey(d), texte: d.valeur! }));
  return fiche.donnees
    // La zone se dit par la ville et la situation (« Brest, bord de mer »), qui ferment le bref.
    .filter((d) => d.origine !== "manquante" && d.valeur && !d.cle.includes("@") && d.cle !== "consommables" && d.cle !== "zone")
    .map((d) => ({ cle: ficheBriefKey(d), texte: `${d.libelle} : ${d.valeur}` }));
}
