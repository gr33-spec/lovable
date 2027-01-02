import type { Referential } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { PurchaseView } from "../trust/purchase-view.js";
import { vueDeLaFiche, type FicheDeChantier } from "../fiche-chantier/fiche-de-chantier.js";
import { casesVides, questionEnCours, sansObjet, type EcranDuTour } from "./conversation.js";
import { AVEC_LE_NEGOCE, questionsLaissees } from "../lecture/lecture.js";

/**
 * LE TABLEAU DU CHANTIER (Greg, 27 décembre 2026 : « le tableau se remplit sous ses yeux ») : une ligne par article, dès qu'il est
 * dit. Chaque ligne dit son état : remplie, déduite ou par défaut (une ⓘ dit d'où vient le chiffre), ce qui manque encore, ou
 * « à préciser avec ton négoce » quand l'artisan l'a laissé.
 */
export interface LigneDuTableau {
  id: string;
  nom: string;
  /** « 1 386 pièces », « 120 m² » ; `null` : pas encore. */
  quantite: string | null;
  etat: "remplie" | "a_completer" | "negoce";
  /** Ce qui manque, en un ou deux mots (« longueur », « modèle ») : la case jaune. */
  manque: string | null;
  /** La question qui la remplit (un toucher la rouvre). */
  cle: string | null;
  /** Les réponses toutes prêtes de cette case, et l'unité d'un nombre à écrire. */
  choix?: { label: string; valeur: string }[];
  unite?: string | null;
  /** D'où vient le chiffre, ce qui est supposé (la ⓘ). */
  infos: { texte: string; cle: string | null; choix: { label: string; value: string }[] }[];
}

const COURT: readonly [RegExp, string][] = [
  [/^product:/, "modèle"],
  [/^mesure:/, "surface"],
  [/modele/, "modèle"],
  [/qualite/, "qualité"],
  [/faconnage/, "façonnage"],
  [/hauteur/, "hauteur"],
  [/longueur|rampant/, "longueur"],
  [/surface/, "surface"],
  [/^mot:matiere|matiere/, "matière"],
  [/^param:nb_|combien/, "nombre"],
  [/diametre/, "diamètre"],
  [/taille/, "taille"],
  [/developpe/, "développé"],
  [/teinte/, "teinte"],
  [/epaisseur/, "épaisseur"],
  [/^unite:/, "unité"],
  [/pans/, "pans"],
];
const enUnMot = (cle: string) => COURT.find(([re]) => re.test(cle))?.[1] ?? "précision";
const caseDe = (c: { boutons: { label: string; valeur: string }[]; unite: string | null } | null) => (c ? { choix: c.boutons, unite: c.unite } : {});
const enMetres = (t: string | null | undefined) => (t ? t.replace(/(\d)\s*ml\b/g, "$1 m").replace(/(\d)\s*m2\b/g, "$1 m²").replace(/(\d)\s*u\b/g, "$1") : null);

