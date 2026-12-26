import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cocherLesNaissances } from "./support/suggestions.js";
import { PdfJsPdfReader } from "../src/modules/documents/infrastructure/pdfjs-pdf-reader.js";
import { forbiddenWord, priceLeak } from "../src/modules/price-requests/application/supplier-packet.js";
import { createTestApp, resetDatabase, signUp, type Agent, type TestContext } from "./support/test-app.js";

/** Le lien « Répondre en ligne » est propre à chaque négoce : l'aperçu le montre « (votre lien personnel) » (lot final, point 3). */
// Les deux liens propres au négoce : répondre en ligne, et (Greg, 15 novembre 2026) créer son accès, dans le MÊME e-mail.
// Greg, 13 décembre 2026 : la ligne « Ne plus recevoir ces e-mails » du négoce s'ajoute à l'envoi (la mise en page la range
// dans le pied et l'en-tête List-Unsubscribe) ; l'aperçu montre le corps.
const sansJeton = (t: string) => t.replace(/\n\nNe plus recevoir ces e-mails : \S+$/, "").replace(/https?:\/\/\S+\/chiffrer\/[A-Za-z0-9_-]+/, "(votre lien personnel)").replace(/https?:\/\/\S+\/negoce\/rejoindre\/\S+/, "(son lien pour créer son accès)");
/** Le pied discret du mail (lot final, point 3) : le seul endroit où le nom de l'application apparaît. */
const sansPied = (t: string) => t.replace(/\n\n--\nDemande de prix envoyée avec Mobiiz\.$/, "");

/**
 * §45 — LA DEMANDE DE DEVIS : un mail court (45.2), un PDF structuré avec le logo et les coordonnées du compte (45.3),
 * le vocabulaire du 45.4. Tests permanents du §45.7, sur le chantier Test (zinc joint debout 91 m², Brest).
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
  ctx.emails.clear();
});

/** PNG 1 × 1 px : le logo du compte. */
const LOGO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
export const CHANTIER_TEST = [
  { libelle: "Couverture zinc à joint debout prépatiné gris quartz 0,65 mm, monopente, rampant 7 m, largeur 13 m", quantite: "91", unite: "m²", prix: "142,00" },
  { libelle: "Voligeage en sapin traité 18×200 mm", quantite: "91", unite: "m²", prix: "38,00" },
  { libelle: "Bande zinc d'égout", quantite: "13", unite: "ml", prix: "45,00" },
  { libelle: "Gouttière zinc demi-ronde", quantite: "13", unite: "ml", prix: "52,00" },
];
/**
 * Les réponses de Greg sur le chantier Test (les questions du comptoir, §47.8) : il façonne, 2 descentes en Ø 80,
 * développé 33 cm (bande et gouttière), crochets de gouttière en façade (bandeau).
 */
const REPONSES: Record<string, string> = {
  "engine:param:faconnage": "1",
  "engine:param:nb_descentes": "2",
  "engine:param:developpe_gouttiere": "33",
  "engine:param:fixation_crochet": "2",
  "engine:param:diametre_descente": "80",
  "engine:param:developpe": "330",
};

export async function compteBatiInvest(): Promise<Agent> {
  const agent = await signUp(ctx.app, "greg@batiinvest.fr", "Greg");
  await agent.post("/v1/companies").send({ name: "Bati invest", trades: ["roofing"] }).expect(201);
  await agent
    .patch("/v1/company/profile")
    .send({ address: "4 rue de Siam, 29200 Brest", siret: "123 456 789 00012", phone: "06 12 34 56 78", email: "greg@batiinvest.fr" })
    .expect(200);
  await agent.put("/v1/company/logo").attach("file", LOGO, { filename: "logo.png", contentType: "image/png" }).expect(200);
  return agent;
}

