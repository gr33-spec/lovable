/**
 * Test réel de Greg sur iPhone (13 décembre 2026) : « couverture ardoise fibres-ciment losangée 40×40, 55 m² », remise au
 * propre par l'IA. Les 19 points : ajout à la main tel qu'écrit, mots de l'artisan gardés, formats équivalents, ardoises en
 * pièces, fixations en suggestion déjà calculée, accessoire sans questions d'ardoise, mot inconnu en une question.
 */
import { describe, expect, it } from "vitest";
import { leMemeArticleRedit } from "../src/lecture/dictee.js";
import { ROOFING_REFERENTIAL, calculerLaFiche, cleDuMotInconnu, ecranDeLecture, ficheDeLaDictee, lectureDepuisLignes, precisionDeLigne } from "../src/index.js";

const PROPRE = `Couverture ardoise fibrociment losange 40×40, environ 55 m²
Crochets inox 15 cm, crochets cosinus
Gouttière environ 12 m
Faîtage zinc dév. 20, 12 m, je vais le faire moi-même
Rives à Noé de chaque côté avec entière
Bonnes portes sur les rives et au faîtage
Ventilation toute prête, que je vais commander directement chez le fournisseur`;

const ecran = (answers: Record<string, string | { value: string; unit: string }> = {}) => {
  const f = ficheDeLaDictee(ROOFING_REFERENTIAL, PROPRE);
  return calculerLaFiche(ROOFING_REFERENTIAL, { ...f, donnees: { ...f.donnees, ...answers } }, { demanderLaCommune: true });
};

describe("dictée de Greg : ardoise fibres-ciment losangée 40×40, 55 m²", () => {
  const e = ecran();
  const ligne = (re: RegExp) => e.purchase.toBuy.find((b) => re.test(b.label));
  it("les ardoises en pièces (55 × 10,32 + 5 % = 596), jamais en m²", () => {
    expect(ligne(/^Ardoises fibres-ciment.*40×40/)?.quantity).toBe("596 pièces");
    expect(e.purchase.toBuy.some((b) => /m²/.test(b.quantity ?? "") && /ardoise|crochet|clou/i.test(b.label))).toBe(false);
  });
  it("« crochets cosinus » garde ses mots, comptés en pièces, jamais renommés « d'antivent »", () => {
    const c = ligne(/cosinus/);
    expect(c?.label).toBe("Crochets cosinus inox 15 cm");
    expect(c?.quantity).toBe("626 pièces");
    expect(e.purchase.toBuy.filter((b) => /^Crochets/.test(b.label))).toHaveLength(1);
    expect(c?.quantity).toMatch(/pièces$/);
    expect(e.purchase.toBuy.some((b) => /antivent/i.test(b.label))).toBe(false);
  });
  it("« bonnes portes » = bandes porte-solin ; le faîtage façonné part en feuilles de zinc", () => {
    expect(ligne(/^Bandes porte-solin/)).toBeTruthy();
    expect(ligne(/^Feuilles zinc/)).toBeTruthy();
    expect(e.purchase.toBuy.some((b) => /^Faîtières/.test(b.label))).toBe(false);
  });
  it("les clous (pas dits) sont une suggestion, jamais dans la liste", () => {
    expect(e.purchase.toBuy.some((b) => /^Clous/i.test(b.label))).toBe(false);
    expect((e as { suggestions?: { label: string }[] }).suggestions?.some((s) => /Clous inox/.test(s.label))).toBe(true);
  });
  it("la ventilation est un accessoire : une pièce, sans les questions de l'ardoise ni du groupé", () => {
    const v = ligne(/^Ventilation/);
    expect(v?.quantity).toBe("1 pièce");
    expect(precisionDeLigne("Sortie de ventilation pour ardoise 40/40").questions).toEqual([]);
    expect(precisionDeLigne("Ventilation 125 ardoise").questions).toEqual([]);
  });
  it("un mot inconnu (« Rives à Noé ») : UNE question courte à boutons ; sa réponse s'applique", () => {
    const k = cleDuMotInconnu("Rives à Noé de chaque côte avec entière");
    const q = e.purchase.questions.find((d) => d.key === k);
    expect(q?.question?.options?.map((o) => o.label)).toEqual(["Oui, avec mes mots", "Non, pas dans la liste"]);
    expect(q!.question!.text.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length).toBeLessThanOrEqual(8);
    const retire = ecran({ [k]: "retirer" });
    expect([...retire.purchase.toBuy, ...retire.purchase.toQuote].some((b) => /Noé/.test(b.label))).toBe(false);
    expect(retire.purchase.questions.some((d) => d.key === k)).toBe(false);
  });
});

