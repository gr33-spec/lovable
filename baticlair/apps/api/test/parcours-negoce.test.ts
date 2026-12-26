import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ARDOISE, LITEAU, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, type Agent, type TestContext } from "./support/test-app.js";
import { DemandePersoService } from "../src/modules/recentrage/application/demande-perso.service.js";
import { ReponsesRecuesService } from "../src/modules/adresse-mobiiz/index.js";

/**
 * LE PARCOURS DU NÉGOCE (Greg, 6 novembre 2026, prompt maître point 13) : par le lien sécurisé, le dépôt du devis PDF (11 décembre 2026 ;
 * « Je vais répondre » est supprimé), « Je ne peux pas chiffrer » (motif), « J'ai besoin d'une précision » ; l'artisan voit chaque intention dans son suivi
 * et répond à la précision depuis MOBIIZ ; la réponse part au négoce et s'affiche sur sa page ; jamais un autre négoce.
 */
let ctx: TestContext;
const avant = { MODE_REGROUPEMENT: process.env.MODE_REGROUPEMENT, CRON_SECRET: process.env.CRON_SECRET, ZONES_ACTIVES: process.env.ZONES_ACTIVES };
beforeAll(async () => {
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.ZONES_ACTIVES = "22";
  process.env.MODE_REGROUPEMENT = "mois";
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
  { libelle: ARDOISE, quantite: "1000", unite: "pièces" },
  { libelle: LITEAU, quantite: "100", unite: "m" },
];
const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;
const jetonPour = (email: string) => lien(mailsVers(ctx, email).at(-1)!.text)!;
const publique = () => request(ctx.app.getHttpServer());

async function demandeEnvoyee() {
  const a = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
  const envoi = (
    await a.agent
      .post(`/v1/projects/${a.projectId}/demandes-perso`)
      .send({ but: "chiffrer", accord: true, articles: a.articles, negoces: [{ nom: "Négoce B", email: "b@negoce.fr" }, { nom: "Négoce C", email: "c@negoce.fr" }] })
      .expect(201)
  ).body;
  return { a, demandeId: envoi.id as string };
}
const destinataire = async (a: { agent: Agent; projectId: string }, demandeId: string, nom: string) =>
  (await a.agent.get(`/v1/projects/${a.projectId}/price-requests`).expect(200)).body.items
    .find((d: { id: string }) => d.id === demandeId)
    .recipients.find((r: { supplier: { name: string } }) => r.supplier.name === nom);

describe("le parcours du négoce", () => {
  it("« Je vais répondre » est supprimé (Greg, 11 décembre 2026) : la route répond 404 et la page ne le dit plus", async () => {
    await demandeEnvoyee();
    await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}/intention`).expect(404);
    expect((await publique().get(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}`).expect(200)).body).not.toHaveProperty("vaRepondre");
  });

  it("LE DEVIS PDF D'ABORD (Greg, 11 décembre 2026) : le résumé du chantier, le PDF de la demande, le dépôt (type vérifié, double envoi, e-mail de confirmation) ; le devis arrive dans Messages, rangé avec sa demande, sans aucune lecture", async () => {
    const { a, demandeId } = await demandeEnvoyee();
    const jeton = jetonPour("b@negoce.fr");
    const page = (await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body;
    expect(page.demande).toMatchObject({ date: expect.any(String), pdf: expect.any(Boolean) });
    expect(page.devis).toBeNull();
    // Un fichier qui n'est ni un PDF ni une photo : refusé sur son contenu, pas sur son nom.
    const faux = await publique().post(`/v1/public/chiffrer/${jeton}/devis`).attach("devis", Buffer.from("pas un pdf"), { filename: "devis.pdf", contentType: "application/pdf" }).expect(400);
    expect(faux.body.error?.details?.reason ?? faux.body.reason ?? JSON.stringify(faux.body)).toMatch(/fichier_refuse/);
    await publique().post(`/v1/public/chiffrer/${jeton}/devis`).expect(400);
    // Le bon fichier, un mot ; un second envoi dans la minute ne range rien de plus.
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
    const avant = ctx.emails.sent.length;
    const un = (await publique().post(`/v1/public/chiffrer/${jeton}/devis`).field("mot", "Dispo sous 5 jours.").attach("devis", pdf, { filename: "Devis 118.pdf", contentType: "application/pdf" }).expect(200)).body;
    const deux = (await publique().post(`/v1/public/chiffrer/${jeton}/devis`).attach("devis", pdf, { filename: "Devis 118.pdf", contentType: "application/pdf" }).expect(200)).body;
    expect(un).toMatchObject({ fait: true, deja: false });
    // « En déposant votre devis, vous acceptez les conditions » : la version est gardée avec le dépôt (empreinte de l'e-mail).
    const acceptations = await ctx.prisma.acceptationConditionsNegoce.findMany({ where: { source: "depot" } });
    expect(acceptations).toHaveLength(1);
    expect(acceptations[0]!.version).toBe((await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body.conditions.version);
    expect(acceptations[0]!.emailHash).not.toContain("@");
    expect(deux).toEqual({ fait: true, deja: true });
    const recus = await ctx.prisma.emailRecuArtisan.findMany({ where: { companyId: a.companyId }, include: { fichiers: true } });
    expect(recus).toHaveLength(1);
    expect(recus[0]).toMatchObject({ texte: "Dispo sous 5 jours.", authentifie: true, indesirable: false, projectId: a.projectId });
    expect(recus[0]!.fichiers.map((f) => [f.nom, f.type])).toEqual([["Devis 118.pdf", "application/pdf"]]);
    // Rangé avec la bonne demande : le destinataire de Négoce B.
    const b = await destinataire(a, demandeId, "Négoce B");
    expect(recus[0]!.recipientId).toBe(b.id);
    // Le négoce reçoit sa confirmation (boîte de test), une seule fois.
    expect(ctx.emails.sent.slice(avant).filter((m) => m.to === "b@negoce.fr" && m.subject === "Devis bien reçu · Toitures A")).toHaveLength(1);
    expect((await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body.devis).toMatchObject({ depose: true });
    // Côté artisan : dans Messages, avec le nom du négoce, le mot et la pièce jointe.
    const liste = (await a.agent.get("/v1/recus").expect(200)).body;
    const items = (Array.isArray(liste) ? liste : liste.items) as { negoce?: string | null; texte?: string | null; fichiers: { nom: string }[] }[];
    const vu = items.find((e) => e.fichiers.some((f) => f.nom === "Devis 118.pdf"))!;
    expect(vu).toBeTruthy();
    expect(vu.texte).toBe("Dispo sous 5 jours.");
    // Aucune lecture, aucune analyse comptée.
    expect(await ctx.prisma.aiExecution.count({ where: { companyId: a.companyId } })).toBe(0);
  });

  it("UN GROS DEVIS (Greg, 12 décembre 2026, « Devis Morellec .pdf » refusé) : au-delà de 3 Mo il part en morceaux, recollés à l'octet près ; le nom avec espaces et accents est gardé ; un envoi incomplet est refusé en clair", async () => {
    const { a } = await demandeEnvoyee();
    const jeton = jetonPour("b@negoce.fr");
    // Un PDF de 7 Mo (plusieurs pages d'un logiciel de devis) : 3 morceaux de 3 Mo au plus.
    const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(7 * 1024 * 1024, 7), Buffer.from("\n%%EOF\n")]);
    const MORCEAU = 3 * 1024 * 1024;
    const envoi = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
    const morceaux = Math.ceil(pdf.length / MORCEAU);
    expect(morceaux).toBe(3);
    // Un envoi incomplet (le dernier morceau manque) : refusé, en clair, rien de rangé.
    for (let rang = 0; rang < morceaux - 1; rang++)
      await publique().post(`/v1/public/chiffrer/${jeton}/devis/morceau`).field("envoi", envoi).field("rang", String(rang)).attach("morceau", pdf.subarray(rang * MORCEAU, (rang + 1) * MORCEAU), { filename: "morceau", contentType: "application/octet-stream" }).expect(200);
    const incomplet = await publique().post(`/v1/public/chiffrer/${jeton}/devis`).field("envoi", envoi).field("morceaux", String(morceaux)).field("nom", "Devis Morellec .pdf").expect(400);
    expect(JSON.stringify(incomplet.body)).toMatch(/envoi_incomplet/);
    // Un morceau trop gros (au-delà de 3 Mo) : refusé avant tout rangement.
    await publique().post(`/v1/public/chiffrer/${jeton}/devis/morceau`).field("envoi", envoi).field("rang", "0").attach("morceau", Buffer.alloc(MORCEAU + 10), { filename: "morceau" }).expect((r) => expect([400, 413]).toContain(r.status));
    // Le dernier morceau arrive : le dépôt recolle, range, efface les morceaux.
    await publique().post(`/v1/public/chiffrer/${jeton}/devis/morceau`).field("envoi", envoi).field("rang", String(morceaux - 1)).attach("morceau", pdf.subarray((morceaux - 1) * MORCEAU), { filename: "morceau" }).expect(200);
    await publique().post(`/v1/public/chiffrer/${jeton}/devis/morceau`).field("envoi", envoi).field("rang", "0").attach("morceau", pdf.subarray(0, MORCEAU), { filename: "morceau" }).expect(200);
    expect((await publique().post(`/v1/public/chiffrer/${jeton}/devis`).field("envoi", envoi).field("morceaux", String(morceaux)).field("nom", "Devis Morellec .pdf").field("mot", "Bonjour, ci-joint ton devis").expect(200)).body).toMatchObject({ fait: true, deja: false });
    const recu = await ctx.prisma.emailRecuArtisan.findFirstOrThrow({ where: { companyId: a.companyId }, include: { fichiers: true } });
    expect(recu.fichiers[0]!.nom).toBe("Devis Morellec.pdf");
    expect(Buffer.from(recu.fichiers[0]!.contenu).equals(pdf)).toBe(true);
    expect(await ctx.prisma.depotDevisMorceau.count()).toBe(0);
    // Un nom avec accents, envoyé d'un bloc par un autre négoce : relu en UTF-8, jamais « Ã© ».
    const c = jetonPour("c@negoce.fr");
    await publique().post(`/v1/public/chiffrer/${c}/devis`).attach("devis", Buffer.from("%PDF-1.4\n%%EOF\n"), { filename: "Devis n°125 é.pdf", contentType: "application/pdf" }).expect(200);
    const noms = (await ctx.prisma.emailRecuFichier.findMany({ select: { nom: true } })).map((f) => f.nom);
    expect(noms).toContain("Devis n°125 é.pdf");
    // Un HEIC non converti par le téléphone est refusé avec la raison (la conversion se fait sur le téléphone).
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(32)]);
    const refus = await publique().post(`/v1/public/chiffrer/${jeton}/devis`).attach("devis", heic, { filename: "IMG_0001.HEIC", contentType: "image/heic" });
    expect(refus.status).toBe(400);
    expect(JSON.stringify(refus.body)).toMatch(/Format non accepté/);
  });

  it("UNE PHOTO DE DEVIS (Greg, 12 décembre 2026) arrive chez l'artisan sous « Devis <négoce> <date>.jpg », jamais « IMG_0001.jpg » ; un PDF garde son nom", async () => {
    await demandeEnvoyee();
    const photo = await sharp({ create: { width: 60, height: 80, channels: 3, background: "#ddd" } }).jpeg().toBuffer();
    await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}/devis`).attach("devis", photo, { filename: "IMG_0001.jpg", contentType: "image/jpeg" }).expect(200);
    const recue = await ctx.prisma.emailRecuFichier.findFirstOrThrow({ select: { nom: true, type: true } });
    expect(recue.type).toBe("image/jpeg");
    expect(recue.nom).toMatch(/^Devis Négoce C \d{2}-\d{2}-\d{4}\.jpg$/);
  });

  it("UNE PANNE AU DÉPÔT part en alerte à l'admin (un négoce qui échoue ne réessaiera pas) ; un refus expliqué, non", async () => {
    await demandeEnvoyee();
    const service = ctx.app.get(DemandePersoService);
    const alertes: string[] = [];
    service.brancherAlerte((m) => alertes.push(m));
    const reponses = ctx.app.get(ReponsesRecuesService);
    service.brancherDevisDepose(async () => {
      throw new Error("stockage indisponible");
    });
    try {
      await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}/devis`).attach("devis", Buffer.from("%PDF-1.4\n%%EOF\n"), { filename: "Devis Morellec .pdf", contentType: "application/pdf" }).expect(500);
      expect(alertes).toHaveLength(1);
      expect(alertes[0]).toMatch(/Dépôt d'un devis négoce échoué : stockage indisponible.*Devis Morellec/);
      // Un fichier refusé (ni PDF, ni photo) n'est pas une panne : pas d'alerte.
      await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}/devis`).attach("devis", Buffer.from("texte"), { filename: "devis.pdf" }).expect(400);
      expect(alertes).toHaveLength(1);
    } finally {
      service.brancherDevisDepose((d) => reponses.devisDepose(d));
    }
  });

  it("« Je ne peux pas chiffrer » avec un motif : l'artisan est prévenu une fois, le motif s'affiche, la ligne passe « Ne chiffre pas »", async () => {
    const { a, demandeId } = await demandeEnvoyee();
    await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}/refuser`).send({ motif: "Pas d'ardoise d'Espagne en stock" }).expect(200);
    await publique().post(`/v1/public/chiffrer/${jetonPour("c@negoce.fr")}/refuser`).send({}).expect(200);
    const c = await destinataire(a, demandeId, "Négoce C");
    expect(c.status).toBe("declined");
    // Greg, 6 décembre 2026 : l'e-mail unique de notification de message (avant : « X ne peut pas chiffrer ta demande »).
    const refus = mailsVers(ctx, "a@toitures.fr").filter((m) => m.subject === "Tu as un nouveau message d'un négoce sur Mobiiz" && /Ne peut pas chiffrer/.test(m.text));
    expect(refus).toHaveLength(1);
    expect(refus[0]!.text).toContain("Pas d'ardoise d'Espagne en stock");
    expect(refus[0]!.text).not.toMatch(/Négoce B/);
    // Le second refus (sans motif) garde l'état « refusé » ; le motif est celui du dernier geste.
    expect(c.negoce.refusMotif).toBeNull();
  });

  it("« J'ai besoin d'une précision » : la question va à l'artisan, sa réponse va au négoce et s'affiche sur sa page", async () => {
    const { a, demandeId } = await demandeEnvoyee();
    const jetonB = jetonPour("b@negoce.fr");
    await publique().post(`/v1/public/chiffrer/${jetonB}/precision`).send({ question: "x" }).expect(400);
    await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}/precision`).send({ question: "Les liteaux : traités classe 2 ou classe 4 ?" }).expect(200);
    const mail = mailsVers(ctx, "a@toitures.fr").find((m) => /a besoin d'une précision/.test(m.subject))!;
    expect(mail.text).toContain("Les liteaux : traités classe 2 ou classe 4 ?");
    expect(mail.text).toContain("?onglet=suivi");
    // Recette « public », 25 décembre 2026 : cette alerte à l'artisan porte son lien de désinscription en un clic.
    expect(mail.text).toMatch(/Ne plus recevoir ces e-mails : \S+\/emails\/stop\/\S+/);
    const b = await destinataire(a, demandeId, "Négoce B");
    expect(b.negoce.precision).toMatchObject({ question: "Les liteaux : traités classe 2 ou classe 4 ?", reponse: null });
    // « À faire » : la question attend l'artisan, puis disparaît une fois répondue.
    const aFaire = async () => (await a.agent.get("/v1/questions-des-negoces").expect(200)).body.items.filter((i: { cle: string }) => i.cle.startsWith("precision:"));
    expect(await aFaire()).toEqual([expect.objectContaining({ texte: "Négoce B a besoin d'une précision", href: `/chantiers/${a.projectId}?onglet=suivi` })]);
    await a.agent.post(`/v1/price-request-recipients/${b.id}/precision`).send({ reponse: "Classe 4, autoclave vert." }).expect(200);
    expect(await aFaire()).toEqual([]);
    const auNegoce = mailsVers(ctx, "b@negoce.fr").at(-1)!;
    expect(auNegoce.subject).toBe("Réponse à votre question : Toitures A");
    expect(auNegoce.text).toContain("Classe 4, autoclave vert.");
    expect(mailsVers(ctx, "c@negoce.fr").some((m) => /Classe 4/.test(m.text))).toBe(false);
    const page = (await publique().get(`/v1/public/chiffrer/${jetonB}`).expect(200)).body;
    expect(page.precision).toMatchObject({ question: "Les liteaux : traités classe 2 ou classe 4 ?", reponse: "Classe 4, autoclave vert." });
    // Une précision sans question ne se répond pas.
    const c = await destinataire(a, demandeId, "Négoce C");
    expect((await a.agent.post(`/v1/price-request-recipients/${c.id}/precision`).send({ reponse: "?" })).status).toBe(400);
  });

  it("isolation : une autre entreprise ne répond pas à la précision d'un négoce de A", async () => {
    const { a, demandeId } = await demandeEnvoyee();
    await publique().post(`/v1/public/chiffrer/${jetonPour("b@negoce.fr")}/precision`).send({ question: "Quel accès pour le camion ?" }).expect(200);
    const b = await destinataire(a, demandeId, "Négoce B");
    const autre = await couvreurAvecListe(ctx, "x@toitures.fr", "Toitures X", "8 rue du Port, 22700 Perros-Guirec", LIGNES);
    expect((await autre.agent.post(`/v1/price-request-recipients/${b.id}/precision`).send({ reponse: "Par la rue" })).status).toBe(404);
    expect((await destinataire(a, demandeId, "Négoce B")).negoce.precision.reponse).toBeNull();
  });
});

describe("le coût réellement livré (Greg, 7 novembre 2026)", () => {
  it("le négoce dit livraison en plusieurs fois, minimum et déchargement ; la disponibilité se déduit ; l'artisan le voit", async () => {
    const { a, demandeId } = await demandeEnvoyee();
    const jeton = jetonPour("b@negoce.fr");
    const jetonC = jetonPour("c@negoce.fr");
    const cles = ((await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body.lignes as { cle: string }[]).map((l) => l.cle);
    await publique().post(`/v1/public/chiffrer/${jeton}`).send({ conditionsAcceptees: true, prix: { [cles[0]!]: 1.1 }, livraisonHt: 60, delaiJours: 5, validiteJours: 14, livraisons: "plusieurs", minimumCommandeHt: 500, dechargement: "Hayon, pas de grue" }).expect(200);
    const page = (await publique().get(`/v1/public/chiffrer/${jeton}`).expect(200)).body;
    expect(page.reponse).toMatchObject({ disponibilite: "partielle", lignesChiffrees: 1, lignesDemandees: 2, livraisons: "plusieurs", minimumCommandeHt: 500, dechargement: "Hayon, pas de grue" });
    // Tout est facultatif : la réponse d'avant passe encore telle quelle.
    await publique().post(`/v1/public/chiffrer/${jetonC}`).send({ conditionsAcceptees: true, prix: { [cles[0]!]: 1.2, [cles[1]!]: 0.9 }, livraisonHt: 0, delaiJours: null, validiteJours: 14 }).expect(200);
    expect((await publique().get(`/v1/public/chiffrer/${jetonC}`).expect(200)).body.reponse).toMatchObject({ disponibilite: "complete", livraisons: null, minimumCommandeHt: null });
    const b = await destinataire(a, demandeId, "Négoce B");
    expect(b.negoce.conditions).toEqual({ livraisons: "plusieurs", minimumCommandeHt: 500, dechargement: "Hayon, pas de grue" });
  });
});
