import { describe, expect, it } from "vitest";
import { calculerAvecLeRampant } from "./support/rampant.js";
import { readFileSync } from "node:fs";
import { referentialFor, SUGGESTIONS_DITES, SUGGESTIONS_KEY, type EngineAnswer } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { executerOutil, nouveauTour, reponseConforme, explicationDuCode, type TourDuCerveau } from "../src/cerveau/cerveau.js";
import { vueDeLaFiche } from "../src/fiche-chantier/fiche-de-chantier.js";

/**
 * Faux couvreur D46, passage 12 (5 décembre 2026) : « mets-moi aussi les contre-liteaux, l'écran, les pointes et les clous ».
 * Les cases dites dans la discussion sont gardées à part (`suggestions:dites`) : elles valent des cases cochées, la carte
 * « Suggestions » ne propose plus que les autres, et y répondre ne les efface jamais.
 */
const ref = referentialFor("roofing")!;
const calc = (f: FicheDeChantier) => calculerAvecLeRampant(ref, f);
const devis = (plus: Record<string, EngineAnswer> = {}) => {
  const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  return ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:longueur_crochet": { value: "11", unit: "cm" }, "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" }, ...plus });
};
function jouer(tour: TourDuCerveau, appels: unknown[]) {
  for (const entree of appels) tour = executerOutil(ref, tour, "modifier_fiche", entree, calc).tour;
  return tour;
}
const PHRASE = { modifications: [{ type: "mots", element: "ligne 2", mots: "Ardoises naturelles 32x22" }, { type: "ajouter", texte: "contre-liteaux, écran sous toiture, pointes et clous pour la couverture ardoise" }] };

