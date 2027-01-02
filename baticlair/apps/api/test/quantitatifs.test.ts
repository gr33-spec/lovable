import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { attendreLaQuestionDesCrochets, crochetsAAgrafe } from "./support/crochets.js";
import { expositionDuQuantitatif, CHOIX } from "./support/exposition.js";
import { attendreLaQuestionDeLEgout, egoutCompris } from "./support/egout.js";
import { cocherLesNaissances } from "./support/suggestions.js";
import { LECTURE_READER, type LectureReader, type LectureRequest } from "../src/modules/takeoff/application/lecture-reader.js";
import { FakeLectureReader } from "../src/modules/takeoff/infrastructure/fake-lecture-reader.js";
import type { ReadAttempt } from "../src/platform/ai/document-reader.js";
import type { LectureDevis } from "@baticlair/domain";
import { loadConfig, type AppConfig } from "../src/platform/config/config.js";
import { CONFIG } from "../src/platform/tokens.js";
import { makePdf, type FixtureRow } from "./support/pdf-fixtures.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LA PORTE D'ENTRÉE /v1/quantitatifs (§38) : l'app et les partenaires (Rappidos d'abord) y
 * déposent un devis, en PDF ou en lignes { libelle, quantite, unite, prix }, et reçoivent le
 * même quantitatif : état, questions à boutons, lignes à commander expliquées (§39).
 */
class GatedReader implements LectureReader {
  readonly provider = "fake";
  private inner = new FakeLectureReader();
  private release: () => void = () => {};
  private gate: Promise<void> = Promise.resolve();
  close() {
    this.gate = new Promise<void>((r) => (this.release = r));
  }
  open() {
    this.release();
    this.gate = Promise.resolve();
  }
  async lire(request: LectureRequest): Promise<ReadAttempt<LectureDevis> | null> {
    await this.gate;
    return this.inner.lire(request);
  }
}

const extractor = new GatedReader();
let ctx: TestContext;
beforeAll(async () => {
  const config: AppConfig = { ...loadConfig(), ai: { ...loadConfig().ai, answerWithinMs: 1500 } };
  ctx = await createTestApp((b) => b.overrideProvider(CONFIG).useValue(config).overrideProvider(LECTURE_READER).useValue(extractor));
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  extractor.open();
});

/** Ce qu'enverrait Rappidos : le devis déjà découpé en lignes. */
const RAPPIDOS = {
  reference: "Dupont — réfection toiture",
  adresse: "12 rue de Siam, 29200 Brest",
  lignes: [
    { libelle: "Couverture en ardoises naturelles d'Espagne 1er choix 30x22 posées au crochet, rampant 5,5 m", quantite: "200", unite: "m²", prix: "85,00" },
    { libelle: "Gouttière zinc demi-ronde 25, crochets bandeau, descentes Ø80", quantite: 24, unite: "ml", prix: "42" },
  ],
};

type Ligne = { id: string; libelle: string; quantite: number | null; unite: string | null; prix?: string; estimation?: string; explication: { phrase: string; morceaux: { texte: string; cle?: string; valeur?: string; confiance: string }[] } };
const ligne = (body: { lignes: Ligne[] }, libelle: string) => body.lignes.find((l) => l.libelle === libelle)!;

async function pdfQuote(agent: Agent, extra: Record<string, string> = {}) {
  let req = agent.post("/v1/quantitatifs");
  for (const [k, v] of Object.entries(extra)) req = req.field(k, v);
  return req.attach("file", Buffer.from(await makePdf(["devis"])), { filename: "devis.pdf", contentType: "application/pdf" });
}

