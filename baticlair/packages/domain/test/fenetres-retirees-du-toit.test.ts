import { describe, expect, it } from "vitest";
import { interpreterReponsesNumerotees } from "../src/assistant/reponses-libres-numerotees.js";
import { calculerLaFiche, dicteeAuPropre, ficheDeLaDictee, ROOFING_REFERENTIAL as ref, type EngineAnswer, type FicheDeChantier } from "../src/index.js";
import { lecteurDeTaille, tailleDeFenetreDite } from "../src/referential/tailles-de-fenetre.js";

/**
 * VELUX, CROCHET (Greg, 26 décembre 2026) : la surface des fenêtres de toit se retire de tout ce qui se compte au m² ; taille
 * inconnue : une question, une seule ; sans réponse, rien n'est retiré et la ⓘ le dit. Le crochet pris par défaut dit pourquoi.
 */
const QUALITE = { "param:qualite_ardoise": "Espagne 1er choix", "suggestions:choisies": "aucune" } as Record<string, EngineAnswer>;
function chantier(phrase: string, donnees: Record<string, EngineAnswer | null> = {}) {
  const f = ficheDeLaDictee(ref, dicteeAuPropre(ref, phrase).texte);
  const fiche = { ...f, donnees: { ...f.donnees, ...QUALITE, ...donnees } } as FicheDeChantier;
  const p = calculerLaFiche(ref, fiche, { demanderLaCommune: true }).purchase;
  const ligne = (r: RegExp) => p.toBuy.find((b) => r.test(b.label));
  const calcul = (r: RegExp) => ligne(r)?.postes?.find((x) => x.id === "calcul" || x.id === "surface")?.texte;
  return { p, ligne, calcul, cles: p.questions.map((q) => q.question?.key), noms: p.toBuy.map((b) => b.label) };
}
const TOIT = "le chantier est à Paimpol, 80 m² d'ardoise 32x22, liteaux et écran sous-toiture";
const nombre = (q: string | null | undefined) => Number((q ?? "").replace(/[^\d]/g, ""));

