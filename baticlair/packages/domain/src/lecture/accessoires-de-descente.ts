import type { EngineAnswer } from "../trust/artisan-view.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EcranDeLecture } from "./lecture.js";
import { texteDuChoix } from "./rien-ne-se-perd.js";

/**
 * « 3 COUDES », « 3 COLLIERS », « 3 M DE TUYAU » DITS SEULS (test réel de Greg, 26 décembre 2026 : « Coudes · 3 pièces » au négoce,
 * sans matière ni diamètre) : ils prennent la matière de la gouttière du chantier et son diamètre courant (Ø 80 avec une gouttière
 * de 25, Ø 100 au-delà ; la règle des descentes calculées), dits par une ⓘ modifiable. Ce que la ligne écrit l'emporte.
 */
const CLE = "param:diametre_descente";
export function lesAccessoiresDeDescente(e: EcranDeLecture, answers: Readonly<Record<string, EngineAnswer>>): EcranDeLecture {
  const t = (x: string) => normalizeText(x);
  const gouttieres = e.purchase.toBuy.filter((b) => /^gouttieres?\b/.test(t(b.label)));
  const matieres = [...new Set(gouttieres.flatMap((b) => /\b(zinc|cuivre|pvc|alu)\b/.exec(t(b.label))?.[1] ?? []))];
  if (matieres.length !== 1) return e;
  const matiere = matieres[0] === "pvc" ? "PVC" : matieres[0]!;
  const dev = Math.max(...gouttieres.map((b) => Number(/\bdev\.? ?(\d{2})/.exec(t(b.label))?.[1] ?? 25)));
  const dit = texteDuChoix(answers[CLE]);
  const diametre = dit ?? (dev >= 33 ? "100" : "80");
  const toBuy = e.purchase.toBuy.map((b) => {
    if (b.kind !== "direct" || b.parLArtisan || b.edited?.length) return b;
    const m = /^(coudes?|colliers?|tubes?|tuyaux?)(?: de descentes?)?( (?:zinc|cuivre|pvc|alu))?( ?ø ?\d+)?$/.exec(t(b.label));
    if (!m || m[3]) return b;
    const nom = /^coude/.test(m[1]!) ? "Coudes" : /^collier/.test(m[1]!) ? "Colliers" : "Tubes";
    return {
      ...b,
      label: `${nom} de descente ${m[2] ? (m[2].trim() === "pvc" ? "PVC" : m[2].trim()) : matiere} Ø${diametre}`,
      hypotheses: [...(b.hypotheses ?? []), dit ? `Descente Ø ${diametre}` : `Descente en ${matiere} Ø ${diametre}, par défaut avec ta gouttière`],
      hypotheseCle: CLE,
      defautsModifiables: [...(b.defautsModifiables ?? []), { texte: `Descente Ø ${diametre}`, cle: CLE, choix: ["80", "100", "120"].map((v) => ({ label: `Ø ${v}`, value: v })) }],
    };
  });
  return toBuy.every((b, i) => b === e.purchase.toBuy[i]) ? e : { ...e, purchase: { ...e.purchase, toBuy } };
}
