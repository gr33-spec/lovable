import { describe, expect, it } from "vitest";
import {
  avecLesLignesOubliees,
  dicteeAuPropre,
  ecranDeLecture,
  lectureDeLaDictee,
  ROOFING_REFERENTIAL as ref,
  type EngineAnswer,
  type LectureDevis,
} from "../src/index.js";

/**
 * RETOURS DU COUVREUR TESTEUR, TRANCHÉS PAR GREG (29 novembre 2026).
 * 1. « Ne jamais modifier une dimension ou une référence écrite sur le devis (liteaux 18×38 → 27×40 interdit). »
 * 2. « Zinc à joint debout qui disparaît, et faîtage zinc ou à sec qui devient "bac acier" : corrige-les. Dans le doute,
 *    une question vaut mieux qu'une ligne fausse. »
 * Décisions : « Je ne sais pas » à l'égout et aux coupes = la valeur courante, la ligne « À vérifier », jamais des m² au
 * négoce ; « toit compliqué » = 10 % de perte au lieu de 5 %, et ces mots ne vont plus dans la ligne ; la question du
 * développé nomme la pièce.
 */
const fourniture = (nom: string, quantite: string | null, unite: string | null, ouvrage: string | null, emplacement: string | null, donnees: Record<string, string> = {}) => ({
  nom,
  quantite,
  unite,
  ouvrage,
  emplacement,
  donnees,
  attend: [],
  aPreciser: [],
  precision: null,
});
// Le rampant répondu « Jusqu'à 5,5 m » (Greg, 8 décembre 2026 : jamais supposé) ; une réponse du test passe devant.
const ecranR = (a: Parameters<typeof ecranDeLecture>[0]) => ecranDeLecture({ ...a, answers: { "param:longueur_rampant": { value: "5.5", unit: "m" }, ...a.answers } });
const lecture = (lignes: LectureDevis["lignes"]): LectureDevis => ({ metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], lignes, contexte: null, notes: [] });

/**
 * Le devis d'ardoises du testeur (chantier 1), lu comme le fait une lecture qui range mal : les liteaux dans la couverture
 * en tuiles, le faîtage zinc dans le bac acier (aucun des deux n'est au devis), avec une question « produit des tuiles ».
 */
const ARDOISES: LectureDevis = {
  ...lecture([
    { ref: "1:002", designation: "Fourniture et pose ardoises naturelles 32x22 au crochet", quantite: "85", unite: "m2", role: "fourniture_et_pose", fournitures: [fourniture("Ardoises naturelles 32x22 au crochet", "85", "m2", "couverture-ardoises-crochet", "ardoise", { produit: "ardoise-32x22" })] },
    { ref: "1:003", designation: "Liteaux sapin traité 18x38", quantite: "85", unite: "m2", role: "fourniture", fournitures: [fourniture("Liteaux sapin traité 18x38", "85", "m2", "couverture-tuiles-emboitement", "liteau")] },
    { ref: "1:004", designation: "Faîtage zinc", quantite: "11", unite: "ml", role: "fourniture", fournitures: [fourniture("Faîtage zinc", "11", "ml", "couverture-bac-acier", "faitiere")] },
  ]),
  questions: [{ cle: "produit_tuile", texte: "Quel produit pour : tuiles ?", boutons: [], unite: null, donnee: "modèle : tuile", ligne: null }],
};

const tout = (e: ReturnType<typeof ecranDeLecture>) => JSON.stringify({ q: e.questions.map((q) => q.text), b: e.purchase.toBuy.map((b) => b.label), t: e.purchase.toQuote.map((t) => t.label) });

describe("1. une dimension écrite au devis n'est jamais changée", () => {
  it("« Liteaux sapin traité 18x38 » reste 18x38 : jamais 27×40, jamais 18×40", () => {
    const e = ecranR({ ref, lecture: ARDOISES, answers: {}, preferences: {} });
    const liteaux = e.purchase.toBuy.filter((b) => /liteau/i.test(b.label));
    expect(liteaux.length).toBeGreaterThan(0);
    for (const l of liteaux) expect(l.label).toContain("18x38");
    expect(tout(e)).not.toMatch(/27×40|18×40/);
  });

  it("même rangés dans la couverture en ardoises (section courante 18×40), les liteaux gardent le 18x38 du devis", () => {
    const bien = lecture(ARDOISES.lignes.map((l) => ({ ...l, fournitures: l.fournitures.map((f) => (f.emplacement === "liteau" ? { ...f, ouvrage: "couverture-ardoises-crochet" } : f)) })));
    const e = ecranR({ ref, lecture: bien, answers: {}, preferences: {} });
    const liteaux = e.purchase.toBuy.find((b) => /liteau/i.test(b.label));
    expect(liteaux?.label).toBe("Liteaux sapin traité 18x38");
    expect(liteaux?.quantity).toMatch(/ml$/);
  });
});

