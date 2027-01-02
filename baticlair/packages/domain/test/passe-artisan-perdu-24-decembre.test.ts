import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee, vueDeLaFiche } from "../src/fiche-chantier/fiche-de-chantier.js";
import { dicteePropreValide } from "../src/ia/prompts/dictee.js";
import { sansCeQuiEstRepris } from "../src/lecture/reprises-dites.js";
import { ouvrageVagueDit } from "../src/referential/guidage.js";
import { referentialFor } from "../src/referential/index.js";

/**
 * LA PASSE « L'ARTISAN PERDU, PRESSÉ, QUI ABRÈGE » (24 décembre 2026, vraie IA : justesse 8,16, guidage 9,44). Chaque
 * défaut relevé, rejoué par le code seul avec les textes que l'IA a vraiment rendus (journal de la passe).
 */
const ref = referentialFor("roofing")!;
const lire = (texte: string, reponses: Record<string, string> = {}) => {
  const f0 = ficheDeLaDictee(ref, texte);
  const f = { ...f0, donnees: { ...f0.donnees, ...Object.fromEntries(Object.entries(reponses).map(([k, v]) => [k, { value: v }])) } } as typeof f0;
  const e = calculerLaFiche(ref, f, { demanderLaCommune: true });
  return { e, vue: vueDeLaFiche(ref, f, e), liste: e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`) };
};
const ligne = (liste: string[], re: RegExp) => liste.find((l) => re.test(l)) ?? "";
const nombre = (l: string) => Number((/· ([\d\s ]+)/.exec(l)?.[1] ?? "").replace(/\D/g, ""));

describe("L04 : « je dois refaire un toit », l'artisan est guidé", () => {
  it("un ouvrage dit sans sa matière a la question du métier et ses boutons, jamais « c'est quoi ? »", () => {
    const { e } = lire("Je dois refaire un toit");
    const q = e.purchase.questions.find((x) => x.key.startsWith("mot:"));
    expect(q?.text).toBe("Ton toit, tu le refais en quoi ?");
    expect(q?.question?.options?.map((o) => o.label)).toEqual(["Ardoise", "Tuile", "Zinc", "Bac acier"]);
    expect(e.purchase.questions.some((x) => /c'est quoi/.test(x.text))).toBe(false);
  });
  it("la réponse devient l'ouvrage, et le moteur pose SA question suivante (le format de l'ardoise, la surface du toit)", () => {
    for (const [choix, suite] of [["Couverture ardoise", /Quelle ardoise/], ["Couverture tuile", /Surface du toit/], ["Couverture zinc", /Surface du toit/], ["Couverture bac acier", /./]] as const) {
      const { e } = lire("Je dois refaire un toit", { "mot:toit": choix });
      expect(e.purchase.questions.some((x) => x.key.startsWith("mot:")), choix).toBe(false);
      expect(e.questions.some((x) => suite.test(x.text)), choix).toBe(true);
    }
  });
  it("l'habitude de l'entreprise ne répond jamais à la place de l'artisan sur ce choix", () => {
    const f = ficheDeLaDictee(ref, "Je dois refaire un toit");
    const e = calculerLaFiche(ref, f, { preferences: { params: { "mot:toit": { value: "Couverture tuile" } } } as never });
    expect(e.purchase.questions.find((x) => x.key === "mot:toit")?.text).toBe("Ton toit, tu le refais en quoi ?");
  });
  it("les mots vagues sont une donnée du métier ; un autre mot ou un nombre n'en est pas", () => {
    expect(ouvrageVagueDit("roofing", "Refaire ma toiture")).not.toBeNull();
    expect(ouvrageVagueDit("roofing", "Toit ardoise")).toBeNull();
    expect(ouvrageVagueDit("roofing", "Toit 90 m²")).toBeNull();
    expect(ouvrageVagueDit("plumbing", "Toit")).toBeNull();
  });
});

describe("L17 : la voix qui se reprend (« du zinc joint debout non pardon de la tuile »)", () => {
  const brut = "euh alors attends c'est pour la maison de ma belle-mère à Plérin euh du zinc joint debout non pardon de la tuile hp dix cent mètres carrés avec les liteaux voilà";
  it("le texte au propre de l'IA, sans le zinc retiré par l'artisan, est accepté", () => {
    expect(dicteePropreValide(brut, "Couverture tuile HP10, 100 m²\nLiteaux\nChantier à Plérin")).toBe(true);
  });
  it("un terme du métier vraiment perdu reste refusé", () => {
    expect(dicteePropreValide("couverture zinc joint debout 50 m2 avec un jambon", "Couverture tuile 50 m²")).toBe(false);
  });
  it("le code aussi retire ce que l'artisan reprend, jamais une mesure", () => {
    expect(sansCeQuiEstRepris(brut)).not.toMatch(/zinc/);
    expect(sansCeQuiEstRepris("gouttière zinc 12 m non pardon 14 m")).toMatch(/12 m/);
  });
  it("la liste : les tuiles HP10 et les liteaux calculés, aucune question de longueur", () => {
    const { e, liste } = lire("Couverture tuile HP10, 100 m²\nLiteaux\nChantier à Plérin");
    expect(nombre(ligne(liste, /^Tuiles HP10/))).toBeGreaterThan(1000);
    expect(nombre(ligne(liste, /^Liteaux/))).toBeGreaterThan(250);
    expect(e.questions.some((x) => /liteaux|longueur/i.test(x.text))).toBe(false);
  });
});

describe("L05 : « 2 pans 8 par 6 », les deux pans comptent", () => {
  it("« deux pans, longueur 8 m, largeur 6 m » (texte de l'IA) : 96 m², jamais un seul pan", () => {
    const { vue, liste } = lire("Couverture ardoise 32×22, deux pans, longueur 8 m, largeur 6 m\nCrochets inox\nGouttière zinc dév. 25, 16 m\n2 descentes\nChantier à Lannion");
    expect(vue.elements[0]?.quantite).toBe("96");
    const n = nombre(ligne(liste, /^Ardoises/));
    expect(Math.abs(n - 4164) / 4164).toBeLessThan(0.1);
  });
  it("sans pans dits, une longueur et une largeur restent un seul rectangle", () => {
    expect(lire("Couverture ardoise 32×22, longueur 8 m, largeur 6 m").vue.elements[0]?.quantite).toBe("48");
  });
});

describe("L13 : « sur volige sapin de 18 », la volige est dans la liste", () => {
  for (const texte of [
    "Couverture ardoise 32×22, surface 90 m², sur volige sapin de 18\nNoue zinc 6 m, je façonne\nGouttière demi-ronde zinc dév. 25, 12 m\nChantier à Lannion",
    "à Lannion toit ardoise 32 22 de 90 m2 sur volige sapin de 18, une noue zinc de 6 m je façonne, et 12 m de gouttière zinc demi-ronde de 25",
  ])
    it(`le support dit avec son épaisseur est une ligne à lui : ${texte.slice(0, 40)}…`, () => {
      const { vue, liste } = lire(texte);
      expect(vue.elements.map((x) => x.ouvrage)).toContain("voligeage");
      const v = nombre(ligne(liste, /^Voliges?/));
      expect(v).toBeGreaterThanOrEqual(90);
      expect(v).toBeLessThanOrEqual(100);
      expect(Math.abs(nombre(ligne(liste, /^Ardoises/)) - 4033) / 4033).toBeLessThan(0.1);
    });
  it("le support dit sans rien (« sur volige ») reste la façon de poser, jamais une ligne de plus", () => {
    const { vue, liste } = lire("Couverture ardoise 32×22, 90 m², sur volige");
    expect(vue.elements).toHaveLength(1);
    expect(ligne(liste, /^Volige/)).toBe("");
  });
  it("« Velux sur ardoise », « gouttière sur bandeau » ne changent pas", () => {
    expect(lire("2 Velux 78x98 sur ardoise").vue.elements).toHaveLength(1);
    expect(lire("Gouttière pendante zinc dév. 25 sur bandeau 13 m").vue.elements).toHaveLength(1);
  });
});

describe("A04 : « ajoute 2 descentes de gouttière de diamètre 80, de 3 m de haut »", () => {
  it("une descente de gouttière est une descente, avec son diamètre et sa hauteur : les tubes sortent", () => {
    const { vue, e, liste } = lire("2 descentes de gouttière de diamètre 80, de 3 m de haut");
    expect(vue.elements).toHaveLength(1);
    expect(vue.elements[0]?.ouvrage).toBe("descente");
    expect(ligne(liste, /^Tubes de descente/)).toMatch(/Ø80.*· 3/);
    expect(e.questions.some((x) => /hauteur/i.test(x.text))).toBe(false);
  });
  it("à la suite d'une gouttière, jamais rangée sous elle", () => {
    const { liste } = lire("Gouttière zinc dév. 25, 12 m\n2 descentes de gouttière zinc de diamètre 80, de 3 m de haut");
    expect(ligne(liste, /^Gouttière/)).toMatch(/· 4/);
    expect(ligne(liste, /^Tubes de descente/)).toMatch(/· 3/);
  });
});
