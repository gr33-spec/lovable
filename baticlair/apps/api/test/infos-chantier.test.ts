import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { attendreLaQuestionDesCrochets, crochetsAAgrafe } from "./support/crochets.js";
import { expositionDuQuantitatif } from "./support/exposition.js";
import { attendreLaQuestionDeLEgout, egoutCompris } from "./support/egout.js";
import { makePdf, type FixtureRow } from "./support/pdf-fixtures.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * INFOS CHANTIER FACULTATIVES (docs/infos-chantier-facultatives.md) : le devis suffit ; une note tapée par l'artisan
 * (au dépôt, dans le chat) ou le commentaire d'un croquis apportent des mesures nommées qui passent devant le devis.
 * Deux documents qui se contredisent font une question avec les deux valeurs. Aucun appel IA de plus.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const BREST = { adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Couverture en ardoises naturelles d'Espagne 1er choix 30x22 posées au crochet, rampant 5,5 m", quantite: "200", unite: "m²" }] };
type Ligne = { libelle: string; quantite: number | null; explication: { morceaux: { texte: string; cle?: string; valeur?: string; confiance: string }[] } };
type Q = { id: string; projetId: string; questions: { id: string; texte: string; boutons: { label: string; valeur: string }[] }[]; lignes: Ligne[]; hypotheses: { cle: string }[]; infos: { texte: string | null; croquis: { id: string; nom: string }[] } };
const ardoises = (q: Q) => q.lignes.find((l) => l.libelle === "Ardoises naturelles Espagne 1er choix 30×22")!;
// PNG minimal (1 × 1 pixel) : reconnu à ses octets, jamais à son nom.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

describe("la note de l'artisan entre dans le calcul", () => {
  it("« Pente 35°, rampant 6 m » envoyé avec le devis : plus d'hypothèse de pente ni de rampant, origine artisan, 200 m² à Brest = 10 902 ardoises", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const res = await agent.post("/v1/quantitatifs").send({ ...BREST, infos: "Rénovation complète. Pente 35°. Rampant 6 m. Les Velux sont conservés." });
    expect(res.status).toBe(201);
    const cree = res.body as Q;
    expect(cree.infos.texte).toBe("Rénovation complète. Pente 35°. Rampant 6 m. Les Velux sont conservés.");
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    // Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : un crochet par ardoise, sans question).
    // Ce sont les DEUX seules questions : ni la pente ni le rampant ne se demandent. Après « Oui » et « À agrafe », les ardoises sont comme avant.
    // Greg, 30 novembre 2026 : plus la zone du NF DTU 40.11 (jamais devinée par la ville) ; Brest, site exposé.
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, 4 questions au plus) : ni « agrafe ou pointe ? » ni l'exposition (valeurs par
    // défaut, ⓘ modifiable) : plus aucune question ici.
    expect(cree.questions.map((x) => x.id)).toEqual([]);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets ne se demande plus ; la zone (exposition) règle le recouvrement.
    attendreLaQuestionDeLEgout(cree.questions);
    attendreLaQuestionDesCrochets(cree.questions);
    await expositionDuQuantitatif<Q>(agent, cree.id, "4");
    await egoutCompris<Q>(agent, cree.id);
    const q = await crochetsAAgrafe<Q>(agent, cree.id);
    // Les crochets se partagent (Greg, 22 novembre 2026) : à agrafe ⌈10 537 × 0,8⌉ = 8 430 → 8 430 ÷ 500 = 16,9 → 17 boîtes ;
    // à pointe ⌈10 537 × 0,2⌉ = 2 108 → 2 108 → 2 200 crochets, comptés à la pièce, arrondis à la centaine (Greg, 7 décembre 2026 ; avant : 4 boîtes de 700). Avant : 10 537 crochets sans type, 22 boîtes de 500.
    // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : recouvrement posé par le crochet (13 cm → 127 mm, formule Cupa hors table) :
    // 10 902 ardoises ; ⌈10 902 × 0,8⌉ = 8 722 → 18 boîtes de 500 ; ⌈10 902 × 0,2⌉ = 2 181 → 5 boîtes de 500 (Greg, 14 décembre 2026 : à pointe en boîtes).
    expect(q.lignes.find((l) => /^Crochets d'ardoise inox à agrafe/.test(l.libelle))?.quantite).toBe(18);
    expect(q.lignes.find((l) => /^Crochets d'ardoise inox à pointe/.test(l.libelle))?.quantite).toBe(5);
    // Sans note : 45° et rampant 5,5 m par défaut, 9 408 ardoises (table Cupa au crochet, 14 décembre 2026 ; avant 9 383) (test de la porte ; Brest en situation exposée). À 35° et 6 m de rampant, le
    // recouvrement du NF DTU 40.11 (table de 5,50 à 11 m, fiche couverture) monte : 10 902 ardoises (Brest exposée, crochet 13 cm ; avant 10 537).
    expect(ardoises(q).quantite).toBe(10902);
    expect(ardoises(q).explication.morceaux).toContainEqual({ texte: "pente du toit 35°", cle: "param:pente", valeur: "35", unite: "°", confiance: "artisan" });
    expect(ardoises(q).explication.morceaux).toContainEqual(expect.objectContaining({ cle: "param:longueur_rampant", valeur: "6", confiance: "artisan" }));
    expect(q.hypotheses.map((h) => h.cle)).not.toContain("param:pente");
    expect(q.hypotheses.map((h) => h.cle)).not.toContain("param:longueur_rampant");
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets ne se demande plus, elle n'est plus « à confirmer » ;
    // avant (29 novembre), « Taille des crochets : 13 cm, pris par défaut » restait à confirmer. Plus rien à confirmer.
    expect(q.questions.map((x) => x.texte)).toEqual([]);
  });

  it("la note se change après coup (chat) : elle est gardée et montrée ; le calcul ne bouge pas sans relecture (aucune règle de lecture en code, §51.5)", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    const cree = (await agent.post("/v1/quantitatifs").send(BREST)).body as Q;
    attendreLaQuestionDeLEgout(cree.questions);
    const q = await egoutCompris<Q>(agent, cree.id);
    expect(ardoises(q).quantite).toBe(9408);
    expect((await agent.put(`/v1/projects/${q.projetId}/infos`).send({ texte: "Pente 35°" })).status).toBe(204);
    const after = (await agent.get(`/v1/quantitatifs/${q.id}`)).body as Q;
    expect(after.infos.texte).toBe("Pente 35°");
    // La lecture est faite une fois, par le modèle : une note tapée ensuite ne change le calcul que par la fiche (§51.4).
    expect(ardoises(after).quantite).toBe(9408);
    // RÈGLE CHANGÉE (13 décembre 2026) : la pente de l'ardoise est la valeur de la région (45°), modifiable sur la ligne.
    expect(ardoises(after).explication.morceaux).toContainEqual(expect.objectContaining({ cle: "param:pente", valeur: "45" }));
    expect((await agent.put(`/v1/projects/${q.projetId}/infos`).send({ texte: null })).status).toBe(204);
    expect(((await agent.get(`/v1/quantitatifs/${q.id}`)).body as Q).infos.texte).toBeNull();
    // Une quantité d'article dans la note n'est jamais lue comme une donnée.
    await agent.put(`/v1/projects/${q.projetId}/infos`).send({ texte: "Prévoir 9 000 ardoises" });
    expect(ardoises((await agent.get(`/v1/quantitatifs/${q.id}`)).body as Q).quantite).toBe(9408);
  });

  it("un croquis avec commentaire : la photo est gardée (jamais lue par l'IA), le commentaire rejoint la note", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    const cree = (await agent.post("/v1/quantitatifs").send(BREST)).body as Q;
    attendreLaQuestionDeLEgout(cree.questions);
    const q = await egoutCompris<Q>(agent, cree.id);
    const res = await agent
      .post(`/v1/projects/${q.projetId}/infos/croquis`)
      .field("commentaire", "Les deux traits rouges sont les rampants : 6,50 m chacun. Noue : 8 m.")
      .attach("file", PNG, { filename: "croquis.png", contentType: "image/png" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), nom: "croquis.png" });
    const after = (await agent.get(`/v1/quantitatifs/${q.id}`)).body as Q;
    expect(after.infos).toEqual({ texte: "Croquis (croquis.png) : Les deux traits rouges sont les rampants : 6,50 m chacun. Noue : 8 m.", croquis: [{ id: res.body.id, nom: "croquis.png" }] });
    // Le commentaire n'est pas lu par le code (§51.5) : le rampant reste celui du devis (5,5 m), jamais les 6,50 m du croquis.
    // (Check UX, point 9, Greg, 8 décembre 2026 : plus de rampant supposé ; le devis de test l'écrit.)
    expect(ardoises(after).explication.morceaux).toContainEqual(expect.objectContaining({ cle: "param:longueur_rampant", confiance: "devis" }));
    // Le fichier se relit tel quel, avec son vrai type ; aucune analyse IA n'a été lancée pour lui.
    const file = await agent.get(`/v1/documents/${res.body.id}/file`);
    expect(file.headers["content-type"]).toMatch(/^image\/png/);
    expect(await ctx.prisma.aiAnalysis.count({ where: { documentId: res.body.id } })).toBe(0);
    // Un texte qui n'est ni image ni PDF est refusé.
    expect((await agent.post(`/v1/projects/${q.projetId}/infos/croquis`).attach("file", Buffer.from("bonjour"), { filename: "x.txt", contentType: "text/plain" })).status).toBe(422);
  });
});