async function chantierTest(agent: Agent, reponses: Record<string, string> = REPONSES) {
  const q = (await agent.post("/v1/quantitatifs").send({ reference: "Test", adresse: "18 rue de Siam, 29200 Brest", lignes: CHANTIER_TEST })).body;
  await cocherLesNaissances(agent, q.id);
  await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: Object.entries(reponses).map(([question, valeur]) => ({ question, valeur })) });
  let current = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0];
    current = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await agent.post(`/v1/quantitatifs/${q.id}/validation`)).status).toBe(200);
  const supplier = (await agent.post("/v1/suppliers").send({ name: "Point.P Brest", email: "devis@pointp-brest.fr" })).body;
  return { projectId: q.projetId as string, supplierId: supplier.id as string, quantitatifId: q.id as string };
}

/** Le texte du PDF, page par page (pdf.js, comme pour un devis reçu). */
async function pdfText(bytes: Uint8Array): Promise<string> {
  const content = await new PdfJsPdfReader().read(bytes, { maxPages: 20 });
  return content.pages.map((p) => p.lines.join("\n")).join("\n");
}

// Chaque cas crée un compte, un chantier et une lecture complète (≈ 3 s, plus de 5 s quand la machine est chargée).
describe("§45.7 — la demande de devis du chantier Test", { timeout: 30_000 }, () => {
  it("1. le mail sort avec la structure du 45.2 ; ni « commande », ni « référentiel », ni « BatiClair » ni « Mobiiz » dans le corps", async () => {
    const agent = await compteBatiInvest();
    const { projectId, supplierId } = await chantierTest(agent);
    const created = (await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplierId] }).expect(201)).body;
    const email = created.recipients[0].email;
    // Lot final, point 3 (Greg, 29 octobre 2026) : l'objet « Entreprise : demande de prix famille, secteur », le texte de
    // l'artisan, UNE phrase de pression, « Répondre en ligne », le portable (jamais l'e-mail personnel), la signature,
    // un pied discret ; aucune invitation à s'inscrire, aucune commission.
    expect(email.subject).toMatch(/^Bati invest : demande de prix( couverture)?, Brest$/);
    // Greg, 12 novembre 2026 (dossier de corrections UX, point 5) : cordial, sans pression. Aucune date n'a été choisie :
    // aucune échéance n'est écrite. D'abord « répondre à cet e-mail avec votre devis », le lien en ligne ensuite.
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026, « droit au but ») : court et neutre, « Bonjour, » sans prénom, le chantier et
    // le nombre d'articles, comment répondre, le portable, la signature. Plus de paragraphe sur la création d'un accès,
    // plus de pied « envoyé avec ». Avant : un texte plus long, l'invitation à créer son accès négoce, le pied Mobiiz.
    expect(email.body).toBe(
      [
        "Bonjour,",
        // RÈGLE CHANGÉE (Greg, 18 novembre 2026) : 5 articles, ceux du devis. Avant : 7, avec deux consommables ajoutés sur un
        // « oui » à la question des consommables ; ils se cochent maintenant à l'étape « Suggestions ».
        // Puis (Greg, 30 novembre 2026) : les pattes fixes et coulissantes du joint debout, d'office : 7 articles.
        "Voici une demande de prix pour un chantier de couverture zinc à joint debout à Brest (liste en pièce jointe, 7 articles).",
        // Greg, 30 novembre 2026 : toute demande part en livraison, le négoce chiffre la livraison à part.
        "Livraison sur chantier à Brest. Merci d'indiquer le prix de la livraison sur une ligne séparée.",
        "Pour répondre : répondez simplement à cet e-mail avec votre devis PDF en pièce jointe, ou déposez-le sur cette page (sans compte) :\n(votre lien personnel)",
        "Une question ? 06 12 34 56 78.",
        "Merci d'avance,\nGreg, Bati invest",
      ].join("\n"),
    );
    expect(email.body).not.toMatch(/accès négoce|créer votre accès|envoyée avec/i);
    expect(email.body).not.toMatch(/plusieurs (fournisseurs|négoces)|avant le|rapidement|achètent ensemble|détail du devis/i);
    expect(email.body).not.toContain("greg@batiinvest.fr");
    expect(sansPied(email.body)).not.toMatch(/command|référentiel|BatiClair|Mobiiz|inscri(re|vez)|commission/i);
    expect(forbiddenWord(sansPied(email.body))).toBeNull();
    expect(priceLeak(email.body.replace("Merci d'indiquer le prix de la livraison sur une ligne séparée.", ""))).toBeNull();
    // Le mail qui part est celui-là, avec le PDF joint.
    await agent.post(`/v1/price-request-recipients/${created.recipients[0].id}/send`).expect(200);
    const mail = ctx.emails.lastTo("devis@pointp-brest.fr")!;
    expect([mail.subject, sansJeton(mail.text)]).toEqual([email.subject, email.body]);
    expect(mail.attachments![0]).toMatchObject({ filename: "demande-de-devis-test.pdf", contentType: "application/pdf" });
  });

  it("2. le PDF contient les quatre blocs dans l'ordre, le logo et les coordonnées du compte, et aucun prix", async () => {
    const agent = await compteBatiInvest();
    const { projectId, supplierId } = await chantierTest(agent);
    const created = (await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplierId] }).expect(201)).body;
    const pdf = (await agent.get(`/v1/price-requests/${created.id}/demande-de-devis.pdf?destinataire=${created.recipients[0].id}`).buffer(true)).body as Buffer;
    const text = await pdfText(pdf);
    if (process.env.SHOW_PDF) console.log(text);
    const order = ["Demande de prix — Matériaux", "Point.P Brest", "Le chantier en bref", "1. Fournitures à chiffrer"].map((t) => text.indexOf(t));
    for (const i of order) expect(i).toBeGreaterThanOrEqual(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Rien à préciser sur ce chantier : le bloc « À préciser » est absent. RÈGLE CHANGÉE (Greg, 17 novembre 2026) : plus de
    // section « Informations complémentaires sur le chantier » ; le document s'arrête au tableau.
    expect(text).not.toMatch(/À préciser|Informations complémentaires/);
    // Coordonnées du compte, en-tête et pied.
    for (const t of ["Bati invest", "4 rue de Siam, 29200 Brest", "SIRET 12345678900012", "06 12 34 56 78", "chantier Test", "Brest", "Une question sur ce chantier ? 06 12 34 56 78", "Page 1 / ", "Généré avec Mobiiz"])
      expect(text).toContain(t);
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : jamais l'e-mail personnel de l'artisan dans le document.
    expect(text).not.toContain("greg@batiinvest.fr");
    expect(text).toMatch(/Réf\. CH-[0-9A-F]{6}/);
    // Le logo est une image dans le PDF.
    expect(pdf.includes(Buffer.from("/Subtype /Image"))).toBe(true);
    // Aucun prix, et jamais « commande ».
    // (Sauf la phrase de livraison de Greg, qui demande au négoce le prix de la livraison.)
    expect(text).toContain("Livraison sur chantier à Brest. Merci d'indiquer le prix de la livraison sur une ligne séparée.");
    expect(priceLeak(text.replace("Merci d'indiquer le prix de la livraison sur une ligne séparée.", ""))).toBeNull();
    // Retour du fondateur (2026-10-12) : « Pas besoin de noter « sans prix », c'est pour le négoce, pas d'info inutile. »
    expect(text).not.toMatch(/sans prix/i);
    // La référence « CH-xxxxxx » est tirée au hasard (hexadécimal) : elle peut contenir « 142 », ce n'est pas un prix.
    expect(text.replace(/Réf\. CH-[0-9A-F]{6}/g, "")).not.toMatch(/142|38,00|45,00|52,00/);
    expect(text).not.toMatch(/command/i);
    // Les lignes du chantier Test (§45.5).
    // Retour du fondateur (2026-10-12) : dans le document, un mètre linéaire se dit « m » (« 222 m », pas « 222 ml »).
    // Assistant (31 octobre 2026) : la quantité et l'unité en deux colonnes (« 4 » · « longueurs de 4 m (13 m à couvrir) »).
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : la quantité dans l'unité de vente, rien d'autre (plus « (13 m à couvrir) »).
    expect(text).toMatch(/Gouttière zinc demi-ronde dév\. 33[\s\S]{0,120}?\b4\s+longueurs\s+de\s+4\s+m/);
    expect(text).not.toMatch(/à couvrir/);
    // RÈGLE NUMÉRO UN : ni pointes, le devis n'en écrit pas ; les pattes du joint debout, d'office (Greg, 30 novembre 2026).
    // Bande de 13 ml façonnée sur place : des feuilles 2 × 1 m estimées d'après le développé (§48.6), jamais un bobineau.
    expect(text).not.toMatch(/Pointes|Bobineau/);
    expect(text).toMatch(/Pattes coulissantes/);
    // RÈGLE CHANGÉE (Greg, 26 décembre 2026, ses bandes porte-solin introuvables dans le PDF) : les feuilles de zinc nomment les
    // pièces demandées ; avant (17 novembre 2026), jamais d'usage. Toujours ni la longueur ni la règle de calcul.
    expect(text).toMatch(/Feuilles Quartz-Zinc 2 × 1 m, 0,65 mm\s+pour bande zinc d'égout, quantité\s+\d+\s+pièces?\s+estimée/);
    expect(text).not.toMatch(/pour 13 m de bande|estimation|ajuste/);
  });

  it("3. un point non réglé (une ligne à chiffrer) ne part jamais chez le négoce : plus de bloc « À préciser » (5 décembre 2026)", async () => {
    const agent = await compteBatiInvest();
    const { projectId } = await chantierTest(agent);
    const sans = (await agent.post(`/v1/projects/${projectId}/price-requests/preview`).send({}).expect(200)).body;
    expect(sans.document.blocs.map((b: { titre: string }) => b.titre)).toEqual(["Le chantier en bref", "Fournitures à chiffrer"]);
    const q = (await agent.post("/v1/quantitatifs").send({ reference: "Lucarnes", adresse: "29200 Brest", lignes: [...CHANTIER_TEST, { libelle: "Jouées de lucarnes en polycarbonate", quantite: "2", unite: "m²" }] })).body;
    await cocherLesNaissances(agent, q.id);
    await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: Object.entries(REPONSES).map(([question, valeur]) => ({ question, valeur })) });
    let current = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
    for (let i = 0; i < 10 && current.questions.length > 0; i++) {
      const question = current.questions[0];
      current = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
    }
    await agent.post(`/v1/quantitatifs/${q.id}/validation`).expect(200);
    const avec = (await agent.post(`/v1/projects/${q.projetId}/price-requests/preview`).send({}).expect(200)).body;
    // RÈGLE CHANGÉE (Greg, 5 décembre 2026) : avant, « 2. À préciser : Jouées de lucarnes en zinc · 2 m² » → le point reste
    // dans l'app ; le document ne porte que ce qui a une quantité.
    expect(avec.document.blocs.map((b: { titre: string }) => b.titre)).toEqual(["Le chantier en bref", "Fournitures à chiffrer"]);
    expect(JSON.stringify(avec.document)).not.toMatch(/Jouées de lucarnes|À préciser/);
    expect(JSON.stringify(avec.document)).not.toMatch(/Pas encore de règle|BatiClair ne sait|Mobiiz ne sait|référentiel/);
  });

  it("4. case du 42 décochée : pas de bloc 4, pas de PS dans le mail", async () => {
    const agent = await compteBatiInvest();
    await agent.patch("/v1/price-requests/settings").send({ attachQuoteDetail: false }).expect(200);
    const { projectId, supplierId } = await chantierTest(agent);
    const created = (await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplierId] }).expect(201)).body;
    expect(created.recipients[0].email.body).not.toMatch(/détail du devis/);
    expect(created.recipients[0].email.body).toContain("liste en pièce jointe");
    const text = await pdfText((await agent.get(`/v1/price-requests/${created.id}/demande-de-devis.pdf`).buffer(true)).body as Buffer);
    expect(text).not.toMatch(/Détail du devis|Informations complémentaires/);
  });

  it("5. gouttière 13 ml : « 4 longueurs de 4 m », l'unité de vente et rien d'autre (Greg, 17 novembre 2026 ; avant : « (13 ml à couvrir) »)", async () => {
    const agent = await compteBatiInvest();
    const { projectId, supplierId } = await chantierTest(agent);
    const created = (await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplierId] }).expect(201)).body;
    const gouttiere = created.packet.fournitures.find((f: { designation: string }) => f.designation.startsWith("Gouttière"));
    expect(gouttiere.quantite).toBe("4 longueurs de 4 m");
    expect(JSON.stringify(created.packet.fournitures)).not.toMatch(/soit 13 ml|à couvrir/);
  });

  it("6. une hypothèse non confirmée (descentes absentes du devis) n'est pas dans « Le chantier en bref » ; répondue, elle y est", async () => {
    const agent = await compteBatiInvest();
    const { projectId } = await chantierTest(agent);
    const preview = (await agent.post(`/v1/projects/${projectId}/price-requests/preview`).send({}).expect(200)).body;
    // Greg a répondu « 2 descentes » : c'est un fait. (Sans réponse, la liste ne se valide pas ; le domaine le teste aussi.)
    // Règle changée (Greg, 17 novembre 2026) : deux lignes de description au plus (avant : un seul texte, plus long).
    // Règle changée (Greg, 5 décembre 2026, point 5) : la description ne dit plus aucune quantité (avant : « 91 m² »,
    // « 2 descentes ») ; elles sont dans le tableau. La réponse « descentes » y reste, sans son nombre.
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026, faux couvreur G1-r29) : une seule phrase propre et complète, avec les dimensions
    // (avant : deux lignes sans aucune quantité, coupées sur un mot sans valeur).
    expect(preview.document.blocs[0].lignes).toHaveLength(1);
    expect(preview.document.blocs[0].lignes[0]).toMatch(/descentes/i);
    // La pente n'est ni dans le devis ni répondue : jamais dans le bloc 1, ni dans le mail.
    expect(preview.document.blocs[0].lignes.join(" ")).not.toMatch(/\bpente \d/);
    expect(preview.mail).not.toMatch(/\bpente \d|45°/);
    // §51.5 : le bref est la fiche lue (ouvrage, surface, données, réponses), puis la ville.
    expect(preview.document.blocs[0].lignes[0]).toMatch(/^Couverture zinc à joint debout, 1 pan de 13 × 7 m \(91 m²\)/);
  });
});

