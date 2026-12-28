import { afterEach, describe, expect, it } from "vitest";
import { avecLEpaisseurDite, sansMatiereAjoutee, ROOFING_REFERENTIAL as ref, calculerLaFiche, controleFinal, dicteeAuPropre, ficheDeLaDictee, fixationsValides, FIXATIONS_DU_BOIS_DEPART, reglerLesFixationsDuBois } from "../src/index.js";

/**
 * LE TEST RÉEL DE GREG (26 décembre 2026, iPhone, terrasse en zinc à joint debout) : « Pattes : c'est quoi ? », « Habillage : c'est
 * quoi ? », 51 faîtières de tuile, des bandes porte-solin introuvables dans le PDF, des pointes de 28 pour une volige de 18.
 */
const jouer = (texte: string, donnees: Record<string, unknown> = {}) => {
  const f = ficheDeLaDictee(ref, texte.includes("\n") ? texte : dicteeAuPropre(ref, texte).texte);
  Object.assign(f.donnees, donnees);
  const e = calculerLaFiche(ref, f, { demanderLaCommune: true });
  return { f, e, liste: e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`), noms: e.purchase.toBuy.map((b) => b.label), questions: e.purchase.questions.map((q) => q.text) };
};
const GREG = `Couverture zinc joint debout, longueur 17 m, rampant 5 m
Gouttière demi-ronde zinc dév. 25, 17 m
Crochets de gouttière
Pattes
Volige 200×18 mm
Sortie de toit Ø 125
Pointes
6 m de bandes porte-solin
Habillage de rive sur la partie faîtage
Habillage de rive gauche
Descente avec un jeu de coudes
3 coudes
3 colliers
3 m de tuyau de descente`;
const REPONSES = { "mot:matiere habillage": "Zinc", "param:usage_sortie": { value: "2", unit: "u" }, "param:faconnage@couverture-zinc-joint-debout": { value: "1", unit: "u" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" }, "param:fixation_crochet": { value: "2", unit: "u" }, "suggestions:choisies": "aucune" };

describe("la session de Greg, rejouée telle quelle", () => {
  it("les questions : jamais « c'est quoi ? », une seule matière pour les habillages, les coudes jamais redemandés", () => {
    const { questions, e } = jouer(GREG);
    expect(questions.join(" ")).not.toMatch(/c'est quoi|coudes|combien de mètres/i);
    expect(questions.filter((q) => /habillage/i.test(q))).toEqual(["Habillage de rive : en quelle matière ?"]);
    expect(e.dejaComptes?.[0]?.texte).toMatch(/^Les pattes de joint debout sont déjà comptées : \d+ fixes, \d+ coulissantes\.$/);
  });
  it("la liste : tout ce qu'il a dit y est, rien d'inventé, même si l'entreprise avait « retiré » ces mots avant", () => {
    const f = ficheDeLaDictee(ref, GREG);
    Object.assign(f.donnees, REPONSES);
    const e = calculerLaFiche(ref, f, { demanderLaCommune: true, preferences: { params: { "mot:pattes": "retirer", "mot:habillage": "retirer" } } as never });
    expect(e.purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`)).toEqual([
      "Bobine zinc naturel 0,65 mm, largeur 650 mm · 155 ml",
      "Pattes coulissantes joint debout · 323 pièces",
      "Pattes fixes joint debout · 187 pièces",
      "Gouttière zinc demi-ronde dév. 25 · 5 longueurs de 4 m",
      "Crochets de gouttière bandeau dév. 25 · 35 pièces",
      "Voliges sapin 18×200 mm · 90 m²",
      "Platine zinc de sortie de toit Ø 125 · 1 pièce",
      "Chapeau de sortie de toit Ø 125 · 1 pièce",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm · 5 pièces",
      "Coudes de descente zinc Ø80 · 3 pièces",
      "Colliers de descente zinc Ø80 · 3 pièces",
      "Tubes de descente zinc Ø80 · 2 tubes de 2 m",
      "Pointes annelées 2,5 × 28 mm pour pattes de joint debout · 1 020 pièces",
      "Pointes 50 mm pour voliges 18 mm · 3 boîtes de 1 kg",
    ]);
    // Le PDF dit à quoi servent les feuilles : les bandes porte-solin et les habillages ne disparaissent plus.
    expect(e.purchase.toBuy.find((b) => /^Feuilles/.test(b.label))?.hypothesesNegoce?.join(" ")).toMatch(/pour bande porte-solin, habillage de rive .*quantité estimée/);
    expect(controleFinal(ref, f, e)).toEqual([]);
  });
});

