import { ROOFING_REFERENTIAL } from "../referential/data/roofing.js";
import { baseOf } from "../referential/model.js";
import { ecranDeLecture, SUGGESTIONS_KEY, COMMUNE_KEY, type LectureDevis, type LectureFourniture, type LectureLigne } from "../lecture/lecture.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import type { PurchaseItem } from "../trust/purchase-view.js";
import { aPlat } from "./catalogue.js";
import { LIENS_VA_AVEC, type ComplementDef, type CoteVaAvec, type GroupeVaAvec, type LienVaAvec } from "./donnees/va-avec.js";

/**
 * « VA AVEC » (Greg, 27 décembre 2026) : l'artisan ajoute une ardoise 32×22, Mobiiz propose aussitôt ses crochets, ses liteaux,
 * leurs pointes, l'écran, le faîtage, les rives, déjà dimensionnés. Le lien dit quoi (`donnees/va-avec.ts`) ; le MOTEUR dit
 * combien : une petite lecture (le matériau, ses compléments rangés sur leurs emplacements) passe par `ecranDeLecture`, avec
 * les règles, les valeurs par défaut et leurs ⓘ de toujours. Rien n'est ajouté ici : ce sont des propositions. Une cote qui
 * manque (la longueur du toit pour le faîtage) se dit ; aucune quantité n'est inventée.
 */
export interface LigneDeListe {
  designation: string;
  qte?: string | null;
  unite?: string | null;
}
/** Ce que l'artisan a dit de son toit dans le panneau ; vide : ce que la ligne permet de déduire, sinon rien. */
export type CotesDites = Partial<Record<CoteVaAvec, number>>;

export interface ArticleVaAvec {
  cle: string;
  designation: string;
  groupe: GroupeVaAvec;
  necessaire: boolean;
  /** Le nombre et l'unité de commande du moteur ; null : la quantité se met à la main, ou une cote manque. */
  quantite: string | null;
  unite: string;
  /** La cote qui débloque la quantité (« longueur »). */
  manque: CoteVaAvec | null;
  /** « Dans ta liste » : une ligne y répond déjà. */
  deja: boolean;
  /** Une phrase courte sur la ligne : à quoi il sert, ce qu'il remplace. */
  note: string | null;
  /** L'ⓘ : le calcul, puis les valeurs par défaut. */
  infos: string[];
  /** Les valeurs par défaut qui se changent d'un toucher, avec leurs choix (« Crochets de 11 cm » → 8, 9, 10, 11). */
  modifiables: { texte: string; cle: string; choix: { label: string; value: string }[] }[];
  /** Un choix que rien ne donne (le toit sous une fenêtre) : ses boutons sont sur la ligne, tout de suite. */
  question?: { texte: string; cle: string; choix: { label: string; value: string }[] };
}
export interface CoteVue {
  cle: CoteVaAvec;
  valeur: number | null;
  /** Tirée de la ligne du matériau (« 3 470 ardoises font 80 m² de toit »), pas dite par l'artisan. */
  deduite: boolean;
}
export interface VaAvec {
  lien: string;
  titre: string;
  /** Le matériau ; `suit` : une cote dite (la surface, la longueur) commande sa quantité, la ligne de la liste la suit. */
  materiau: { designation: string; quantite: string | null; unite: string | null; suit: boolean };
  /** Une mesure qui étonne (80 ardoises au lieu de 80 m²) : dite, jamais imposée ; `surface` : la correction, d'un toucher. */
  alerte: { texte: string; surface?: number } | null;
  cotes: CoteVue[];
  articles: ArticleVaAvec[];
}

