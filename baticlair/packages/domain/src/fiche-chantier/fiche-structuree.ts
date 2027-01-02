import { cleDuMotInconnu, COMMUNE_KEY } from "../lecture/lecture.js";
import { ouvrageVagueDit } from "../referential/guidage.js";
import { baseOf, type ParamDef, type Referential, type WorkItemType } from "../referential/model.js";
import { planDeFiche, type FiltreDeRubrique, type PlanDeFiche, type RubriqueDeMetier } from "../referential/rubriques-de-fiche.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import { calculerLaFiche, vueDeLaFiche, type EcranDeLaFiche, type FicheDeChantier, type Modification } from "./fiche-de-chantier.js";
import { partiesDuMetier } from "../referential/parties-d-ouvrage.js";
import { cleDePartie, elementDesParties, nomDeLaPartie, surfaceDesParties } from "./parties.js";

/**
 * LA FICHE CHANTIER, RUBRIQUE PAR RUBRIQUE, AVEC L'ORIGINE DE CHAQUE DONNÉE (Greg, 24 décembre 2026, passe « le ChatGPT du
 * quantitatif » : « une discussion = un chantier = une fiche chantier = un quantitatif »). Ce que l'artisan voit de sa fiche et
 * modifie champ par champ : seulement ce que la fiche contient (dit à la voix, écrit, lu sur une photo ou un devis, modifié à
 * la main) et les valeurs par défaut que le moteur utilise ; ce qui manque au calcul est dit à part (`manques` : les
 * questions ouvertes du moteur). Rien n'est inventé, rien n'est calculé ici.
 *
 * Le rangement en rubriques vient des données du métier (`planDeFiche`), jamais de ce fichier. Un champ modifié repasse par
 * le même chemin qu'une correction dite (`modificationDuChamp`, puis `validerModifications` et `appliquerALaFiche`).
 */

/** D'où vient une donnée de la fiche. `defaut` : la valeur que le moteur prend tant que rien n'est dit. */
export type OrigineDeChamp = "voix" | "texte" | "photo" | "devis" | "main" | "defaut";
export const ORIGINES_DE_CHAMP: readonly OrigineDeChamp[] = ["voix", "texte", "photo", "devis", "main", "defaut"];

/**
 * L'origine gardée pour chaque donnée (clé de la donnée, `element:<repère>`, `mesure:<repère>`, `mots:<repère>`). `defaut` :
 * une valeur par défaut gardée telle quelle par l'artisan en lançant le calcul (« Je pars sur ces valeurs »).
 */
export type OriginesDeFiche = Record<string, { source: OrigineDeChamp; date: string }>;

export interface ChampDeFiche {
  /** À renvoyer tel quel pour modifier : `param:…`, `mesure:<élément>`, `mots:<élément>`, `chantier:commune`. */
  cle: string;
  libelle: string;
  /** La valeur brute (celle qui se renvoie). */
  valeur: string;
  /** La même, comme on la dit (« Deux pans »), quand elle diffère. */
  affichee?: string;
  unite?: string;
  origine: OrigineDeChamp;
  modifiable: boolean;
  choix?: { valeur: string; libelle: string }[];
  /** L'élément de la fiche que le champ décrit (ses mots), pour les rapprocher à l'écran. */
  element?: string;
}

export interface RubriqueDeFiche {
  cle: string;
  titre: string;
  champs: ChampDeFiche[];
}

export interface FicheStructuree {
  metier: string;
  rubriques: RubriqueDeFiche[];
  /** Ce que le moteur attend encore pour calculer : ses questions ouvertes, dans l'ordre où il les pose. */
  manques: { cle: string; libelle: string }[];
}

const n = (t: string) => normalizeText(t);
const unite = (u: string | null | undefined): string | undefined => (!u || u === "u" ? undefined : u === "m2" ? "m²" : u === "ml" ? "m" : u);

/** Le nom de la mesure d'un élément, d'après son unité : jamais un mot du métier. */
function nomDeLaMesure(u: string | null): string {
  const x = n(u ?? "");
  if (/^(?:m2|m²)$/.test(x) || u === "m²") return "Surface";
  if (/^(?:m|ml)$/.test(x)) return "Longueur";
  if (/^(?:u|pieces?|unites?)$/.test(x)) return "Nombre";
  return "Quantité";
}

const motsDe = (t: string) => n(t).replace(/-/g, " ").split(/\s+/).map((m) => m.replace(/(?:s|x)$/, ""));