describe("les mots du métier, d'abord grâce au chantier", () => {
  it("« 5,5 m d'habillage » : la virgule d'un nombre ne coupe jamais une ligne", () => {
    expect(ficheDeLaDictee(ref, "5,5 m d'habillage de rive zinc dév 25").lecture.lignes.map((l) => [l.designation, l.quantite])).toEqual([["Habillage de rive zinc dév 25", "5.5"]]);
  });
  it("banc à la vraie IA : « Noquets 10 » compte 10 pièces, « chevrons tous les 45 cm » n'est pas un article, « 0,65 » dit n'est jamais perdu", () => {
    expect(jouer("Couverture ardoise 32x22 Espagne 1er choix 60 m²\nNoquets 10").liste).toContain("Noquets · 10 pièces");
    const c = jouer("Couverture ardoise 32×22 Espagne 1er choix, 60 m²\nLiteaux 18×38\nChevrons tous les 45 cm\nPointes");
    expect(c.questions.join(" ")).not.toMatch(/chevrons/i);
    expect([...c.noms, ...c.e.purchase.toQuote.map((x) => x.label)].some((n) => /chevron/i.test(n))).toBe(false);
    expect(c.e.purchase.toBuy.find((b) => /^Pointes/.test(b.label))!.hypotheses![0]).toMatch(/chevrons tous les 45 cm$/);
    expect(avecLEpaisseurDite("zinc joint debout 40 m2, je façonne, 0,65", "Couverture zinc joint debout, 40 m², je façonne")).toBe("Couverture zinc joint debout 0,65 mm, 40 m², je façonne");
    expect(avecLEpaisseurDite("zinc 0,65", "Couverture zinc 0,65 mm")).toBe("Couverture zinc 0,65 mm");
  });
  it("banc à la vraie IA, second passage : les dauphins, les pans, la bobine et la matière jamais dite", () => {
    expect(jouer("Gouttière havraise zinc dév. 25, 18 m\n2 descentes zinc diamètre 80, 5 m\nJambon sur chaque descente\nDauphins en fonte").liste).toEqual(expect.arrayContaining([expect.stringMatching(/^Dauphins.* · 2 pièces$/), "Cuvette de descente · 2 pièces"]));
    const g02 = jouer("Couverture zinc joint debout 0,65 mm, deux pans, 50 m², rampant 5 m, je façonne tout\nPattes\nHabillages de rive zinc 0,65 mm\nJe façonne tout");
    expect(g02.questions).toEqual([]);
    expect(g02.liste).toContain("Feuilles zinc naturel 2 × 1 m, 0,65 mm · 4 pièces");
    expect(jouer("Terrasse zinc joint debout, rampant 3 m, largeur 4 m, bobine 650, je façonne\nChantier à Pleubian").noms.join(" ")).toMatch(/largeur 650 mm/);
    expect(jouer("Couverture ardoise 32×22 Espagne 1er choix, 60 m²\nLiteaux 18×38\nChevrons, tous les 45 cm\nPointes").questions.join(" ")).not.toMatch(/chevrons/i);
    expect(sansMatiereAjoutee("zinc joint debout, habillage de rive à gauche et à droite", "Couverture zinc joint debout\nHabillage de rive zinc 0,65 mm, à gauche et à droite")).toBe("Couverture zinc joint debout\nHabillage de rive, à gauche et à droite");
    expect(sansMatiereAjoutee("les habillages de rive en zinc", "Habillages de rive zinc")).toBe("Habillages de rive zinc");
  });
  it("banc à la vraie IA, troisième passage : un jambon par descente, les pans du bon toit, le toit déjà en place", () => {
    const t05 = jouer("Gouttière havraise zinc dév. 25, 18 m\n2 descentes zinc diamètre 80, 5 m\nUn jambon par descente\nDauphins en fonte");
    expect(t05.questions).toEqual([]);
    expect(t05.e.purchase.toBuy.filter((b) => /cuvette|jambon|dauphin/i.test(b.label)).map((b) => b.quantity)).toEqual(["2 pièces", "2 pièces"]);
    const deux = jouer("Gouttière havraise zinc dév. 25, 18 m\n2 descentes zinc diamètre 80, 5 m\n2 jambons\nDauphins en fonte");
    expect(deux.questions).toEqual([]);
    expect(deux.e.purchase.toBuy.find((b) => /cuvette|jambon/i.test(b.label))?.quantity).toBe("2 pièces");
    const t09 = jouer("au total la toiture les deux pans ça fait 120 m² en ardoise 30x20 et la petite terrasse en zinc joint debout elle fait 3 mètres de rampant par 4 mètres de largeur en bobine de 650 je façonne");
    expect(t09.liste.find((l) => /^Bobine/.test(l))).toMatch(/largeur 650 mm · 23 ml$/);
    expect(jouer("Tour de cheminée en zinc, le toit est en ardoise déjà en place\nJe façonne tout").liste).toEqual([expect.stringMatching(/^1 abergement de cheminée, dimensions à préciser/)]);
  });
  it("PVC ou alu : la ligne part avec sa longueur, jamais une gouttière ni une question de zinc", () => {
    expect(jouer("Couverture ardoise 32x22 Espagne 1er choix 60 m²\nHabillage PVC de rive 12 m").liste).toContain("Habillage PVC de rive · 12 ml");
    const { liste, questions } = jouer(GREG, { ...REPONSES, "mot:matiere habillage": "PVC" });
    expect(liste).toEqual(expect.arrayContaining(["Habillage de rive PVC sur la partie faîtage · 17 ml", "Habillage de rive PVC gauche · 5 ml"]));
    expect(questions).toEqual([]);
  });
  it("« 300 pattes » : le nombre de l'artisan remplace le calcul", () => {
    const { noms, liste } = jouer("zinc joint debout 60 m2 rampant 6 m, je façonne, 0,65, et 300 pattes");
    expect(liste).toContain("Pattes · 300 pièces");
    expect(noms.some((n) => /fixes|coulissantes/.test(n))).toBe(false);
  });
  it("un mot à plusieurs sens a ses boutons ; un article connu sans quantité, sa question ; un inconnu, une question claire", () => {
    const q = (t: string) => jouer(`Couverture ardoise 32x22 Espagne 1er choix 60 m²\n${t}`).e.purchase.questions.find((x) => /^mot:/.test(x.key.replace(/^engine:/, "")))!;
    expect(q("Pattes").question!.options!.map((o) => o.label)).toEqual(["Pattes de joint debout", "Pattes de gouttière", "Pattes à tasseau"]);
    expect(q("Noquets").text).toBe("Combien de noquets ?");
    expect(q("Rives à Noé avec entière").question!.options!.map((o) => o.label)).toEqual(["Oui, avec mes mots", "Non, pas dans la liste"]);
  });
  it("une réponse chiffrée est la quantité ; un bouton rouvre la bonne question", () => {
    const base = "Couverture ardoise 32x22 Espagne 1er choix 60 m²\n";
    expect(jouer(`${base}Noquets`, { "mot:noquets": "12" }).liste).toContain("Noquets · 12 pièces");
    expect(jouer(`${base}Pattes`, { "mot:pattes": "Pattes à souder pour gouttière" }).questions).toContain("Combien de pattes ?");
  });
  const MOTS = "pattes;pattes fixes;pattes coulissantes;pattes de gouttière;habillage;habillage de rive;bande de rive;bandes;solin;noquets;abergement de cheminée;chéneau;besace;couvre-joints;closoir;faîtière;arêtier;noue;crochets;tasseaux;volige;liteaux;contre-liteaux;écran;naissance;talons;moignon;dauphin;crapaudine;bavette;membron;coulisseaux;équerres;chatières;tabatière;gargouille;boîte à eau;cuvette;colliers;coudes;pointes;clous;étain;mastic;natte;platine;chapeau;bandeau;planche de rive;closoire;nokets;crapodine".split(";");
  it.each(["Couverture zinc joint debout, longueur 10 m, rampant 5 m", "Couverture ardoise 32x22 Espagne 1er choix 60 m²", "Gouttière zinc demi-ronde dév 25, 12 m"])("aucun mot du couvreur n'est demandé « c'est quoi ? » ni perdu : %s", { timeout: 60_000 }, (chantier) => {
    for (const mot of MOTS) {
      const { e, questions } = jouer(`${chantier}\n${mot.charAt(0).toUpperCase()}${mot.slice(1)}`);
      expect(questions.join(" "), mot).not.toMatch(/c'est quoi|je l'ajoute/);
      expect(e.purchase.demandesPerdues, mot).toBeUndefined();
    }
  });
});

