import { baseOf, type Referential, type WorkItemType } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import type { LectureLigne } from "./lecture.js";
import { ouvrageNomme } from "./par-le-code.js";
import { partiesDeLaFiche } from "../fiche-chantier/parties.js";

/** Le nombre de pans dit par l'artisan, tel quel (« quatre pans » = 4) ; `param:nb_pans` reste borné aux choix de la fiche. */
export const PANS_DITS_KEY = "toit:pans";

type Answers = Readonly<Record<string, EngineAnswer>>;

const nombre = (a: Answers, k: string): number | null => {
  const v = a[k];
  const brut = v === undefined || v === null ? "" : typeof v === "string" ? v : v.value;
  const x = Number(String(brut).replace(",", "."));
  return Number.isFinite(x) && x > 0 ? x : null;
};

function ouvrageDe(ref: Referential, l: LectureLigne): WorkItemType | null {
  const lu = l.fournitures.find((f) => f.ouvrage)?.ouvrage;
  return (lu ? ref.workItems.find((w) => w.id === baseOf(lu)) : undefined) ?? ouvrageNomme(ref, l.designation);
}

/**
 * LA GÉOMÉTRIE DU TOIT (Greg, 22 décembre 2026, chantier de Paimpol ; revue du même jour) : sur un toit SIMPLE, la longueur
 * (surface ÷ pans ÷ rampant, 144 m² ÷ 2 ÷ 6 m = 12 m) donne la gouttière (une à chaque égout ; une seule quand la ligne dit
 * « un côté », « côté rue ») et le faîtage (seulement à deux pans). Toit simple : un ou deux pans dits, une seule couverture
 * mesurée en m², un rampant dit, aucune croupe, aucun arêtier ni noue. Sinon rien : les longueurs se demandent comme avant.
 * Les valeurs vont dans des données jamais demandées (`gouttiere_du_toit`, `faitage_du_toit`) ; une longueur dite l'emporte.
 * Rien de propre à un métier : seulement les clés que la fiche déclare.
 */
export function avecLaGeometrieDuToit(ref: Referential, lignes: readonly LectureLigne[], answers: Answers): Answers {
  const cles = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  if (!cles.has("gouttiere_du_toit") && !cles.has("faitage_du_toit")) return answers;
  const pans = nombre(answers, PANS_DITS_KEY) ?? nombre(answers, "param:nb_pans");
  const rampant = nombre(answers, "param:longueur_rampant");
  if (!pans || pans > 2 || !rampant) return answers;
  const textes = lignes.map((l) => normalizeText(l.designation));
  if (textes.some((t) => /\b(croupes?|aretiers?|noues?|quatre pans|trois pans|4 pans|3 pans)\b/.test(t))) return answers;
  const surfaces = lignes.flatMap((l) => {
    const w = ouvrageDe(ref, l);
    const m2 = l.quantite !== null && /^m(?:²|2)$/i.test((l.unite ?? "").trim()) ? Number(String(l.quantite).replace(",", ".")) : NaN;
    return w && Number.isFinite(m2) && m2 > 0 && w.params.some((p) => p.key === "longueur_rampant") ? [m2] : [];
  });
  // Un toit dit par sa surface au sol : sa longueur a été donnée (Greg, 25 décembre 2026).
  const longueurDite = surfaces.length === 0 ? nombre(answers, "param:longueur_toit") : null;
  if (surfaces.length !== 1 && !longueurDite) return answers;
  const longueur = longueurDite ?? Math.round((surfaces[0]! / pans / rampant) * 100) / 100;
  // DES PANS DE LONGUEURS DIFFÉRENTES (Greg, 24 décembre 2026 : « le pan nord fait 8 m, pas 10 ») : la gouttière suit chaque
  // égout (8 + 10 = 18 m, une longueur de chute par côté) ; le faîtage ne se tire plus de la moyenne (9 m n'est la longueur
  // d'aucun pan) : il se demande, comme sur un toit qui n'est pas simple.
  const longueurs = partiesDeLaFiche(answers as Record<string, EngineAnswer>).map((p) => Number(p.longueur));
  const inegaux = longueurs.length === pans && longueurs.every((x) => Number.isFinite(x) && x > 0) && longueurs.some((x) => x !== longueurs[0]);
  const unCote = textes.some((t) => /gouttiere/.test(t) && /\b(un seul cote|d un seul cote|un cote|cote (?:rue|jardin|cour|nord|sud|est|ouest))\b/.test(t) && !/(deux|chaque|2) cotes?/.test(t));
  const plus: Record<string, EngineAnswer> = {};
  if (answers["param:gouttiere_du_toit"] === undefined) plus["param:gouttiere_du_toit"] = { value: String(Math.round(longueur * (unCote ? 1 : pans) * 100) / 100), unit: "m" };
  // Les côtés de la gouttière (Greg, 24 décembre 2026 : une longueur de chute par côté) : sans longueur dite, un par égout ;
  // une longueur dite qui fait les deux égouts (« 28 m » sur un toit de 14 m à deux pans) aussi.
  const dites = lignes.filter((l) => /^gouttiere/.test(ouvrageDe(ref, l)?.id ?? "") && l.quantite !== null && /^m(?:l)?$/i.test((l.unite ?? "").trim())).map((l) => Number(String(l.quantite).replace(",", ".")));
  if (pans === 2 && !unCote && answers["param:nb_lignes"] === undefined && (dites.length === 0 || (dites.length === 1 && Math.abs(dites[0]! - 2 * longueur) < 0.05)) && textes.some((t) => /gouttiere/.test(t))) plus["param:nb_lignes"] = { value: "2", unit: "u" };
  if (pans === 2 && inegaux && !unCote && plus["param:nb_lignes"] && answers["param:premier_cote_gouttiere"] === undefined && cles.has("premier_cote_gouttiere")) plus["param:premier_cote_gouttiere"] = { value: String(longueurs[0]), unit: "m" };
  if (pans === 2 && !inegaux && answers["param:faitage_du_toit"] === undefined) plus["param:faitage_du_toit"] = { value: String(longueur), unit: "m" };
  return Object.keys(plus).length ? { ...answers, ...plus } : answers;
}