describe("POST /v1/quantitatifs en lignes (Rappidos)", () => {
  it("rend le quantitatif tout de suite : ardoises calculées, version du référentiel, prix du devis gardé", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const res = await agent.post("/v1/quantitatifs").send(RAPPIDOS);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ source: "lignes", metier: "couverture", reference: "Dupont — réfection toiture" });
    expect(res.body.version_referentiel).toMatch(/^roofing-/);
    expect(res.body.compris).toEqual(["Couverture en ardoises au crochet : 200 m²", "Gouttière : 24 ml"]);

    // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : plus aucune pente. Brest, zone 3, site exposé : crochet courant de 11 cm.
    // 200 m² en 30×22, Brest = département littoral → crochet inox 2,7 mm. Avant :
    // NF DTU 40.11 (fiche couverture) : 89 mm, + 10 mm en situation exposée (Brest, commune au bord de mer) = 99 mm ;
    // formule Cupa (§34) 200 / (0,1005 × 0,2227) = 8 936,7 + 5 % = 9 383 ardoises
    // (avant, ancien tableau : 95 mm, formule Cupa, 9 200).
    // Règle changée (Greg, 21 novembre 2026) : un rang d'ardoises à l'égout, qui fait la longueur de la gouttière écrite au devis
    // (24 m ÷ 0,22 m de large = 109,09 ardoises), compté avant la perte ; le faîtage, non écrit, vaut 0.
    // (8 936,01 + 109,09) × 1,05 = 9 497,36 → 9 498 ardoises ; avant 9 383 → 9 498.
    // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : le recouvrement du DTU (99 mm) choisit le crochet (11 cm) ; la table Cupa donne
    // le 30×22 posé à ce crochet : 100 mm, pureau 10 cm, 44,8 au m² : (8 960 + 109,09) × 1,05 = 9 522,5 → 9 523 (avant 9 498).
    const ardoises = ligne(res.body, "Ardoises naturelles Espagne 1er choix 30×22");
    expect(ardoises).toMatchObject({ quantite: 9523, unite: "pièces", origine: "calcul" });
    // Un crochet par ardoise commandée (fiche couverture, 2026-11-19 ; avant × 1,02 = 9 384), longueur recouvrement + 3 mm
    // arrondie au cm (avant + 1 cm : 11 cm).
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : « agrafe ou pointe ? » ne se demande plus : à agrafe, 1 crochet à pointe sur 5.
    // 9 523 × 0,8 = 7 618,4 → 7 619 à agrafe = 16 boîtes de 500 ; 9 523 × 0,2 = 1 904,6 → 1 905 → 2 000 à pointe (à la centaine).
    const crochets = ligne(res.body, "Crochets d'ardoise inox à agrafe Ø 2,7, longueur 11 cm");
    expect(crochets).toMatchObject({ quantite: 16, unite: "boîtes de 500" });
    expect(ligne(res.body, "Crochets d'ardoise inox à pointe Ø 2,7, longueur 11 cm")).toMatchObject({ quantite: 4, unite: "boîtes de 500" });
    expect(crochets.quantite! * 500 + 2000).toBeGreaterThanOrEqual(ardoises.quantite!);
    expect(crochets.explication.phrase).toMatch(/^16 boîtes de 500 = type de crochet à agrafe · ardoises après marge 9 523 · marge 0 %$/);
    expect(res.body.questions).toEqual([]);
    // Le prix de la ligne de devis (85 €/m² de couverture) n'est pas celui d'une ardoise.
    expect(ardoises.prix).toBeUndefined();
    expect(res.body.devis).toEqual([
      expect.objectContaining({ libelle: RAPPIDOS.lignes[0]!.libelle, quantite: "200", unite: "m²", prix: "85,00" }),
      expect.objectContaining({ libelle: "Gouttière zinc demi-ronde 25, crochets bandeau, descentes Ø80", quantite: "24", unite: "ml", prix: "42" }),
    ]);

    // §39 : une phrase, chaque hypothèse modifiable porte sa clé.
    expect(ardoises.explication.phrase).toMatch(/^9 523 pièces = surface de toiture 200 m² .*taille des crochets 11 cm .*44,8/);
    expect(JSON.stringify(res.body)).not.toMatch(/pente/i);
    // Règle changée (Greg, 21 novembre 2026) : la phrase dit la longueur de gouttière, qui fait le rang d'égout (avant : absente).
    expect(ardoises.explication.morceaux).toContainEqual(expect.objectContaining({ texte: "longueur de gouttière 24 m", confiance: "devis" }));
    expect(ardoises.explication.phrase).not.toMatch(/zone climatique/);
    expect(ardoises.explication.morceaux).toContainEqual(expect.objectContaining({ texte: "crochets Ø 2,7 mm", cle: "param:diametre_crochet", valeur: "2,7" }));
    expect(ardoises.explication.morceaux).toContainEqual(expect.objectContaining({ texte: "surface de toiture 200 m²", confiance: "devis" }));

    // Aucune IA appelée, aucune analyse décomptée ; un chantier créé avec la référence.
    expect(await ctx.prisma.aiExecution.count()).toBe(0);
    const projects = (await agent.get("/v1/projects")).body.items;
    expect(projects).toEqual([expect.objectContaining({ id: res.body.projetId, name: "Dupont — réfection toiture" })]);
    expect((await agent.get(`/v1/quantitatifs/${res.body.id}`)).body).toEqual(res.body);
  });

  it("ne demande jamais une quantité : une question à boutons, avec « je ne sais pas »", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const cree = await agent.post("/v1/quantitatifs").send(RAPPIDOS);
    // La naissance se coche à l'étape « Suggestions » ; cochée, le calcul demande le nombre de descentes.
    await cocherLesNaissances(agent, cree.body.id);
    const res = await agent.get(`/v1/quantitatifs/${cree.body.id}`);
    expect(res.body.etat).toBe("questions");
    expect(res.body.questions.length).toBeGreaterThan(0);
    // Plus les choix de l'artisan (Greg, 30 novembre 2026 : taille des crochets, espacement des crochets de gouttière).
    expect(res.body.questions.length).toBeLessThanOrEqual(6);
    for (const q of res.body.questions) expect(q.texte).not.toMatch(/quelle quantité/i);
    const descentes = res.body.questions.find((q: { id: string }) => q.id === "engine:param:nb_descentes");
    expect(descentes).toMatchObject({ texte: "Combien de descentes pour cette gouttière ?", je_ne_sais_pas: true, saisie_libre: false });
    expect(descentes.boutons.map((b: { valeur: string }) => b.valeur)).toEqual(["1", "2", "3", "4"]);

    const answered = await agent.post(`/v1/quantitatifs/${res.body.id}/reponses`).send({ reponses: [{ question: "engine:param:nb_descentes", valeur: "2" }] });
    expect(answered.status).toBe(201);
    expect(answered.body.questions.find((q: { id: string }) => q.id === "engine:param:nb_descentes")).toBeUndefined();
    // Une question inconnue est refusée, rien n'est changé.
    const wrong = await agent.post(`/v1/quantitatifs/${res.body.id}/reponses`).send({ reponses: [{ question: "engine:param:nimporte", valeur: "2" }] });
    expect(wrong.status).toBe(400);
  });

  // Plusieurs recalculs enchaînés : plus long que les 5 s par défaut sur un exécuteur de CI chargé.
  it("corrige la taille des crochets d'un tap : seules les lignes qui en dépendent changent ; la pente n'existe plus", { timeout: 20_000 }, async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const before = (await agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    const nom = "Ardoises naturelles Espagne 1er choix 30×22";
    const modifier = (cle: string, valeur: string) => agent.post(`/v1/quantitatifs/${before.id}/corrections`).send({ action: "modifier", cle, valeur });
    // Greg, 25 décembre 2026 : la pente n'est plus une donnée du calcul, elle ne se corrige pas.
    expect((await modifier("param:pente", "40")).status).toBe(400);
    const res = await modifier("param:longueur_crochet", "9");
    expect(res.status).toBe(201);
    // Crochet de 9 cm : 30×22 posé à 87 mm (table Cupa), 42,1 au m² : (8 420 + 109,09) × 1,05 = 8 956.
    expect(ligne(res.body, nom).quantite).toBe(8956);
    expect(ligne(res.body, nom).explication.morceaux).toContainEqual(expect.objectContaining({ cle: "param:longueur_crochet", valeur: "9", confiance: "artisan" }));
    expect(ligne(res.body, nom).id).toBe(ligne(before, nom).id);
    // La gouttière ne dépend pas des crochets d'ardoise.
    const gouttiere = (b: { lignes: Ligne[] }) => b.lignes.find((l) => l.libelle.toLowerCase().includes("gouttière"));
    expect(gouttiere(res.body)?.quantite).toBe(gouttiere(before)?.quantite);
    // Une valeur choisie reste modifiable : retour à 11 cm, retour aux 9 523 ardoises.
    const back = await modifier("param:longueur_crochet", "11");
    expect(ligne(back.body, nom).quantite).toBe(9523);
    // L'artisan change le format lui-même (la flèche de la ligne).
    const switched = await agent.post(`/v1/quantitatifs/${before.id}/reponses`).send({ reponses: [{ question: "product:ardoise", valeur: "ardoise-40x22" }] });
    expect(ligne(switched.body, "Ardoises naturelles Espagne 1er choix 40×22").estimation).toBeUndefined();
    // À agrafe (boîtes de 500) plus un crochet à pointe sur cinq : au moins un crochet par ardoise.
    const crochetsDe = (b: typeof res.body) =>
      (b.lignes as Ligne[])
        .filter((l) => l.libelle.startsWith("Crochets d'ardoise"))
        .reduce((n, l) => n + (l.quantite ?? 0) * (l.unite === "boîtes de 500" ? 500 : 1), 0);
    for (const b of [res.body, back.body]) expect(crochetsDe(b)).toBeGreaterThanOrEqual(ligne(b, nom).quantite!);
    // Une valeur qui n'existe pas n'est pas modifiable.
    expect((await modifier("param:inconnu", "3")).status).toBe(400);
  });

  it("ajoute une ligne libre", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const before = (await agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    const res = await agent
      .post(`/v1/quantitatifs/${before.id}/corrections`)
      .send({ action: "ajouter", ligne: { libelle: "Chatière ardoise", quantite: "4", unite: "u", prix: null } });
    expect(res.status).toBe(201);
    expect(res.body.devis).toHaveLength(3);
  });

  it("refuse une entrée vide, trop longue ou mal formée", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    expect((await agent.post("/v1/quantitatifs").send({})).status).toBe(400);
    expect((await agent.post("/v1/quantitatifs").send({ lignes: [] })).status).toBe(400);
    expect((await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: "", quantite: "2", unite: "u", prix: null }] })).status).toBe(400);
    expect((await agent.post("/v1/quantitatifs").send({ lignes: Array(501).fill(RAPPIDOS.lignes[0]) })).status).toBe(400);
    expect((await agent.post("/v1/quantitatifs").send({ ...RAPPIDOS, projetId: "pas-un-id" })).status).toBe(400);
    expect((await agent.get("/v1/projects")).body.items).toHaveLength(0);
  });

  // Zone par commune (fiche couverture, 2026-11-19) : Grenoble, 212 m d'altitude, loin de la mer → zone 2 (avant : toute
  // l'Isère en zone 3). 45°, zone 2 : recouvrement 80 mm, table Cupa 40,7/m² → 8 140 ardoises ; crochet 80 + 3 → 9 cm.
  // Règle changée (Greg, 21 novembre 2026) : le rang d'égout de la gouttière (24 m ÷ 0,22 = 109,09 ardoises) s'ajoute avant la perte :
  // (8 140 + 109,09) × 1,05 = 8 661,55 → 8 662 ; avant 8 547 → 8 662. Crochets : 8 662 ÷ 500 = 17,3 → 18 boîtes (inchangé).
  // Règle changée (Greg, 30 novembre 2026) : la zone n'est plus déduite de la commune ; l'artisan répond « Zone 2 ». Tant
  // qu'il n'a pas répondu, la liste prend le plus prudent (zone 3, site exposé) : plus d'ardoises, « À vérifier ».
  // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : le recouvrement du DTU choisit le crochet, la table Cupa donne le nombre au m² pour ce crochet : zone 2, 80 mm → crochet 9 cm → 30×22 posé à 87 mm, 42,1 au m² : (8 420 + 109,09) × 1,05 = 8 955,5 → 8 956
  // (avant 8 662) ; 8 956 × 0,8 = 7 165 → 15 boîtes de 500.
  it("hors littoral (Grenoble, « Zone 2 » répondue) : crochet courant 1 mm, 8 956 ardoises (ligne de la table Cupa, plus le rang d'égout), toujours au moins autant de crochets", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const cree = await agent.post("/v1/quantitatifs").send({ ...RAPPIDOS, adresse: "38000 Grenoble" });
    // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : la zone vient de nouveau de la commune (« Zone 2, d'après Grenoble », ⓘ) ; seule
    // l'exposition attend sa réponse (site exposé en attendant, le plus prudent). Avant : zone 3 prudente, plus d'ardoises.
    expect(ligne(cree.body, "Ardoises naturelles Espagne 1er choix 30×22").quantite).toBeGreaterThanOrEqual(8956);
    const res = { body: await expositionDuQuantitatif<{ lignes: Ligne[] }>(agent, cree.body.id, "2") };
    const ardoises = ligne(res.body, "Ardoises naturelles Espagne 1er choix 30×22");
    expect(ardoises.quantite).toBe(8956);
    expect(ardoises.explication.phrase).toMatch(/crochets standard/);
    // À agrafe par défaut (13 décembre 2026) : 8 662 × 0,8 = 6 930 → 14 boîtes de 500, et 1 crochet à pointe sur 5.
    expect(ligne(res.body, "Crochets d'ardoise inox à agrafe standard, longueur 9 cm")).toMatchObject({ quantite: 15, unite: "boîtes de 500" });
  });

  it("range le quantitatif dans un chantier existant", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const project = (await agent.post("/v1/projects").send({ name: "Toiture Dupont" })).body;
    const res = await agent.post("/v1/quantitatifs").send({ ...RAPPIDOS, projetId: project.id });
    expect(res.body.projetId).toBe(project.id);
    expect((await agent.get("/v1/projects")).body.items).toHaveLength(1);
  });
});