describe("les pointes suivent le bois qu'elles fixent", () => {
  afterEach(() => reglerLesFixationsDuBois(null));
  const pointes = (t: string, d: Record<string, unknown> = {}) => jouer(t, { "suggestions:choisies": "aucune", ...d }).e.purchase.toBuy.filter((b) => /^Pointes/.test(b.label));
  it.each([
    ["Liteaux 18x40 300 ml\nPointes", "Pointes 50 mm pour liteaux 18×40", "1 boîte de 1 kg", /^500 pointes utiles : une à chaque croisement, chevrons tous les 60 cm, par défaut/],
    ["Liteaux 27x40 300 ml, chevrons tous les 50 cm\nPointes", "Pointes 70 mm pour liteaux 27×40", "3 boîtes de 1 kg", /^600 pointes utiles : une à chaque croisement, chevrons tous les 50 cm$/],
    ["Volige 18x200 42 m²\nPointes", "Pointes 50 mm pour voliges 18 mm", "2 boîtes de 1 kg", /^715 pointes utiles : 2 par volige à chaque chevron/],
    ["Contre-liteaux 27x40 90 ml\nPointes", "Pointes 70 mm pour contre-liteaux 27×40", "2 boîtes de 1 kg", /^300 pointes utiles : une tous les 30 cm/],
  ])("%s", (dit, nom, quantite, compte) => {
    const p = pointes(dit);
    expect(p.map((b) => [b.label, b.quantity])).toEqual([[nom, quantite]]);
    expect(p[0]!.hypotheses![0]).toMatch(compte);
  });
  it("une épaisseur sans règle : à préciser avec le négoce, jamais une longueur inventée ; l'épaisseur écrite reste sur la volige", () => {
    const { noms } = jouer("Volige 22x200 50 m²\nPointes");
    expect(noms).toEqual(["Voliges sapin 22×200 mm", "Pointes pour voliges 22 mm, longueur à préciser avec ton négoce"]);
  });
  it("l'entraxe se change d'un toucher, la table se règle dans l'admin", () => {
    expect(pointes("Liteaux 27x40 300 ml\nPointes", { "param:entraxe_supports": { value: "45", unit: "cm" } })[0]!.hypotheses![0]).toMatch(/^667 pointes utiles/);
    reglerLesFixationsDuBois([...FIXATIONS_DU_BOIS_DEPART, { piece: "volige", epaisseur: 22, longueur: 60, parKg: 335 }]);
    expect(pointes("Volige 22x200 50 m²\nPointes")[0]!.label).toBe("Pointes 60 mm pour voliges 22 mm");
    expect(fixationsValides([{ piece: "liteau", epaisseur: 27, longueur: 20, parKg: 230 }])).toBeNull();
    expect(fixationsValides([...FIXATIONS_DU_BOIS_DEPART])).toHaveLength(4);
  });
  it("ses pointes à lui, avec leur taille : jamais proposées en plus", () => {
    expect(jouer("Liteaux 27x38 200 ml\n2 kg de pointes inox 2,8x40").liste).toContain("Pointes inox 2,8x40 · 2 kg");
    expect(jouer("Liteaux 27x38 200 ml\n2 kg de pointes inox 2,8x40").e.suggestions.filter((s) => /^Pointes/.test(s.label))).toEqual([]);
  });
  it("non dites : une case déjà comptée, jamais d'office", () => {
    const { e, noms } = jouer("Couverture tuiles HP10 100 m²\nLiteaux 27x40\nContre-liteaux 27x40");
    expect(noms.some((n) => /^Pointes/.test(n))).toBe(false);
    expect(e.suggestions.filter((s) => /^Pointes/.test(s.label)).map((s) => s.label)).toEqual(["Pointes pour liteaux", "Pointes pour contre-liteaux"]);
  });
});