describe("faux couvreur D46, passage 12", () => {
  it("« pointes et clous pour la couverture ardoise » coche les quatre cases, jamais une ligne « Clous pour la couverture ardoise »", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [PHRASE]);
    expect(String(t.fiche.donnees[SUGGESTIONS_DITES]).split(",").sort()).toEqual(["couverture-ardoises-crochet/clou", "couverture-ardoises-crochet/contre_liteau", "couverture-ardoises-crochet/ecran", "couverture-ardoises-crochet/pointe"]);
    expect(t.fiche.lecture.lignes.some((l) => l.dite)).toBe(false);
    const e = calc(t.fiche);
    const noms = e.purchase.toBuy.map((b) => b.label);
    expect(noms.some((n) => /^Pointes/.test(n))).toBe(true);
    expect(noms.some((n) => /^Contre-liteaux/.test(n))).toBe(true);
    expect(noms.some((n) => /^Écran/.test(n))).toBe(true);
    // La carte « Suggestions » ne propose plus ce qui a été dit.
    expect((e.suggestions ?? []).map((s) => s.key)).not.toContain("couverture-ardoises-crochet/pointe");
  });

  it("« clous d'ardoise » dit sans quantité coche la case (ses questions suivent), jamais une ligne rangée sur la couverture", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [{ modifications: [{ type: "element", mots: "clous d'ardoise" }] }]);
    expect(t.fiche.donnees[SUGGESTIONS_DITES]).toBe("couverture-ardoises-crochet/clou");
    expect(t.fiche.lecture.lignes.some((l) => /^ia/.test(l.ref))).toBe(false);
  });

  it("répondre à la carte « Suggestions » n'efface jamais les cases dites ; les 3 kg de clous dits restent sur la liste", { timeout: 60000 }, () => {
    const t = jouer(nouveauTour(devis()), [PHRASE]);
    const fiche = { ...t.fiche, donnees: { ...t.fiche.donnees, "param:longueur_rives": { value: "28", unit: "m" }, [SUGGESTIONS_KEY]: "gouttiere/crochet" } };
    const clous = calc(fiche).purchase.toBuy.find((b) => /^Clous d'ardoise galva/.test(b.label))!;
    expect(clous).toBeDefined();
    const t2 = jouer({ ...t, fiche }, [{ modifications: [{ type: "quantite_article", article: clous.key, quantite: "3", unite: "kg" }] }]);
    const liste = calc(t2.fiche).purchase.toBuy;
    expect(liste.some((b) => /^Pointes/.test(b.label))).toBe(true);
    expect(liste.some((b) => /^Crochets de gouttière/.test(b.label))).toBe(true);
    expect(liste.find((b) => b.key === clous.key)?.quantity).toMatch(/^3 kg/);
  });

  it("D46-r15 : contre-liteaux et écran ajoutés avec des valeurs à confirmer : ni quantités récapitulées, ni « Ta liste est prête »", { timeout: 60000 }, () => {
    const base = nouveauTour(devis({ "param:qualite_ardoise": { value: "1", unit: "u" } }));
    const avant = { vue: vueDeLaFiche(ref, base.fiche, calc(base.fiche)), purchase: calc(base.fiche).purchase };
    const t = jouer(nouveauTour(base.fiche, "mets aussi les contre-liteaux et l'écran sous-toiture"), [{ modifications: [{ type: "ajouter", texte: "contre-liteaux et écran sous-toiture" }] }]);
    const p = calc(t.fiche).purchase;
    const regles = (b: { toConfirm?: { key: string }[]; rules?: { key: string }[] }) => [...(b.toConfirm ?? []), ...(b.rules ?? []).filter((r) => r.key.startsWith("defaut:"))].map((r) => r.key);
    const anciennes = new Set(avant.purchase.toBuy.flatMap(regles));
    expect(p.toBuy.some((b) => regles(b).some((k) => !anciennes.has(k)))).toBe(true);
    const r = reponseConforme("C'est noté. Ta liste est prête.", t, p, "mets aussi les contre-liteaux et l'écran sous-toiture", avant);
    expect(r, r).not.toMatch(/Dans ta liste|Ta liste est prête/);
    if (p.questions.length === 0) expect(r, r).toMatch(/Confirme juste en dessous les valeurs prises par défaut/);
  });

  it("D46-r16 : passer de 30x22 à 32x22 ne redemande pas les valeurs déjà confirmées", { timeout: 60000 }, () => {
    const base = nouveauTour(devis({ "param:qualite_ardoise": { value: "1", unit: "u" } }));
    const avant = { vue: vueDeLaFiche(ref, base.fiche, calc(base.fiche)), purchase: calc(base.fiche).purchase };
    const t = jouer(nouveauTour(base.fiche, "finalement c'est du 32x22"), [{ modifications: [{ type: "mots", element: "ligne 2", mots: "Ardoises naturelles 32x22" }] }]);
    const p = calc(t.fiche).purchase;
    expect(p.toBuy.some((b) => /32×22|32x22/.test(b.label))).toBe(true);
    const r = reponseConforme("C'est noté.", t, p, "finalement c'est du 32x22", avant);
    expect(r, r).not.toMatch(/Confirme juste en dessous/);
  });

  it("D46-r16 : le devis dit 2 descentes sans tuyau : « Tuyaux de descente » et « Colliers » se proposent ; cochés, hauteur et Ø se demandent, puis tubes et colliers", { timeout: 60000 }, () => {
    const f = devis();
    const e = calc(f);
    const cles = (e.suggestions ?? []).map((s) => s.key);
    expect(cles).toContain("descente/tube");
    expect(cles).toContain("descente/collier");
    expect(e.purchase.toBuy.some((b) => /^Tubes de descente/.test(b.label))).toBe(false);
    const f2 = { ...f, donnees: { ...f.donnees, [SUGGESTIONS_KEY]: "descente/tube,descente/collier", "param:nb_descentes": { value: "2", unit: "u" } } };
    const q = calc(f2).purchase.questions.filter((x) => x.question).map((x) => x.question!.key);
    expect(q).toContain("param:hauteur_descente");
    const f3 = { ...f2, donnees: { ...f2.donnees, "param:hauteur_descente": { value: "4", unit: "m" }, "param:diametre_descente": { value: "100", unit: "mm" }, "param:nb_descentes": { value: "2", unit: "u" } } };
    const liste = calc(f3).purchase.toBuy;
    expect(liste.find((b) => /^Tubes de descente Ø100/.test(b.label))?.quantity).toMatch(/^4 /);
    expect(liste.find((b) => /^Colliers de descente/.test(b.label))?.quantity).toMatch(/^6 /);
  });

  it("D46-r17 : 30x22 → 32x22 : chaque ligne qui bouge a ses chiffres avant → après (crochets compris), et la raison du nouveau nombre d'ardoises", { timeout: 60000 }, () => {
    const reponses = { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:perimetre_cheminee": { value: "4", unit: "m" }, "param:developpe": { value: "330", unit: "mm" }, "param:feuilles_cheminee": { value: "2", unit: "u" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } } as Record<string, EngineAnswer>;
    const base = nouveauTour(devis(reponses));
    const e0 = calc(base.fiche);
    const avant = { vue: vueDeLaFiche(ref, base.fiche, e0), purchase: e0.purchase };
    const t = jouer(nouveauTour(base.fiche, "mes ardoises c'est du 32x22 finalement"), [{ modifications: [{ type: "mots", element: "ligne 2", mots: "Ardoises naturelles 32x22" }] }]);
    const p = calc(t.fiche).purchase;
    const r = reponseConforme("Compris.", t, p, "mes ardoises c'est du 32x22 finalement", avant);
    if (p.questions.length === 0) {
      expect(r, r).toMatch(/Ardoises : [\d\s  ]+pièces au lieu de [\d\s  ]+[.;]/);
      // D46-r19 : les lignes qui suivent le format se disent court, avec avant → après.
      expect(r, r).toMatch(/Le nouveau pureau fait suivre : liteaux : [\d\s  ]+→ [\d\s  ]+ml, .*crochets : \d+ → \d+ boîtes/);
      // D46-r24 : les ardoises des jouées (ligne du devis) se disent inchangées.
      expect(r, r).toMatch(/Ardoises pour jouées de lucarnes : 6 pièces, comme écrit au devis\./);
      expect(r, r).not.toMatch(/changes? aussi/);
    }
    expect(p.questions.length, JSON.stringify(p.questions.map((q) => q.question?.key))).toBe(0);
  });

  it("D46-r22 : une explication dit ce que donne chaque terme, le total, l'arrondi à la boîte, et « Oui » à une question fermée", { timeout: 60000 }, () => {
    const reponses = { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:perimetre_cheminee": { value: "4", unit: "m" }, "param:developpe": { value: "330", unit: "mm" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } } as Record<string, EngineAnswer>;
    const p = calc(nouveauTour(devis(reponses)).fiche).purchase;
    const ardoises = explicationDuCode(p, "Pourquoi autant d'ardoises ? C'est bien calculé en 30x22 ?")!.replace(/[\u00a0\u202f]/g, " ");
    expect(ardoises, ardoises).toMatch(/^Oui, c'est bien en 30×22\. /);
    for (const morceau of ["Surface 200 m² × ", " au m² = ", " ; Faîtage 17 m, 1 rang = ", "Perte 5 % = ", ". Total : 9 088 pièces."]) expect(ardoises, ardoises).toContain(morceau);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : le pureau vient du recouvrement du NF DTU 40.11 (45°, zone III : 89 mm →
    // 10,55 cm, 42,5 au m²), plus du crochet de 11 répondu (avant 9 909 ardoises et 16 boîtes).
    const crochets = explicationDuCode(p, "Pourquoi autant de crochets d'ardoise, 16 boîtes et 3 boîtes en plus ?")!.replace(/[\u00a0\u202f]/g, " ");
    expect(crochets, crochets).toMatch(/à agrafe.*Total : [0-9 ]+ pièces, soit 15 boîtes de 500 \(arrondi à la boîte entière\)/);
    expect(crochets, crochets).toMatch(/à pointe.*au droit des chevrons/);
  });

  it("D46-r19 : « enlève les crochets à pointe » : Mobiiz ne reconseille pas ce que l'artisan vient de retirer", { timeout: 60000 }, () => {
    const reponses = { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:perimetre_cheminee": { value: "4", unit: "m" }, "param:developpe": { value: "330", unit: "mm" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } } as Record<string, EngineAnswer>;
    const base = nouveauTour(devis(reponses));
    const e0 = calc(base.fiche);
    const avant = { vue: vueDeLaFiche(ref, base.fiche, e0), purchase: e0.purchase };
    const pointe = e0.purchase!.toBuy.find((b) => /pointe/i.test(b.label) && /crochet/i.test(b.label));
    const t = jouer(nouveauTour(base.fiche, "enlève les crochets à pointe"), [{ modifications: [pointe ? { type: "retirer_article", article: pointe.key } : { type: "retirer", element: "ligne 2" }] }]);
    const p = calc(t.fiche).purchase;
    const r = reponseConforme("C'est fait : j'ai retiré les crochets à pointe. D'habitude, on en prévoit 1 sur 5 à pointe pour les chevrons. Ta liste est prête.", t, p, "enlève les crochets à pointe", avant);
    expect(r, r).not.toMatch(/D'habitude|on en prévoit/);
  });

  it("G2-r21 : « pourquoi des crochets à pointe ? enlève-les » : retirés, le code dit pourquoi ils étaient là, et les crochets à agrafe disent leur nouvelle quantité", { timeout: 60000 }, () => {
    const reponses = { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:perimetre_cheminee": { value: "4", unit: "m" }, "param:largeur_cheminee": { value: "1", unit: "m" }, "param:profondeur_cheminee": { value: "1", unit: "m" }, "param:developpe": { value: "330", unit: "mm" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } } as Record<string, EngineAnswer>;
    const base = nouveauTour(devis(reponses));
    const e0 = calc(base.fiche);
    const avant = { vue: vueDeLaFiche(ref, base.fiche, e0), purchase: e0.purchase };
    const pointe = e0.purchase!.toBuy.find((b) => /pointe/i.test(b.label) && /crochet/i.test(b.label))!;
    const phrase = "j'ai dit crochets à agrafe pourquoi y a aussi des crochets à pointe enlève les à pointe j'en veux pas";
    const t = jouer(nouveauTour(base.fiche, phrase), [{ modifications: [{ type: "retirer_article", article: pointe.key }] }]);
    const p = calc(t.fiche).purchase;
    const r = reponseConforme("C'est fait, ta liste est à jour.", t, p, phrase, avant).replace(/[\u00a0\u202f]/g, " ");
    expect(r, r).toMatch(/^Compris : je retire « Crochets d'ardoise[^»]*à pointe[^»]*», donc tout à agrafe/);
    expect(r, r).toContain("Je les avais mis pour les ardoises qui tombent au droit des chevrons, 1 sur 5 en pose à agrafe.");
    expect(r, r).toMatch(/Crochets d'ardoise[^:]*à agrafe[^:]* : \d+ boîtes de 500 au lieu de \d+\./);
    expect(r, r).not.toMatch(/→|C'est fait/);
    // Sans « pourquoi », pas d'explication.
    const t2 = jouer(nouveauTour(base.fiche, "enlève les crochets à pointe"), [{ modifications: [{ type: "retirer_article", article: pointe.key }] }]);
    expect(reponseConforme("C'est fait.", t2, calc(t2.fiche).purchase, "enlève les crochets à pointe", avant)).not.toMatch(/Je les avais mis/);
  });

  it("D46-r19 : « tu as oublié les faîtières ? » : la réponse qui dit le faîtage en bande zinc, avec les chiffres du détail du calcul, reste", { timeout: 60000 }, () => {
    const reponses = { "param:qualite_ardoise": { value: "1", unit: "u" }, "param:perimetre_cheminee": { value: "4", unit: "m" }, "param:largeur_cheminee": { value: "1", unit: "m" }, "param:profondeur_cheminee": { value: "1", unit: "m" }, "param:developpe": { value: "330", unit: "mm" }, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } } as Record<string, EngineAnswer>;
    const base = nouveauTour(devis(reponses), "Je vois pas de faîtières dans ma liste, tu les as oubliées ?");
    const p = calc(base.fiche).purchase;
    const feuilles = p.toBuy.find((b) => /^Feuilles zinc/.test(b.label))!;
    const t = executerOutil(ref, base, "expliquer", { article: feuilles.key }, calc);
    const postes = (feuilles.postes ?? []).map((x) => `${x.texte} = ${x.valeur} ${x.unite}`).join(" ; ");
    const faitage = (feuilles.postes ?? []).find((x) => /fa[iî]tage/i.test(x.texte));
    expect(faitage, postes).toBeDefined();
    const texte = `Non, je ne les ai pas oubliées : ton faîtage est en bande zinc, donc pas de faîtières. Il est compté dans les feuilles zinc : ${faitage!.valeur} ${faitage!.unite}.`;
    const r = reponseConforme(texte, t.tour, p, "Je vois pas de faîtières dans ma liste, tu les as oubliées ?");
    expect(r, postes).toContain("ton faîtage est en bande zinc");
  });
});