describe("« Enregistrer » sur une ligne à préciser (point 6)", () => {
  it("la quantité donnée par l'artisan sort la ligne de « à préciser »", () => {
    const e0 = ecran().purchase;
    const avant = e0.toBuy.find((b) => /^Bandes porte-solin/.test(b.label))!;
    expect(avant.quantity).toBeNull();
    expect(e0.screen.groups.flatMap((g) => g.rows).find((r) => r.itemKey === avant.key)?.status).toBe("check");
    const apres = ecran({ [`quantite:${avant.key}`]: { value: "8", unit: "ml" } } as never).purchase;
    const b = apres.toBuy.find((x) => x.key === avant.key)!;
    expect(b).toMatchObject({ quantity: "8 ml", state: "ready", parLArtisan: true });
    expect(apres.screen.groups.flatMap((g) => g.rows).find((r) => r.itemKey === avant.key)?.status).toBe("ok");
  });
});

describe("formats équivalents : 40-40, 40/40, 40x40, 40 × 40, « quarante quarante »", () => {
  for (const f of ["40-40", "40/40", "40x40", "40 × 40", "quarante quarante"]) {
    it(f, () => {
      const e = calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, `Couverture ardoise fibrociment losangée ${f}, 55 m²`), { demanderLaCommune: true });
      expect(e.purchase.toBuy.find((b) => /^Ardoises fibres-ciment/.test(b.label))?.label).toMatch(/40×40/);
    });
  }
});

describe("ajout à la main : jamais analysé ni rangé, ligne normale", () => {
  it("chaque ligne part telle qu'écrite, prête, sans question ni « à chiffrer »", () => {
    const f = ficheDeLaDictee(ROOFING_REFERENTIAL, "Couverture ardoise fibrociment losange 40×40, 55 m²");
    const m = lectureDepuisLignes(
      [
        { id: "m1", designation: "Ventilation 125 ardoise", quantity: "1", unit: "u" },
        { id: "m2", designation: "Bandes porte-solin", quantity: "3", unit: "ml" },
        { id: "m3", designation: "Ardoises 32x22", quantity: "50", unit: "m²" },
      ],
      { alaMain: true },
    );
    const e = ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, ...m.lignes] }, demanderLaCommune: true });
    for (const [id, label, q] of [["m1", "Ventilation 125 ardoise", "1 pièce"], ["m2", "Bandes porte-solin", "3 ml"], ["m3", "Ardoises 32x22", "50 m²"]]) {
      const b = e.purchase.toBuy.find((x) => x.key === `line:${id}`);
      expect(b, label).toMatchObject({ label, quantity: q, state: "ready", parLArtisan: true });
    }
    expect(e.purchase.toQuote.some((q) => q.lineIds.some((l) => l.startsWith("m")))).toBe(false);
  });
});

describe("un article nommé deux fois est UNE ligne (Greg, 14 décembre 2026)", () => {
  it("le texte de l'IA du rejeu : « Crochets inox 15 cm » puis « Crochets cosinus » sur deux lignes → « Crochets cosinus inox 15 cm · 626 pièces »", () => {
    const IA = "Couverture ardoise fibrociment losangée 40×40, environ 55 m²\nCrochets inox 15 cm\nCrochets cosinus\nGouttière environ 12 m";
    const e = calculerLaFiche(ROOFING_REFERENTIAL, ficheDeLaDictee(ROOFING_REFERENTIAL, IA), { demanderLaCommune: true });
    expect(e.purchase.toBuy.filter((b) => /^Crochets/.test(b.label)).map((b) => `${b.label} · ${b.quantity}`)).toEqual(["Crochets cosinus inox 15 cm · 626 pièces"]);
  });
  it("deux articles différents qui commencent par le même mot restent deux lignes (« Tuiles HP10 », « Tuiles de rive »)", () => {
    expect(leMemeArticleRedit(ROOFING_REFERENTIAL, ["Tuiles HP10 90 m2", "Tuiles rive"])).toEqual(["Tuiles HP10 90 m2", "Tuiles rive"]);
  });
  it("dans une phrase dictée sans virgule aussi", () => {
    expect(leMemeArticleRedit(ROOFING_REFERENTIAL, ["ardoise 40 40 55 m2 crochets inox 15 cm crochets cosinus gouttière 12 m"])).toEqual(["ardoise 40 40 55 m2 crochets cosinus inox 15 cm gouttière 12 m"]);
  });
});
