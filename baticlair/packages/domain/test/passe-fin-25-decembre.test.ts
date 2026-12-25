import { describe, expect, it } from "vitest";
import { appliquerALaFiche, executerOutil, fusionnerLaPiece, lectureDepuisLignes, vueDeLaFiche, calculerLaFiche, ficheDeLaDictee, messageSansPente, QUESTIONS_LAISSEES, relanceGuidee, ROOFING_REFERENTIAL as ref, sansPente, surfaceAuSol, unTour, comprendreEnCode, type EngineAnswer, type FicheDeChantier } from "../src/index.js";

/**
 * LES DÉCISIONS DE GREG DU 25 DÉCEMBRE 2026 (fin de la passe du quantitatif) : plus aucune pente ; surface au sol → le rampant ;
 * tuile sans modèle → le modèle se demande, « Je ne sais pas » = à préciser ; bobine 650, 500 en zone 3 ; une question
 * abandonnée laisse sa ligne « à préciser ».
 */
const calc = (f: FicheDeChantier, plus: Record<string, EngineAnswer> = {}) => calculerLaFiche(ref, { ...f, donnees: { ...f.donnees, ...plus } }, { demanderLaCommune: true });
const dictee = (t: string, plus: Record<string, EngineAnswer> = {}) => calc(ficheDeLaDictee(ref, t), plus);
const tout = (e: ReturnType<typeof calc>) => JSON.stringify([e.purchase.toBuy, e.purchase.toQuote, e.purchase.questions, e.purchase.assumptions, e.suggestions]);
const article = (e: ReturnType<typeof calc>, re: RegExp) => e.purchase.toBuy.find((b) => re.test(b.label));
const n = (q: string | null | undefined) => Number(String(q ?? "").replace(/[\s\u202f\u00a0]/g, "").replace(/[^\d.,].*$/, "").replace(",", "."));