/** Le chantier Test avant validation (réponses données), avec son quantitatif côté écran. */
async function chantierOuvert(agent: Agent, reference = "Test") {
  const q = (await agent.post("/v1/quantitatifs").send({ reference, adresse: "18 rue de Siam, 29200 Brest", lignes: CHANTIER_TEST })).body;
  await cocherLesNaissances(agent, q.id);
  await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: Object.entries(REPONSES).map(([question, valeur]) => ({ question, valeur })) });
  const takeoff = (await agent.get(`/v1/projects/${q.projetId}/takeoff`)).body.takeoff;
  return { quantitatifId: q.id as string, projectId: q.projetId as string, takeoff };
}

describe("§45.6 — journal des corrections", () => {
  it("7. une correction d'un tap crée une entrée de journal avec les sept champs", async () => {
    const agent = await compteBatiInvest();
    const { takeoff, projectId } = await chantierOuvert(agent);
    const gouttiere = takeoff.purchase.toBuy.find((b: { label: string }) => b.label.startsWith("Gouttière zinc demi-ronde"));
    expect(gouttiere.quantity).toBe("4 longueurs de 4 m");
    const after = (await agent.post(`/v1/takeoffs/${takeoff.id}/answers`).send({ key: `quantite:${gouttiere.key}`, value: { value: "5", unit: "longueurs de 4 m" } }).expect(200)).body;
    expect(after.purchase.toBuy.find((b: { key: string }) => b.key === gouttiere.key).quantity).toBe("5 longueurs de 4 m");
    const events = await ctx.prisma.correctionEvent.findMany({ where: { projectId, action: "correct" } });
    expect(events).toHaveLength(1);
    expect(events[0]!.context).toMatchObject({
      metier: "couverture",
      departement: "29",
      materiau: gouttiere.label,
      quantite_calculee: "4 longueurs de 4 m",
      quantite_corrigee: "5 longueurs de 4 m",
      regle: "profil",
      version_referentiel: expect.stringMatching(/^roofing-/),
    });
    // Une deuxième correction garde la quantité CALCULÉE par le moteur, pas la précédente correction.
    await agent.post(`/v1/takeoffs/${takeoff.id}/answers`).send({ key: `quantite:${gouttiere.key}`, value: { value: "6", unit: "longueurs de 4 m" } }).expect(200);
    const second = await ctx.prisma.correctionEvent.findMany({ where: { projectId, action: "correct" }, orderBy: { createdAt: "asc" } });
    expect(second[1]!.context).toMatchObject({ quantite_calculee: "4 longueurs de 4 m", quantite_corrigee: "6 longueurs de 4 m" });
  });

  it("une ligne tombée en « à préciser avec vous » est journalisée avec sa raison ; l'export mensuel par règle est réservé au fondateur", async () => {
    const agent = await compteBatiInvest();
    const q = (await agent.post("/v1/quantitatifs").send({ reference: "Lucarnes", adresse: "29200 Brest", lignes: [...CHANTIER_TEST, { libelle: "Jouées de lucarnes en polycarbonate", quantite: "2", unite: "m²" }] })).body;
    await cocherLesNaissances(agent, q.id);
    await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: Object.entries(REPONSES).map(([question, valeur]) => ({ question, valeur })) });
    let current = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
    for (let i = 0; i < 10 && current.questions.length > 0; i++) {
      const question = current.questions[0];
      current = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
    }
    await agent.post(`/v1/quantitatifs/${q.id}/validation`).expect(200);
    const events = await ctx.prisma.correctionEvent.findMany({ where: { projectId: q.projetId, action: "to_quote" } });
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0]!.reason).toBeTruthy();
    expect(Object.keys(events[0]!.context as object)).toEqual(expect.arrayContaining(["metier", "departement", "materiau", "quantite_calculee", "quantite_corrigee", "regle", "version_referentiel"]));
    // L'export : refusé à un artisan qui n'est pas validateur du référentiel.
    expect((await agent.get("/v1/corrections/export.csv?mois=2026-10")).status).toBe(403);
  });
});