describe("2. un article ne va jamais dans un ouvrage absent du devis", () => {
  it("devis d'ardoises : ni bac acier, ni tuiles ; le faîtage zinc est un faîtage zinc", () => {
    const e = ecranR({ ref, lecture: ARDOISES, answers: {}, preferences: {} });
    expect(tout(e)).not.toMatch(/bac acier|tuile/i);
    expect(e.plan.inputs.map((i) => i.workItemId.split("__")[0])).not.toContain("couverture-bac-acier");
    expect(e.plan.inputs.map((i) => i.workItemId.split("__")[0])).toContain("faitage-zinc");
  });

  it("devis de tuiles : « Faîtage à sec avec closoir » est le faîtage des tuiles, jamais des faîtières de bac acier", () => {
    const TUILES = lecture([
      { ref: "1:002", designation: "Couverture en tuiles mécaniques HP10", quantite: "120", unite: "m2", role: "fourniture_et_pose", fournitures: [fourniture("Couverture en tuiles mécaniques HP10", "120", "m2", "couverture-tuiles-emboitement", "tuile")] },
      { ref: "1:003", designation: "Faîtage à sec avec closoir", quantite: "12", unite: "ml", role: "fourniture", fournitures: [fourniture("Faîtage à sec avec closoir", "12", "ml", "couverture-bac-acier", "faitiere"), fourniture("Closoirs", null, null, "couverture-bac-acier", "closoir")] },
    ]);
    const e = ecranR({ ref, lecture: TUILES, answers: {}, preferences: {} });
    expect(tout(e)).not.toMatch(/bac acier/i);
    expect(e.plan.inputs.map((i) => i.workItemId.split("__")[0])).toContain("faitage");
  });

  it("la ligne de joint debout que la lecture n'a pas rendue est reprise du texte du devis, avec sa question", () => {
    const texte = [
      "[1:001] DEVIS N° 2026-203 – Couverture zinc joint debout, extension, Lannion",
      "[1:002] Réf.            Désignation                                             Qté      P.U. HT   Total HT",
      "[1:003] A1              Couverture zinc joint debout 0,65 prépatiné, bacs de 4 m 45 m2   110,00    4 950,00",
      "[1:004] A2              Bande de rive zinc                                      14 ml    42,00     588,00",
      "[1:005] A3              Échafaudage                                             1 fft    900,00    900,00",
    ].join("\n");
    const lue = lecture([
      { ref: "1:004", designation: "Bande de rive zinc", quantite: "14", unite: "ml", role: "fourniture", fournitures: [fourniture("Bande de rive zinc", "14", "ml", "bandes-zinc", "bande")] },
    ]);
    const complete = avecLesLignesOubliees(ref, lue, texte);
    expect(complete.lignes.map((l) => l.ref)).toEqual(["1:003", "1:004"]);
    expect(complete.lignes[0]).toMatchObject({ designation: "Couverture zinc joint debout 0,65 prépatiné, bacs de 4 m", quantite: "45", unite: "m2" });
    const e = ecranR({ ref, lecture: complete, answers: {}, preferences: {} });
    expect(e.questions.map((q) => q.key)).toContain("param:faconnage@couverture-zinc-joint-debout");
    // Une ligne déjà lue n'est jamais reprise deux fois, une ligne de main-d'œuvre jamais.
    expect(avecLesLignesOubliees(ref, complete, texte).lignes).toHaveLength(2);
  });
});