function passe(f: FiltreDeRubrique | undefined, w: WorkItemType | null, mots: readonly string[] | null, par: "mots" | "ouvrages" | "sections"): boolean {
  if (!f) return false;
  if (par === "mots") return !!mots && (f.mots ?? []).some((m) => mots.includes(m));
  if (par === "ouvrages") return !!w && (f.ouvrages ?? []).includes(w.id);
  return !!w?.section && (f.sections ?? []).includes(w.section);
}

/**
 * La rubrique d'une partie d'élément (ses mots ou sa mesure) : par ses mots (sauf un ouvrage principal, que ses mots ne
 * déplacent jamais), puis par son ouvrage, puis par la section de son ouvrage, sinon la rubrique du reste.
 */
function rubriqueDe(plan: PlanDeFiche, w: WorkItemType | null, mots: readonly string[] | null, partie: "mots" | "mesures"): RubriqueDeMetier {
  const filtres = (r: RubriqueDeMetier) => [r.elements, r[partie]];
  for (const par of ["mots", "ouvrages", "sections"] as const) {
    if (par === "mots" && w?.section === "principal") continue;
    const r = plan.rubriques.find((x) => filtres(x).some((f) => passe(f, w, mots, par)));
    if (r) return r;
  }
  return plan.rubriques.find((r) => r.reste) ?? plan.rubriques[plan.rubriques.length - 1]!;
}

export interface OptionsDeFicheStructuree {
  /** L'écran déjà calculé (le serveur le donne, avec le lieu et les lignes enregistrées) ; absent : calculé ici. */
  ecran?: EcranDeLaFiche;
  ids?: ReadonlyMap<string, string>;
  /** Les origines gardées ; absent ou sans la clé : l'origine par défaut. */
  origines?: OriginesDeFiche;
  /** L'origine d'un élément lu (pas dit) sans origine gardée : un devis (`devis`), une liste écrite (`texte`). */
  origineDesElementsLus?: OrigineDeChamp;
  /** Le rangement en rubriques ; absent : celui du métier du référentiel. */
  plan?: PlanDeFiche;
}