describe("POST /v1/quantitatifs en PDF", () => {
  it("lit le devis et rend le même objet qu'en lignes", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const res = await pdfQuote(agent, { reference: "Chantier Le Gall", adresse: "29200 Brest" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ source: "pdf", metier: "couverture", reference: "Chantier Le Gall" });
    expect(["questions", "pret"]).toContain(res.body.etat);
    expect(res.body.version_referentiel).toMatch(/^roofing-/);
    expect(res.body.devis).toContainEqual(expect.objectContaining({ libelle: "Gouttière zinc demi-ronde dév. 33, 2 descentes Ø80", quantite: "36" }));
    expect(res.body.lignes.length).toBeGreaterThan(0);
    for (const l of res.body.lignes as Ligne[]) expect(l.explication.phrase).toMatch(/ = /);
    expect((await agent.get(`/v1/quantitatifs/${res.body.id}`)).body).toEqual(res.body);
  });

  it("la pente écrite dans l'en-tête du devis est ignorée : ni question, ni ⓘ, ni calcul (Greg, 25 décembre 2026)", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const rows: FixtureRow[] = [["ARD-3022", "Ardoises naturelles Espagne 30x22 au crochet", "200 m²", "85,00", "17 000,00"]];
    const pdf = await makePdf(["devis"], rows, "Total HT 17 000,00", "DEVIS N° 2026-119 – Toitures Martin  ·  Pente 35° · rampant 5,50 m");
    const res = await agent.post("/v1/quantitatifs").field("adresse", "29200 Brest").attach("file", Buffer.from(pdf), { filename: "devis.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    // Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : un crochet par ardoise, sans question).
    // Ce devis n'a que des ardoises : ce sont les deux seules questions (la pente, lue dans l'en-tête, ne se demande pas). « Oui » : rien n'est ajouté.
    // Greg, 30 novembre 2026 : plus la zone du NF DTU 40.11 (jamais devinée par la ville) ; Brest, site exposé.
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, 4 questions au plus) : « agrafe ou pointe ? » (à agrafe, 1 à pointe sur 5) et
    // l'exposition (site exposé, le plus prudent) sont des valeurs par défaut, ⓘ modifiable : plus aucune question ici.
    expect(res.body.questions.map((q: { id: string }) => q.id)).toEqual([]);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets ne se demande plus ; la zone (exposition) règle le recouvrement.
    attendreLaQuestionDeLEgout(res.body.questions);
    attendreLaQuestionDesCrochets(res.body.questions);
    await expositionDuQuantitatif(agent, res.body.id, "4");
    await egoutCompris(agent, res.body.id);
    const repondu = await crochetsAAgrafe<{ lignes: Ligne[]; hypotheses: { cle: string }[]; questions: { id: string }[] }>(agent, res.body.id);
    const ardoises = ligne(repondu, "Ardoises naturelles Espagne 1er choix 30×22");
    // Brest, site exposé : crochet courant de 11 cm, 44,8 au m² (table Cupa) : 8 960 × 1,05 = 9 408 ; la même liste sans pente écrite.
    expect(ardoises.quantite).toBe(9408);
    expect(ligne(repondu, "Crochets d'ardoise inox à agrafe Ø 2,7, longueur 11 cm").quantite).toBe(16);
    expect(ligne(repondu, "Crochets d'ardoise inox à pointe Ø 2,7, longueur 11 cm").quantite).toBe(4);
    expect(JSON.stringify([repondu.lignes, repondu.hypotheses, repondu.questions])).not.toMatch(/pente/i);
    for (const b of [res.body, repondu]) {
      expect(b.hypotheses).not.toContainEqual(expect.objectContaining({ cle: "param:pente" }));
      expect(b.questions).not.toContainEqual(expect.objectContaining({ cle: "param:pente" }));
      expect(b.questions.map((q: { id: string }) => q.id)).not.toContain("engine:param:pente");
    }
  });

  it("lecture longue : 202 « en_cours », puis le quantitatif quand la lecture finit", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    extractor.close();
    const res = await pdfQuote(agent);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ id: expect.any(String), reference: null, projetId: expect.any(String), source: "pdf", etat: "en_cours" });
    const waiting = await agent.get(`/v1/quantitatifs/${res.body.id}`);
    expect(waiting.body.etat).toBe("en_cours");
    expect(waiting.headers["retry-after"]).toBe("3");
    // Pas de réponse possible tant que la lecture n'est pas finie.
    expect((await agent.post(`/v1/quantitatifs/${res.body.id}/reponses`).send({ reponses: [{ question: "x", valeur: "1" }] })).status).toBe(409);

    extractor.open();
    let body = waiting.body;
    for (let i = 0; i < 50 && body.etat === "en_cours"; i++) {
      await new Promise((r) => setTimeout(r, 100));
      body = (await agent.get(`/v1/quantitatifs/${res.body.id}`)).body;
    }
    expect(["questions", "pret"]).toContain(body.etat);
    expect(body.lignes.length).toBeGreaterThan(0);
  });

  it("PDF abîmé : erreur tout de suite, sans lecture IA", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const broken = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> garbage");
    const res = await agent.post("/v1/quantitatifs").attach("file", broken, { filename: "devis.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ etat: "erreur", erreur: { raison: "corrupted" } });
    expect(await ctx.prisma.aiExecution.count()).toBe(0);
  });

  it("pas un PDF : refusé, et aucun chantier vide ne reste", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const res = await agent.post("/v1/quantitatifs").attach("file", Buffer.from("<html>pas un pdf</html>"), { filename: "devis.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(422);
    expect((await agent.get("/v1/projects")).body.items).toHaveLength(0);
  });

  it("refuse un PDF et des lignes en même temps", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const res = await agent
      .post("/v1/quantitatifs")
      .field("lignes[0][libelle]", "Ardoises")
      .attach("file", Buffer.from(await makePdf(["devis"])), { filename: "devis.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(400);
  });
});

describe("accès", () => {
  it("un quantitatif est invisible pour une autre entreprise, et la porte exige une session", async () => {
    const a = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const b = await signUpWithCompany(ctx.app, "b@example.fr", "Toitures Le Gall");
    const created = (await a.agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    expect((await b.agent.get(`/v1/quantitatifs/${created.id}`)).status).toBe(404);
    expect((await b.agent.post(`/v1/quantitatifs/${created.id}/corrections`).send({ action: "modifier", cle: "param:pente", valeur: "30" })).status).toBe(404);
    expect((await b.agent.post("/v1/quantitatifs").send({ ...RAPPIDOS, projetId: created.projetId })).status).toBe(404);
    expect((await b.agent.get("/v1/quantitatifs/pas-un-id")).status).toBe(404);
    const { default: request } = await import("supertest");
    expect((await request(ctx.app.getHttpServer()).post("/v1/quantitatifs").send(RAPPIDOS)).status).toBe(401);
  });
});

describe("le chat de l'appli passe par la porte", () => {
  async function chantierAvecDevis(agent: Agent) {
    const project = (await agent.post("/v1/projects").send({ name: "Toiture Dupont" })).body;
    const doc = await agent
      .post(`/v1/projects/${project.id}/documents`)
      .field("purpose", "client_quote")
      .attach("file", Buffer.from(await makePdf(["devis"])), { filename: "devis.pdf", contentType: "application/pdf" });
    return { projectId: project.id as string, documentId: doc.body.id as string };
  }

  it("devis déjà déposé (documentId) : la porte le lit une fois, puis le retrouve par chantier, avec le détail de l'écran", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const { projectId, documentId } = await chantierAvecDevis(agent);
    expect((await agent.get(`/v1/quantitatifs?projetId=${projectId}`)).body).toEqual({ items: [], ia_disponible: true });

    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ documentId });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ projetId: projectId, source: "pdf", valide: false, ecran: { documentId, status: "draft" } });
    const lectures = await ctx.prisma.aiExecution.count();

    // Relancer sur le même devis ne relit rien et ne crée pas de second quantitatif.
    const again = await agent.post("/v1/quantitatifs").send({ documentId });
    expect(again.body.id).toBe(res.body.id);
    expect(again.body.ecran).toBeUndefined();
    expect(await ctx.prisma.aiExecution.count()).toBe(lectures);

    const list = await agent.get(`/v1/quantitatifs?projetId=${projectId}&ecran=1`);
    expect(list.body.items.map((q: { id: string }) => q.id)).toEqual([res.body.id]);
    expect(list.body.items[0].ecran.lines.length).toBeGreaterThan(0);
  });

  it("une liste préparée avant la porte reçoit son quantitatif à la première lecture", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const { projectId, documentId } = await chantierAvecDevis(agent);
    const old = (await agent.post(`/v1/documents/${documentId}/takeoff`)).body;
    const list = await agent.get(`/v1/quantitatifs?projetId=${projectId}&ecran=1`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].ecran.id).toBe(old.id);
    // Une seule fois : la lecture suivante retrouve le même.
    expect((await agent.get(`/v1/quantitatifs?projetId=${projectId}`)).body.items[0].id).toBe(list.body.items[0].id);
  });

  it("lignes du devis : modifier, confirmer, retirer, puis valider pour la demande de prix", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const { documentId } = await chantierAvecDevis(agent);
    const q = (await agent.post("/v1/quantitatifs?ecran=1").send({ documentId })).body;
    const crochets = q.devis.find((l: { libelle: string }) => /Crochet/.test(l.libelle));

    const edited = await agent
      .post(`/v1/quantitatifs/${q.id}/corrections?ecran=1`)
      .send({ action: "modifier_ligne", id: crochets.id, ligne: { libelle: "Crochet inox ardoise 100 mm", quantite: "200", unite: "u", reference: "CRO-INOX" } });
    expect(edited.status).toBe(201);
    expect(edited.body.devis.find((l: { id: string }) => l.id === crochets.id)).toMatchObject({ quantite: "200", unite: "u" });
    expect(edited.body.ecran.lines.find((l: { id: string }) => l.id === crochets.id)).toMatchObject({ reference: "CRO-INOX", edited: true });

    const doubtful = edited.body.ecran.lines.filter((l: { status: string }) => l.status === "to_verify");
    let current = edited.body;
    for (const l of doubtful) current = (await agent.post(`/v1/quantitatifs/${q.id}/corrections?ecran=1`).send({ action: "confirmer", id: l.id })).body;

    const removed = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "retirer", id: crochets.id });
    expect(removed.body.devis.some((l: { id: string }) => l.id === crochets.id)).toBe(false);

    // Questions réglées (« ok » à chaque décision, ou la première valeur proposée), puis validation.
    current = removed.body;
    for (let i = 0; i < 10 && current.questions.length > 0; i++) {
      const question = current.questions[0];
      const valeur = (CHOIX.includes(question.id.replace(/^engine:/, "")) ? null : question.boutons[0]?.valeur ?? "ok");
      current = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur }] })).body;
    }
    const validated = await agent.post(`/v1/quantitatifs/${q.id}/validation?ecran=1`);
    expect(validated.status).toBe(200);
    expect(validated.body).toMatchObject({ valide: true, ecran: { status: "validated" } });
  });

  it("une réponse peut régler directement une valeur du calcul (« param:longueur_crochet »), avec son unité", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const q = (await agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    const res = await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "param:longueur_crochet", valeur: "9", unite: "cm" }] });
    expect(res.status).toBe(201);
    // Crochet de 9 cm : 42,1 au m² (table Cupa), plus le rang d'égout, 5 % : 8 956 ardoises.
    expect(ligne(res.body, "Ardoises naturelles Espagne 1er choix 30×22").quantite).toBe(8956);
    expect((await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "param:longueur_crochet", valeur: "beaucoup", unite: "cm" }] })).status).toBe(400);
    expect((await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "DROP TABLE", valeur: "1" }] })).status).toBe(400);
  });

  it("une ligne ou un devis d'une autre entreprise n'existe pas pour la porte", async () => {
    const a = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const b = await signUpWithCompany(ctx.app, "b@example.fr", "Toitures Le Gall");
    const qa = (await a.agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    const qb = (await b.agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    // La ligne de B, retirée depuis le quantitatif de A : refusée, rien n'est touché.
    expect((await a.agent.post(`/v1/quantitatifs/${qa.id}/corrections`).send({ action: "retirer", id: qb.devis[0].id })).status).toBe(404);
    expect((await b.agent.get(`/v1/quantitatifs/${qb.id}`)).body.devis).toHaveLength(2);
    const { documentId, projectId } = await chantierAvecDevis(b.agent);
    expect((await a.agent.post("/v1/quantitatifs").send({ documentId })).status).toBe(404);
    expect((await a.agent.get(`/v1/quantitatifs?projetId=${projectId}`)).status).toBe(404);
    expect((await a.agent.post("/v1/quantitatifs").send({ documentId, lignes: RAPPIDOS.lignes })).status).toBe(400);
  });
});

