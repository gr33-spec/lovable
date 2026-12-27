import { describe, expect, it } from "vitest";
import { calculerLaFiche, consigneDuCerveau, COMMUNE_KEY, comprendreEnCode, dicteeAuPropre, ficheDeLaDictee, lexiqueDuCouvreur, blocLexiqueDuCouvreur, CERVEAU_PROMPT, CERVEAU_SYSTEME, unTour, ROOFING_REFERENTIAL as ref, type EngineAnswer, type FicheDeChantier } from "../src/index.js";

/**
 * LE VOCABULAIRE DU COUVREUR (Greg, 5 décembre 2026 : « Mobiiz n'a pas compris "arêtiers de croupe", et au lieu de demander,
 * il a écrit "À préciser" dans le PDF »). Cinq dictées : croupe, demi-croupe, noue, brisis et terrasson, lucarne jacobine.
 * Un mot qui laisse plusieurs possibilités devient UNE question à boutons au moment où il est dit ; jamais une ligne
 * « À préciser » ni « À chiffrer » une fois les questions répondues. Plus : la commune dite va à la fiche, avec son code
 * postal, et n'est jamais redemandée après une correction.
 */
type Choix = (question: string, candidats: string[]) => string;
const premier: Choix = (_q, c) => c[0]!;

/** La dictée remise au propre, chaque doute réglé comme l'artisan le ferait d'un bouton. */
function dicter(phrase: string, choisir: Choix = premier) {
  const d = dicteeAuPropre(ref, phrase);
  let texte = d.texte;
  for (const x of d.doutes) texte = texte.replace(x.mot, choisir(x.question, x.candidats));
  return { doutes: d.doutes.map((x) => x.question), fiche: ficheDeLaDictee(ref, texte) };
}

/** L'artisan répond à chaque question : la réponse donnée, sinon le premier bouton ; garde l'ordre des questions posées. */
function repondre(f: FicheDeChantier, reponses: Record<string, EngineAnswer> = {}) {
  let fiche = f;
  const posees: string[] = [];
  for (let i = 0; i < 40; i++) {
    const q = calculerLaFiche(ref, fiche, { demanderLaCommune: true }).purchase.questions.find((x) => x.question)?.question;
    if (!q) break;
    posees.push(q.key);
    const dite = Object.entries(reponses).find(([k]) => q.key.startsWith(k))?.[1];
    const valeur: EngineAnswer = dite !== undefined ? dite : !q.options?.length ? (q.unit === "m" ? { value: "10", unit: "m" } : null) : q.key.startsWith("product:") ? q.options[0]!.value : { value: q.options[0]!.value, unit: q.unit ?? "u" };
    fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: valeur } };
  }
  const p = calculerLaFiche(ref, { ...fiche, donnees: { ...fiche.donnees, "suggestions:choisies": "aucune" } }, { demanderLaCommune: true }).purchase;
  return { fiche, posees, p, lignes: p.toBuy.map((b) => `${b.label} = ${b.quantity}`) };
}

const sansAPreciser = (p: ReturnType<typeof repondre>["p"]) => {
  expect(p.toQuote.map((q) => q.label)).toEqual([]);
  for (const b of p.toBuy) expect(b.quantity, b.label).not.toBeNull();
};

