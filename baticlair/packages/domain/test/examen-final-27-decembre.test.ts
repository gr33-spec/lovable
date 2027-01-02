import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { appliquerLesGestes, calculerLaFiche, demandeUnControle, ficheVide, gesteLu, laisserLaCase, piecesEnAttente, prochaineQuestion, refermer, toutLaisser, PHRASE_SANS_CONTROLE, ROOFING_REFERENTIAL as REF, tableauDuChantier, type FicheDeChantier } from "../src/index.js";

/**
 * L'EXAMEN FINAL DU QUANTITATIF (Greg, 27 décembre 2026) : cinq dictées réelles de couvreurs, mot pour mot. Les gestes sont ceux que le
 * cerveau a VRAIMENT rendus à la vraie IA (run 52176054301, `examen-final/gestes-du-cerveau.json`) ; l'artisan simulé répond « je sais
 * pas » à tout. Chaque défaut prouvé par le vérificateur indépendant est figé ici (`docs/examen-final-2026-12-27.md`).
 */
const CAS = JSON.parse(readFileSync(new URL("./examen-final/gestes-du-cerveau.json", import.meta.url), "utf8")) as Record<string, { dit: string; gestes: object[] }>;
/** Le second passage à la vraie IA (run 52197609830) : les mêmes dictées, rendues avec d'autres mots par le cerveau. */
const CAS2 = JSON.parse(readFileSync(new URL("./examen-final/gestes-du-cerveau-2.json", import.meta.url), "utf8")) as Record<string, { dit: string; gestes: object[] }>;
/** Le troisième passage (run 52204710515). */
const CAS3 = JSON.parse(readFileSync(new URL("./examen-final/gestes-du-cerveau-3.json", import.meta.url), "utf8")) as Record<string, { dit: string; gestes: object[] }>;
/** Le quatrième passage (run 52210242866). */
const CAS4 = JSON.parse(readFileSync(new URL("./examen-final/gestes-du-cerveau-4.json", import.meta.url), "utf8")) as Record<string, { dit: string; gestes: object[] }>;
const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true }) as never;
function jouer(id: string, cas = CAS) {
  const c = cas[id]!;
  // Le premier passage garde les gestes bruts du cerveau, le second ceux que le serveur a déjà lus.
  const gestes = c.gestes.map((g) => ((g as { article?: unknown }).article && typeof (g as { article?: unknown }).article === "object" ? (g as never) : gesteLu(g)!)).filter(Boolean);
  const premier = appliquerLesGestes(REF, ficheVide("roofing"), gestes, { dit: c.dit, calculer, phrase: c.dit });
  let fiche = premier.fiche;
  const questions: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const q = prochaineQuestion(REF, fiche, calculer(fiche), calculer);
    if (!q) break;
    questions.push(q.texte);
    fiche = laisserLaCase(fiche, q.cle);
  }
  fiche = refermer(REF, toutLaisser(REF, fiche, calculer(fiche)), calculer(fiche));
  const ecran = calculer(fiche) as ReturnType<typeof calculerLaFiche>;
  const tableau = tableauDuChantier(REF, fiche, ecran as never);
  const liste = tableau.map((l) => `${l.nom} = ${(l.quantite ?? "?").replace(/\s/g, " ")}`);
  const info = (motif: RegExp) => (ecran.purchase.toBuy.find((b) => motif.test(b.label))?.hypotheses ?? []).join(" | ");
  return { liste, texte: liste.join("\n"), questions, info, dit: c.dit, doute: premier.doute };
}

