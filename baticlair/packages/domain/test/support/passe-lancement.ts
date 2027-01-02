import { calculerLaFiche, ficheDeLaDictee } from "../../src/fiche-chantier/fiche-de-chantier.js";
import { referentialFor } from "../../src/referential/index.js";

/** Une dictée remise au propre, passée dans la vraie chaîne sans IA : la liste (« article · quantité ») et les questions. */
export function articlesDeLaListe(texte: string): { liste: string[]; questions: string[] } {
  const ref = referentialFor("roofing")!;
  const e = calculerLaFiche(ref, ficheDeLaDictee(ref, texte), { demanderLaCommune: true });
  return {
    liste: [...e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity ?? "?"}`), ...e.purchase.toQuote.map((b) => `${b.label} · à chiffrer`)],
    questions: [...e.questions.map((q) => q.text), ...e.purchase.questions.map((q) => q.title)],
  };
}