describe("§45.8 remplacé par la RÈGLE NUMÉRO UN (fondateur, 2026-10-06) : rien d'absent du devis, pas même en suggestion", () => {
  it("8. sur le chantier Test, aucune suggestion (ni silicone, ni vis, ni faîtage) et rien d'absent du devis dans la liste", async () => {
    const agent = await compteBatiInvest();
    const { takeoff } = await chantierOuvert(agent);
    expect(takeoff.purchase.suggestions).toEqual([]);
    expect(takeoff.aiSuggestions).toEqual([]);
    expect((takeoff.purchase.toBuy as { label: string }[]).map((b) => b.label).filter((l) => /silicone|vis inox|faîtage|pointes/i.test(l))).toEqual([]);
  });

  it("9. une ligne ajoutée à la main sur deux chantiers ne devient jamais une suggestion d'office", async () => {
    const agent = await compteBatiInvest();
    for (const n of [1, 2]) {
      const { takeoff } = await chantierOuvert(agent, `Bâche ${n}`);
      await agent.post(`/v1/takeoffs/${takeoff.id}/lines`).send({ designation: "Bâche de protection 4 × 5 m", quantity: "1", unit: "u" }).expect(201);
    }
    const { takeoff } = await chantierOuvert(agent, "Troisième");
    expect(takeoff.purchase.suggestions).toEqual([]);
  }, 20_000); // Deux chantiers créés et calculés : près de 5 s seul, plus sous la charge de la chaîne complète.
});

