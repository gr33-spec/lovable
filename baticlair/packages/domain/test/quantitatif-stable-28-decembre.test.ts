/**
 * LE QUANTITATIF STABLE (Greg, 28 décembre 2026, suite de l'examen final) : « Le cerveau ne doit plus écrire de lignes en texte
 * libre pour le moteur. Il remplit directement la fiche chantier sous forme structurée. […] Une consigne dictée remplit un champ,
 * jamais une ligne. Un même article ne peut pas apparaître deux fois. Plus de lignes en trop sans quantité. »
 * Les cinq dictées de l'examen, en gestes structurés (`pose`, `chantier`) : la liste ne dépend ni de l'ordre ni des redites.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appliquerLesGestes, calculerLaFiche, CATALOGUE_COUVERTURE, consigneDuCerveau, ficheVide, gesteLu, ROOFING_REFERENTIAL as REF, tableauDuChantier, type FicheDeChantier, type Geste } from "../src/index.js";

const CAS = JSON.parse(readFileSync(new URL("./examen-final/gestes-structures.json", import.meta.url), "utf8")) as Record<string, { dit: string; gestes: Record<string, unknown>[] }>;
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true });
function liste(dit: string, bruts: Record<string, unknown>[]) {
  const gestes = bruts.map((g) => gesteLu(g)).filter((g): g is Geste => g !== null);
  const r = appliquerLesGestes(REF, ficheVide("roofing"), gestes, { dit, calculer, phrase: dit, structure: true });
  const e = calculer(r.fiche);
  const lignes = tableauDuChantier(REF, r.fiche, e as never).map((l) => `${l.nom} = ${l.quantite ?? "?"}${l.manque ? ` [${l.manque}]` : ""}`);
  return { lignes, refus: r.refus, ecran: e };
}
const melange = <T,>(xs: T[], graine: number): T[] => {
  const ys = [...xs];
  let s = graine;
  for (let i = ys.length - 1; i > 0; i -= 1) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [ys[i], ys[j]] = [ys[j]!, ys[i]!];
  }
  return ys;
};

describe("le cerveau remplit la fiche, il n'écrit plus de lignes", () => {
  it("la consigne du couvreur ne connaît plus le geste « ajoute » : pose et chantier, avec le catalogue", () => {
    const c = consigneDuCerveau("roofing");
    expect(c).not.toContain('"g":"ajoute"');
    expect(c).toContain('"g":"pose"');
    expect(c).toContain('"g":"chantier"');
    for (const id of Object.keys(CATALOGUE_COUVERTURE)) expect(c).toContain(id);
    // Les autres métiers gardent leur geste libre.
    expect(consigneDuCerveau("painting")).toContain('"g":"ajoute"');
  });

  it("une ligne libre du vrai cerveau est refusée, et il la refait", () => {
    const g = gesteLu({ g: "ajoute", ligne: "Fermettes espacées de 60 cm" })!;
    const r = appliquerLesGestes(REF, ficheVide("roofing"), [g], { dit: "fermettes espacées de 60", calculer, structure: true });
    expect(r.refus.join(" ")).toMatch(/ce geste n'existe plus/);
    expect(r.fiche.lecture.lignes).toHaveLength(0);
  });

  it("un identifiant ou un champ inconnu est refusé ; ce qui n'est pas un article ne se note pas", () => {
    expect(gesteLu({ g: "pose", id: "toiture_magique", quantite: "3" })).toMatchObject({ g: "invalide" });
    expect(gesteLu({ g: "pose", id: "gouttiere", couleur_du_ciel: "bleu" })).toMatchObject({ g: "invalide" });
    expect(gesteLu({ g: "chantier", humeur: "bonne" })).toMatchObject({ g: "invalide" });
    for (const nom of ["Accessoires de finition", "Souche de cheminée", "Fermettes espacées de 60 cm"]) expect(gesteLu({ g: "pose", id: "autre", nom })).toBeNull();
  });

  it("chaque identifiant du catalogue se pose sans refus", () => {
    for (const id of Object.keys(CATALOGUE_COUVERTURE)) {
      if (id === "autre") continue;
      const g = gesteLu({ g: "pose", id });
      expect(g, id).toMatchObject({ g: "ajoute", cle: expect.any(String) });
    }
  });

  it("le même article posé deux fois ne fait qu'une ligne ; deux côtés s'additionnent", () => {
    const deux = liste("faîtage 17 m", [{ g: "pose", id: "toit_ardoise", format: "32x22", quantite: "100", unite: "m²" }, { g: "pose", id: "faitage", matiere: "terre cuite", quantite: "17", unite: "m" }, { g: "pose", id: "faitage", matiere: "terre cuite", quantite: "17", unite: "m" }]);
    expect(deux.lignes.filter((l) => /^Faîtières/.test(l))).toEqual(["Faîtières = 51 pièces"]);
    const cotes = liste("rive gauche 4,20 rive droite 4,20", [{ g: "pose", id: "toit_zinc_tasseaux", quantite: "35", unite: "m²" }, { g: "pose", id: "rive_zinc", quantite: "4.2", unite: "m", cote: "gauche" }, { g: "pose", id: "rive_zinc", quantite: "4.2", unite: "m", cote: "droite" }]);
    expect(cotes.ecran.purchase.toBuy.filter((b) => /rive/i.test(b.label))).toHaveLength(1);
  });

  for (const [id, c] of Object.entries(CAS)) {
    it(`${id} : aucune ligne en double, aucune consigne en ligne, et la même liste dans n'importe quel ordre`, () => {
      const a = liste(c.dit, c.gestes);
      expect(a.refus).toEqual([]);
      expect(new Set(a.lignes.map((l) => l.split(" = ")[0])).size).toBe(a.lignes.length);
      expect(a.lignes.join("\n")).not.toMatch(/entraxe|fermettes|pointes par volige|souche|accessoires de finition|versant/i);
      const [tete, ...reste] = c.gestes;
      for (const graine of [1, 2]) expect([...liste(c.dit, [tete!, ...melange(reste, graine)]).lignes].sort(), `ordre ${graine}`).toEqual([...a.lignes].sort());
      // Dit deux fois : la même liste.
      expect([...liste(c.dit, [...c.gestes, ...reste]).lignes].sort()).toEqual([...a.lignes].sort());
    }, 180_000);
  }
});

describe("les quatre décisions de Greg (28 décembre 2026)", () => {
  it("tuile plate sans modèle : 17×27 par défaut, et la ligne le dit ; tuiles mécaniques sans modèle : à préciser", () => {
    const e1 = liste(CAS.E01!.dit, CAS.E01!.gestes);
    const plates = e1.ecran.purchase.toBuy.find((b) => /^Tuiles plates 17×27/.test(b.label))!;
    expect(plates.hypotheses).toContain("Petite tuile plate traditionnelle : 17×27 par défaut, modifiable");
    const e3 = liste(CAS.E03!.dit, CAS.E03!.gestes);
    expect(e3.lignes.find((l) => /^Tuiles =/.test(l))).toMatch(/\[référence\]|\[modèle\]/);
  });

  it("écran sous-toiture : par lés entiers, rouleaux arrondis au-dessus (4 rouleaux au test 2)", () => {
    // 6,10 m de rampant ÷ 1,40 m utile = 5 lés par versant ; 10 lés × 17 m = 170 m de lé ; ÷ 50 m = 3,4 → 4 rouleaux.
    expect(liste(CAS.E02!.dit, CAS.E02!.gestes).lignes).toContain("Écran HPV, rouleau 1,50 × 50 m = 4 rouleaux");
    // 5,20 ÷ 1,40 → 4 lés ; 8 × 13,5 = 108 m → 3 rouleaux. 5,50 ÷ 1,40 → 4 lés ; 8 × 10 = 80 m → 2 rouleaux.
    expect(liste(CAS.E01!.dit, CAS.E01!.gestes).lignes).toContain("Écran HPV, rouleau 1,50 × 50 m = 3 rouleaux");
    expect(liste(CAS.E03!.dit, CAS.E03!.gestes).lignes).toContain("Écran HPV, rouleau 1,50 × 50 m = 2 rouleaux");
  });

  it("faîtières sans modèle de tuile : chiffrées, avec « Moyenne, à ajuster selon le modèle »", () => {
    const e = liste(CAS.E03!.dit, CAS.E03!.gestes);
    const f = e.ecran.purchase.toBuy.find((b) => /^Faîtières/.test(b.label))!;
    expect(f.quantity).toBe("30 pièces");
    expect(f.hypotheses).toContain("Moyenne, à ajuster selon le modèle");
  });

  it("abergements sans dimensions : « 2 abergements de cheminée, dimensions à préciser », aucune feuille comptée pour eux", () => {
    for (const faconnage of [undefined, "je_faconne", "tout_fait"]) {
      const [tete, ...reste] = CAS.E01!.gestes;
      const e = liste(CAS.E01!.dit, [{ ...tete!, ...(faconnage ? { faconnage } : {}) }, ...reste]);
      expect(e.lignes, String(faconnage)).toContain("2 abergements de cheminée, dimensions à préciser = ? [dimensions]");
      expect(e.lignes.join("\n"), String(faconnage)).not.toMatch(/^Feuilles zinc/m);
    }
  });
});