describe("1. plus aucune pente", () => {
  it("la fiche couverture n'a plus de donnée « pente », ni de calcul qui en dépend", () => {
    for (const w of ref.workItems) {
      expect(w.params.map((p) => p.key), w.id).not.toContain("pente");
      for (const x of w.needs) expect(x.formula, `${w.id}/${x.id}`).not.toMatch(/(?<![a-z_])pente|cos_deg/);
      for (const x of w.derived ?? []) expect(x.formula, `${w.id}/${x.key}`).not.toMatch(/(?<![a-z_])pente|cos_deg/);
    }
  });
  it.each([
    "Couverture ardoise 32x22, 100 m²",
    "Couverture ardoise 32x22, 100 m², pente 45°",
    "Tuiles HP10, 100 m², avec l'écran et 10 m de faîtage",
    "Ardoises fibres-ciment 40x24, 70 m²",
    "Couverture zinc à joint debout, 80 m², rampant 6 m, pente à 30 %",
  ])("« %s » : ni question, ni phrase, ni hypothèse sur la pente", (t) => {
    expect(tout(dictee(t))).not.toMatch(/(?<!mono)pente/i);
  });
  it("une pente dite ne change aucune quantité et ne fait aucune ligne", () => {
    const q = (e: ReturnType<typeof calc>) => e.purchase.toBuy.map((b) => [b.label, b.quantity]);
    for (const p of ["pente 20°", "la pente est à 60 degrés", "pente à 30 %"]) expect(q(dictee(`Couverture ardoise 32x22 crochets inox, 100 m², ${p}`)), p).toEqual(q(dictee("Couverture ardoise 32x22 crochets inox, 100 m²")));
  });
  it("en conversation : la pente dite ne change rien et ne se redit pas", () => {
    const f = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 100 m²");
    const r = unTour(ref, f, "la pente est à 45°", (vue) => comprendreEnCode(ref, vue, "la pente est à 45°"));
    expect(r.modifications).toEqual([]);
    expect(r.message).not.toMatch(/pente/i);
  });
  it("les textes : la pente chiffrée s'efface, « monopente » et « double pente » restent", () => {
    expect(sansPente("Ardoise 32x22, pente 45°, 100 m²")).toBe("Ardoise 32x22, 100 m²");
    expect(sansPente("Toit monopente 40 m²")).toBe("Toit monopente 40 m²");
    expect(sansPente("Forme de pente 2 % en isolant")).toBe("Forme de pente 2 % en isolant");
    expect(messageSansPente("C'est noté. Ta pente est de combien ? Quel modèle de tuile ?")).toBe("C'est noté. Quel modèle de tuile ?");
  });
  it("les crochets par défaut gardent leur taille : 11 cm tant que la commune n'est pas dite, 9 cm hors zone 3", () => {
    expect(article(dictee("Couverture ardoise 32x22 avec crochets, 100 m²"), /^Crochets d'ardoise/)!.label).toMatch(/longueur 11 cm/);
    expect(article(dictee("Couverture ardoise 32x22 avec crochets, 100 m²\nChantier à Loudéac"), /^Crochets d'ardoise/)!.label).toMatch(/longueur (?:9|10|11) cm/);
  });
});

describe("1 bis. une surface au sol : le rampant se demande, jamais la pente", () => {
  it("« 100 m² au sol » n'est pas la surface du toit", () => {
    expect(surfaceAuSol("Toit en ardoise 32x22, 100 m² au sol")).toEqual({ m2: "100", reste: "Toit en ardoise 32x22" });
    expect(surfaceAuSol("Ardoise 32x22, emprise au sol de 96 m²")?.m2).toBe("96");
    expect(surfaceAuSol("Ardoise 32x22, 100 m²")).toBeNull();
  });
  it("rampant, puis longueur : la surface du toit = longueur × rampant × pans", () => {
    const t = "Couverture ardoise 32x22, deux pans, 100 m² au sol";
    const e = dictee(t);
    const q = e.purchase.questions.map((x) => x.text).join(" | ");
    expect(q).toMatch(/rampant/i);
    expect(q).not.toMatch(/pente|surface/i);
    expect(article(e, /^Ardoises/)?.quantity ?? null).toBeNull();
    const fini = dictee(t, { "param:longueur_rampant": { value: "6", unit: "m" }, "param:longueur_toit": { value: "10", unit: "m" } });
    const direct = dictee("Couverture ardoise 32x22, deux pans, 120 m²", { "param:longueur_rampant": { value: "6", unit: "m" } });
    expect(article(fini, /^Ardoises/)!.quantity).toBe(article(direct, /^Ardoises/)!.quantity);
  });
});

describe("2. une toiture en tuiles sans modèle : le modèle se demande", () => {
  const t = "Couverture tuiles, 100 m²";
  it("une question, les modèles en réponses toutes prêtes", () => {
    const q = dictee(t).purchase.questions.find((x) => x.question?.key.startsWith("product:tuile"))!;
    expect(q.text).toMatch(/quel modèle de tuile/i);
    expect(q.question!.options!.length).toBeGreaterThanOrEqual(3);
    expect(article(dictee(t), /tuile/i)?.quantity ?? null).toBeNull();
  });
  it("« Je ne sais pas » : la ligne reste à préciser, aucune quantité inventée", () => {
    const e = dictee(t, { "product:tuile": null } as never);
    const l = [...e.purchase.toBuy, ...e.purchase.toQuote].filter((x) => /tuile/i.test(x.label));
    expect(l.length).toBeGreaterThan(0);
    for (const x of l) expect("quantity" in x ? x.quantity : null).toBeNull();
    expect(tout(e)).not.toMatch(/moyenne/i);
    expect(e.purchase.toQuote.find((x) => x.label === "Tuiles")?.reason).toBe("Modèle à préciser avec ton négoce.");
    const avecLiteaux = dictee("Couverture tuiles, 100 m², avec les liteaux", { "product:tuile": null } as never);
    expect(avecLiteaux.purchase.toQuote.find((x) => /^Liteaux/.test(x.label))?.reason).toBe("À préciser avec ton négoce : le nombre dépend du modèle de tuiles.");
  });
  it("le modèle touché calcule : HP 10, 100 m² × 11 + 5 % = 1 155", () => {
    const o = dictee(t).purchase.questions.find((x) => x.question?.key.startsWith("product:tuile"))!.question!.options!.find((x) => /HP ?10/.test(x.label))!;
    expect(n(article(dictee(t, { "product:tuile": o.value }), /^Tuiles/)!.quantity)).toBe(1155);
  });
});

describe("3. la bobine de zinc : 650 par défaut, 500 en zone 3", () => {
  const t = "Couverture zinc à joint debout, 80 m², rampant 6 m, je façonne";
  it("commune inconnue : 650", () => {
    expect(tout(dictee(t))).toMatch(/650/);
    expect(article(dictee(t), /bobine/i)!.label).toMatch(/650/);
  });
  it("Paimpol, zone 3 : 500 ; Loudéac, hors zone 3 : 650", () => {
    expect(article(dictee(`${t}\nChantier à Paimpol`), /bobine/i)!.label).toMatch(/500/);
    expect(article(dictee(`${t}\nChantier à Loudéac`), /bobine/i)!.label).toMatch(/650/);
  });
});

describe("5. une question abandonnée à la troisième réponse à côté", () => {
  it("la relance le dit, sans valeur courante", () => {
    const r = relanceGuidee({ elements: [], donnees: [] }, { cle: "param:type_crochet", texte: "Agrafe ou pointe ?" }, 2);
    expect(r).toMatchObject({ laisser: true });
    expect(r.message).toMatch(/à préciser/);
    expect(r.message).not.toMatch(/valeur courante/);
  });
  it("les lignes qui en dépendent restent à préciser ; répondue plus tard, elles se calculent", () => {
    const t = "Couverture zinc à joint debout, 80 m², deux pans, je façonne";
    const e0 = dictee(t);
    const q = e0.purchase.questions.find((x) => x.question)!.question!;
    const laisse = { [q.key]: null, [QUESTIONS_LAISSEES]: JSON.stringify([q.key]) } as never;
    const e = dictee(t, laisse);
    expect(e.purchase.toBuy.filter((b) => b.waitsOn?.includes(q.key)).every((b) => b.quantity === null)).toBe(true);
    expect(e.purchase.canValidate).toBe(false);
  });
  it("même quand la question avait une valeur courante dans la fiche", () => {
    const t = "Couverture ardoise 32x22 avec crochets inox, 100 m²";
    const e = dictee(t, { "param:type_crochet": null, [QUESTIONS_LAISSEES]: JSON.stringify(["param:type_crochet"]) } as never);
    for (const b of e.purchase.toBuy.filter((x) => /^Crochets d'ardoise/.test(x.label))) expect(b.quantity, b.label).toBeNull();
    expect(article(e, /^Ardoises/)!.quantity).not.toBeNull();
  });
});

describe("1 ter. les m² au sol compris par l'IA ne deviennent jamais la surface du toit", () => {
  it("une mesure ou un élément écrits par le modèle : la donnée « surface au sol », et le rampant se demande", () => {
    const phrase = "je refais ma couverture en ardoise 32x22, 100 m² au sol";
    for (const modifications of [
      [{ type: "element" as const, mots: "couverture ardoise 32x22", quantite: "100", unite: "m²" }],
      [{ type: "ajouter" as const, texte: "100 m² d'ardoise 32x22" }],
    ]) {
      const vide = { ...ficheDeLaDictee(ref, "Couverture ardoise 32x22"), donnees: {} };
      const base = { ...vide, lecture: { ...vide.lecture, lignes: [] } };
      const r = unTour(ref, base, phrase, () => ({ modifications, doute: null }));
      expect(r.fiche.donnees["param:surface_au_sol"], JSON.stringify(modifications)).toMatchObject({ value: "100" });
      const e = calc(r.fiche);
      expect(e.purchase.questions.map((q) => q.text).join(" ")).toMatch(/rampant/i);
      expect(article(e, /^Ardoises/)?.quantity ?? null).toBeNull();
    }
  });
});

describe("les notes en photo et le guidage (banc à la vraie IA du 25 décembre 2026, L12 et A09)", () => {
  it("« 2 descentes zinc Ø80 de 3 m » sans colonne de quantité : une ligne à 2, jamais « c'est quoi ? »", () => {
    const fiche = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 60 m², à Paimpol");
    const piece = lectureDepuisLignes([{ id: "p:1", designation: "2 descentes zinc Ø80 de 3 m", quantity: null, unit: null }]);
    const f = fusionnerLaPiece(ref, fiche, vueDeLaFiche(ref, fiche), piece);
    expect(f.ajoutees).toMatchObject([{ quantite: "2" }]);
    const e = calculerLaFiche(ref, appliquerALaFiche(ref, fiche, f.modifications));
    expect(e.purchase.questions.map((q) => q.text).join(" | ")).not.toMatch(/c'est quoi/);
    expect(e.purchase.toBuy.find((b) => /^Tubes de descente/.test(b.label))?.quantity).toBe("3 tubes de 2 m");
  });

  it("les gouttières choisies au guidage s'effacent quand la photo les dit : jamais deux lignes", () => {
    const fiche = ficheDeLaDictee(ref, "Couverture ardoise 32x22, 60 m², gouttière zinc demi-ronde de 25, 12 m, 2 descentes zinc Ø80 de 3 m");
    const e = calculerLaFiche(ref, { ...fiche, donnees: { ...fiche.donnees, "mot:gouttieres et descentes": "zinc" } });
    expect(e.purchase.toBuy.filter((b) => /^Gouttière/.test(b.label))).toHaveLength(1);
    expect(e.purchase.toQuote).toEqual([]);
  });
});

describe("rejeu complet à la vraie IA : T01 et P13", () => {
  it("« gouttière zinc 14 m de chaque côté » ajoutée dans la discussion : 28 m, 8 longueurs de 4 m", () => {
    const texte = "Couverture ardoise 32x22, deux pans de 14 m de long sur 5 m de rampant, faîtage zinc 14 m que je façonne moi-même, gouttière zinc 14 m de chaque côté que je façonne moi-même";
    const f = appliquerALaFiche(ref, { lecture: lectureDepuisLignes([]), donnees: {} }, [{ type: "ajouter", texte }]);
    const e = calc(f, { "param:modele_gouttiere": { value: "1", unit: "u" }, "param:developpe_gouttiere": { value: "25", unit: "cm" } });
    expect(article(e, /^Gouttière zinc/)!.quantity).toMatch(/^8/);
    expect(f.donnees["param:nb_lignes"]).toMatchObject({ value: "2" });
  });
  it("« finalement deux Velux » sur la ligne du devis : la ligne change, sous n'importe quelle clé", () => {
    const f: FicheDeChantier = { lecture: lectureDepuisLignes([{ id: "3", designation: "Tuiles plates 17x27", quantity: "55", unit: "m²" }, { id: "4", designation: "Fenêtre de toit Velux GGL SK06", quantity: "1", unit: "U" }]), donnees: {} };
    const ligne = f.lecture.lignes.find((l) => /Velux/.test(l.designation))!;
    const apres = appliquerALaFiche(ref, f, [{ type: "quantite_article", article: `line:${ligne.ref}`, quantite: "2", unite: "pièces" }]);
    expect(apres.lecture.lignes.find((l) => l.ref === ligne.ref)!.quantite).toBe("2");
    expect(Object.keys(apres.donnees).filter((k) => k.startsWith("quantite:"))).toEqual([]);
    expect(article(calc(apres), /Velux GGL SK06/)!.quantity).toMatch(/^2/);
    const sans = appliquerALaFiche(ref, f, [{ type: "retirer_article", article: `line:${ligne.ref}` }]);
    expect(sans.lecture.lignes.some((l) => l.ref === ligne.ref)).toBe(false);
  });
});

it("rejeu A04 : « 2 descentes de 80 de 3 m » n'est jamais lu comme des m² (« 3 m » suivi de « 2 descentes »)", () => {
  const fiche: FicheDeChantier = { lecture: lectureDepuisLignes([{ id: "2", designation: "Ardoises naturelles Espagne 1er choix 33x23", quantity: "60", unit: "m²" }]), donnees: {} };
  const r = executerOutil(ref, { fiche, question: null, modifications: [], refus: [], recalcul: false, phrase: "ajoute 2 descentes de 80 de 3 mètres" } as never, "modifier_fiche", { modifications: [{ type: "ajouter", texte: "2 descentes de 80 de 3 m" }] }, (f) => calc(f));
  expect(r.resultat).toMatch(/^FAIT/);
});