describe("§45.9 — l'aperçu avant envoi", () => {
  it("10. l'aperçu est identique, ligne pour ligne, au PDF reçu par le fournisseur", async () => {
    const agent = await compteBatiInvest();
    const { projectId, supplierId } = await chantierTest(agent);
    const preview = (await agent.post(`/v1/projects/${projectId}/price-requests/preview`).send({ destinataire: "Point.P Brest" }).expect(200)).body;
    const created = (await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplierId] }).expect(201)).body;
    await agent.post(`/v1/price-request-recipients/${created.recipients[0].id}/send`).expect(200);
    const mail = ctx.emails.lastTo("devis@pointp-brest.fr")!;
    // Le même mail, le même document.
    expect([mail.subject, sansJeton(mail.text)]).toEqual([preview.subject, preview.mail]);
    expect(created.document.blocs).toEqual(preview.document.blocs);
    // Chaque ligne de l'aperçu est dans le PDF joint, dans le même ordre (le PDF coupe les longues lignes : espaces réunis).
    // Assistant (31 octobre 2026) : le tableau se lit désignation, caractéristiques, quantité, unité.
    const pdf = (await pdfText(Buffer.from(mail.attachments![0]!.contentBase64, "base64"))).replace(/\s+/g, " ");
    let at = 0;
    for (const b of preview.document.blocs as { titre: string; numero: number; kind: string; lignes: (string | { designation: string; quantite: string; precision: string | null })[] }[]) {
      const texts = [b.numero > 0 ? `${b.numero}. ${b.titre}` : b.titre, ...b.lignes.flatMap((l) => (typeof l === "string" ? [l] : [l.designation, ...(l.precision ? [l.precision] : []), l.quantite]))];
      for (const t of texts) {
        // Un nom long passe sur deux lignes du PDF (la quantité s'intercale à la lecture) : ses mots, dans l'ordre.
        let from = at;
        for (const w of t.split(/\s+/).filter(Boolean)) {
          const i = pdf.indexOf(w, from);
          expect(i, `${t} (« ${w} »)`).toBeGreaterThanOrEqual(0);
          from = i + w.length;
        }
        at = pdf.indexOf(t.split(/\s+/)[0]!, at);
      }
    }
    for (const t of [...preview.document.entete.coordonnees, preview.document.entete.chantier, "Point.P Brest"]) expect(pdf).toContain(t);
  });

  it("11. une ligne modifiée dans l'aperçu est modifiée dans la liste, une entrée de journal est créée, et la liste reste validée", async () => {
    const agent = await compteBatiInvest();
    const { projectId } = await chantierTest(agent);
    const takeoff = (await agent.get(`/v1/projects/${projectId}/takeoff`)).body.takeoff;
    expect(takeoff.status).toBe("validated");
    const gouttiere = takeoff.purchase.toBuy.find((b: { label: string }) => b.label.startsWith("Gouttière"));
    // L'aperçu passe par le même chemin que la correction d'un tap : quantité, désignation, précision, croix.
    await agent.post(`/v1/takeoffs/${takeoff.id}/answers`).send({ key: `quantite:${gouttiere.key}`, value: { value: "5", unit: "longueurs de 4 m" } }).expect(200);
    await agent.post(`/v1/takeoffs/${takeoff.id}/answers`).send({ key: `precision:${gouttiere.key}`, value: "demi-ronde 33, naissances à souder" }).expect(200);
    const voliges = takeoff.purchase.toBuy.find((b: { label: string }) => b.label.startsWith("Volig"));
    await agent.post(`/v1/takeoffs/${takeoff.id}/answers`).send({ key: `retire:${voliges.key}`, value: "oui" }).expect(200);
    const added = (await agent.post(`/v1/takeoffs/${takeoff.id}/lines`).send({ designation: "Chevilles à frapper 6 × 40 mm", quantity: "2", unit: "u", depuisApercu: true }).expect(201)).body;
    expect(added.status).toBe("validated");
    // La liste elle-même a changé…
    const list = (await agent.get(`/v1/projects/${projectId}/takeoff`)).body.takeoff;
    expect(list.status).toBe("validated");
    expect(list.purchase.toBuy.find((b: { key: string }) => b.key === gouttiere.key)).toMatchObject({ quantity: "5 longueurs de 4 m", precision: "demi-ronde 33, naissances à souder" });
    expect(list.purchase.toBuy.map((b: { key: string }) => b.key)).not.toContain(voliges.key);
    // … et l'aperçu la montre telle quelle.
    const preview = (await agent.post(`/v1/projects/${projectId}/price-requests/preview`).send({}).expect(200)).body;
    const rows = preview.document.blocs.find((b: { titre: string }) => b.titre === "Fournitures à chiffrer").lignes;
    expect(rows).toContainEqual({ designation: "Gouttière zinc demi-ronde dév. 33", quantite: "5 longueurs de 4 m", precision: "demi-ronde 33, naissances à souder", cle: gouttiere.key });
    expect(rows.map((r: { designation: string }) => r.designation)).not.toContain(voliges.label);
    expect(rows.map((r: { designation: string }) => r.designation)).toContain("Chevilles à frapper 6 × 40 mm");
    // Le journal : une entrée par correction, avec les sept champs.
    const events = await ctx.prisma.correctionEvent.findMany({ where: { projectId, action: "correct" }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => (e.context as Record<string, unknown>).quantite_corrigee)).toEqual(["5 longueurs de 4 m", "5 longueurs de 4 m", "0"]);
    expect(events[0]!.context).toMatchObject({ materiau: "Gouttière zinc demi-ronde dév. 33", quantite_calculee: "4 longueurs de 4 m", regle: "profil" });
  });
});