export function ficheStructuree(ref: Referential, fiche: FicheDeChantier, options: OptionsDeFicheStructuree = {}): FicheStructuree {
  const plan = options.plan ?? planDeFiche(ref.trade);
  const ecran = options.ecran ?? calculerLaFiche(ref, fiche);
  const vue = vueDeLaFiche(ref, fiche, ecran, options.ids);
  const origines = options.origines ?? {};
  const lus = options.origineDesElementsLus ?? "devis";
  const cachees = new Set(plan.cachees ?? []);
  const champs = new Map<string, ChampDeFiche[]>(plan.rubriques.map((r) => [r.cle, []]));
  const poser = (r: RubriqueDeMetier, c: ChampDeFiche) => champs.get(r.cle)!.push(c);
  const reste = plan.rubriques.find((r) => r.reste) ?? plan.rubriques[plan.rubriques.length - 1]!;
  const ouvrage = (id: string | null | undefined) => (id ? (ref.workItems.find((w) => w.id === baseOf(id)) ?? null) : null);

  // La commune du chantier, quand elle est dite.
  const commune = fiche.donnees[COMMUNE_KEY];
  const rubriqueCommune = plan.rubriques.find((r) => r.commune);
  if (rubriqueCommune && typeof commune === "string" && commune.trim()) {
    poser(rubriqueCommune, { cle: COMMUNE_KEY, libelle: "Commune", valeur: commune.trim(), origine: origines[COMMUNE_KEY]?.source ?? "texte", modifiable: true });
  }

  // Les parties de l'ouvrage (les pans du toit), un groupe de champs par partie, à des clés stables. Quand chacune a sa
  // surface, la mesure de l'ouvrage est leur somme : elle se lit, et se change par ses parties (jamais deux vérités).
  const decl = partiesDuMetier(ref.trade);
  const rubriqueDesParties = plan.rubriques.find((r) => r.parties);
  const parties = decl && rubriqueDesParties ? (vue.parties ?? []) : [];
  const mesureDesParties = decl && surfaceDesParties(parties) !== null ? (elementDesParties(ref, decl, vue.elements)?.id ?? null) : null;
  for (const p of parties) {
    const groupe = nomDeLaPartie(decl!, p);
    const origine = (d: "nom" | "longueur" | "largeur" | "surface"): OrigineDeChamp => origines[cleDePartie(d, p.id)]?.source ?? "texte";
    const champ = (d: "nom" | "longueur" | "largeur" | "surface", libelle: string, valeur: string, c: Partial<ChampDeFiche> = {}) => poser(rubriqueDesParties!, { cle: cleDePartie(d, p.id), libelle: `${groupe} · ${libelle}`, valeur, origine: origine(d), modifiable: true, element: groupe, ...c });
    if (p.nom) champ("nom", "Nom", p.nom);
    if (p.longueur) champ("longueur", decl!.libelles.longueur, p.longueur, { unite: "m" });
    if (p.largeur) champ("largeur", decl!.libelles.largeur, p.largeur, { unite: "m" });
    // La surface tirée de la longueur et de la largeur se lit sans se modifier ; dite telle quelle, elle se modifie.
    const calculee = !!(p.longueur && p.largeur);
    if (p.surface !== null) champ("surface", decl!.libelles.surface, String(p.surface), { unite: "m²", modifiable: !calculee, origine: calculee ? origine("longueur") : origine("surface") });
  }

  // Les éléments : leurs mots (type, format) et leur mesure (surface, longueur, nombre), chacun dans sa rubrique.
  const rubriqueDesMots = new Map<string, RubriqueDeMetier>();
  const mesures: { r: RubriqueDeMetier; c: ChampDeFiche; mots: string }[] = [];
  for (const e of vue.elements) {
    const ligne = fiche.lecture.lignes.find((l) => l.ref === e.id);
    // « Je dois refaire un toit » (Greg, 24 décembre 2026) : un ouvrage dit sans sa matière n'est pas un élément « Toit » de la
    // fiche ; il n'est que la question du métier, jusqu'à la réponse.
    if (ligne?.dite && !ligne.alaMain && e.quantite === null && !fiche.donnees[cleDuMotInconnu(ligne.designation)] && ouvrageVagueDit(ref.trade, ligne.designation)) continue;
    const w = ouvrage(e.ouvrage);
    const mots = motsDe(e.mots);
    const defaut: OrigineDeChamp = origines[`element:${e.id}`]?.source ?? (ligne?.dite ? "texte" : lus);
    const rm = rubriqueDe(plan, w, mots, "mots");
    rubriqueDesMots.set(e.id, rm);
    poser(rm, { cle: `mots:${e.id}`, libelle: rm.libelleDesMots ?? "Désignation", valeur: e.mots, origine: origines[`mots:${e.id}`]?.source ?? defaut, modifiable: true, element: e.mots });
    if (e.quantite !== null && e.quantite !== "") {
      const u = unite(e.unite);
      const c: ChampDeFiche = { cle: `mesure:${e.id}`, libelle: nomDeLaMesure(e.unite), valeur: e.quantite, ...(u ? { unite: u } : {}), origine: origines[`mesure:${e.id}`]?.source ?? defaut, modifiable: e.id !== mesureDesParties, element: e.mots };
      mesures.push({ r: rubriqueDe(plan, w, mots, "mesures"), c, mots: e.mots });
    }
  }
  // Deux mesures du même nom dans une rubrique loin de leurs mots (deux surfaces sous « Toit ») : chacune dit son élément.
  for (const m of mesures) {
    const memes = mesures.filter((x) => x.r === m.r && x.c.libelle.split(" · ")[0] === m.c.libelle.split(" · ")[0]);
    poser(m.r, memes.length > 1 && rubriqueDesMots.get(m.c.cle.slice("mesure:".length)) !== m.r ? { ...m.c, libelle: `${m.c.libelle} · ${m.mots}` } : m.c);
  }

  // Les données : celles de la fiche (dites, répondues, lues), puis les valeurs par défaut que le moteur montre.
  const defs = new Map<string, ParamDef>();
  for (const w of ref.workItems) for (const p of w.params) if (!defs.has(p.key)) defs.set(p.key, p);
  const rubriqueDeLaDonnee = (nom: string, scope: string | null): RubriqueDeMetier => {
    const nommee = plan.rubriques.find((r) => (r.donnees ?? []).includes(nom));
    if (nommee) return nommee;
    const w = ouvrage(scope);
    if (w) return rubriqueDe(plan, w, null, "mots");
    const porteur = vue.elements.find((e) => ouvrage(e.ouvrage)?.params.some((p) => p.key === nom));
    return (porteur && rubriqueDesMots.get(porteur.id)) ?? reste;
  };
  const champDeDonnee = (cle: string, def: ParamDef, brute: string, dite: boolean, scope: string | null): ChampDeFiche => {
    const choix = (def.choices ?? []).map((c) => ({ valeur: c.value, libelle: c.label }));
    const u = unite(def.unit);
    // Le nombre tel que dit (« quatre pans ») quand la donnée du calcul le borne.
    const ditA = plan.dites?.[def.key];
    const tel = ditA ? fiche.donnees[ditA] : undefined;
    const telQueDit = dite && tel && typeof tel !== "string" && tel.value !== brute ? `${tel.value} ${def.label.toLowerCase()}` : undefined;
    // Une mesure (10 m, 11 cm) se lit telle quelle, jamais par la fourchette de son bouton (« Plus de 8 m ») : le libellé
    // d'un choix ne s'affiche que pour une donnée sans unité (un modèle, une qualité).
    const affichee = telQueDit ?? (u ? undefined : (choix.find((c) => c.valeur === brute)?.libelle ?? (def.display?.[brute] as string | undefined)));
    const w = ouvrage(scope);
    return {
      cle,
      libelle: w && scope ? `${def.label} (${w.label.replace(/\s*\(.*$/, "")})` : def.label,
      valeur: brute,
      ...(affichee && affichee !== brute ? { affichee } : {}),
      ...(u ? { unite: u } : {}),
      origine: dite ? (origines[cle]?.source ?? "texte") : "defaut",
      modifiable: true,
      ...(choix.length ? { choix } : {}),
    };
  };
  const dites = new Set<string>();
  for (const [cle, v] of Object.entries(fiche.donnees)) {
    const m = /^param:([a-z0-9_]+)(?:@([a-z0-9_-]+))?$/.exec(cle);
    if (!m || v === null || v === undefined) continue;
    const def = defs.get(m[1]!);
    if (!def || cachees.has(def.key)) continue;
    const brute = typeof v === "string" ? v : v.value;
    if (!brute.trim()) continue;
    dites.add(def.key);
    poser(rubriqueDeLaDonnee(def.key, m[2] ?? null), champDeDonnee(cle, def, brute, true, m[2] ?? null));
  }
  const jamais = new Set(plan.jamaisParDefaut ?? []);
  for (const d of vue.donnees) {
    if (d.origine !== "hypothese" || dites.has(d.nom) || cachees.has(d.nom) || jamais.has(d.nom)) continue;
    if (d.brute === null || !d.brute.trim() || d.brute === "0") continue;
    poser(rubriqueDeLaDonnee(d.nom, null), champDeDonnee(d.cle, d.def, d.brute, false, null));
  }

  // Un produit choisi par l'artisan (le modèle de tuile) : dit par son nom, modifié par la question de la liste.
  for (const [cle, v] of Object.entries(fiche.donnees)) {
    const m = /^product:([a-z0-9_]+)(?:@([a-z0-9_-]+))?$/.exec(cle);
    if (!m || typeof v !== "string" || !v.trim()) continue;
    const porteur = ref.workItems.find((w) => (m[2] ? w.id === baseOf(m[2]) : vue.elements.some((e) => e.ouvrage === w.id)) && w.slots.some((s) => s.key === m[1]));
    const slot = porteur?.slots.find((s) => s.key === m[1]);
    if (!slot) continue;
    const nom = ref.products.find((p) => p.id === v)?.label;
    poser(porteur ? rubriqueDe(plan, porteur, null, "mots") : reste, { cle, libelle: slot.label, valeur: v, ...(nom && nom !== v ? { affichee: nom } : {}), origine: origines[cle]?.source ?? "texte", modifiable: false });
  }

  const manques = ecran.purchase.questions.flatMap((q) => (q.question ? [{ cle: q.question.key, libelle: q.text }] : []));
  const livraison = ecran.purchase.livraison;
  if (livraison) manques.push({ cle: livraison.question?.key ?? livraison.key.replace(/^engine:/, ""), libelle: livraison.text });
  return {
    metier: ref.trade,
    rubriques: plan.rubriques.flatMap((r) => (champs.get(r.cle)!.length ? [{ cle: r.cle, titre: r.titre, champs: champs.get(r.cle)! }] : [])),
    manques,
  };
}

