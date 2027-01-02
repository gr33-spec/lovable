import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ARDOISE, LITEAU, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";
import { PdfJsPdfReader } from "../src/modules/documents/infrastructure/pdfjs-pdf-reader.js";
import { DemandePersoService } from "../src/modules/recentrage/index.js";
import { MENTION_LIEN_NEGOCE, sansLiensDuNegoce } from "../src/platform/email/liens-du-negoce.js";

/**
 * RECETTE NÉGOCE DU 1er JANVIER 2027 (avant lancement), les défauts « gênants » :
 * 1. la copie « Envoyés » d'un e-mail parti à un négoce ne montre jamais ses liens personnels ;
 * 2. un prix unitaire hors d'échelle revient au négoce comme une question, jamais un refus ;
 * 3. le bon de commande PDF se rouvre, le même que celui parti au négoce ;
 * 5. « Vos résultats » du négoce compte une réponse comme l'admin, et ne dit jamais de taux ;
 * 6. une demande close refuse aussi la question et le refus du négoce, d'une phrase au vouvoiement ;
 * 7. une demande triée par métier ne parle que des lignes de son négoce (objet, e-mail, bref du PDF).
 */
let ctx: TestContext;
const avant = { MODE_REGROUPEMENT: process.env.MODE_REGROUPEMENT, ZONES_ACTIVES: process.env.ZONES_ACTIVES };
beforeAll(async () => {
  process.env.ZONES_ACTIVES = "22";
  process.env.MODE_REGROUPEMENT = "automatique";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const LIGNES = [
  { libelle: ARDOISE, quantite: "2500", unite: "pièces" },
  { libelle: LITEAU, quantite: "100", unite: "m" },
];
const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;
const jetonPour = (email: string) => lien(mailsVers(ctx, email).at(-1)!.text)!;
const publique = () => request(ctx.app.getHttpServer());
const binaire = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const morceaux: Buffer[] = [];
  res.on("data", (c: Buffer) => morceaux.push(c));
  res.on("end", () => cb(null, Buffer.concat(morceaux)));
};
async function pdfText(bytes: Uint8Array): Promise<string> {
  const content = await new PdfJsPdfReader().read(bytes, { maxPages: 20 });
  return content.pages.map((p) => p.lines.join("\n")).join("\n").replace(/\s+/g, " ");
}

async function demandeADeuxNegoces() {
  const a = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
  const negoces = ["b", "c"].map((x) => ({ nom: `Négoce ${x.toUpperCase()}`, email: `${x}@negoce.fr` }));
  const envoi = (await a.agent.post(`/v1/projects/${a.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: a.articles, negoces }).expect(201)).body as { id: string };
  const page = (await publique().get(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).expect(200)).body as { lignes: { cle: string; designation: string; unite: string }[] };
  const ardoise = page.lignes.find((l) => /Ardoise/.test(l.designation))!.cle;
  const liteau = page.lignes.find((l) => /Liteau/.test(l.designation))!.cle;
  return { a, envoi, ardoise, liteau };
}

describe("recette négoce du 1er janvier 2027", () => {
  it("2. un prix unitaire hors d'échelle (450 € l'ardoise) est une question au négoce : rien n'est enregistré avant son « oui », et il n'est jamais refusé", async () => {
    const { a, envoi, ardoise, liteau } = await demandeADeuxNegoces();
    const corps = { conditionsAcceptees: true, prix: { [ardoise]: 450, [liteau]: 0.9 }, livraisonHt: 80, delaiJours: 3, validiteJours: 30 };
    const question = (await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).send(corps).expect(200)).body;
    expect(question.fait).toBe(false);
    expect(question.aConfirmer).toEqual([expect.objectContaining({ cle: ardoise, prixHt: 450, totalHt: 1_125_000, quantite: 2500 })]);
    // Rien n'est parti : ni offre chez l'artisan, ni état « répondu » sur la page du négoce.
    expect((await publique().get(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).expect(200)).body).toMatchObject({ etat: "a_chiffrer", reponse: null });
    expect((await a.agent.get(`/v1/demandes-perso/${envoi.id}`).expect(200)).body.offres).toHaveLength(0);
    // Il corrige : le bon prix passe sans question.
    expect((await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}`).send({ ...corps, prix: { [ardoise]: 0.45, [liteau]: 0.9 } }).expect(200)).body.fait).toBe(true);
    // Ou il confirme : le prix est pris tel qu'il l'a écrit (avertir sans imposer).
    expect((await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).send({ ...corps, prixConfirmes: true }).expect(200)).body.fait).toBe(true);
    expect((await publique().get(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).expect(200)).body.reponse.prix[ardoise]).toBe(450);
  }, 60_000);

  it("1 et 3. « Envoyés » : aucune copie ne montre un lien personnel du négoce, et le bon de commande PDF se rouvre, le même que celui parti", async () => {
    const { a, envoi, ardoise, liteau } = await demandeADeuxNegoces();
    await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).send({ conditionsAcceptees: true, prix: { [ardoise]: 0.5, [liteau]: 0.9 }, livraisonHt: 80, delaiJours: 3, validiteJours: 30 }).expect(200);
    const vue = (await a.agent.get(`/v1/demandes-perso/${envoi.id}`).expect(200)).body as { offres: { recipientId: string }[] };
    await a.agent.post(`/v1/demandes-perso/${envoi.id}/commander`).send({ recipientId: vue.offres[0]!.recipientId, livraisonSouhaitee: "2099-12-03" }).expect(200);
    const bon = mailsVers(ctx, "b@negoce.fr").find((m) => /^Bon de commande/.test(m.subject))!;
    // Le négoce, lui, garde ses liens : confirmer la commande, ne plus recevoir ces e-mails.
    expect(bon.text).toMatch(/Confirmez la commande d'un clic :\nhttps?:\/\/\S+\/chiffrer\/\S+/);
    expect(bon.text).toMatch(/Ne plus recevoir ces e-mails : https?:\/\/\S+\/negoce\//);

    const envoyes = (await a.agent.get("/v1/messagerie/envoyes").expect(200)).body.items as { id: string; sorte: string; extrait: string }[];
    expect(envoyes.map((e) => e.sorte)).toEqual(expect.arrayContaining(["commande", "demande"]));
    const jetons = ["b", "c"].flatMap((x) => mailsVers(ctx, `${x}@negoce.fr`).map((m) => lien(m.text))).filter((j): j is string => !!j);
    expect(jetons.length).toBeGreaterThanOrEqual(3);
    for (const e of envoyes) {
      const m = (await a.agent.get(`/v1/messagerie/envoyes/${e.id}`).expect(200)).body as { texte: string; sorte: string };
      expect(`${m.texte}\n${e.extrait}`).not.toMatch(/https?:\/\/\S*\/(chiffrer|negoce)\//);
      expect(`${m.texte}\n${e.extrait}`).not.toMatch(/Ne plus recevoir ces e-mails/);
      for (const j of jetons) expect(m.texte).not.toContain(j);
      if (m.sorte === "commande") expect(m.texte).toContain(`Confirmez la commande d'un clic :\n${MENTION_LIEN_NEGOCE}`);
    }
    // Ni dans la base, ni dans le fil du négoce, ni dans l'export des données de l'artisan.
    const enBase = await ctx.prisma.messageEnvoye.findMany({ select: { texte: true } });
    expect(enBase.map((m) => m.texte).join("\n")).not.toMatch(/\/chiffrer\/|\/negoce\/|Ne plus recevoir/);
    const fil = (await a.agent.get(`/v1/messagerie/fil/${vue.offres[0]!.recipientId}`).expect(200)).body as { items: { sens: string; libelle: string; texte: string; id: string; fichiers: { id: string | null; nom: string }[] }[] };
    expect(fil.items.map((i) => i.texte).join("\n")).not.toMatch(/\/chiffrer\/|\/negoce\//);

    // Une copie gardée AVANT ce changement (le lien en clair) est nettoyée à l'affichage.
    const ancienne = await ctx.prisma.messageEnvoye.findFirstOrThrow({ where: { sorte: "commande" } });
    await ctx.prisma.messageEnvoye.update({ where: { id: ancienne.id }, data: { texte: bon.text } });
    const relue = (await a.agent.get(`/v1/messagerie/envoyes/${ancienne.id}`).expect(200)).body as { texte: string; pieces: string[]; fichiers: { id: string; nom: string; type: string; taille: number }[] };
    expect(relue.texte).not.toMatch(/https?:\/\/\S*\/(chiffrer|negoce)\/|Ne plus recevoir/);
    expect((await a.agent.get("/v1/messagerie/envoyes").expect(200)).body.items.map((e: { extrait: string }) => e.extrait).join("\n")).not.toMatch(/\/chiffrer\/|\/negoce\//);

    // 3. Le bon de commande : la pièce s'ouvre, octet pour octet celle de l'e-mail du négoce.
    const joint = Buffer.from(bon.attachments![0]!.contentBase64, "base64");
    expect(relue.pieces).toEqual([bon.attachments![0]!.filename]);
    expect(relue.fichiers).toEqual([expect.objectContaining({ nom: bon.attachments![0]!.filename, type: "application/pdf", taille: joint.length })]);
    const servi = await a.agent.get(`/v1/messagerie/envoyes/${ancienne.id}/fichiers/${relue.fichiers[0]!.id}`).buffer(true).parse(binaire).expect(200);
    expect(servi.headers["content-type"]).toBe("application/pdf");
    expect(servi.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(servi.body as Buffer, joint)).toBe(0);
    expect(await pdfText(servi.body as Buffer)).toMatch(/Bon de commande/i);
    // Dans le fil du négoce aussi, la pièce du bon porte son identifiant ; la demande de prix, non (elle se relit dans l'aperçu).
    const duFil = fil.items.filter((i) => i.sens === "envoye");
    expect(duFil.find((i) => i.libelle === "Bon de commande")!.fichiers[0]!.id).toBe(relue.fichiers[0]!.id);
    expect(duFil.find((i) => i.libelle === "Demande de prix")!.fichiers.every((f) => f.id === null)).toBe(true);
    // Une autre entreprise ne l'ouvre jamais.
    const intrus = await couvreurAvecListe(ctx, "z@toitures.fr", "Toitures Z", "1 rue du Port, 22500 Paimpol", LIGNES);
    await intrus.agent.get(`/v1/messagerie/envoyes/${ancienne.id}/fichiers/${relue.fichiers[0]!.id}`).expect(404);
    await intrus.agent.get(`/v1/messagerie/envoyes/${ancienne.id}`).expect(404);
  }, 90_000);

  it("1. le nettoyage : le lien de la demande devient une mention neutre, la ligne de désinscription disparaît, le reste ne bouge pas", () => {
    const texte = ["Bonjour,", "", "Pour répondre : déposez-le sur cette page (sans compte) :", "https://test.mobiiz.fr/chiffrer/AbCdEf0123456789_-xyz", "Une question ? 06 00 00 00 00. Voir https://www.exemple.fr/catalogue", "", "Ne plus recevoir ces e-mails : https://test.mobiiz.fr/negoce/opposition/abc.def"].join("\n");
    expect(sansLiensDuNegoce(texte)).toBe(["Bonjour,", "", "Pour répondre : déposez-le sur cette page (sans compte) :", MENTION_LIEN_NEGOCE, "Une question ? 06 00 00 00 00. Voir https://www.exemple.fr/catalogue"].join("\n"));
    expect(sansLiensDuNegoce("Accès : http://localhost:3000/negoce/rejoindre/xyz.")).toBe(`Accès : ${MENTION_LIEN_NEGOCE}`);
    expect(sansLiensDuNegoce("Rien à retirer ici.")).toBe("Rien à retirer ici.");
  });

  it("6. une demande close refuse la question et le refus du négoce, d'une phrase au vouvoiement, comme les prix (commande passée ailleurs, puis « C'est réglé »)", async () => {
    const { a, envoi, ardoise, liteau } = await demandeADeuxNegoces();
    // Avant la clôture, la question passe.
    await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}/precision`).send({ question: "Quelle teinte ?" }).expect(200);
    await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).send({ conditionsAcceptees: true, prix: { [ardoise]: 0.5, [liteau]: 0.9 }, livraisonHt: 80, delaiJours: 3, validiteJours: 30 }).expect(200);
    const vue = (await a.agent.get(`/v1/demandes-perso/${envoi.id}`).expect(200)).body as { offres: { recipientId: string }[] };
    const jetonC = jetonPour("c@negoce.fr");
    await a.agent.post(`/v1/demandes-perso/${envoi.id}/commander`).send({ recipientId: vue.offres[0]!.recipientId }).expect(200);
    const refus = async (chemin: string, corps: object) => (await publique().post(`/v1/public/chiffrer/${jetonC}${chemin}`).send(corps).expect(409)).body.error.details as { reason: string; message: string };
    const attendu = { reason: "demande_close", message: "Cette demande est close : votre client n'attend plus de réponse." };
    expect(await refus("/precision", { question: "Et la livraison ?" })).toEqual(attendu);
    expect(await refus("/refuser", { motif: "Pas en stock" })).toEqual(attendu);
    expect(await refus("", { conditionsAcceptees: true, prix: { [ardoise]: 0.4 }, livraisonHt: 0, delaiJours: null, validiteJours: 30 })).toEqual(attendu);
    expect(await refus("/reprendre", {})).toEqual(attendu);
    // Rien n'a changé chez l'artisan : ni « Ne chiffre pas », ni nouvelle question.
    const c = await ctx.prisma.priceRequestRecipient.findFirstOrThrow({ where: { supplier: { email: "c@negoce.fr" } } });
    expect(c).toMatchObject({ refuseLe: null, precisionQuestion: "Quelle teinte ?" });
    expect(c.status).not.toBe("declined");
    // Le négoce retenu : sa commande est passée, une question ou un refus ne passent plus par ce lien non plus.
    const jetonB = lien(mailsVers(ctx, "b@negoce.fr").find((m) => /^Bon de commande/.test(m.subject))!.text)!;
    expect((await publique().post(`/v1/public/chiffrer/${jetonB}/refuser`).send({}).expect(409)).body.error.details).toEqual({ reason: "deja_commande", message: "La commande est déjà passée : cette demande est close." });

    // « C'est réglé » sans commande dans Mobiiz (commandé par téléphone, ou abandonné) : même règle, et la page le dit.
    const autre = await demandeReglee();
    expect((await publique().get(`/v1/public/chiffrer/${autre.jeton}`).expect(200)).body.attribuee).toBe(true);
    expect((await publique().post(`/v1/public/chiffrer/${autre.jeton}/precision`).send({ question: "Toujours d'actualité ?" }).expect(409)).body.error.details).toEqual(attendu);
    expect((await publique().post(`/v1/public/chiffrer/${autre.jeton}/refuser`).send({}).expect(409)).body.error.details).toEqual(attendu);
  }, 90_000);

  async function demandeReglee() {
    const d = await couvreurAvecListe(ctx, "d@toitures.fr", "Toitures D", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const envoi = (await d.agent.post(`/v1/projects/${d.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: d.articles, negoces: [{ nom: "Négoce R", email: "r@negoce.fr" }] }).expect(201)).body as { id: string };
    const jeton = jetonPour("r@negoce.fr");
    await d.agent.post(`/v1/demandes-perso/${envoi.id}/regle`).expect(200);
    return { jeton };
  }

  it("5. « Vos résultats » : un devis déposé compte comme une réponse (la même définition que l'admin), et le taux de réponse n'est jamais rendu au négoce", async () => {
    await demandeADeuxNegoces();
    const compte = await ctx.prisma.compteNegoce.upsert({ where: { email: "b@negoce.fr" }, update: { inscritLe: new Date() }, create: { email: "b@negoce.fr", enseigne: "Négoce B", inscritLe: new Date(), departements: ["22"] } });
    const demandes = ctx.app.get(DemandePersoService);
    expect(await demandes.resultatsNegoce(compte.id)).toEqual({ demandesRecues: 1, reponses: 0, commandesGagnees: 0, caHt: 0 });
    // Il répond par son devis (déposé sur la page, ou joint à sa réponse par e-mail) : la demande passe « reçue », sans prix saisis.
    await ctx.prisma.priceRequestRecipient.updateMany({ where: { supplier: { email: "b@negoce.fr" } }, data: { status: "received", devisDeposeLe: new Date() } });
    const r = await demandes.resultatsNegoce(compte.id);
    expect(r).toEqual({ demandesRecues: 1, reponses: 1, commandesGagnees: 0, caHt: 0 });
    expect(Object.keys(r)).not.toContain("tauxReponse");
  }, 60_000);

  it("7. tri par métier : le zingueur lit un objet, un e-mail et un bref de PDF qui ne parlent que de ses lignes ; le généraliste garde le bref du chantier", async () => {
    const a = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", [
      { libelle: "Ardoise naturelle 32×22", quantite: "1000", unite: "pièces" },
      { libelle: "Tuile mécanique HP10", quantite: "300", unite: "pièces" },
      { libelle: "Gouttière zinc demi-ronde de 25", quantite: "24", unite: "m" },
    ]);
    const creer = async (nom: string, specialites: string[]) => (await a.agent.post("/v1/suppliers").send({ name: nom, email: `${nom.toLowerCase()}@negoce.fr`, specialites }).expect(201)).body.id as string;
    const zing = await creer("Zing", ["zinguerie"]);
    const gene = await creer("Gene", ["generaliste"]);
    const tri = (await a.agent.post(`/v1/projects/${a.projectId}/price-requests/repartition`).send({ supplierIds: [zing, gene] }).expect(200)).body as { groupes: { supplierIds: string[]; articles: string[]; lignes: string[] }[] };
    const lot = "lot-recette-1er-janvier";
    const partis: Record<string, { subject: string; text: string; pdf: string }> = {};
    for (const g of tri.groupes) {
      const demande = (await a.agent.post(`/v1/projects/${a.projectId}/price-requests`).send({ supplierIds: g.supplierIds, articles: g.articles, lot }).expect(201)).body as { recipients: { id: string }[] };
      await a.agent.post(`/v1/price-request-recipients/${demande.recipients[0]!.id}/send`).expect(200);
    }
    for (const nom of ["zing", "gene"]) {
      const m = mailsVers(ctx, `${nom}@negoce.fr`).at(-1)!;
      partis[nom] = { subject: m.subject, text: m.text, pdf: await pdfText(Buffer.from(m.attachments![0]!.contentBase64, "base64")) };
    }
    // Le zingueur : « zinguerie » partout, jamais la couverture, les tuiles ni les ardoises.
    expect(partis.zing!.subject).toMatch(/demande de prix zinguerie/);
    expect(partis.zing!.text).toMatch(/un chantier de zinguerie/);
    expect(partis.zing!.pdf).toMatch(/Gouttière/);
    expect(partis.zing!.pdf).toMatch(/Le chantier en bref\s+.{0,4}Zinguerie\./);
    expect(`${partis.zing!.subject}\n${partis.zing!.text}\n${partis.zing!.pdf}`).not.toMatch(/couverture|tuile|ardoise/i);
    // Le généraliste reçoit toute la liste : son objet et son bref restent ceux du chantier.
    expect(partis.gene!.subject).toMatch(/demande de prix couverture/);
    expect(partis.gene!.pdf).toMatch(/Ardoise/);
    expect(partis.gene!.pdf).toMatch(/Gouttière/);
  }, 90_000);
});