const nombre = (t: string | number | null | undefined): number | null => {
  const n = Number(String(t ?? "").replace(/[\s  ]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const arrondi = (n: number, pas = 100) => Math.round(n * pas) / pas;
const M2 = /^m(?:²|2)(?: de toit)?$/i;
/** L'unité que l'artisan choisit quand il connaît son toit et pas le nombre d'ardoises : le moteur rend le nombre. */
export const M2_DE_TOIT = "m² de toit";
/** Le nom d'un emplacement tel que la fiche l'écrit (« Contre-liteaux »), sans sa parenthèse. */
const nomDuSlot = (slot: string) => {
  const [o, k] = slot.split("/");
  const s = ROOFING_REFERENTIAL.workItems.find((w) => w.id === o)?.slots.find((x) => x.key === k);
  return (s?.label ?? "").replace(/\s*\([^)]*\)/g, "").trim();
};
const METRE = /^(?:m|ml|metres?|mètres?)$/i;

/** Le lien d'une ligne de la liste, ou null (un crochet n'entraîne rien). */
export function lienVaAvec(designation: string): LienVaAvec | null {
  const t = aPlat(designation).replace(/\bd ?'/g, "d ");
  return LIENS_VA_AVEC.find((l) => l.pour.test(t) && !l.sauf?.test(t)) ?? null;
}

const fourniture = (nom: string, slot: string | null, quantite: string | null = null, unite: string | null = null): LectureFourniture => ({
  nom,
  quantite,
  unite,
  ouvrage: slot ? slot.split("/")[0]! : null,
  emplacement: slot ? slot.split("/")[1]! : null,
  donnees: {},
  attend: [],
  aPreciser: [],
  precision: null,
});
const ligneLue = (ref: string, designation: string, quantite: string | null, unite: string | null, fournitures: LectureFourniture[]): LectureLigne => ({ ref, designation, quantite, unite, role: "fourniture", fournitures });

interface Contexte {
  commune?: string | null;
  /** Les valeurs changées d'un toucher dans l'ⓘ (`param:longueur_crochet@…` → « 9 »). */
  reponses?: Readonly<Record<string, string>>;
}

/** Les emplacements d'un besoin du moteur (« crochets-ardoise-pointe » → couverture-ardoises-crochet/crochet). */
const SLOTS_DU_BESOIN = new Map<string, Set<string>>();
for (const w of ROOFING_REFERENTIAL.workItems)
  for (const n of w.needs) {
    const s = w.slots.find((x) => x.key === n.slot);
    const cles = SLOTS_DU_BESOIN.get(n.id) ?? new Set<string>();
    for (const k of [n.slot, s?.formOf]) if (k) cles.add(`${w.id}/${k}`);
    SLOTS_DU_BESOIN.set(n.id, cles);
  }

/** « param:longueur_crochet » → « 9 » : la valeur avec l'unité de sa donnée, telle que le moteur la lit ; une clé inconnue tombe. */
function reponsesDuMoteur(r: Readonly<Record<string, string>>): Record<string, EngineAnswer> {
  const out: Record<string, EngineAnswer> = {};
  for (const [k, value] of Object.entries(r)) {
    const nom = k.replace(/^param:/, "").replace(/@.*$/, "");
    const def = ROOFING_REFERENTIAL.workItems.flatMap((w) => w.params).find((p) => p.key === nom);
    if (def) out[k] = { value, unit: def.unit };
  }
  return out;
}

function calculer(lignes: LectureLigne[], answers: Record<string, EngineAnswer>, ctx: Contexte): PurchaseItem[] {
  const lecture: LectureDevis = { metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], lignes, contexte: null, notes: [] };
  return ecranDeLecture({
    ref: ROOFING_REFERENTIAL,
    lecture,
    preferences: {},
    demanderLaCommune: true,
    answers: { [SUGGESTIONS_KEY]: "aucune", ...(ctx.commune ? { [COMMUNE_KEY]: ctx.commune } : {}), "param:faconnage": { value: "2", unit: "u" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" }, ...answers, ...reponsesDuMoteur(ctx.reponses ?? {}) } as Record<string, EngineAnswer>,
  }).purchase.toBuy;
}

/** Le lot de cotes du toit : la surface dite, sinon celle que la quantité du matériau permet de retrouver par le moteur. */
function cotesDuMateriau(lien: LienVaAvec, m: LigneDeListe, dites: CotesDites, ctx: Contexte): { valeurs: CotesDites; deduites: Set<CoteVaAvec> } {
  const valeurs: CotesDites = { ...dites };
  const deduites = new Set<CoteVaAvec>();
  const q = nombre(m.qte);
  const u = (m.unite ?? "").trim();
  const poser = (c: CoteVaAvec, n: number | null) => {
    if (n === null || !lien.cotes.includes(c) || valeurs[c]) return;
    valeurs[c] = arrondi(n);
    deduites.add(c);
  };
  if (q === null) return { valeurs, deduites };
  if (lien.mesure === "surface" && !valeurs.surface) {
    if (M2.test(u)) poser("surface", q);
    // Des ardoises, des tuiles : le moteur dit combien il en faut pour 100 m², la surface s'en déduit (la perte comprise).
    else if (/^(?:pi[eè]ces?|u|ardoises?|tuiles?)$/i.test(u) && lien.principal) {
      const cent = calculer([ligneLue("1", m.designation, "100", "m²", [fourniture(m.designation, `${lien.ouvrage}/${lien.principal}`, "100", "m²")])], {}, ctx);
      const n = nombre(cent.find((b) => duSlot(b, `${lien.ouvrage}/${lien.principal}`))?.order?.count);
      if (n) poser("surface", Math.round((q / n) * 100));
    }
  }
  if (lien.mesure === "longueur" && lien.cotes.includes("longueur") && !valeurs.longueur) {
    const barre = /longueurs? de (\d+(?:[.,]\d+)?) ?m/i.exec(u);
    if (barre) poser("longueur", q * nombre(barre[1])!);
    else if (METRE.test(u)) poser("longueur", q);
  }
  return { valeurs, deduites };
}

const DAUPHIN = "descente/dauphin";
const duSlot = (b: PurchaseItem, slot: string) =>
  slot.startsWith("bois/") ? b.key.startsWith(`need:${slot}-`) || b.key === `need:${slot}` : b.needIds.some((id) => SLOTS_DU_BESOIN.get(baseOf(id).split(/[@:]/).at(-1)!)?.has(slot));

/** Une fenêtre de toit seule dans la liste : le raccord n'est pas le même sur ardoises et sur tuiles. */
const TOIT_DE_LA_FENETRE: NonNullable<ArticleVaAvec["question"]> = {
  texte: "Ton toit est en quoi ?",
  cle: "param:raccord_couverture",
  choix: [{ label: "Ardoises", value: "2" }, { label: "Tuiles", value: "1" }, { label: "Tuiles plates", value: "3" }],
};

/** Ce que l'artisan a choisi lui-même n'est pas « par défaut » ; l'exposition ne compte pas les tuiles de rive. */
const horsSujet = (lien: LienVaAvec, cle: string) => (t: string) =>
  (/^Gouttière de \d+, par défaut/.test(t) && lien.mesure === "longueur") || (/^Descente Ø ?\d+, par défaut/.test(t) && lien.id === "descente") || (/^(?:Site|Zone)\b/.test(t) && cle === "rive");

const phrases = (b: PurchaseItem) => {
  // Ni renvoi à une section du référentiel, ni « devis » : l'artisan compose sa liste, il n'en a pas envoyé.
  const lisible = (t: string | undefined): t is string => !!t && !/§|\bdevis\b|case « Suggestions »/.test(t);
  const calcul = b.postes?.map((p) => p.texte).find((t) => lisible(t) && /\d/.test(t)) ?? null;
  return [...new Set([...(calcul ? [calcul.replace(/ \(ta réponse\)/g, "")] : []), ...(b.hypotheses ?? []).filter(lisible)])];
};

export function vaAvec(materiau: LigneDeListe, liste: readonly LigneDeListe[] = [], dites: CotesDites = {}, ctx: Contexte = {}): VaAvec | null {
  const lien = lienVaAvec(materiau.designation);
  if (!lien) return null;
  const { valeurs, deduites } = cotesDuMateriau(lien, materiau, dites, ctx);
  const { surface, longueur, descentes, hauteur } = valeurs;
  const surToit = lien.cotes.includes("pans");
  const pans = surToit ? (valeurs.pans ?? 2) : undefined;
  const rampant = surToit && surface && longueur && pans ? arrondi(surface / pans / longueur) : null;
  const mesures: Record<NonNullable<ComplementDef["ligne"]>["cote"], [string, string] | null> = {
    surface: surface ? [String(surface), "m²"] : null,
    faitage: longueur && pans === 2 ? [String(longueur), "ml"] : null,
    rives: rampant && pans ? [String(arrondi(rampant * 2 * pans)), "ml"] : null,
    egout: longueur && pans ? [String(longueur * pans), "ml"] : null,
    descentes: descentes && hauteur ? [String(descentes), "u"] : null,
  };

  const lignes: LectureLigne[] = [];
  const answers: Record<string, EngineAnswer> = {};
  const poser = (k: string, v: number | null | undefined, unit: string) => {
    if (v) answers[`param:${k}`] = { value: String(v), unit };
  };
  const barre = /longueurs? de (\d+(?:[.,]\d+)?) ?m/i.exec(materiau.unite ?? "");
  const enUnite = lien.mesure === "surface" && lien.cotes.includes("surface") ? (surface ? ([String(surface), "m²"] as const) : null) : lien.id === "descente" ? mesures.descentes : lien.mesure === "longueur" && lien.cotes.includes("longueur") ? (longueur ? ([String(longueur), "ml"] as const) : null) : nombre(materiau.qte) ? ([String(barre ? nombre(materiau.qte)! * nombre(barre[1])! : nombre(materiau.qte)), barre ? "ml" : (materiau.unite ?? "u")] as const) : null;
  // Les dauphins retirent 1 m de tube chacun : comptés à part, pour ne pas raccourcir les tubes de qui n'en prend pas.
  const siens = lien.complements.filter((c) => c.slot && !c.slot.startsWith("bois/") && !c.ligne && c.slot !== DAUPHIN);
  const nomLu = lien.id === "joint-debout" ? "Couverture zinc joint debout" : lien.id === "tasseaux" ? "Couverture zinc à tasseaux" : lien.id === "descente" ? `${materiau.designation}${hauteur ? ` de ${hauteur} m` : ""}` : materiau.designation;
  if (enUnite)
    lignes.push(ligneLue("1", nomLu, enUnite[0], enUnite[1], lien.principal ? [fourniture(nomLu, `${lien.ouvrage}/${lien.principal}`, enUnite[0], enUnite[1]), ...siens.map((c) => fourniture(c.nomLu ?? nomDuSlot(c.slot!), c.slot!))] : [fourniture(nomLu, null, enUnite[0], enUnite[1])]));
  // Les compléments d'un autre ouvrage (le faîtage, les rives, les descentes) : une ligne par ouvrage, à sa mesure.
  const autres = new Map<string, { def: NonNullable<ComplementDef["ligne"]>; slots: ComplementDef[] }>();
  for (const c of lien.complements) {
    if (!c.ligne || !c.slot || c.slot === DAUPHIN || !mesures[c.ligne.cote]) continue;
    const g = autres.get(c.ligne.designation) ?? { def: c.ligne, slots: [] };
    g.slots.push(c);
    autres.set(c.ligne.designation, g);
  }
  const matiere = /\bpvc\b/i.exec(materiau.designation) ? " PVC" : /\balu/i.test(materiau.designation) ? " alu" : /\bcuivre\b/i.test(materiau.designation) ? " cuivre" : " zinc";
  for (const [nom, g] of autres) {
    const [q, u] = mesures[g.def.cote]!;
    const d = g.def.cote === "descentes" ? `${nom}${matiere} de ${hauteur} m` : nom;
    lignes.push(ligneLue(String(lignes.length + 1), d, q, u, g.slots.map((c, i) => fourniture(g.def.cote === "rives" ? d : nomDuSlot(c.slot!), c.slot!, i === 0 ? q : null, i === 0 ? u : null))));
  }
  if (enUnite && lien.complements.some((c) => c.slot?.startsWith("bois/"))) lignes.push(ligneLue(String(lignes.length + 1), "Pointes", null, null, [fourniture("Pointes", null)]));
  poser("longueur_rampant", rampant, "m");
  if (surToit) {
    // L'écran est dans les compléments proposés : la ventilation et les fixations se comptent avec lui.
    answers["param:ecran_sous_toiture"] = { value: "1", unit: "u" };
    poser("longueur_toit", longueur, "m");
    // Le toit est dit par ses cotes : le rang de doublis à chaque égout s'ajoute à la surface, comme celui du faîtage.
    if (longueur) {
      answers["param:egout_compris"] = { value: "2", unit: "u" };
      poser("egout_a_ajouter", longueur * pans!, "m");
    }
    if (longueur) {
      poser("nb_pans", pans, "u");
      poser("pans_du_toit", pans, "u");
      answers["toit:pans"] = { value: String(pans), unit: "u" };
      answers["param:monopente"] = { value: pans === 1 ? "1" : "0", unit: "u" };
      if (pans === 2) {
        poser("longueur_faitiere", longueur, "m");
        poser("longueur_faitage", longueur, "m");
      }
      if (rampant) {
        poser("longueur_rives", arrondi(rampant * 2 * pans!), "m");
        poser("longueur_rive_bac", arrondi(rampant * 2 * pans!), "m");
      }
    }
  }
  poser("nb_descentes", descentes, "u");
  poser("hauteur_descente", hauteur, "m");
  let toitInconnu = false;
  if (lien.id === "fenetre-de-toit" && !answers["param:raccord_couverture"]) {
    const t = `${aPlat(materiau.designation)} | ${liste.map((l) => aPlat(l.designation)).join(" | ")}`;
    const v = /\bardoises?\b/.test(t) ? "2" : /tuiles? (?:beton )?plates?/.test(t) ? "3" : /\btuiles?\b/.test(t) ? "1" : null;
    if (v) answers["param:raccord_couverture"] = { value: v, unit: "u" };
    else if (!ctx.reponses?.["param:raccord_couverture"]) toitInconnu = true;
  }
  const achats = lignes.length ? calculer(lignes, answers, ctx) : [];
  if (mesures.descentes && lien.complements.some((c) => c.slot === DAUPHIN) && !achats.some((b) => duSlot(b, DAUPHIN))) {
    const [q, u] = mesures.descentes;
    achats.push(...calculer([ligneLue("1", `Descente${matiere} de ${hauteur} m`, q, u, [fourniture("Dauphins", DAUPHIN)])], { ...answers, "param:dauphin": { value: "1", unit: "u" } }, ctx).map((b) => ({ ...b, needIds: ["dauphins"] })));
  }

  // La fiche des ardoises fibres-ciment nomme ses contre-liteaux « Liteaux 27×40 » : le bon nom, et leurs pointes à eux.
  const contre = achats.filter((b) => lien.ouvrage && duSlot(b, `${lien.ouvrage}/contre_liteau`) && /^liteaux/i.test(b.label));
  for (const b of contre) {
    const n = nombre(b.order?.count);
    b.label = b.label.replace(/^liteaux/i, "Contre-liteaux");
    if (!n) continue;
    const epaisseur = /(\d+)×/.exec(b.label)?.[1];
    const i = achats.findIndex((x) => x.key === `need:bois/pointes-liteau-${epaisseur}`);
    if (i >= 0) achats.splice(i, 1);
    // La marge de chute du bois (5 %) ne se cloue pas : retirée avant de compter, comme le fait le moteur.
    const net = String(arrondi(n / 1.05));
    achats.push(...calculer([ligneLue("1", b.label, net, "ml", [fourniture(b.label, null, net, "ml")]), ligneLue("2", "Pointes", null, null, [fourniture("Pointes", null)])], {}, ctx).filter((x) => x.key.startsWith("need:bois/")));
  }

  const dejaLa = (c: ComplementDef) => liste.some((l) => l.designation !== materiau.designation && c.reconnait.test(aPlat(l.designation)));
  const formatInconnu = /a preciser/.test(aPlat(materiau.designation));
  const diametre = /Ø ?\d+/.exec(achats.find((b) => duSlot(b, "descente/tube"))?.label ?? materiau.designation)?.[0].replace(" ", "") ?? null;
  /** Ce qui ne va qu'avec CE modèle le dit : une tuile de rive ou une faîtière part avec sa tuile, un dauphin avec son diamètre. */
  const complete = (def: ComplementDef, nom: string) => {
    if (lien.ouvrage?.startsWith("couverture-tuiles") && /^(?:faitiere|rive|about|chatiere)$/.test(def.cle)) return `${nom} pour ${materiau.designation.replace(/^T/, "t")}`;
    return def.slot === DAUPHIN && diametre && !/Ø/.test(nom) ? `${nom} ${diametre}` : nom;
  };
  let essai: VaAvec | null | undefined;
  const avecUneLongueur = () => (essai === undefined ? (essai = vaAvec(materiau, [], { ...valeurs, longueur: 10 }, ctx)) : essai);
  const articles: ArticleVaAvec[] = lien.complements.flatMap((c): ArticleVaAvec[] => {
    // Des descentes dites (2, de 5 m) ne se posent pas sans tuyaux, coudes ni colliers : ils passent dans « Il te faut ».
    const necessaire = c.necessaire || (c.groupe === "Descentes" && c.slot !== DAUPHIN && !!mesures.descentes);
    const base = { groupe: c.groupe, necessaire, deja: dejaLa(c), note: c.remplace ?? c.pourquoi ?? null };
    if (c.article) return [{ ...base, cle: c.cle, designation: c.article.designation, quantite: null, unite: c.article.unite, manque: null, infos: [], modifiables: [] }];
    const items = achats.filter((b) => c.slot && duSlot(b, c.slot));
    const comptes = items.filter((b) => b.order && nombre(b.order.count));
    if (comptes.length) return comptes.map((b, i) => ({ ...base, cle: i === 0 ? c.cle : `${c.cle}:${i + 1}`, designation: complete(c, b.label), quantite: b.order!.count, unite: b.order!.unit.replace(/^ml$/, "m"), manque: null, infos: phrases(b).filter((t) => !horsSujet(lien, c.cle)(t)), modifiables: (b.defautsModifiables ?? []).filter((d) => d.choix.length > 1 && !d.cle.startsWith("chantier:") && !horsSujet(lien, c.cle)(d.texte)), ...(toitInconnu && c.cle === "raccord" ? { question: TOIT_DE_LA_FENETRE } : {}) }));
    const cote = c.ligne?.cote;
    // Un seul pan : pas de faîtage. La ligne ne se propose pas.
    if (surToit && pans === 1 && longueur && (cote === "faitage" || /faitiere|faitage/.test(c.cle))) return [];
    // La longueur du toit manque : elle ne se demande que si elle débloque vraiment cette ligne (le faîtage, pas des liteaux
    // dont le modèle de tuile est inconnu).
    const manque = surToit && surface ? (!longueur && avecUneLongueur()?.articles.some((a) => a.cle === c.cle && a.quantite) ? "longueur" : null) : (lien.cotes.find((k) => k !== "pans" && !valeurs[k]) ?? null);
    return [{ ...base, cle: c.cle, designation: c.nom, quantite: null, unite: c.unite ?? "pièces", manque, infos: manque || !valeurs.surface ? [] : [formatInconnu ? "Le format manque sur ta ligne : sans lui, je ne compte pas" : "Je n'ai pas de quoi le compter : mets ta quantité"], modifiables: [] }];
  });
  const principal = achats.find((b) => lien.principal && duSlot(b, `${lien.ouvrage}/${lien.principal}`));
  const parToit = lien.mesure === "surface" && materiau.unite === M2_DE_TOIT;
  // Une cote dite commande la quantité du matériau : 12 m de gouttière font 4 longueurs, 80 m² font 3 517 ardoises.
  const suit = !!principal?.order && (parToit || (lien.mesure === "surface" ? !!dites.surface : lien.id === "descente" ? !!(dites.descentes && dites.hauteur) : lien.cotes.includes("longueur") && !!dites.longueur));
  const pieces = lien.mesure === "surface" && lien.principal && !dites.surface && !parToit && /^(?:pi[eè]ces?|u|ardoises?|tuiles?)$/i.test((materiau.unite ?? "").trim()) ? nombre(materiau.qte) : null;
  const alerte: VaAvec["alerte"] =
    pieces && surface && surface <= 10
      ? { texte: `${pieces} pièces ne couvrent que ${String(surface).replace(".", ",")} m². Tu voulais dire ${pieces} m² de toit ?`, surface: pieces }
      : surToit && surface && surface > 1000
        ? { texte: `${surface.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} m² de toit : vérifie, c'est beaucoup.` }
        : rampant && (rampant < 1 || rampant > 20)
          ? { texte: `Avec ${String(longueur).replace(".", ",")} m de long, ton rampant ferait ${String(rampant).replace(".", ",")} m : vérifie la surface et la longueur.` }
          : null;
  return {
    lien: lien.id,
    titre: lien.titre,
    materiau: suit ? { designation: materiau.designation, quantite: principal!.order!.count, unite: principal!.order!.unit.replace(/^ml$/, "m"), suit } : { designation: materiau.designation, quantite: materiau.qte?.trim() || null, unite: parToit ? "m²" : (materiau.unite ?? null), suit },
    alerte,
    cotes: lien.cotes.map((k) => ({ cle: k, valeur: k === "pans" ? pans! : (valeurs[k] ?? null), deduite: deduites.has(k) })),
    articles,
  };
}
