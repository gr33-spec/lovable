import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  appliquerALaFiche,
  appliquerLesGestes,
  calculerLaFiche,
  casesVides,
  ecranDeLecture,
  fusionnerLaPiece,
  gesteLu,
  lectureDeDevisPropre,
  lectureRecaleeSurLesLignes,
  LIGNE_ILLISIBLE,
  ROOFING_REFERENTIAL as REF,
  sansLesMetiersFermes,
  vueDeLaFiche,
  type FicheDeChantier,
} from "../src/index.js";
import type { LectureDevis } from "../src/lecture/lecture.js";

/**
 * LE QUANTITATIF AVEC UN DEVIS (passe avant lancement, 1er janvier 2027) : les « devis difficiles » du banc (D01 à D20) et
 * trois cas historiques (P06, P12, P13). Chaque cause corrigée est figée ici avec la lecture RÉELLEMENT rendue par le lecteur
 * du banc (`vraie-ia/passe-lancement-devis.jsonl` : les lignes envoyées et la lecture, décodée comme le fait le serveur),
 * passée par la même chaîne que le serveur : métiers fermés, devis remis au propre, recalage sur les lignes, moteur.
 */
type Cas = { cas: string; lines: { designation: string; quantity: string | null; unit: string | null }[]; lecture: LectureDevis };
const CAS: Cas[] = readFileSync(new URL("./vraie-ia/passe-lancement-devis.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l) as Cas);
const OUVERTS = ["roofing"];
const lue = (cas: string): LectureDevis => {
  const c = CAS.find((x) => x.cas === cas);
  if (!c) throw new Error(`cas absent : ${cas}`);
  const propre = lectureDeDevisPropre(sansLesMetiersFermes(c.lecture, OUVERTS), OUVERTS);
  const calee = c.lines.length ? lectureRecaleeSurLesLignes(propre, c.lines) : propre;
  if (!calee) throw new Error(`lecture non recalée : ${cas}`);
  return lectureDeDevisPropre(calee, OUVERTS);
};
type Reponses = Record<string, { value: string; unit: string }>;
const ecran = (l: LectureDevis, answers: Reponses = {}) => ecranDeLecture({ ref: REF, lecture: l, demanderLaCommune: true, answers });
const liste = (e: ReturnType<typeof ecranDeLecture>) => [...e.purchase.toBuy.map((b) => ({ nom: b.label, q: b.quantity })), ...e.purchase.toQuote.map((b) => ({ nom: b.label, q: b.measure ?? null }))];
const noms = (e: ReturnType<typeof ecranDeLecture>) => liste(e).map((x) => x.nom);
const ligne = (e: ReturnType<typeof ecranDeLecture>, motif: RegExp) => liste(e).find((x) => motif.test(x.nom));
const FACONNE = { "param:faconnage@pieces-pliees": { value: "1", unit: "u" } };
const TOUT_FAIT = { "param:faconnage@pieces-pliees": { value: "2", unit: "u" } };

describe("devis difficiles : la mise en page d'un devis n'est jamais un article", () => {
  it.each(["D02", "D03", "D04"])("%s : ni titre de partie, ni page, ni report, ni sous-total, ni total dans la liste", (cas) => {
    const n = noms(ecran(lue(cas)));
    expect(n.filter((x) => /\bpage\b|report|sous-total|total|montant|tva\b|net à payer|€/i.test(x))).toEqual([]);
    expect(n.filter((x) => /^\d+\.\s+\p{Lu}{3,}|^(?:lot\s+)?[A-Z]$|^\p{Lu}[\p{Lu}\s'’-]{5,}$/u.test(x))).toEqual([]);
    expect(n.filter((x) => /échafaud|dépose|benne|bâchage|nettoyage|déplacement|main.d.œuvre/i.test(x))).toEqual([]);
  });
  it("D02 : 31 lignes sur deux pages donnent la couverture, la zinguerie et rien d'autre ; « PM » ne commande aucun chevron", () => {
    const e = ecran(lue("D02"), TOUT_FAIT);
    expect(ligne(e, /^Tuiles HP10/)!.q).toBe("1 710 pièces");
    expect(ligne(e, /^Faîtières/)!.q).toBe("37 pièces");
    expect(ligne(e, /^Gouttière zinc/)!.q).toBe("8 longueurs de 4 m");
    expect(ligne(e, /^Descentes zinc/)!.q).toBe("6 tubes de 2 m");
    expect(noms(e).filter((x) => /chevron|charpente|traitement/i.test(x))).toEqual([]);
  });
});

describe("devis difficiles : une désignation coupée sur plusieurs lignes est recollée", () => {
  it("D05 : le modèle de tuile, le code du Velux et son raccord écrits sur les lignes de suite", () => {
    const e = ecran(lue("D05"));
    expect(ligne(e, /^Tuiles HP10/)!.q).toBe("1 063 pièces");
    // La fenêtre ne redit pas le raccord que le calcul sort sur sa propre ligne.
    expect(ligne(e, /^Fenêtres de toit/)).toEqual({ nom: "Fenêtres de toit VELUX GGL SK06 (114x118), finition confort", q: "3 pièces" });
    expect(ligne(e, /^Raccords/)).toEqual({ nom: "Raccords d'étanchéité pour tuiles (type EDW), SK06 (114 × 118)", q: "3 pièces" });
    // Jamais une ligne faite d'un bout de désignation.
    // (Vérificateur, 2 janvier 2027 : les colliers écrits « compris colliers à embase et coudes » restent, sous leur nom ; le bout de
    // désignation « colliers à embase et … », lui, ne fait toujours pas une ligne : même motif que l'interdit du banc.)
    expect(noms(e).filter((x) => /^(?:modèle|à sec|GGL|d.étanchéité|colliers à embase et|naissances, talons)/i.test(x))).toEqual([]);
    expect(e.purchase.questions.map((q) => q.question?.key)).toEqual([]);
  });
});

describe("devis difficiles : forfait, ensemble, lot et « PM » ne sont jamais une quantité", () => {
  it("D09 : « 1 forfait » n'est pas « 1 ardoise », « PM » ne commande rien, la surface du remaniage ne se demande pas", () => {
    const l = lue("D09");
    const e = ecran(l);
    expect(ligne(e, /^Ardoises/)!.q).toBeNull();
    expect(ligne(e, /^Liteaux/)!.q).toBeNull();
    expect(ligne(e, /^Mortier/)!.q).toBeNull();
    expect(ligne(e, /^Gouttière zinc/)!.q).toBe("4 longueurs de 4 m");
    expect(noms(e).filter((x) => /^chevrons?|démoussage|révision|sécurité|remise en état|\bPM\b/i.test(x))).toEqual([]);
    const fiche: FicheDeChantier = { lecture: l, donnees: {} };
    const vides = casesVides(REF, fiche, calculerLaFiche(REF, fiche, { demanderLaCommune: true }));
    expect(vides.filter((q) => /surface/i.test(q.texte))).toEqual([]);
  });
  it("D10 : « Ventilation : chatières | PM » reste une ligne sans nombre, jamais des chatières comptées sur le toit", () => {
    const l = lue("D10");
    expect(l.lignes.find((x) => /chatières/.test(x.designation))).toMatchObject({ pourMemoire: true, quantite: null });
    const e = ecran(l);
    expect(ligne(e, /^Chatières/)).toEqual({ nom: "Chatières", q: null });
    expect(ligne(e, /^Tuiles HP10/)!.q).toBe("867 pièces");
    for (const m of [/^Faîtières/, /^Tuiles de rive droites/, /^Tuiles de rive gauches/, /^Gouttières/, /^Descentes/]) expect(ligne(e, m)!.q).toBeNull();
    expect(noms(e).filter((x) => /selon existant|déplacement|\bPM\b/i.test(x))).toEqual([]);
  });
  it("le « PM » survit à l'enregistrement de la lecture (relue depuis la base)", () => {
    const l = lue("D10");
    const relue = JSON.parse(JSON.stringify(l)) as LectureDevis;
    expect(ligne(ecran(relue), /^Chatières/)!.q).toBeNull();
  });
});

describe("devis difficiles : ce qui est illisible est signalé, jamais deviné", () => {
  it("D11 : « Velux GGL ?K0? » sans taille devinée, « ??? zinc dév ?? » gardée et signalée, aucun « ? » dans un nom", () => {
    const e = ecran(lue("D11"));
    expect(noms(e).filter((x) => x.includes("?"))).toEqual([]);
    expect(ligne(e, /^Velux/)).toEqual({ nom: "Velux GGL (à vérifier sur ton devis)", q: "1 pièce" });
    const illisible = e.purchase.toQuote.find((b) => /zinc dév/i.test(b.label))!;
    expect(illisible.label).toBe("Zinc dév (à vérifier sur ton devis)");
    expect(illisible.reason).toBe(LIGNE_ILLISIBLE);
    // Ni nom deviné pour la pièce de zinc, ni code ou taille de fenêtre devinés, ni longueur de gouttière.
    expect(noms(e).filter((x) => /^(?:noues?|rives?|solins?|chéneaux?|bandes?)\b/i.test(x))).toEqual([]);
    expect(noms(e).filter((x) => /\b[CFMPSU]K\s?\d{2}\b|\b(?:55|78|94|114|134)\s?[x×]\s?\d{2,3}\b/.test(x))).toEqual([]);
    expect(ligne(e, /^Gouttière/)!.q).toBeNull();
    expect(ligne(e, /^Raccords/)!.nom).toBe("Raccords d'étanchéité pour ardoises (type EDL)");
  });
});

describe("devis difficiles : des notes manuscrites se lisent comme elles sont écrites", () => {
  it("D13 : la commune seule sur sa ligne n'est pas un article ; « 1 boite crochets gout » = Crochets de gouttière, 1 boîte", () => {
    const l = lue("D13");
    expect(l.contexte).toMatchObject({ ville: "Paimpol" });
    const e = ecran(l);
    expect(noms(e).filter((x) => /paimpol/i.test(x))).toEqual([]);
    expect(ligne(e, /^Crochets/)).toEqual({ nom: "Crochets de gouttière", q: "1 boîte" });
    expect(ligne(e, /^Gouttière/)!.q).toBe("4 longueurs de 4 m");
    expect(ligne(e, /^Descentes/)!.q).toBe("3 tubes de 2 m");
    expect(ligne(e, /^Coudes/)!.q).toBe("4 pièces");
    expect(ligne(e, /^Naissances/)!.q).toBe("2 pièces");
    expect(noms(e).filter((x) => /^(?:gout|desc|naiss)\b|^\d/i.test(x))).toEqual([]);
  });
  it("D14 : « 2 velux 78x98 + raccords » : deux fenêtres et leurs deux raccords (« velux » n'est pas un raccord seul)", () => {
    const e = ecran(lue("D14"));
    expect(ligne(e, /^Velux/)).toEqual({ nom: "Velux 78x98", q: "2 pièces" });
    expect(ligne(e, /^Raccords/)).toEqual({ nom: "Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98)", q: "2 pièces" });
    expect(ligne(e, /^Crochets d'ardoise.*agrafe/)!.nom).toMatch(/longueur 10 cm/);
    expect(ligne(e, /^Faîtage zinc/)!.q).toBe("5 longueurs de 2 m");
  });
});

describe("devis difficiles : seule la couverture est calculée", () => {
  it("D15 : maçonnerie et charpente lourde sortent de la liste, la couverture et la zinguerie restent", () => {
    const l = lue("D15");
    const e = ecran(l);
    expect(noms(e).filter((x) => /ciment|parpaing|enduit|pannes?|chevrons?|traitement|démolition|souche/i.test(x))).toEqual([]);
    expect(ligne(e, /^Ardoises/)!.q).toBe("4 161 pièces");
    expect((l.lotsNonLus ?? []).map((x) => x.metier)).toContain("masonry");
    expect(e.purchase.questions.filter((q) => /paquet|m²/.test(q.question?.text ?? ""))).toEqual([]);
  });
  it("D16 : peinture, électricité et menuiserie sortent ; tuiles plates, étanchéité et zinguerie restent", () => {
    const e = ecran(lue("D16"));
    expect(noms(e).filter((x) => /peinture|lasure|câble|spots?|parafoudre|porte de garage|fenêtre pvc/i.test(x))).toEqual([]);
    expect(ligne(e, /^Tuiles plates/)!.q).toBe("4 484 pièces");
    expect(ligne(e, /^Membrane EPDM/)!.q).toBe("18 m²");
  });
  it("D17 : plomberie et peinture sortent ; « peinture sur les crochets existants » n'empêche pas un crochet par ardoise remplacée", () => {
    const e = ecran(lue("D17"));
    expect(noms(e).filter((x) => /robinet|cuivre|peinture|antirouille|heures?|déplacement/i.test(x))).toEqual([]);
    expect(ligne(e, /^Ardoises/)).toEqual({ nom: "Ardoises 30x20", q: "35 pièces" });
    expect(ligne(e, /^Crochets d'ardoise/)!.q).toBe("1 boîte de 500");
  });
});

describe("devis historiques : P06, P12, P13", () => {
  it("P12 : « crochet inox 100 mm » sur volige : la lecture ne choisit pas « à pointe » ; à agrafe, 1 à pointe pour 5", () => {
    const e = ecran(lue("P12"), TOUT_FAIT);
    expect(ligne(e, /^Crochets d'ardoise.*agrafe/)!.q).toBe("14 boîtes de 500");
    expect(ligne(e, /^Crochets d'ardoise.*pointe/)!.q).toBe("4 boîtes de 500");
  });
  it("P06 : entourage de cheminée sans dimensions : « dimensions à préciser », aucune feuille comptée pour lui, même quand l'artisan façonne (règle du 28 décembre 2026)", () => {
    const faconne = ecran(lue("P06"), { ...FACONNE, "param:hauteur_descente": { value: "6", unit: "m" } });
    expect(ligne(faconne, /^Feuilles zinc/)!.q).toBe("5 pièces");
    expect(noms(faconne)).toContain("1 abergement de cheminée, dimensions à préciser");
    expect(ligne(faconne, /^Gouttière zinc/)!.q).toBe("7 longueurs de 4 m");
    expect(ligne(faconne, /^Raccords/)!.q).toBe("2 pièces");
  });
  it("P13 : « finalement deux velux au lieu d'un » : la fenêtre ET son raccord passent à deux, sans question", () => {
    const l = lue("P13");
    const avant: FicheDeChantier = { lecture: l, donnees: {} };
    const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true });
    const fenetre = l.lignes.find((x) => /Fenêtre de toit/.test(x.designation))!.ref;
    const r = appliquerLesGestes(REF, avant, [gesteLu({ g: "change", id: fenetre, quantite: "2", unite: "u" })!], { dit: "finalement deux velux au lieu d'un", calculer, phrase: "finalement deux velux au lieu d'un" });
    expect(r.doute).toBeNull();
    const e = calculer(r.fiche);
    expect(ligne(e, /^Fenêtre de toit/)!.q).toBe("2 pièces");
    expect(ligne(e, /^Raccords/)!.q).toBe("2 pièces");
  });
});

describe("devis difficiles : conflit entre le devis et l'artisan, UNE question à deux boutons", () => {
  const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true });
  it("D20 : le devis écrit 22 ml de gouttière, l'artisan dit 30 m : la question, puis 8 longueurs ; jamais un écrasement silencieux", () => {
    const l = lue("D20");
    const avant: FicheDeChantier = { lecture: l, donnees: {} };
    expect(ligne(calculer(avant), /^Gouttière zinc/)!.q).toBe("6 longueurs de 4 m");
    const gouttiere = l.lignes.find((x) => /^Gouttière/.test(x.designation))!.ref;
    const dit = "pour la gouttière j'ai mesuré 30 mètres";
    const r = appliquerLesGestes(REF, avant, [gesteLu({ g: "change", id: gouttiere, quantite: "30", unite: "m" })!], { dit, calculer, phrase: dit });
    expect(r.doute?.question).toBe("Le devis dit 22 m (longueur, Gouttière zinc demi-ronde dév. 25), tu viens de dire 30 m. Je garde lequel ?");
    expect(r.doute?.boutons.map((b) => b.label)).toEqual(["Je garde 30 m (ce que tu viens de dire)", "Je garde 22 m (devis)"]);
    // Rien n'est changé tant qu'il n'a pas tranché.
    expect(ligne(calculer(r.fiche), /^Gouttière zinc/)!.q).toBe("6 longueurs de 4 m");
    // Il garde sa mesure : la donnée lue au devis (22) suit, la liste passe à 8 longueurs, sur une seule ligne.
    const gardee = appliquerALaFiche(REF, r.fiche, r.doute!.boutons[0]!.modifications);
    const e = calculer(gardee);
    expect(liste(e).filter((x) => /^Gouttière zinc/.test(x.nom))).toEqual([{ nom: "Gouttière zinc demi-ronde dév. 25", q: "8 longueurs de 4 m" }]);
    // S'il le redit, la question ne revient pas : sa mesure est prise.
    const redit = appliquerLesGestes(REF, r.fiche, [gesteLu({ g: "change", id: gouttiere, quantite: "30", unite: "m" })!], { dit, calculer, phrase: dit });
    expect(redit.doute).toBeNull();
    expect(ligne(calculer(redit.fiche), /^Gouttière zinc/)!.q).toBe("8 longueurs de 4 m");
  });
  it("D19 : l'artisan a dit 70 m² d'ardoise, le devis déposé ensuite écrit 60 m² (liteaux, puis ardoises) : un seul conflit, une seule surface", () => {
    const f = (nom: string) => [{ nom, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }];
    const dite: LectureDevis = {
      metier: "roofing",
      lots: [],
      fiche: { donnees: [] },
      bref: [],
      questions: [],
      contexte: null,
      notes: [],
      lignes: [
        { ref: "ia1:1", dite: true, designation: "Couverture ardoise naturelle 32x22", quantite: "70", unite: "m²", role: "fourniture_et_pose", fournitures: f("Couverture ardoise naturelle 32x22") },
        { ref: "ia2:1", dite: true, designation: "Crochets d'ardoise 10 cm", quantite: null, unite: null, role: "fourniture_et_pose", fournitures: f("Crochets d'ardoise 10 cm") },
      ],
    } as LectureDevis;
    const fiche: FicheDeChantier = { lecture: dite, donnees: { "chantier:commune": "Tréguier" } };
    const vue = vueDeLaFiche(REF, fiche, calculer(fiche));
    const fusion = fusionnerLaPiece(REF, fiche, vue, lue("D19-piece"));
    expect(fusion.conflits.map((c) => [c.cle, c.ancienne, c.nouvelle])).toEqual([["mesure:ia1:1", "70 m²", "60 m²"]]);
    // Les liteaux du devis entrent sans surface à eux : ils suivent celle du toit.
    expect(fusion.ajoutees).toEqual([
      { libelle: "Liteaux sapin 18x38", quantite: null, unite: null },
      { libelle: "Gouttière zinc demi-ronde dév. 25", quantite: "8", unite: "ml" },
    ]);
    const apres = appliquerALaFiche(REF, fiche, fusion.modifications);
    const e = calculer(apres);
    // Avant : deux surfaces (70 et 60), « Surface du toit ? » redemandée, plus rien de calculé.
    expect(e.purchase.questions.filter((q) => /surface/i.test(q.question?.text ?? ""))).toEqual([]);
    expect(ligne(e, /^Ardoises/)!.q).toBe("2 993 pièces");
    expect(ligne(e, /^Liteaux/)!.q).toBe("691 ml");
    expect(ligne(e, /^Gouttière/)!.q).toBe("3 longueurs de 4 m");
    // « Je garde le devis » : 60 m² partout.
    const devis = calculer(appliquerALaFiche(REF, apres, fusion.conflits[0]!.modifications));
    expect(ligne(devis, /^Ardoises/)!.q).toBe("2 571 pièces");
    expect(ligne(devis, /^Liteaux/)!.q).toBe("592 ml");
  });
});