export function tableauDuChantier(ref: Referential, fiche: FicheDeChantier, ecran: EcranDuTour & { purchase: PurchaseView }): LigneDuTableau[] {
  const laissees = new Set(questionsLaissees(fiche.donnees).map((k) => k.replace(/^engine:/, "")));
  const vue = vueDeLaFiche(ref, fiche, ecran);
  const vides = casesVides(ref, fiche, ecran, vue).filter((c) => !laissees.has(c.cle) && !(c.memes ?? []).some((k) => laissees.has(k)) && !sansObjet(ref, vue, c, laissees));
  const enCours = questionEnCours(fiche.donnees)?.cle ?? null;
  const p = ecran.purchase;
  const questionsDe = (lineIds: readonly string[], waits: readonly string[]) => {
    const siennes = p.questions.filter((q) => q.question && lineIds.length > 0 && q.lineIds.some((id) => lineIds.includes(id))).map((q) => q.question!.key.replace(/^engine:/, ""));
    const cles = new Set([...waits.map((k) => k.replace(/^engine:/, "")), ...siennes]);
    return vides.filter((c) => cles.has(c.cle));
  };
  const ditePour = (lineIds: readonly string[]) => {
    const l = lineIds.length === 1 ? fiche.lecture.lignes.find((x) => x.ref === lineIds[0] && x.quantite) : undefined;
    return l && l.unite && l.unite !== "u" ? enMetres(`${l.quantite!.replace(".", ",")} ${l.unite}`) : null;
  };
  const lignes: LigneDuTableau[] = p.toBuy.map((b) => {
    const manquent = questionsDe(b.quantity === null ? b.lineIds : [], b.waitsOn ?? []);
    const cible = manquent.find((c) => c.cle === enCours) ?? manquent[0] ?? null;
    const negoce = !cible && (b.quantity === null || (b.avecLeNegoce?.length ?? 0) > 0 || (b.waitsOn?.length ?? 0) > 0);
    const choix = new Map((b.defautsModifiables ?? []).map((d) => [d.texte, d]));
    return {
      id: b.key,
      nom: b.label,
      // Pas encore calculée : ce qu'il a dit (« 100 m² ») se voit déjà, à côté de ce qui manque.
      // Un NOMBRE qui manque (des naissances) ne montre jamais la mesure de l'ouvrage d'à côté (les 10 m de la gouttière).
      quantite: enMetres(b.quantity) ?? (cible && enUnMot(cible.cle) === "nombre" ? null : ditePour(b.lineIds)),
      etat: cible ? "a_completer" : negoce ? "negoce" : "remplie",
      // Un nombre déjà calculé (29 crochets pour 14 m de gouttière) n'est jamais dit « quantité à préciser » (D09, 2 janvier 2027).
      manque: cible ? enUnMot(cible.cle) : negoce ? (b.avecLeNegoce?.join(", ") || (b.quantity === null ? "quantité" : b.asks?.[0]?.text.toLowerCase() || "précision")) : null,
      cle: cible?.cle ?? null,
      ...caseDe(cible),
      infos: (b.hypotheses ?? []).map((texte) => ({ texte, cle: choix.get(texte)?.cle ?? null, choix: choix.get(texte)?.choix ?? [] })),
    };
  });
  // EXAMEN FINAL (Greg, 27 décembre 2026, tuiles sans modèle) : ce qui dépend du modèle (« Tuiles de rive gauches ») attend le modèle.
  for (const q of p.toQuote) {
    if (q.key.startsWith("need:") && /dépend du modèle/.test(q.reason ?? "")) {
      lignes.push({ id: q.key, nom: q.label, quantite: null, etat: "negoce", manque: "modèle", cle: null, infos: [] });
      continue;
    }
    const elements = vides.filter((c) => p.questions.some((x) => x.question?.key.replace(/^engine:/, "") === c.cle && x.lineIds.some((id) => q.lineIds.includes(id))) || (c.cle.startsWith("mot:") && normalizeText(c.texte).startsWith(normalizeText(q.label))));
    const cible = elements.find((c) => c.cle === enCours) ?? elements[0] ?? null;
    const mesure = enMetres(q.measure)?.trim() ?? "";
    lignes.push({
      id: q.key,
      nom: q.label,
      quantite: /\d/.test(mesure) ? mesure : null,
      etat: cible ? "a_completer" : "negoce",
      manque: cible ? enUnMot(cible.cle) : /^Modèle à préciser/.test(q.reason ?? "") ? "modèle" : q.reason === AVEC_LE_NEGOCE ? enUnMot((q.manque ?? "modele").replace(/^engine:/, "")) : /\d/.test(mesure) ? "référence" : "quantité",
      cle: cible?.cle ?? null,
      ...caseDe(cible),
      infos: [],
    });
  }
  // Un ouvrage dit sans sa surface ou sa longueur : sa ligne attend, même si le moteur n'a rien à en dire.
  for (const c of vides.filter((x) => x.cle.startsWith("mesure:"))) {
    const e = fiche.lecture.lignes.find((l) => l.ref === c.cle.slice(7));
    const manque = c.unite === "m" ? "longueur" : "surface";
    const tete = normalizeText(e?.designation ?? "").split(/\s+/).find((m) => (c.unite === "m" ? m.length > 3 : /ardois|tuile|zinc|bac/.test(m)))?.replace(/s$/, "") ?? "";
    const la = lignes.find((l) => l.quantite === null && tete && normalizeText(l.nom).includes(tete));
    if (la) Object.assign(la, { etat: "a_completer", manque, cle: c.cle, ...caseDe(c) });
    else if (e) lignes.unshift({ id: c.cle, nom: e.designation, quantite: null, etat: "a_completer", manque, cle: c.cle, ...caseDe(c), infos: [] });
  }
  return lignes;
}
