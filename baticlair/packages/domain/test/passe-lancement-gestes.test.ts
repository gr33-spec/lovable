import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, ficheVide, gesteLu, laisserLaCase, prochaineQuestion, refermer, ROOFING_REFERENTIAL as REF, tableauDuChantier, toutLaisser, type FicheDeChantier, type Geste } from "../src/index.js";

/** PASSE AVANT LANCEMENT (1er janvier 2027) : les écarts du banc rejoué, figés avec les gestes que le cerveau a écrits. */
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { options: { acceptDraft: true }, demanderLaCommune: true } as never) as never;
type Tour = { dit: string; gestes: object[] };
export function jouer(tours: readonly Tour[]) {
  let fiche = ficheVide("roofing");
  let dit = "";
  for (const t of tours) {
    dit += ` \n ${t.dit}`;
    fiche = appliquerLesGestes(REF, fiche, t.gestes.map((g) => gesteLu(g)).filter(Boolean) as Geste[], { dit, calculer, phrase: t.dit, structure: true }).fiche;
  }
  for (let k = 0; k < 12; k += 1) {
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
    if (!q) break;
    fiche = laisserLaCase(fiche, q.cle);
  }
  fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  const tableau = tableauDuChantier(REF, fiche, calculer(fiche));
  return { tableau, liste: tableau.map((l) => `${l.nom} = ${l.quantite ?? "?"}`) };
}
const pose = (id: string, x: object = {}) => ({ g: "pose", id, ...x });

describe("passe avant lancement : gestes du banc", () => {
  const dit = "joint debout zinc 60 m2 rampant 6 m, je façonne, 0,65, et 300 pattes";
  const toit = [{ g: "chantier", rampant: "6", faconnage: "je_faconne" }, pose("toit_zinc_joint_debout", { epaisseur: "0,65", quantite: "60", unite: "m²" })];
  it.each([
    ["l'article « pattes »", pose("pattes", { quantite: "300", unite: "pièces" })],
    ["« autre : pattes pour joint debout » (G08)", pose("autre", { nom: "pattes pour joint debout", quantite: "300", unite: "pièces" })],
    ["« autre : pattes »", pose("autre", { nom: "Pattes", quantite: "300", unite: "pièces" })],
  ])("« 300 pattes » par %s : une seule ligne de pattes, 300, jamais fixes ni coulissantes en plus", (_nom, geste) => {
    const { liste } = jouer([{ dit, gestes: [...toit, geste] }]);
    const pattes = liste.filter((l) => /^pattes?/i.test(l));
    expect(pattes).toHaveLength(1);
    expect(pattes[0]).toMatch(/300/);
  });
});
