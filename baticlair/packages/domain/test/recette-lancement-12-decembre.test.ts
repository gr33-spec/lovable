import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ROOFING_REFERENTIAL, ecranDeLecture } from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { lectureParLeCode, ouvrageNomme } from "../src/lecture/par-le-code.js";
import { D2026_020_LECTURE } from "../src/lecture/exemples/d2026-020.js";
import { dicteeAuPropre, lectureDeLaDictee } from "../src/lecture/dictee.js";
import { baseDuMetier } from "../src/referential/base/index.js";
import { zoneDeLaCommune } from "../src/referential/base/base.js";
import { devisAuPropre } from "../src/lecture/orthographe.js";

/**
 * RECETTE DE LANCEMENT DU QUANTITATIF (Greg, 12 décembre 2026) : 30 devis et 10 dictées de recette passés dans la vraie
 * chaîne, à la vraie IA. Les lectures réelles sont enregistrées (`vraie-ia/recette-lancement-12-decembre.jsonl`) ; ce test
 * rejoue les défauts qui revenaient plusieurs fois, corrigés à la cause, sans aucun appel IA.
 */
const ref = ROOFING_REFERENTIAL;
const LECTURES: LectureDevis[] = readFileSync(new URL("./vraie-ia/recette-lancement-12-decembre.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => ({ metier: null, lots: [], ...JSON.parse(l) }) as LectureDevis);
const lecture = (motif: string) => {
  const l = LECTURES.find((x) => JSON.stringify(x).includes(motif));
  if (!l) throw new Error(`lecture absente : ${motif}`);
  return l;
};
const ecran = (l: LectureDevis, answers: Record<string, { value: string; unit: string }> = {}) => ecranDeLecture({ ref, lecture: l, demanderLaCommune: true, answers });
const lignes = (e: ReturnType<typeof ecranDeLecture>) => [...e.purchase.toBuy.map((b) => ({ label: b.label, quantity: b.quantity })), ...e.purchase.toQuote.map((b) => ({ label: b.label, quantity: null as string | null }))];
const dictee = (t: string) => ecranDeLecture({ ref, lecture: lectureDeLaDictee(ref, dicteeAuPropre(ref, t).texte), demanderLaCommune: true, answers: {} });

describe("recette de lancement : le raccord d'une fenêtre de toit n'est jamais commandé deux fois", () => {
  it("R29 : « Velux GGL M04 » + « Raccord ardoise » : UN raccord EDL à la taille MK04 (ancien code lu)", () => {
    const l = lignes(ecran(lecture("Velux GGL M04")));
    const raccords = l.filter((x) => /raccord/i.test(x.label));
    expect(raccords).toHaveLength(1);
    expect(raccords[0]!.label).toBe("Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98)");
  });
  it("R26 : « Raccord ardoise CK02 » écrit : un seul raccord, jamais rangé sur les ardoises", () => {
    const l = lignes(ecran(lecture("Raccord ardoise CK02")));
    expect(l.filter((x) => /raccord/i.test(x.label)).map((x) => x.label)).toEqual(["Raccords d'étanchéité pour ardoises (type EDL), CK02 (55 × 78)"]);
  });
  it("R27 : « Raccord combiné » écrit avec deux fenêtres jumelées : le combiné calculé seul, rien « à chiffrer »", () => {
    const e = ecran(lecture("Raccord combiné"));
    expect(lignes(e).filter((x) => /raccord/i.test(x.label)).map((x) => x.label)).toEqual(["Raccords combinés pour tuiles (type EKW), MK06 (78 × 118)"]);
    expect(e.purchase.toQuote.some((b) => /raccord/i.test(b.label))).toBe(false);
  });
});

describe("recette de lancement : un article écrit seul va à l'ouvrage du devis qui le porte", () => {
  it("R25 : « Naissances Ø100, 3 U » avec une gouttière zinc : 3 naissances commandées, jamais « à chiffrer »", () => {
    const e = ecran(lecture("Naissances Ø100"), { "param:hauteur_descente": { value: "5", unit: "m" }, "param:fixation_crochet": { value: "1", unit: "u" } });
    expect(lignes(e).find((x) => /naissance/i.test(x.label))).toEqual({ label: "Naissances Ø100", quantity: "3 pièces" });
    expect(e.purchase.toBuy.find((b) => /^Gouttière/.test(b.label))!.label).toBe("Gouttière zinc nantaise dév. 40");
    expect(e.purchase.toBuy.find((b) => /^Tubes/.test(b.label))!.quantity).toBe("8 tubes de 2 m");
  });
});

describe("recette de lancement : jamais un nombre faux, jamais une question qu'un couvreur ne comprend pas", () => {
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : avant, la tuile plate partait « à chiffrer » (pas de table sourcée) ; elle se
  // compte avec la fiche Edilians 17×27 (59,5 à 66,1 au m², moyenne de la fourchette, ⓘ), jamais avec la moyenne des tuiles
  // à emboîtement, et rien n'est laissé à chiffrer.
  it("R23 : la tuile plate se compte avec sa fiche fabricant (moyenne de la fourchette, ⓘ), jamais « à chiffrer »", () => {
    const e = ecran(lecture("petit moule"));
    const plates = e.purchase.toBuy.find((b) => /^Tuiles plates 17×27/.test(b.label));
    expect(plates).toBeDefined();
    expect(plates!.hypotheses?.join(" ") ?? "").toMatch(/Edilians/);
    expect(e.purchase.toBuy.some((b) => /^Tuiles?$/.test(b.label))).toBe(false);
    expect(e.purchase.toQuote.some((b) => /tuiles plates/i.test(b.label))).toBe(false);
    expect(e.purchase.questions.some((q) => /paquet/i.test(q.text))).toBe(false);
  });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : la teinte d'une ardoise naturelle dont le format est écrit ne se demande jamais.
  // Avant, R03 posait « Quelle ardoise ? » (modèle et teinte) pour « ardoise naturelle 32x22 identique ».
  it("R03 : « Quelle ardoise ? » n'est pas posée pour une ardoise naturelle au format écrit", () => {
    const e = ecran(lecture("Déplacement et mise en sécurité"));
    expect(e.questions.some((q) => /modele_teinte_ardoise|Quelle ardoise/.test(`${q.key} ${q.text}`))).toBe(false);
  });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : un article écrit avec la mesure de son ouvrage (« Reprise du solin au mortier,
  // 3 ml ») partait tel quel, « Mortier · 3 ml » ; il se calcule sur la mesure (2 kg par mètre de solin, §49.7), en sacs.
  it("R03 : « Reprise du solin de cheminée au mortier, 3 ml » : 1 sac de 25 kg, jamais « 3 ml » de mortier", () => {
    const e = ecran(lecture("Déplacement et mise en sécurité"));
    const mortier = e.purchase.toBuy.find((b) => /^Mortier/i.test(b.label));
    expect(mortier?.quantity).toBe("1 sac de 25 kg");
    expect(e.purchase.toBuy.some((b) => /^(?:Bandes porte-solin|Feuilles)/.test(b.label))).toBe(false);
  });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : une couleur écrite sur la ligne d'un article (« crochet inox teinté noir ») était
  // perdue ; elle va aux articles de cet emplacement (agrafe ET pointe), jamais à un autre article de la ligne.
  it("R22 : « crochet inox teinté noir » garde son noir, à agrafe comme à pointe ; « tuiles HP10 rouge écran » : l'écran reste sans couleur", () => {
    const crochets = ecran(lecture("teinté noir")).purchase.toBuy.filter((b) => /^Crochets d'ardoise/.test(b.label));
    expect(crochets.length).toBe(2);
    for (const c of crochets) expect(c.label).toMatch(/teinté noir$/);
    // Toutes les questions répondues par leur premier bouton, comme un artisan pressé.
    const l = lecture("HP10 rouge écran");
    const reponses: Record<string, { value: string; unit: string }> = {};
    let e = ecran(l, reponses);
    for (let i = 0; i < 14; i++) {
      const q = e.purchase.questions.find((x) => x.question && !(x.question.key in reponses))?.question;
      if (!q) break;
      const c = (q.options ?? []).find((o) => o.value && !/sais pas|autre/i.test(o.label));
      reponses[q.key] = { value: c?.value ?? (/rampant/i.test(q.text) ? "6" : "1"), unit: q.unit ?? "u" };
      e = ecran(l, reponses);
    }
    const tuiles = lignes(e);
    expect(tuiles.some((b) => /^Tuiles HP10.*rouge/.test(b.label))).toBe(true);
    expect(tuiles.filter((b) => /^(?:Écran|Liteaux)/.test(b.label)).length).toBeGreaterThan(0);
    expect(tuiles.filter((b) => /^(?:Écran|Liteaux)/.test(b.label)).every((b) => !/rouge/.test(b.label))).toBe(true);
  });
  it("la qualité d'une ardoise naturelle se demande au couvreur, jamais « au choix du fournisseur » (Greg, 13 décembre 2026)", () => {
    // Le débutant répond « Je ne sais pas » partout : la qualité reste une question de la ligne, avec ses trois choix.
    const reponses: Record<string, null | string | { value: string; unit: string }> = {};
    let e = ecranDeLecture({ ref, lecture: D2026_020_LECTURE, answers: reponses });
    for (let i = 0; i < 20; i++) {
      const q = e.purchase.questions.find((x) => x.question && !(x.question.key in reponses))?.question;
      if (!q) break;
      reponses[q.key] = null;
      e = ecranDeLecture({ ref, lecture: D2026_020_LECTURE, answers: reponses });
    }
    const ardoises = e.purchase.toBuy.find((b) => /^Ardoises naturelles/.test(b.label))!;
    const qualite = ardoises.asks?.find((a) => /qualit/i.test(a.text));
    expect(qualite?.options?.map((o) => o.label)).toEqual(["Espagne 1er choix", "Espagne 2e choix", "Ardoise NF (type Cupa)"]);
    expect(JSON.stringify(e.purchase)).not.toMatch(/qualit[ée][^"]{0,20}au choix du fournisseur/i);
    // Répondue sur la ligne : la qualité s'écrit dans la précision, la question part.
    const apres = ecranDeLecture({ ref, lecture: D2026_020_LECTURE, answers: { ...reponses, [qualite!.key]: qualite!.options![1]!.value } });
    const a2 = apres.purchase.toBuy.find((b) => /^Ardoises naturelles/.test(b.label))!;
    expect(a2.precision).toMatch(/Espagne 2e choix/);
    expect(a2.asks?.some((a) => /qualit/i.test(a.text)) ?? false).toBe(false);
  });
  it("une question de pente qui CITE l'ardoise (deux pentes écrites) reste posée : seul le sujet compte", () => {
    const base = lecture("Déplacement et mise en sécurité");
    const ardoise = base.lignes.find((l) => l.fournitures.some((f) => /ardoise/i.test(f.nom)))!;
    const doute: LectureDevis = {
      ...base,
      questions: [...base.questions, { cle: "pente", texte: `Pente du toit : 40° (devis : « ${ardoise.designation} »), ou 35° (en-tête du devis) ?`, boutons: [{ label: "40°", valeur: "40" }, { label: "35°", valeur: "35" }], unite: "°", donnee: "pente du toit", ligne: null }],
      lignes: base.lignes.map((l) => (l === ardoise ? { ...l, fournitures: l.fournitures.map((f) => (/ardoise/i.test(f.nom) ? { ...f, attend: [...f.attend, "pente"] } : f)) } : l)),
    };
    expect(lectureParLeCode(ref, doute).questions.some((q) => q.cle === "pente")).toBe(true);
  });
  it("R20 : le faîtage zinc d'une lucarne est une pièce zinc, jamais des faîtières", () => {
    const e = ecran(lecture("lucarne zinc 2 ml"), { "param:faconnage@pieces-pliees": { value: "1", unit: "u" } });
    expect(e.purchase.toBuy.some((b) => /^Faîtières/.test(b.label))).toBe(false);
    expect(e.purchase.toBuy.some((b) => /zinc/i.test(b.label) && /Faîtage/.test([b.label, ...(b.hypotheses ?? [])].join(" ")))).toBe(true);
  });
  it("R16 : « Bardelis ardoise en rive » garde ses mots (lexique), jamais « Ardoises 8 ml » ; les tubes en longueurs", () => {
    const e = ecran(lecture("Bardelis ardoise en rive"));
    expect(e.purchase.toBuy.some((b) => /^Ardoises/.test(b.label))).toBe(false);
    expect([...e.purchase.toBuy, ...e.purchase.toQuote].some((b) => /^Bardelis ardoise en rive/.test(b.label))).toBe(true);
    expect(e.purchase.toBuy.find((b) => /^Tubes de descente/.test(b.label))).toMatchObject({ label: "Tubes de descente zinc Ø80", quantity: "2 tubes de 2 m" });
  });
  it("R20 : un habillage en zinc au m² se commande en feuilles de 2 × 1 m, sans question", () => {
    const e = ecran(lecture("jouées de lucarne"));
    expect(e.purchase.questions.some((q) => /paquet/i.test(q.text))).toBe(false);
    const feuilles = e.purchase.toBuy.find((b) => /^Feuilles de zinc 2 × 1 m pour habillage/.test(b.label));
    expect(feuilles?.quantity).toBe("3 feuilles");
  });
});

describe("recette de lancement : ce qui est dit n'est jamais redemandé (dictées)", () => {
  it("V07 : « ardoise fibro 40 24, là, 65 m², donc 65 m² » : l'ardoise fibres-ciment 40×24 sur 65 m², jamais la surface redemandée", () => {
    const e = dictee("Bon ben du coup c'est de l'ardoise fibro 40 24, là, 65 m², donc 65 m² à Guingamp, et la gouttière PVC 15 m");
    expect(e.purchase.questions.some((q) => /surface|ardoise|format/i.test(q.text))).toBe(false);
    expect(e.purchase.toBuy.find((b) => /fibres-ciment/.test(b.label))!.label).toBe("Ardoises fibres-ciment noir 40×24");
    expect(e.purchase.toBuy.find((b) => /^Gouttière PVC/.test(b.label))).toBeTruthy();
  });
  it("V10 : « trois descentes PVC de 100 de 5 mètres avec 2 coudes chacune » : aucune question", () => {
    const e = dictee("Trois descentes PVC de 100 de 5 mètres avec 2 coudes chacune et les dauphins, à Binic");
    expect(e.purchase.questions).toHaveLength(0);
    expect(lignes(e)).toEqual([
      { label: "Tubes de descente PVC Ø100, longueur 4 m", quantity: "3 tubes de 4 m" },
      { label: "Coudes de descente PVC Ø100", quantity: "6 pièces" },
      { label: "Dauphins Ø100, 1 m", quantity: "3 pièces" },
    ]);
  });
  it("une mesure dite seule après une virgule va à l'ouvrage d'avant (« ardoise 32x22, 65 m² »)", () => {
    const l = lectureDeLaDictee(ref, "ardoise 32x22, 65 m²");
    expect(l.lignes.map((x) => [x.quantite, x.unite])).toEqual([["65", "m²"]]);
  });
  it("« ardoise fibro » est l'ardoise fibres-ciment ; « ardoise 32x22 » reste l'ardoise naturelle", () => {
    expect(ouvrageNomme(ref, "C'est de l'ardoise fibro 40x24")?.id).toBe("couverture-ardoises-fibres-ciment");
    expect(ouvrageNomme(ref, "ardoise 32x22")?.id).toBe("couverture-ardoises-crochet");
  });
});

describe("recette de lancement : la commune écrite en tête du devis", () => {
  it("un nom composé (« Plestin-les-Grèves ») et un nom court (« Lamballe ») trouvent leur zone", () => {
    const carte = baseDuMetier("couverture")?.carte ?? null;
    expect(zoneDeLaCommune(carte, "Plestin-les-Grèves")).toBeTruthy();
    expect(zoneDeLaCommune(carte, "Lamballe")).toBeTruthy();
  });
  it("le correcteur ne touche jamais un nom de commune (« Perros » n'est plus « Pureau ») et corrige toujours « zing »", () => {
    const l = { metier: null, lots: [], bref: [], fiche: { donnees: [] }, notes: [], questions: [], lignes: [{ ref: "1", role: "fourniture_et_pose", unite: "ml", quantite: "20", designation: "goutiere zing 33 chantier à Perros-Guirec", fournitures: [] }] } as unknown as LectureDevis;
    expect(devisAuPropre(ref, l).lecture.lignes[0]!.designation).toBe("gouttière zinc 33 chantier à Perros-Guirec");
  });
});