describe("deux documents qui se contredisent : une question avec les deux valeurs", () => {
  it("la ligne dit « pente 40° », l'en-tête lu par l'IA dit « Pente 35° » : question à deux boutons, ardoises en attente ; la réponse tranche", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const rows: FixtureRow[] = [["ARD", "Ardoises Espagne 30x22, pente 40°, rampant 5 m", "200 m²", "85,00", "17 000,00"]];
    const pdf = await makePdf(["devis"], rows, "Total HT 17 000,00", "DEVIS N° 2026-120 – Toitures Martin  ·  Pente 35°");
    const res = await agent.post("/v1/quantitatifs").field("adresse", "29200 Brest").attach("file", Buffer.from(pdf), { filename: "devis.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);
    const q = res.body as Q;
    const question = q.questions.find((x) => x.id === "engine:param:pente")!;
    expect(question.boutons.map((b) => b.valeur)).toEqual(["40", "35"]);
    expect(question.texte).toMatch(/^Pente du toit : 40° \(devis : « .* »\), ou 35° \(en-tête du devis : « .* »\) \?$/);
    expect(q.lignes.find((l) => l.libelle === "Ardoises naturelles Espagne 1er choix 30×22")).toBeUndefined();
    // L'artisan tranche d'un bouton : la question disparaît, le calcul cite sa réponse.
    const after = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "engine:param:pente", valeur: "40" }] })).body as Q;
    expect(after.questions.find((x) => x.id === "engine:param:pente")).toBeUndefined();
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    // La pente tranchée, les ardoises attendent encore l'égout ; après « Oui », le calcul cite la réponse sur la pente.
    attendreLaQuestionDeLEgout(after.questions);
    const fin = await egoutCompris<Q>(agent, q.id);
    expect(ardoises(fin).explication.morceaux).toContainEqual(expect.objectContaining({ cle: "param:pente", valeur: "40", confiance: "artisan" }));
  });
});