describe("rien de demandé ne se perd", () => {
  it("un article demandé absent de la liste est signalé avant l'envoi, avec ses deux boutons", () => {
    const { f, e } = jouer("Couverture ardoise 32x22 Espagne 1er choix 60 m²\nBandes porte-solin zinc 6 m", { "param:faconnage": { value: "1", unit: "u" } });
    const perdue = { ...e, purchase: { ...e.purchase, demandesPerdues: [{ ref: "voix:2", mots: "Bandes porte-solin zinc" }] } };
    const p = controleFinal(ref, f, perdue).find((x) => x.code === "demande_perdue")!;
    expect(p.doute.question).toBe("Tu as demandé « Bandes porte-solin zinc » : ce n'est pas dans ta liste. Je l'ajoute ?");
    f.donnees["controle:perdu:voix:2"] = "ajouter";
    expect(controleFinal(ref, f, perdue).some((x) => x.code === "demande_perdue")).toBe(false);
    expect(calculerLaFiche(ref, f).purchase.toBuy.map((b) => `${b.label} · ${b.quantity}`)).toContain("Bandes porte-solin zinc · 6 ml");
  });
  it("sans longueur, la bande porte-solin la demande", () => {
    expect(jouer("Couverture ardoise 32x22 Espagne 1er choix 60 m²\nBandes porte-solin zinc").questions.join(" ")).toMatch(/longueur|mètres/i);
  });
});