describe("le vocabulaire du couvreur : chaque mot a son sens, un doute est une question", () => {
  it("le lexique part au modèle : chaque mot avec son sens et ce qu'il entraîne", () => {
    const l = lexiqueDuCouvreur();
    for (const mot of ["croupe", "demi-croupe", "noue", "arêtier", "faîtage", "égout", "rive", "abergement", "chatière", "solin", "porte-solin", "lucarne", "jacobine", "capucine", "rampante", "chien-assis", "brisis", "terrasson", "coyau", "doublis", "tranchis"]) expect(l).toContain(`- ${mot}`);
  });

  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, « 4 questions au plus ») : « en ardoise ou en zinc ? » ne se demande plus (zinc par
  // défaut, ⓘ) ; un arêtier mis en ardoise (« Modifier ») ouvre les biaises.
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : rien d'écrit → en ardoise à 3 biaises par défaut, ⓘ ; rien de demandé.
  it("croupe : « 13 m, c'est par arêtier ou pour les deux ? » ; en ardoise (modifié), les biaises", () => {
    const d = dicter("toiture ardoise 32x22 de 120 m² avec 2 croupes et 13 mètres d'arêtiers de croupe", (_q, c) => c[1]!);
    expect(d.doutes).toEqual(["13 m d'arêtiers : c'est la longueur de chaque arêtier, ou pour les 4 en tout ?"]);
    expect(repondre(d.fiche).posees).not.toContain("param:aretier_ferme");
    const r = repondre({ ...d.fiche, donnees: { ...d.fiche.donnees, "param:aretier_ferme": { value: "1", unit: "u" } } });
    expect(r.posees).not.toContain("param:biaises_aretier");
    // En ardoise : aucune question de bande zinc (développé), jamais avant la réponse.
    expect(r.posees).not.toContain("param:developpe_aretier");
    sansAPreciser(r.p);
    expect(r.lignes.some((l) => /^Ardoises .*32×22/.test(l))).toBe(true);
    // L'arêtier fermé se taille dans les ardoises : aucune ligne d'arêtier à part.
    expect(r.lignes.some((l) => /^Arêtier/.test(l))).toBe(false);
    // Sous l'article, la part des arêtiers (point 1) : « dont N ardoises pour 13 m d'arêtiers » (13 m pour les 4, le bouton choisi).
    const ardoises = r.p.toBuy.find((b) => /^Ardoises/.test(b.label));
    expect(ardoises?.hypotheses?.[0]).toMatch(/^dont [\d  ]+ ardoises pour 13 m d'arêtiers$/);
  });

  it("croupe en zinc (dit) : une bande de 33, ⓘ, sans question de développé ni de biaises", () => {
    const d = dicter("toiture ardoise 32x22 de 120 m² avec 2 croupes et 13 mètres d'arêtiers de croupe", (_q, c) => c[1]!);
    const r = repondre({ ...d.fiche, donnees: { ...d.fiche.donnees, "param:aretier_ferme": { value: "0", unit: "u" } } });
    expect(r.posees).not.toContain("param:developpe_aretier");
    expect(JSON.stringify(r.p)).toContain("Arêtier en bande de 33 cm, par défaut, modifiable");
    expect(r.posees).not.toContain("param:biaises_aretier");
    sansAPreciser(r.p);
  });

  it("demi-croupe : la longueur des arêtiers se demande une fois ; l'arêtier en zinc par défaut", () => {
    const r = repondre(dicter("80 m² d'ardoise 32x22 avec une demi-croupe").fiche);
    expect(r.posees.filter((k) => k.startsWith("param:longueur_aretier"))).toHaveLength(1);
    expect(r.posees).not.toContain("param:aretier_ferme");
    sansAPreciser(r.p);
  });

  it("noue : « deux noues de 6 m » font 12 m de noue, calculée", () => {
    const r = repondre(dicter("60 m² d'ardoise 32x22 avec deux noues de 6 m").fiche);
    sansAPreciser(r.p);
    // Pliée par l'artisan (premier bouton) : des feuilles de zinc 2 × 1 m.
    expect(r.lignes.some((l) => /^Feuilles zinc/.test(l))).toBe(true);
  });

  it("brisis et terrasson : « Ton terrasson en zinc : à joint debout ou à tasseaux ? », puis les deux couvertures calculées", () => {
    const d = dicter("brisis en ardoise 30x20 de 40 m² et terrasson zinc de 30 m²");
    expect(d.doutes).toEqual(["Ton terrasson en zinc : à joint debout ou à tasseaux ?"]);
    const r = repondre(d.fiche);
    sansAPreciser(r.p);
    expect(r.lignes.some((l) => /^Ardoises .*30×20/.test(l))).toBe(true);
  });

  it("lucarne jacobine : le mot ne devient ni une ligne « À préciser », ni un toit compliqué deviné", () => {
    const r = repondre(dicter("50 m² d'ardoise 32x22 et une lucarne jacobine").fiche);
    sansAPreciser(r.p);
    expect(r.posees).not.toContain("param:toit_complique");
  });
});

describe("la commune dite va à la fiche, jamais sur une ligne, jamais redemandée", () => {
  it("« à Paimpol » : la commune du chantier, « Paimpol (22500) », et la ligne garde ses seuls mots", () => {
    const f = ficheDeLaDictee(ref, "chantier à Paimpol, 50 m² d'ardoise 32x22 avec une gouttière de 12 m");
    expect(f.donnees[COMMUNE_KEY]).toBe("Paimpol (22500)");
    expect(f.lecture.lignes.map((l) => l.designation).join(" | ")).not.toMatch(/Paimpol|chantier/i);
  });

  it("après une correction écrite (« en fait c'est 54 m² »), la commune n'est jamais redemandée", () => {
    const f = ficheDeLaDictee(ref, "50 m² d'ardoise 32x22 à Paimpol");
    const u = unTour(ref, f, "en fait c'est 54 m² pas 50", (vue) => comprendreEnCode(ref, vue, "en fait c'est 54 m² pas 50"));
    expect(u.fiche.donnees[COMMUNE_KEY]).toBe("Paimpol (22500)");
    const r = repondre(u.fiche);
    expect(r.posees).not.toContain(COMMUNE_KEY);
    expect(r.posees.filter((k) => /commune|adresse/.test(k))).toEqual([]);
  });
});

describe("le vocabulaire dans les consignes des IA (Greg, 6 décembre 2026)", () => {
  it("la conversation (v20) reçoit le lexique, qui sert à comprendre, jamais à ajouter", () => {
    expect(CERVEAU_PROMPT.version).toBe(24);
    const bloc = blocLexiqueDuCouvreur();
    expect(bloc).toContain("jamais pour ajouter un article");
    for (const mot of ["croupe", "terrasson", "coyau", "chien-assis", "tranchis"]) expect(bloc).toContain(`- ${mot}`);
    expect(CERVEAU_SYSTEME).toContain(bloc);
    // Le cerveau de la conversation, celui de l'application (27 décembre 2026).
    expect(consigneDuCerveau("roofing")).toContain(bloc);
  });
});