/** Un champ de la fiche, par sa clé. */
export function champDeLaFiche(f: FicheStructuree, cle: string): ChampDeFiche | undefined {
  return f.rubriques.flatMap((r) => r.champs).find((c) => c.cle === cle);
}

/**
 * Un champ modifié à la main devient la MÊME modification qu'une correction dite (à relire par `validerModifications`, puis
 * `appliquerALaFiche`) : jamais un second chemin vers le moteur. `null` : la clé n'est pas un champ qui se modifie ainsi
 * (la commune et le retrait d'une donnée se règlent sur les données de la fiche, par l'appelant).
 */
export function modificationDuChamp(cle: string, valeur: string | null): Modification | null {
  const element = /^(mesure|mots):(.+)$/.exec(cle);
  if (element) {
    if (element[1] === "mots") return valeur === null ? { type: "retirer", element: element[2]! } : { type: "mots", element: element[2]!, mots: valeur };
    return valeur === null ? null : { type: "mesure", element: element[2]!, quantite: valeur, unite: null };
  }
  if (/^param:[a-z0-9_]+(?:@[a-z0-9_-]+)?$/.test(cle) && valeur !== null) return { type: "donnee", cle, valeur };
  return null;
}

/** La valeur d'un champ telle qu'elle se lit (« Deux pans », « 8 m », « 7,5 m »). */
export const valeurLisible = (c: ChampDeFiche): string => dit(c);
const dit = (c: ChampDeFiche) => (c.affichee ?? `${c.valeur.replace(/^(\d+)\.(\d+)$/, "$1,$2")}${c.unite ? ` ${c.unite}` : ""}`).trim();