describe("§ 41.4 : chaque ligne du quantitatif se réécrit d'un tap", () => {
  it("ligne calculée : le libellé et la quantité de l'artisan passent devant le calcul, et restent", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const q = (await agent.post("/v1/quantitatifs").send(RAPPIDOS)).body;
    const renamed = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "renommer", id: "product:Ardoises naturelles Espagne 1er choix 30×22", libelle: "Ardoises Cupa 30×22 naturelles" });
    expect(renamed.status).toBe(201);
    const line = ligne(renamed.body, "Ardoises Cupa 30×22 naturelles");
    // Règle changée (Greg, 21 novembre 2026) : le rang d'égout de la gouttière (24 m ÷ 0,22 = 109,09 ardoises) s'ajoute avant la perte :
    // (8 936,01 + 109,09) × 1,05 = 9 497,36 → 9 498 ; avant 9 383 → 9 498.
    expect(line).toMatchObject({ id: "product:Ardoises naturelles Espagne 1er choix 30×22", quantite: 9523, modifie: ["libelle"] }); // table Cupa au crochet, 14 décembre 2026 (avant 9 498)

    const fixed = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "fixer_quantite", id: "product:Ardoises naturelles Espagne 1er choix 30×22", quantite: "9000", unite: "pièces" });
    const after = ligne(fixed.body, "Ardoises Cupa 30×22 naturelles");
    expect(after).toMatchObject({ quantite: 9000, unite: "pièces", texte: "9 000 pièces", modifie: ["libelle", "quantite"] });
    expect(after.explication.phrase).toMatch(/^9 000 pièces = quantité fixée par vous/);
    expect(after.explication.morceaux[0]).toEqual({ texte: "quantité fixée par vous", confiance: "artisan" });
    // Le calcul reste visible derrière, et les crochets suivent toujours le calcul, pas la quantité réécrite.
    expect(after.explication.morceaux.some((m: { texte: string }) => m.texte.startsWith("taille des crochets"))).toBe(true);
    expect((await agent.get(`/v1/quantitatifs/${q.id}`)).body.lignes.find((l: { id: string }) => l.id === "product:Ardoises naturelles Espagne 1er choix 30×22")).toMatchObject({ libelle: "Ardoises Cupa 30×22 naturelles", quantite: 9000 });
    // Une ligne qui n'existe pas, ou une quantité qui n'en est pas une : refusées.
    expect((await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "renommer", id: "product:Rien", libelle: "x" })).status).toBe(404);
    expect((await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "fixer_quantite", id: "product:Ardoises naturelles Espagne 1er choix 30×22", quantite: "beaucoup", unite: "pièces" })).status).toBe(400);
  });

  it("ligne reprise du devis : c'est la ligne du devis qui est corrigée", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const q = (await agent.post("/v1/quantitatifs").send({ ...RAPPIDOS, lignes: [...RAPPIDOS.lignes, { libelle: "Chatière de ventilation", quantite: "4", unite: "u", prix: null }] })).body;
    const direct = q.lignes.find((l: { origine: string }) => l.origine === "devis");
    expect(direct.libelle).toBe("Chatière de ventilation");
    const res = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "renommer", id: direct.id, libelle: "Chatière de ventilation 30×30" });
    expect(res.body.devis.some((l: { libelle: string }) => l.libelle === "Chatière de ventilation 30×30")).toBe(true);
    expect(res.body.lignes.find((l: { id: string }) => l.id === direct.id)).toMatchObject({ libelle: "Chatière de ventilation 30×30", modifie: [] });
    const fixed = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "fixer_quantite", id: direct.id, quantite: "6", unite: "u" });
    expect(fixed.body.lignes.find((l: { id: string }) => l.id === direct.id)).toMatchObject({ quantite: 6 });
  });
});
