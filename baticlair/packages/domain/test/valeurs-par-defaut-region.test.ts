import { describe, expect, it } from "vitest";
import { calculerLaFiche, DEFAUTS_PAR_REGION_COUVERTURE, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer } from "../src/index.js";

// NOUVELLE RÈGLE (Greg, 6 décembre 2026) : MOINS DE QUESTIONS, DES VALEURS PAR DÉFAUT LOGIQUES. Une valeur qui découle du
// chantier n'est pas demandée : la valeur courante de la région, une ⓘ sur la ligne, un toucher pour la changer.
const ARDOISE: Record<string, EngineAnswer> = {
  "param:egout_compris": { value: "1", unit: "u" },
  "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" },
  "param:qualite_ardoise": { value: "1", unit: "u" },
  // Règle changée (Greg, 8 décembre 2026) : le rampant est une mesure, jamais une valeur par défaut ; ici répondu.
  "param:longueur_rampant": { value: "5.5", unit: "m" },
};
const GOUTTIERE: Record<string, EngineAnswer> = { "param:fixation_crochet": { value: "1", unit: "u" } };
const calc = (texte: string, donnees: Record<string, EngineAnswer>) => {
  const f = ficheDeLaDictee(ref, texte);
  return calculerLaFiche(ref, { ...f, donnees: { ...f.donnees, ...donnees } });
};
const hyp = (c: ReturnType<typeof calc>, cle: string) => c.purchase.assumptions?.find((a) => a.key === cle)?.value;
const ligne = (c: ReturnType<typeof calc>, re: RegExp) => c.purchase.toBuy.find((b) => re.test(b.label))!;

describe("valeurs par défaut logiques, réglées par région", () => {
  it("les valeurs vivent dans la fiche, par région ; seule la Bretagne est renseignée", () => {
    expect(DEFAUTS_PAR_REGION_COUVERTURE.map((r) => r.region)).toEqual(["bretagne"]);
    expect(DEFAUTS_PAR_REGION_COUVERTURE[0]!.departements).toEqual(["22", "29", "35", "56"]);
    expect(DEFAUTS_PAR_REGION_COUVERTURE[0]!.valeurs.pente!.value).toBe("45");
  });

  it("32×22 sans pente ni crochet : 45°, crochets calculés (10 cm), une ⓘ, aucune question sur la pente ni le crochet", () => {
    const c = calc("60 m² d'ardoise 32x22", ARDOISE);
    expect(c.questions).toEqual([]);
    expect(hyp(c, "param:pente")).toBe("45");
    expect(hyp(c, "param:longueur_crochet")).toBe("10");
    const crochets = ligne(c, /^Crochets d'ardoise inox à agrafe/);
    expect(crochets.label).toMatch(/longueur 10 cm/);
    expect(crochets.assumptionKeys).toContain("param:longueur_crochet");
  });

  it("pente changée à 35° : recouvrement, crochets et ardoises recalculés, sans rien redemander", () => {
    const avant = calc("60 m² d'ardoise 32x22", ARDOISE);
    const apres = calc("60 m² d'ardoise 32x22", { ...ARDOISE, "param:pente": { value: "35", unit: "°" } });
    expect(apres.questions).toEqual([]);
    expect(Number(hyp(apres, "derived:recouvrement"))).toBeGreaterThan(Number(hyp(avant, "derived:recouvrement")));
    expect(ligne(apres, /^Crochets d'ardoise inox à agrafe/).label).toMatch(/longueur 11 cm/);
    expect(ligne(apres, /^Ardoises/).quantity).not.toBe(ligne(avant, /^Ardoises/).quantity);
  });

  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir : « Mobiiz ne vérifie pas le chantier ») : avant, « Le devis dit 13 cm, le
  // calcul donne 10 cm. Je garde lequel ? » → le crochet écrit est pris tel quel, sans question.
  // RÈGLE CHANGÉE (Greg, 14 décembre 2026, devis D-2026-020 : « le moteur prend TOUJOURS le nombre au m² dans la table, à
  // partir du format et du crochet ») : avant, le pureau venait du recouvrement du DTU et ignorait le crochet écrit → le
  // nombre d'ardoises suit le crochet (table Cupa) : un crochet plus long, plus d'ardoises.
  it("le pureau se tire du format et du crochet ; un crochet écrit est pris tel quel, sans question de cohérence", () => {
    const c = calc("60 m² d'ardoise 32x22 avec crochets de 13", ARDOISE);
    expect(c.questions).toHaveLength(0);
    expect(c.purchase.questions.map((q) => q.question?.key)).not.toContain("param:longueur_crochet");
    expect(ligne(c, /^Crochets d'ardoise inox à agrafe/).label).toMatch(/longueur 13 cm/);
    const n = (q: string | null) => Number((q ?? "").replace(/\D/g, ""));
    expect(n(ligne(c, /^Ardoises/).quantity)).toBeGreaterThan(n(ligne(calc("60 m² d'ardoise 32x22", ARDOISE), /^Ardoises/).quantity));
    const garde = calc("60 m² d'ardoise 32x22 avec crochets de 13", { ...ARDOISE, "param:longueur_crochet": { value: "10", unit: "cm" } });
    expect(garde.questions).toEqual([]);
    expect(garde.purchase.questions.map((q) => q.question?.key)).not.toContain("param:longueur_crochet");
    expect(ligne(garde, /^Crochets d'ardoise inox à agrafe/).label).toMatch(/longueur 10 cm/);
    const siens = calc("60 m² d'ardoise 32x22 avec crochets de 13", { ...ARDOISE, "param:longueur_crochet": { value: "13", unit: "cm" } });
    expect(siens.questions).toEqual([]);
    expect(ligne(siens, /^Crochets d'ardoise inox à agrafe/).label).toMatch(/longueur 13 cm/);
  });

  it("un crochet écrit qui va avec le pureau : aucune question", () => {
    expect(calc("60 m² d'ardoise 32x22 avec crochets de 10", ARDOISE).questions).toEqual([]);
  });

  it("gouttière sans entraxe : un crochet tous les 50 cm, une ⓘ, aucune question", () => {
    const c = calc("18 mètres de gouttière zinc demi-ronde de 25 avec les crochets", GOUTTIERE);
    expect(c.questions).toEqual([]);
    expect(hyp(c, "param:espacement_crochets")).toBe("un tous les 50 cm");
    const crochets = ligne(c, /^Crochets de gouttière/);
    expect(crochets.quantity).toBe("37 pièces");
    expect(crochets.assumptionKeys).toContain("param:espacement_crochets");
  });

  it("passage à 40 cm : recalculé aussitôt", () => {
    const c = calc("18 mètres de gouttière zinc demi-ronde de 25 avec les crochets", { ...GOUTTIERE, "param:espacement_crochets": { value: "0.4", unit: "m" } });
    expect(c.questions).toEqual([]);
    expect(ligne(c, /^Crochets de gouttière/).quantity).toBe("46 pièces");
  });
});