describe("décisions de Greg du 29 novembre 2026", () => {
  const TOIT = (extra = "") =>
    lecture([
      { ref: "1", designation: `Fourniture et pose ardoises naturelles 32x22 au crochet${extra}`, quantite: "60", unite: "m2", role: "fourniture_et_pose", fournitures: [fourniture("Ardoises naturelles 32x22", "60", "m2", "couverture-ardoises-crochet", "ardoise", { produit: "ardoise-32x22" })] },
    ]);
  const cle = (e: ReturnType<typeof ecranDeLecture>) => e.questions.find((q) => /^param:egout_compris/.test(q.key))!.key;

  it("« Je ne sais pas » à l'égout et aux coupes : les ardoises sont calculées (valeur courante : compris) et la ligne est « À vérifier »", () => {
    const e0 = ecranR({ ref, lecture: TOIT(), answers: {}, preferences: {} });
    const k = cle(e0);
    const jnsp = ecranR({ ref, lecture: TOIT(), answers: { [k]: null }, preferences: {} });
    const oui = ecranR({ ref, lecture: TOIT(), answers: { [k]: { value: "1", unit: "u" } }, preferences: {} });
    const ardoise = (e: typeof jnsp) => e.purchase.toBuy.find((b) => /^Ardoises/.test(b.label));
    expect(ardoise(jnsp)?.quantity).toMatch(/pièces$/);
    expect(ardoise(jnsp)?.quantity).toBe(ardoise(oui)?.quantity);
    expect((ardoise(jnsp)?.rules ?? []).map((r) => r.text).join(" ")).toMatch(/Égout et coupes compris dans les m² : oui, pris par défaut/);
    expect((ardoise(oui)?.rules ?? []).map((r) => r.text).join(" ")).not.toMatch(/pris par défaut/);
  });

  it("« toit compliqué » : 10 % de perte sur les ardoises au lieu de 5 %, et ces mots ne vont pas au négoce", () => {
    const reponses = (e: ReturnType<typeof ecranDeLecture>): Record<string, EngineAnswer> => ({ [cle(e)]: { value: "1", unit: "u" } });
    const simple0 = ecranR({ ref, lecture: TOIT(), answers: {}, preferences: {} });
    const simple = ecranR({ ref, lecture: TOIT(), answers: reponses(simple0), preferences: {} });
    const complique0 = ecranR({ ref, lecture: TOIT(", toit compliqué"), answers: {}, preferences: {} });
    const complique = ecranR({ ref, lecture: TOIT(", toit compliqué"), answers: reponses(complique0), preferences: {} });
    const n = (e: typeof simple) => Number(e.purchase.toBuy.find((b) => /^Ardoises/.test(b.label))!.quantity!.replace(/\D/g, ""));
    // Même besoin, 1,10 au lieu de 1,05 : arrondi à l'ardoise près.
    expect(n(complique) / n(simple)).toBeCloseTo(1.1 / 1.05, 2);
    expect(tout(complique)).not.toMatch(/compliqu/i);
  });

  it("à la voix aussi : « …, toit compliqué » fait 10 % de perte", () => {
    const l = lectureDeLaDictee(ref, dicteeAuPropre(ref, "une couverture ardoise 30x20 de 60 m2, crochet de 90, toit compliqué").texte);
    const e = ecranR({ ref, lecture: l, answers: {}, preferences: {} });
    const besoin = e.plan.inputs.find((i) => i.workItemId.startsWith("couverture-ardoises-crochet"));
    expect(besoin?.params.toit_complique?.value).toBe("1");
  });

  // RÈGLE CHANGÉE (Greg, 26 décembre 2026, « le moteur calcule ») : avant, « Faîtage … : développé ? » ; le développé vient
  // de la base (33 cm, la bande du comptoir), jamais demandé, modifiable sur sa ligne.
  it("le développé du faîtage n'est jamais demandé (33 cm de la base)", () => {
    const e = ecranR({ ref, lecture: ARDOISES, answers: {}, preferences: {} });
    expect(e.questions.filter((x) => /developpe/.test(x.key))).toEqual([]);
  });

  it("une ligne que le calcul ne chiffre pas encore garde les mots du devis, comme le PDF du négoce (jamais « Ardoises » seul)", () => {
    const l = lectureDeLaDictee(ref, dicteeAuPropre(ref, "ardoise 32x22 crochet 100").texte);
    const e = ecranR({ ref, lecture: l, answers: {}, preferences: {} });
    const ardoise = e.purchase.toBuy.find((b) => /rdoise/.test(b.label) && !/rochet/.test(b.label.split(" ")[0]!));
    expect(ardoise?.label).toBe(l.lignes[0]!.designation);
  });

  it("faîtage en tuiles canal à la voix : des faîtières, les abouts, le mortier ; ni « Surface du toit ? » ni tuiles à emboîtement", () => {
    const l = lectureDeLaDictee(ref, dicteeAuPropre(ref, "remplacement du faîtage 14 m en tuiles faîtières scellées au mortier, tuiles romanes canal, et 2 abouts de faîtage").texte);
    const e = ecranR({ ref, lecture: l, answers: { "suggestions:choisies": "aucune" }, preferences: {} });
    expect(e.questions.map((q) => q.text).join(" ")).not.toMatch(/Surface du toit|Quel produit pour : tuiles|HP10|Volnay/);
    const liste = e.purchase.toBuy.map((b) => `${b.label} = ${b.quantity}`);
    expect(liste.join(" ; ")).toMatch(/Faîtières = \d+ pièces/);
    expect(liste).toContain("Abouts de faîtage = 2 pièces");
    expect(liste.join(" ; ")).toMatch(/Mortier/);
    expect(liste.join(" ; ")).not.toMatch(/^Tuiles|Remplacement/);
  });
});