describe("examen final, test 1 : tuiles plates", () => {
  const r = jouer("E01");
  it("13,50 m retenu, 140,4 m² (et non les « 140 » dits en arrondissant), Velux retirés", () => {
    expect(r.info(/^Tuiles plates/)).toMatch(/2 Velux MK04 : −1,53 m²/);
    expect(r.texte).toMatch(/^Tuiles plates 17×27 = 9 158 pièces$/m);
  });
  it("« laisse les rives à confirmer » : la ligne reste, sans quantité, et ne se propose pas dans les oublis", () => {
    expect(r.texte).toMatch(/^Rives \(à confirmer\) = \?$/m);
    expect(r.texte).not.toMatch(/Tuiles de rive.*\d/);
    expect(r.questions.join(" ")).not.toMatch(/tuiles de rive/i);
  });
  it("les pointes des liteaux ET des contre-liteaux, en 70 mm pour du 27", () => {
    expect(r.texte).toMatch(/^Pointes 70 mm pour liteaux 27×40 = \d+ boîtes de 1 kg$/m);
    expect(r.texte).toMatch(/^Pointes 70 mm pour contre-liteaux 27×40 = \d+ boîtes de 1 kg$/m);
  });
  it("gouttières 2 × 13,50 m, deux descentes de 3,50 m, crochets, colliers, coudes, naissances ; aucune question sur la pente", () => {
    expect(r.texte).toMatch(/^Gouttière zinc demi-ronde dév\. 25 = 8 longueurs de 4 m$/m);
    expect(r.texte).toMatch(/^Tubes de descente zinc Ø80, longueur 2 m = 4 tubes de 2 m$/m);
    expect(r.texte).toMatch(/^Crochets de gouttière.* = 56 pièces$/m);
    expect(r.texte).toMatch(/^Naissances.* = 2 pièces$/m);
    expect(r.questions.join(" ")).not.toMatch(/pente|exposition|zone/i);
  });
});

describe("examen final, test 2 : ardoises naturelles", () => {
  const r = jouer("E02");
  it("« mets-la en attente, je te confirmerai » : la noue n'est jamais demandée", () => {
    expect(piecesEnAttente(r.dit)).toEqual(["noue"]);
    expect(r.questions.join(" ")).not.toMatch(/noue/i);
    expect(r.texte).toMatch(/^Noue zinc \(à confirmer\) = \?$/m);
  });
  it("« les chevrons sont tous les cinquante centimètres », oublié par le cerveau, est relu dans ses mots", () => {
    expect(r.texte).toMatch(/^Contre-liteaux 27×40 = 430 m$/m);
    expect(r.info(/^Pointes 50 mm pour liteaux/)).toMatch(/chevrons tous les 50 cm$/);
  });
  it("le faîtage en terre cuite compte une fois ; les rives font 4 rampants de 6,10 m (et non de 6 m)", () => {
    expect(r.liste.filter((l) => /^Fa[iî]ti[èe]res/.test(l))).toEqual(["Faîtières = 51 pièces"]);
    expect(r.texte).toMatch(/^Bande de rive zinc.* = 13 longueurs de 2 m$/m);
    expect(r.texte).not.toMatch(/^Souche/m);
  });
});

describe("examen final, test 3 : tuiles mécaniques sans modèle", () => {
  const r = jouer("E03");
  it("le modèle se demande une fois ; sans lui, rien n'est chiffré ni affiché en « 110 m² » à la place d'un nombre", () => {
    // Vérificateur (2 janvier 2027, E03) : il a dit « j'ai pas encore choisi la marque ni le modèle » : le modèle ne se demande plus
    // (avant : une fois). La ligne reste « à préciser », sans nombre.
    expect(r.questions.filter((q) => /mod[èe]le de tuile/i.test(q))).toHaveLength(0);
    expect(r.texte).toMatch(/^Tuiles de rive gauches = \?$/m);
    expect(r.texte).not.toMatch(/\((?:Tuiles|Liteaux)\)/);
    // Vérificateur (2 janvier 2027, D12) : la ligne des tuiles non plus ne porte pas la surface du toit à la place d'un nombre.
    expect(r.liste.filter((l) => /110 m²/.test(l))).toEqual([]);
    expect(r.liste).toContain("Tuiles = ?");
    expect(r.liste.filter((l) => /^Tuiles de rive = /.test(l) || /^Fixation des tuiles/.test(l))).toEqual([]);
  });
  it("zinc demi-rond (pas PVC), 2 × 10 m, deux descentes de 3 m, 6 colliers, 4 coudes", () => {
    expect(r.texte).not.toMatch(/PVC/);
    expect(r.texte).toMatch(/^Gouttière zinc demi-ronde dév\. 25 = 6 longueurs de 4 m$/m);
    expect(r.texte).toMatch(/^Tubes de descente.* = 3 tubes de 2 m$/m);
    expect(r.texte).toMatch(/^Colliers de descente.* = 6 pièces$/m);
    expect(r.texte).toMatch(/^Coudes de descente.* = 4 pièces$/m);
  });
});