describe("la surface des fenêtres se retire du toit", () => {
  it("code connu : 2 Velux MK04, −1,53 m², dit sur les ardoises ; ardoises, liteaux et crochets baissent ; raccords gardés", () => {
    const sans = chantier(TOIT);
    const avec = chantier(`${TOIT}, deux velux MK04`);
    expect(avec.ligne(/^Ardoises/)!.hypotheses).toContain("2 Velux MK04 : −1,53 m²");
    expect(avec.calcul(/^Ardoises/)).toMatch(/78,47 m²/);
    for (const r of [/^Ardoises/, /^Liteaux/]) expect(nombre(avec.ligne(r)!.quantity)).toBeLessThan(nombre(sans.ligne(r)!.quantity));
    expect(avec.ligne(/^Crochets d'ardoise.*agrafe/)!.postes![0]!.valeur).not.toBe(sans.ligne(/^Crochets d'ardoise.*agrafe/)!.postes![0]!.valeur);
    expect(avec.noms).toContain("Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98)");
    expect(avec.cles).not.toContain("param:taille_fenetre@fenetre-de-toit");
  });

  it("dimensions dites, au catalogue ou non : 114 par 118, 80 × 120 ; plusieurs tailles s'additionnent", () => {
    expect(chantier("90 m² de tuiles HP10 à Paimpol, 2 fenêtres de toit de 114 par 118").ligne(/^Tuiles HP10/)!.hypotheses).toContain("2 fenêtres de toit SK06 : −2,69 m²");
    expect(chantier(`${TOIT}, un velux 80x120`).ligne(/^Ardoises/)!.hypotheses).toContain("1 Velux 80 × 120 : −0,96 m²");
    expect(chantier(`${TOIT}, un velux MK04 et deux velux SK06`).ligne(/^Ardoises/)!.hypotheses).toContain("1 Velux MK04, 2 Velux SK06 : −3,45 m²");
  });

  it("« avec quatre Velux SK06 » dit à la voix : quatre fenêtres, jamais collées au nom de l'ardoise", () => {
    for (const t of ["80 mètres carrés d'ardoise 32x22 à Paimpol avec quatre velux SK06", "ardoise 32x22 80 m² à Paimpol, avec 4 vélux SK06"]) {
      const c = chantier(t);
      expect(c.noms.some((n) => /^V[ée]lux SK06/i.test(n)), t).toBe(true);
      expect(c.ligne(/^Ardoises/)!.hypotheses!.some((h) => /^4 V[ée]lux SK06 : −5,38 m²$/i.test(h)), t).toBe(true);
    }
  });

  it("« avec un Velux MK04 et 10 m de gouttière » : trois ouvrages, chacun le sien, et les accessoires du Velux proposés", () => {
    for (const t of ["60 m² d'ardoise 32x22 à Paimpol avec un velux MK04 et 10 m de gouttière zinc", "60 m² d'ardoise 32x22 à Paimpol avec un velux MK04\n10 m de gouttière zinc"]) {
      const c = chantier(t, { "suggestions:choisies": null });
      expect(c.noms.filter((n) => /^Velux MK04/.test(n)), t).toHaveLength(1);
      expect(c.noms.some((n) => /^Goutti[èe]re/.test(n)) || c.cles.some((k) => /gouttiere/.test(k ?? "")), t).toBe(true);
      expect(c.ligne(/^Ardoises/)!.hypotheses, t).toContain("1 Velux MK04 : −0,76 m²");
    }
  });

  it("taille inconnue : une question à boutons, une seule fois ; la réponse va sur la fenêtre, son raccord et le toit", () => {
    const cle = "param:taille_fenetre@fenetre-de-toit";
    const avant = chantier(`${TOIT}, deux velux`);
    expect(avant.cles.filter((k) => /taille_fenetre/.test(k ?? ""))).toEqual([cle]);
    const q = avant.p.questions.find((x) => x.question?.key === cle)!.question!;
    expect(q.text).toBe("2 Velux : quelle taille ?");
    expect(chantier(`${TOIT}, une fenêtre de toit`).p.questions.find((x) => x.question?.key === cle)!.question!.text).toBe("Fenêtre de toit : quelle taille ?");
    expect(q.options!.map((o) => o.label)).toEqual(["MK04 (78 × 98)", "MK06 (78 × 118)", "SK06 (114 × 118)", "CK02 (55 × 78)", "CK04 (55 × 98)"]);
    const apres = chantier(`${TOIT}, deux velux`, { [cle]: { value: "78118", unit: "u" } });
    expect(apres.cles).not.toContain(cle);
    expect(apres.noms).toContain("Velux MK06 (78 × 118)");
    expect(apres.noms).toContain("Raccords d'étanchéité pour ardoises (type EDL), MK06 (78 × 118)");
    expect(apres.ligne(/^Ardoises/)!.hypotheses).toContain("2 Velux MK06 : −1,84 m²");
    // « Autre taille », écrite.
    const autre = chantier(`${TOIT}, deux velux`, { [cle]: "80 x 120" });
    expect(autre.cles).not.toContain(cle);
    expect(autre.noms).toContain("Velux 80 × 120");
    expect(autre.ligne(/^Ardoises/)!.hypotheses).toContain("2 Velux 80 × 120 : −1,92 m²");
  });

  it("« Je ne sais pas » : rien n'est retiré, la ⓘ le dit, la question ne revient pas", () => {
    const sans = chantier(TOIT);
    const nsp = chantier(`${TOIT}, deux velux`, { "param:taille_fenetre@fenetre-de-toit": null });
    expect(nsp.cles.some((k) => /taille_fenetre/.test(k ?? ""))).toBe(false);
    expect(nsp.ligne(/^Ardoises/)!.quantity).toBe(sans.ligne(/^Ardoises/)!.quantity);
    expect(nsp.ligne(/^Ardoises/)!.hypotheses).toContain("2 Velux sans taille : rien n'est retiré");
    expect(nsp.noms).toContain("Raccords d'étanchéité pour ardoises (type EDL), à la taille de la fenêtre de toit");
  });

  it("sans toit compté au m² (Velux seul, zinc, bac acier) : aucune question de taille", () => {
    for (const t of ["à Paimpol, deux velux et 12 m de gouttière zinc", "à Paimpol, 60 m² de zinc joint debout, un velux"]) expect(chantier(t).cles.some((k) => /taille_fenetre/.test(k ?? "")), t).toBe(false);
  });

  it("le faîtage et la gouttière gardent la longueur du vrai toit", () => {
    const t = "à Paimpol, toit ardoise 32x22, deux pans de 12 m par 6 m de rampant, faîtage terre cuite, gouttière zinc";
    const long = (x: ReturnType<typeof chantier>) => [/^Fa[îi]ti/, /^Gouttière/].map((r) => x.ligne(r)?.quantity);
    expect(long(chantier(`${t}, deux velux SK06`))).toEqual(long(chantier(t)));
  });

  it("dite ou tapée dans la discussion sans toucher « Autre » : comprise", () => {
    const q = { numero: 1, cle: "param:taille_fenetre@fenetre-de-toit", texte: "Velux : quelle taille ?", options: [{ label: "MK04 (78 × 98)", value: "7898" }, { label: "SK06 (114 × 118)", value: "114118" }], unite: "u", lire: lecteurDeTaille("param:taille_fenetre@fenetre-de-toit") };
    const dit = (t: string) => interpreterReponsesNumerotees([q], t)[0]!;
    for (const t of ["MK04", "78 par 98", "c'est du 78x98"]) expect(dit(t), t).toMatchObject({ statut: "compris", valeur: "7898" });
    expect(dit("1,14 m par 1,18 m")).toMatchObject({ statut: "compris", valeur: "114118" });
    expect(dit("MK08")).toMatchObject({ statut: "compris", valeur: "MK08 (78 × 140)" });
    expect(dit("80 x 120")).toMatchObject({ statut: "compris", valeur: "80 × 120" });
    expect(dit("je ne sais pas").statut).toBe("sans_reponse");
    expect(dit("grande").statut).toBe("ambigu");
  });

  it("les tailles se lisent comme elles se disent", () => {
    const m2 = (t: string) => { const x = tailleDeFenetreDite(t); return x && [x.largeur, x.hauteur]; };
    for (const t of ["velux MK04", "Velux GGL M04", "78x98", "78 par 98", "0,78 x 0,98 m", "780 x 978 mm", "7898"]) expect(m2(t), t).toEqual([78, 98]);
    expect(m2("deux velux")).toBeNull();
    expect(m2("ardoise 32x22")).toBeNull();
  });
});