/** Ce que la discussion garde d'une modification à la main : « Modifié à la main : Longueur du rampant 10 m → 8 m ». */
export function phraseALaMain(avant: ChampDeFiche | undefined, apres: ChampDeFiche | undefined): string {
  if (avant && apres) return `Modifié à la main : ${apres.libelle} ${dit(avant)} → ${dit(apres)}`;
  if (apres) return `Ajouté à la main : ${apres.libelle} ${dit(apres)}`;
  // Un élément retiré se dit par ses mots (« Faîtage »), une donnée par son nom et sa valeur.
  if (avant) return /^mots:/.test(avant.cle) ? `Retiré à la main : ${dit(avant)}` : `Retiré à la main : ${avant.libelle} ${dit(avant)}`;
  return "Modifié à la main";
}

/**
 * LES ORIGINES APRÈS UN CHANGEMENT DE LA FICHE : chaque donnée posée ou changée entre `avant` et `apres` prend la source du
 * changement (la voix, le clavier, une photo, un devis, la main) ; ce qui n'a pas bougé garde la sienne ; ce qui a quitté la
 * fiche perd la sienne. Les données de la conversation (`conversation:…`) n'ont pas d'origine.
 */
export function originesApres(origines: OriginesDeFiche, avant: FicheDeChantier | null, apres: FicheDeChantier, source: OrigineDeChamp, date: string): OriginesDeFiche {
  const out: OriginesDeFiche = { ...origines };
  const marque = { source, date };
  const pareil = (a: EngineAnswer | undefined, b: EngineAnswer | undefined) => JSON.stringify(a) === JSON.stringify(b);
  for (const [cle, v] of Object.entries(apres.donnees)) {
    if (cle.startsWith("conversation:")) continue;
    if (v === undefined || (avant && pareil(avant.donnees[cle], v))) continue;
    out[cle] = marque;
  }
  for (const cle of Object.keys(avant?.donnees ?? {})) if (!(cle in apres.donnees)) delete out[cle];
  const lignesAvant = new Map((avant?.lecture.lignes ?? []).map((l) => [l.ref, l]));
  const refs = new Set(apres.lecture.lignes.map((l) => l.ref));
  for (const l of apres.lecture.lignes) {
    const a = lignesAvant.get(l.ref);
    if (!a) out[`element:${l.ref}`] = marque;
    else {
      if (a.quantite !== l.quantite || a.unite !== l.unite) out[`mesure:${l.ref}`] = marque;
      if (a.designation !== l.designation) out[`mots:${l.ref}`] = marque;
    }
  }
  for (const cle of Object.keys(out)) {
    const m = /^(?:element|mesure|mots):(.+)$/.exec(cle);
    if (m && !refs.has(m[1]!)) delete out[cle];
  }
  return out;
}

// La fusion d'une pièce jointe et les versions après l'envoi (lot A2) sortent par ici, avec la fiche structurée.
export * from "./fusion.js";
export * from "./versions.js";
