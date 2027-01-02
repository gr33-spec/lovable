import { describe, expect, it } from "vitest";
import { parseLecture, metierDeLecture, metierFerme, phraseLotNonLu, sansLesMetiersFermes, tradesVisibles, type LectureDevis } from "../src/index.js";

/** L'ancien moteur ne calcule plus un métier fermé (Greg, 25 décembre 2026) : le lot sort de la liste, l'écran le dit. */
const ligne = (ref: string, designation: string) => ({ ref, designation, quantite: "4", unite: "u", role: "fourniture" as const, fournitures: [{ id: ref, designation, attend: [] } as never] });
const devis = (lots: LectureDevis["lots"]): LectureDevis =>
  ({ metier: "roofing", lots, fiche: [], bref: [], questions: [{ cle: "calibre", texte: "Quel calibre ?", boutons: [], unite: null, donnee: "calibre", ligne: "2" }], lignes: [ligne("1", "Ardoises 32x22"), ligne("2", "Prises 16 A"), ligne("3", "Chevrons 63x75")], contexte: null, notes: [] }) as unknown as LectureDevis;
const COUVERTURE = tradesVisibles(["couverture", "zinguerie"]);

describe("un métier fermé n'est plus calculé", () => {
  it("couverture + électricité : l'électricité sort, avec sa phrase ; la couverture et la charpente restent chez le couvreur", () => {
    const l = sansLesMetiersFermes(devis([{ metier: "roofing", libelle: "Couverture", lignes: ["1"] }, { metier: "electrical", libelle: "Électricité", lignes: ["2"] }, { metier: "carpentry", libelle: "Charpente", lignes: ["3"] }]), COUVERTURE);
    expect(l.lots.map((x) => x.metier)).toEqual(["roofing"]);
    expect(l.lignes.map((x) => x.fournitures.length)).toEqual([1, 0, 1]);
    expect(l.questions).toEqual([]);
    expect(phraseLotNonLu(l.lotsNonLus![0]!.libelle, l.lotsNonLus![0]!.ferme)).toBe("Électricité : ce métier arrive bientôt sur Mobiiz. Ces lignes ne sont pas dans ta liste.");
    // Gardé en base, puis relu : l'écran dit toujours « bientôt », jamais « je n'ai pas pu lire ».
    expect(parseLecture(JSON.parse(JSON.stringify(l)))?.lotsNonLus).toEqual([{ metier: "electrical", libelle: "Électricité", ferme: true }]);
  });
  it("tout ouvert, ou un seul lot : rien ne change", () => {
    const deux = devis([{ metier: "roofing", libelle: "Couverture", lignes: ["1"] }, { metier: "electrical", libelle: "Électricité", lignes: ["2"] }]);
    expect(sansLesMetiersFermes(deux, tradesVisibles("tous"))).toBe(deux);
    const seul = devis([]);
    expect(sansLesMetiersFermes(seul, COUVERTURE)).toBe(seul);
  });
  it("le métier de lecture d'un compte : le premier ouvert, sinon la couverture", () => {
    expect(metierDeLecture(["plumbing", "roofing"], COUVERTURE)).toBe("roofing");
    expect(metierDeLecture(["plumbing"], tradesVisibles("tous"))).toBe("plumbing");
    expect(metierFerme("electrical", COUVERTURE)).toBe(true);
    expect(metierFerme("waterproofing", COUVERTURE)).toBe(false);
  });
});