describe("le crochet d'ardoise pris par défaut dit sa taille et pourquoi, et se change d'un toucher", () => {
  const crochet = (t: string, d: Record<string, EngineAnswer | null> = {}) => chantier(t, d).ligne(/^Crochets d'ardoise.*agrafe/)!;
  it("9 cm, 10 en zone 3, 11 en zone 3 exposée ou commune inconnue", () => {
    const cas: [string, Record<string, EngineAnswer | null>, string, string][] = [
      ["80 m² d'ardoise 32x22 à Rennes", {}, "9", "la taille courante hors zone 3"],
      ["80 m² d'ardoise 32x22 à Paimpol", { "chantier:exposition": "normale" }, "10", "zone 3"],
      ["80 m² d'ardoise 32x22 à Paimpol", { "chantier:exposition": "exposee" }, "11", "zone 3, site exposé"],
      ["80 m² d'ardoise 32x22", {}, "11", "la plus prudente tant que la commune n'est pas dite"],
    ];
    for (const [t, d, cm, raison] of cas) {
      const b = crochet(t, d);
      expect(b.label, t).toContain(`longueur ${cm} cm`);
      expect(b.hypotheses, t).toContain(`Crochets de ${cm} cm, par défaut : ${raison}`);
      expect(b.defautsModifiables!.find((x) => x.cle === "param:longueur_crochet")!.choix.map((c) => c.value)).toEqual(["8", "9", "10", "11", "13"]);
    }
  });
  it("dit ou choisi : plus de valeur par défaut", () => {
    for (const b of [crochet("80 m² d'ardoise 32x22 crochets de 9 cm à Paimpol"), crochet("80 m² d'ardoise 32x22 à Paimpol", { "param:longueur_crochet": { value: "9", unit: "cm" } })]) {
      expect(b.label).toContain("longueur 9 cm");
      expect((b.hypotheses ?? []).some((h) => /^Crochets de/.test(h))).toBe(false);
    }
  });
});