describe("examen final, test 4 : zinc à joint debout", () => {
  const r = jouer("E04");
  it("« trois pointes par volige à chaque appui » : sa consigne, pas les 2 par défaut ; elle ne reste pas dans le nom de la volige", () => {
    expect(r.info(/^Pointes 50 mm pour voliges/)).toMatch(/^2 143 pointes utiles : 3 par volige à chaque chevron, comme tu l'as dit, chevrons tous les 60 cm$/);
    expect(r.texte).toMatch(/^Pointes 50 mm pour voliges 18 mm = 5 boîtes de 1 kg$/m);
    expect(r.texte).toMatch(/^Volige sapin 18x200 = 90 m²$/m);
  });
  it("« les bobines » : il profile lui-même, en 650 dit ; ni bacs ni ligne « Bobines ? » en plus ; pas de faîtage", () => {
    expect(r.texte).toMatch(/^Bobine zinc naturel 0,65 mm, largeur 650 mm = 155 m$/m);
    expect(r.texte).not.toMatch(/^Bacs|^Bobines|fa[iî]t/im);
    expect(r.info(/^Bobine zinc/)).not.toMatch(/par défaut/);
    expect(r.questions.join(" ")).not.toMatch(/façonnes tes bacs/i);
  });
  it("pattes, égout, porte-solin, gouttière, descente : comme le vérificateur", () => {
    expect(r.texte).toMatch(/^Pattes coulissantes joint debout = 323 pièces$/m);
    expect(r.texte).toMatch(/^Pattes fixes joint debout = 187 pièces$/m);
    expect(r.texte).toMatch(/^Bandes porte-solin.* = 3 pièces$/m);
    expect(r.texte).toMatch(/^Gouttière zinc demi-ronde dév\. 25 = 5 longueurs de 4 m$/m);
    expect(r.texte).toMatch(/^Colliers de descente.* = 3 pièces$/m);
    expect(r.texte).toMatch(/^Coudes de descente.* = 3 pièces$/m);
  });
});

describe("examen final, test 5 : zinc à tasseaux", () => {
  const r = jouer("E05");
  it("rampant 4,20 m (et non 4 m) : 14 bacs, 61 m de bande, 15 tasseaux de 4,20 m", () => {
    expect(r.texte).toMatch(/^Bobine zinc naturel 0,65 mm, largeur 650 mm = 61 m$/m);
    expect(r.texte).toMatch(/^Tasseaux bois.* = 63 m$/m);
    expect(r.texte).not.toMatch(/joint debout/i);
  });
  it("la volige couvre le toit, sans question ; un seul raccord, jamais « compatible » sur parole", () => {
    expect(r.questions.join(" ")).not.toMatch(/volige/i);
    expect(r.texte).toMatch(/^Voliges sapin 18 mm = 38 m²$/m);
    expect(r.texte).toMatch(/^Pointes 50 mm pour voliges 18 mm = \d boîtes de 1 kg$/m);
    expect(r.texte).not.toMatch(/compatible/i);
    expect(r.liste.filter((l) => /raccord|profil[ée]s de dormant/i.test(l))).toHaveLength(1);
  });
  it("« si la pente pose problème, tu me le dis » : une phrase neutre, sans le mot pente, et la liste sort", () => {
    expect(demandeUnControle(r.dit)).toBe(true);
    expect(demandeUnControle("la pente, on doit être à quarante-cinq degrés à peu près")).toBe(false);
    expect(PHRASE_SANS_CONTROLE).not.toMatch(/pente|DTU/i);
    expect(r.liste.length).toBeGreaterThan(8);
  });
});

describe("examen final, second passage : les mêmes dictées, dites autrement par le cerveau", () => {
  it("test 1 : « fenêtres avec raccords tuiles plates », puis des contre-liteaux : le raccord EDP, sans question", () => {
    const r = jouer("E01", CAS2);
    expect(r.texte).toMatch(/^Raccords d'étanchéité pour tuiles plates \(type EDP\), MK04 \(78 × 98\) = 2 pièces$/m);
    expect(r.questions.join(" ")).not.toMatch(/raccord/i);
  });
  it("test 2 : « la noue : 4 m ou 5 m ? » ne se demande pas sur une pièce mise en attente", () => {
    const r = jouer("E02", CAS2);
    expect(r.doute).toBeNull();
    expect(r.texte).toMatch(/^Noue zinc \(à confirmer\) = \?$/m);
  });
  it("test 4 : « Bobines de zinc naturel développé 650 épaisseur 0,65 » : la bobine, sans bacs ni ligne en plus", () => {
    const r = jouer("E04", CAS2);
    expect(r.texte).toMatch(/^Bobine zinc naturel 0,65 mm, largeur 650 mm = 155 m$/m);
    expect(r.texte).not.toMatch(/^Bacs|^Bobines/m);
  });
  it("test 5 : « Couverture zinc naturel 0,65 à tasseaux » reste des tasseaux ; rive « (autre côté) » ; la pente n'est pas une ligne", () => {
    const r = jouer("E05", CAS2);
    expect(r.texte).not.toMatch(/joint debout|contr[ôo]ler|pente/i);
    expect(r.texte).toMatch(/^Bobine zinc naturel 0,65 mm, largeur 650 mm = 61 m$/m);
    expect(r.texte).toMatch(/^Tasseaux bois.* = 63 m$/m);
    expect(r.liste.filter((l) => /^Rive zinc/.test(l))).toEqual(["Rive zinc, zinc naturel 0,65 mm, dév. 33 cm = 5 longueurs de 2 m"]);
    expect(r.texte).toMatch(/^Solin zinc.* = 5 longueurs de 2 m$/m);
    expect(r.questions.join(" ")).not.toMatch(/tasseaux|couvre-joints|bacs/i);
  });
});

describe("examen final, troisième passage", () => {
  it("test 2 : « Souche de cheminée à mesurer » n'est pas une ligne de plus à côté de l'abergement", () => {
    expect(jouer("E02", CAS3).texte).not.toMatch(/^Souche/m);
  });
  it("test 3 : « Faîtières » sans longueur sur un toit de 10 m à deux pans : 10 m de faîtage, jamais demandé", () => {
    const r = jouer("E03", CAS3);
    expect(r.questions.join(" ")).not.toMatch(/fa[iî]tage/i);
    expect(r.texte).toMatch(/^Faîtières = 30 pièces$/m);
  });
  it("test 4 : « Pointes pour volige, 3 par appui, fermettes espacées de 60 cm » : les pointes de volige, en 50 mm", () => {
    const r = jouer("E04", CAS3);
    expect(r.texte).toMatch(/^Pointes 50 mm pour voliges 18 mm = 5 boîtes de 1 kg$/m);
    expect(r.texte).not.toMatch(/pattes de joint debout volige/);
  });
  it("test 5 : le cerveau ne rend que le raccord du Velux : la fenêtre dite n'est pas perdue", () => {
    const r = jouer("E05", CAS3);
    expect(r.texte).toMatch(/^Fenêtre de toit 78x118 = 1 pièce$/m);
    expect(r.liste.filter((l) => /raccord|profil[ée]s de dormant/i.test(l))).toHaveLength(1);
  });
});

describe("examen final, quatrième passage", () => {
  it("test 1 : « Écran de sous-toiture HPV, 140 m² » ne fait pas redemander la surface du toit", () => {
    const r = jouer("E01", CAS4);
    expect(r.questions.join(" ")).not.toMatch(/surface/i);
    expect(r.texte).toMatch(/^Tuiles plates 17×27 = 9 158 pièces$/m);
    expect(r.texte).toMatch(/^Contre-liteaux 27×40 = 244 m$/m);
    expect(r.texte).toMatch(/^Pointes 70 mm pour contre-liteaux 27×40 = 4 boîtes de 1 kg$/m);
  });
  it("test 4 : « les bobines » dites mais pas rendues par le cerveau, « Un seul versant », « 3 par volige à chaque appui »", () => {
    const r = jouer("E04", CAS4);
    expect(r.texte).toMatch(/^Bobine zinc naturel 0,65 mm, largeur 650 mm = 155 m$/m);
    expect(r.texte).not.toMatch(/^Bacs|versant/m);
    expect(r.texte).toMatch(/^Pointes 50 mm pour voliges 18 mm = 5 boîtes de 1 kg$/m);
    expect(r.questions.join(" ")).not.toMatch(/façonnes tes bacs/i);
  });
  it("test 5 : « Rive zinc côté gauche » et « côté droit » : une seule rive, les deux côtés", () => {
    const r = jouer("E05", CAS4);
    expect(r.liste.filter((l) => /^Rive zinc/.test(l))).toEqual(["Rive zinc, zinc naturel 0,65 mm, dév. 33 cm = 5 longueurs de 2 m"]);
  });
});