describe("compte de l'entreprise (§45.2, §45.3)", () => {
  it("coordonnées et logo : un SIRET a 14 chiffres, le logo est un PNG ou un JPEG, rien n'est obligatoire", async () => {
    const agent = await signUp(ctx.app, "c@example.fr", "Claire");
    await agent.post("/v1/companies").send({ name: "Zinc & Co", trades: ["roofing"] }).expect(201);
    expect((await agent.get("/v1/company/profile")).body).toEqual({ name: "Zinc & Co", address: null, siret: null, phone: null, email: null, hasLogo: false });
    expect((await agent.patch("/v1/company/profile").send({ siret: "123" })).status).toBe(400);
    expect((await agent.patch("/v1/company/profile").send({ email: "pas-un-mail" })).status).toBe(400);
    expect((await agent.patch("/v1/company/profile").send({ phone: "02 98 00 00 00" })).body).toMatchObject({ phone: "02 98 00 00 00", siret: null });
    expect((await agent.put("/v1/company/logo").attach("file", Buffer.from("%PDF-1.4"), { filename: "logo.png", contentType: "image/png" })).status).toBe(400);
    expect((await agent.put("/v1/company/logo").attach("file", LOGO, { filename: "logo.png", contentType: "image/png" })).body.hasLogo).toBe(true);
    const logo = await agent.get("/v1/company/logo").buffer(true);
    expect(logo.headers["content-type"]).toBe("image/png");
    expect((await agent.delete("/v1/company/logo")).body.hasLogo).toBe(false);
  });
});
