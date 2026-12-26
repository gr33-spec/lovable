import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, calculerLaFiche, deuxArticlesSansQuantite, ficheDeLaDictee } from "../src/index.js";

/**
 * Chantier de Paimpol de Greg (22 décembre 2026), le même que sa conversation avec ChatGPT : 2 pans de 12 × 6 m, ardoise 32×22
 * au crochet à agrafe, 4 Velux 78×98, écran, contre-lattes et liteaux, gouttière zinc demi-ronde, 2 descentes de 3 m, rives en
 * ardoise, faîtage terre cuite sur closoir ventilé. Le toit donne la gouttière et le faîtage : jamais redemandés.
 */
const R = ROOFING_REFERENTIAL;
const liste = (t: string) => {
  const e = calculerLaFiche(R, ficheDeLaDictee(R, t), { demanderLaCommune: true });
  return { e, lignes: [...e.purchase.toBuy, ...e.purchase.toQuote] as unknown as { label: string; quantity: string | null; state?: string }[] };
};

describe("chantier de Paimpol (comparé à ChatGPT)", () => {
  it("d'un seul trait : 144 m², gouttière et faîtage d'après le toit, rien de redemandé", () => {
    const { e, lignes } = liste("Couverture ardoise 32x22, deux pans de 12 m par 6 m de rampant, crochets à agrafe, 4 velux 78x98, gouttière zinc demi-ronde, 2 descentes de 3 m, faîtage terre cuite sur closoir ventilé, chantier à Paimpol");
    const cles = e.purchase.questions.map((q) => q.key);
    expect(cles.some((k) => /surface|longueur_gouttiere|longueur_faitage|longueur_faitiere/.test(k))).toBe(false);
    expect(lignes.some((l) => /^(?:Pans|Rampant)\b/.test(l.label))).toBe(false);
    expect(lignes.find((l) => /^Gouttière/.test(l.label))!.quantity).toMatch(/^8 longueurs/); // deux égouts de 12 m : une longueur de chute par côté (Greg, 24 décembre 2026)
    expect(lignes.find((l) => /^Faîtières/.test(l.label))!.quantity).toMatch(/^\d+/);
    expect(lignes.find((l) => /^Closoir/.test(l.label))!.quantity).toMatch(/^3 rouleaux/);
  });

  it("la remise au propre de l'IA, une ligne par article : contre-lattes ET liteaux", () => {
    const { lignes } = liste("Couverture ardoise, deux pans, longueur 12 m, rampant 6 m, pente 45\nArdoises 32×22 crochet agrafe\nÉcran neuf\nContre-lattes et liteaux neufs\nChantier à Paimpol");
    expect(lignes.some((l) => /^Contre-liteaux/.test(l.label))).toBe(true);
    expect(lignes.some((l) => /^Liteaux/.test(l.label))).toBe(true);
  });

  it("deux articles sans nombre, reliés par « et », font deux lignes ; le qualificatif suit", () => {
    expect(deuxArticlesSansQuantite(R, "Contre-lattes et liteaux neufs")).toEqual(["Contre-lattes neufs", "Liteaux neufs"]);
    expect(deuxArticlesSansQuantite(R, "rives et égout en zinc")).toEqual(["Rives en zinc", "Égout en zinc"]);
    expect(deuxArticlesSansQuantite(R, "Pan de derrière pareil et sans velux")).toEqual(["Pan de derrière pareil et sans velux"]);
    expect(deuxArticlesSansQuantite(R, "2 gouttières et 3 descentes")).toEqual(["2 gouttières et 3 descentes"]);
  });

  it("sans la taille du toit, rien n'est supposé : la longueur de gouttière se demande", () => {
    const { e } = liste("Couverture ardoise 32x22 80 m², gouttière zinc demi-ronde, chantier à Paimpol");
    expect(e.purchase.questions.some((q) => /longueur_gouttiere/.test(q.key))).toBe(true);
  });

  // REVUE DU 22 DÉCEMBRE 2026 (développeur senior et banc à la vraie IA) : le toit ne donne une longueur que s'il est simple.
  const q = (t: string) => liste(t).e.purchase.questions.map((x) => x.key).join(" ");
  const ligne = (t: string, re: RegExp) => liste(t).lignes.find((l) => re.test(l.label));
  it("l'écran de l'appli (ecranDeLecture, sans calculerLaFiche) reçoit aussi la géométrie du toit", async () => {
    const { ecranDeLecture } = await import("../src/index.js");
    const f = ficheDeLaDictee(R, "Couverture ardoise 32x22, deux pans de 12 m par 6 m de rampant, gouttière zinc demi-ronde, faîtage terre cuite");
    const cles = ecranDeLecture({ ref: R, lecture: f.lecture, answers: f.donnees, preferences: {} }).purchase.questions.map((x) => x.key).join(" ");
    expect(cles).not.toMatch(/longueur_gouttiere|longueur_faitage|longueur_faitiere/);
  });
  it("quatre pans, une croupe, une noue : aucune longueur devinée, la question revient", () => {
    expect(q("Couverture ardoise 32x22, quatre pans de 12 m par 6 m de rampant, gouttière zinc demi-ronde")).toMatch(/longueur_gouttiere/);
    expect(q("Couverture ardoise 32x22, deux pans de 12 m par 6 m de rampant, croupe, gouttière zinc demi-ronde")).toMatch(/longueur_gouttiere/);
  });
  it("un seul pan : jamais « 0 faîtière », la longueur du faîtage se demande", () => {
    expect(String(ligne("Couverture tuiles HP10 72 m², un seul pan, rampant 6 m, faîtage terre cuite", /^Faîtières/)?.quantity ?? "")).not.toMatch(/^0\b/);
    expect(q("Couverture tuiles HP10 72 m², un seul pan, rampant 6 m, faîtage terre cuite")).toMatch(/longueur_faitage/);
    expect(liste("Couverture ardoise 32x22, un pan de 12 m par 6 m, gouttière zinc").lignes.some((l) => /un pan de/.test(l.label))).toBe(false);
  });
  it("gouttière d'un seul côté : un égout, pas deux", () => {
    expect(ligne("Couverture ardoise 32x22 144 m², 2 pans, rampant 6 m, gouttière zinc demi-ronde côté rue", /^Gouttière/)!.quantity).toMatch(/^4 longueurs/);
  });
  it("deux couvertures mesurées restent deux lignes (les ardoises ne disparaissent pas)", () => {
    const { lignes } = liste("Couverture ardoise 32x22 144 m², 2 pans, rampant 6 m, couverture zinc joint debout 20 m², gouttière zinc");
    expect(lignes.some((l) => /^Ardoises/.test(l.label) && /\d/.test(l.quantity ?? ""))).toBe(true);
  });
  it("faîtage zinc d'un toit à deux pans : sa longueur vient du toit", () => {
    expect(q("Couverture ardoise 32x22 144 m², 2 pans, rampant 6 m, faîtage zinc")).not.toMatch(/longueur_faitage/);
  });
  it("tuiles dictées, remise au propre par l'IA (Q1) : tuiles, écran, contre-liteaux ET liteaux, jamais fondus", () => {
    const { lignes } = liste("Couverture tuiles HP10, deux pans, longueur 10 m, rampant 5 m\nÉcran sous-toiture\nContre-liteaux\nLiteaux\nFaîtage scellé, 10 m\nChantier à Lannion");
    for (const re of [/^Tuiles HP10/, /^Écran/, /^Contre-liteaux/, /^Liteaux/, /^Faîtières/]) expect(lignes.some((l) => re.test(l.label)), String(re)).toBe(true);
    expect(lignes.some((l) => /seul/.test(l.label))).toBe(false);
  });
  it("réparation (Q2) : « une trentaine d'ardoises » = 30 pièces et 30 crochets, sans surface demandée", () => {
    const t = "Réparation ardoise\nUne trentaine d'ardoises 32×22\nFaîtage zinc 6 m\nChantier à Perros-Guirec";
    expect(ligne(t, /^Ardoises/)!.quantity).toMatch(/^30\b/);
    // Greg, 24 décembre 2026 : au conditionnement de vente, « 30 nécessaires » sous la ligne.
    expect(ligne(t, /^Crochets/)!.quantity).toBe("1 boîte de 500");
    expect(q(t)).not.toMatch(/surface|mot:/);
  });
  it("« 4 velux sur un pan » ne dit pas que le toit n'a qu'un pan", () => {
    const f = ficheDeLaDictee(R, "Couverture ardoise, deux pans, longueur 12 m, rampant 6 m\n4 velux 78×98 sur un pan\nGouttière zinc demi-ronde");
    expect(f.donnees["param:nb_pans"]).toMatchObject({ value: "2" });
  });
});
