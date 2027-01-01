import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ARDOISE, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { inscrireNegoce } from "./support/negoce.js";
import { signerJetonNegoce } from "../src/modules/groupe/application/jetons-negoce.js";
import type { AppConfig } from "../src/platform/config/config.js";
import { CONFIG } from "../src/platform/tokens.js";
import { makePdf } from "./support/pdf-fixtures.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LES DROITS RGPD EN LIBRE-SERVICE (Greg, 24 octobre 2026, partie D) : un devis client anonymisé avant d'être stocké ;
 * l'export JSON et PDF (artisan et négoce) ; la suppression du compte (preuve d'acceptation gardée 5 ans, commandes gardées
 * 10 ans sans nom) ; « Ne plus recevoir ces e-mails » en un clic ; « Ne plus jamais être contacté » côté négoce, et la liste
 * d'exclusion respectée même quand un autre artisan rajoute le même e-mail ; les purges du registre, dates forcées.
 */
let ctx: TestContext;
const avant = { GROUPE: process.env.GROUPE, CRON_SECRET: process.env.CRON_SECRET };
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.CRON_SECRET = "secret-de-la-tache";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [cle, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[cle];
    else process.env[cle] = v;
  }
});

const AVANT = "2026-10-10T08:00:00.000Z";
const serveur = () => request(ctx.app.getHttpServer());
const purge = (maintenant: string) =>
  serveur().get(`/v1/internal/purge-inactive?maintenant=${encodeURIComponent(maintenant)}`).set("authorization", `Bearer ${process.env.CRON_SECRET}`).expect(200);
/** Un artisan avec son adresse : le département de ses négoces en vient. */
async function artisan(email: string, nom: string, adresse = "3 rue des Ajoncs, 22300 Lannion") {
  const x = await signUpWithCompany(ctx.app, email, nom);
  await x.agent.patch("/v1/company/profile").send({ name: nom, address: adresse, siret: null, phone: null, email: null }).expect(200);
  return x;
}
const lien = (texte: string, motif: RegExp) => motif.exec(texte)?.[1] ?? null;

describe("anonymisation d'un devis client", { timeout: 60_000 }, () => {
  it("le nom, le téléphone, l'e-mail et la rue du client sont retirés avant le stockage ; la commune reste", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "anonyme@toitures.fr", "Toitures Anonyme");
    const projectId = (await agent.post("/v1/projects").send({ name: "Chantier" }).expect(201)).body.id as string;
    const titre = "Client : M. Kerbrat Yann, 17 rue des Goélands 22300 Lannion, Tél 06 12 34 56 78, yann.kerbrat@gmail.com";
    const pdf = await makePdf(["devis"], undefined, undefined, titre);
    await agent.post(`/v1/projects/${projectId}/documents`).field("purpose", "client_quote").attach("file", Buffer.from(pdf), { filename: "devis.pdf", contentType: "application/pdf" }).expect(201);
    const pages = await ctx.prisma.documentPage.findMany({ where: { processing: { document: { projectId } } } });
    const texte = JSON.stringify(pages.map((p) => p.lines));
    expect(texte).not.toMatch(/Kerbrat|Goélands|06 12 34 56 78|gmail/);
    expect(texte).toMatch(/22300 Lannion/);
  });
});

describe("export et suppression du compte artisan", { timeout: 60_000 }, () => {
  it("export JSON et PDF, puis suppression : preuve CGU gardée, aucune donnée nominative restante", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "export@toitures.fr", "Toitures Export");
    await agent.post("/v1/me/cgu").send({ version: "2026-10-24" }).expect(200);
    const json = (await agent.get("/v1/me/export").expect(200)).body as { user: { email: string; cguVersion: string }; companies: { name: string; negoces: unknown }[] };
    expect(json.user).toMatchObject({ email: "export@toitures.fr", cguVersion: "2026-10-24" });
    expect(json.companies[0]).toMatchObject({ name: "Toitures Export" });
    expect(json.companies[0]!.negoces).toBeDefined();
    const pdf = await agent.get("/v1/me/export.pdf").buffer(true).parse((res, cb) => {
      const morceaux: Buffer[] = [];
      res.on("data", (c: Buffer) => morceaux.push(c));
      res.on("end", () => cb(null, Buffer.concat(morceaux)));
    }).expect(200);
    expect(pdf.headers["content-type"]).toMatch(/application\/pdf/);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");

    await agent.delete("/v1/me").send({ confirm: "SUPPRIMER" }).expect(200);
    expect(await ctx.prisma.company.findUnique({ where: { id: companyId } })).toBeNull();
    expect(await ctx.prisma.user.findFirst({ where: { email: "export@toitures.fr" } })).toBeNull();
    const preuve = await ctx.prisma.preuveAcceptation.findFirst({ where: { sorte: "cgu", version: "2026-10-24" } });
    expect(preuve).not.toBeNull();
    expect(preuve!.email).not.toMatch(/@/);
  });

  // Constat RGPD du 1er janvier 2027, écart 16 : « Télécharger mes données » ne rendait ni l'abonnement, ni la messagerie,
  // ni le site, ni les achats groupés, ni le portable validé, ni les signalements, réglages, liste d'attente, invitations.
  it("l'export rend aussi l'abonnement et ses factures, la messagerie, le site, les achats groupés, le portable validé, les réglages, la liste d'attente, les invitations, les signalements et les connexions ; jamais un fichier, un jeton ni les données d'une autre entreprise", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "complet@toitures.fr", "Toitures Complet");
    const autre = await signUpWithCompany(ctx.app, "voisin@toitures.fr", "Toitures Voisin");
    const p = ctx.prisma;
    const userId = (await p.user.findFirstOrThrow({ where: { email: "complet@toitures.fr" } })).id;
    const le = new Date("2026-12-01T09:00:00.000Z");
    await p.company.update({ where: { id: companyId }, data: { telephoneVerifie: "0612345678", telephoneVerifieLe: le } });
    await p.abonnement.create({ data: { companyId, statut: "actif", fournisseur: "stripe", formule: "pro", periodicite: "mensuel", stripeCustomerId: "cus_secret_export", stripeSubscriptionId: "sub_secret_export", tarif: "lancement" } });
    await p.factureAbonnement.create({ data: { numero: "F-EXPORT-0001", serie: "F-EXPORT", rang: 1, companyId, raisonSociale: "Toitures Complet", periodeDebut: le, periodeFin: le, montantHtCentimes: 1990, tvaCentimes: 398, ttcCentimes: 2388, tauxTva: 20, emiseLe: le } });
    const recu = await p.emailRecuArtisan.create({ data: { companyId, adresse: "toitures-complet@mobiiz.fr", de: "comptoir@negoce-export.fr", objet: "Votre devis ardoises", texte: "Bonjour, voici notre devis.", recuLe: le } });
    await p.emailRecuFichier.create({ data: { emailId: recu.id, nom: "devis-negoce.pdf", type: "application/pdf", taille: 17, contenu: Buffer.from("CONTENU-DU-FICHIER") } });
    await p.messageEnvoye.create({ data: { companyId, sorte: "reponse", destinataire: "comptoir@negoce-export.fr", objet: "Re: Votre devis ardoises", texte: "Merci, je regarde." } });
    await p.pageEntreprise.create({ data: { companyId, adresse: "toitures-complet-export", accroche: "Couvreur à Paimpol", presentation: "Trois générations de couvreurs." } });
    await p.realisationPage.create({ data: { companyId, titre: "Longère en ardoise", commune: "Paimpol" } });
    await p.photoPage.create({ data: { companyId, legende: "Vue du faîtage", statut: "prete", largeur: 1600, hauteur: 1200 } });
    await p.messageSite.create({ data: { companyId, nom: "Mme Le Goff", telephone: "0699887766", commune: "Lannion", message: "Pouvez-vous passer voir ma toiture ?" } });
    const achat = await p.achatGroupeV1.create({ data: { type: "ardoise", cle: "ardoise-export", nom: "Ardoise 32 × 22", lot: "couverture", departement: "22", reception: "livraison", dateBesoin: le, ouvertJusquau: le } });
    await p.besoinGroupeV1.create({ data: { achatId: achat.id, companyId, designation: "Ardoise 32 × 22", attributs: {}, quantite: 2500, quantiteSaisie: 2500, uniteSaisie: "ardoises", reception: "livraison", lieu: "Paimpol (22500)", dateBesoin: le, statut: "confirme" } });
    await p.besoinGroupeV1.create({ data: { achatId: achat.id, companyId: autre.companyId, designation: "Ardoise du voisin", attributs: {}, quantite: 999, quantiteSaisie: 999, uniteSaisie: "ardoises", reception: "livraison", lieu: "Guingamp (22200)", dateBesoin: le, statut: "confirme" } });
    await p.reglageAlertes.create({ data: { companyId, conseils: true, adresseNotifications: "alertes@toitures.fr" } });
    await p.listeAttenteMetier.create({ data: { email: "complet@toitures.fr", metier: "missions", departement: "22", consentementLe: le, consentementVersion: "2026-12-12" } });
    await p.signalement.create({ data: { origine: "artisan", page: "/chantiers", message: "Le bouton ne répond pas", email: "complet@toitures.fr", companyId, userId, capture: Buffer.from("CAPTURE-ECRAN") } });
    await p.invitationArtisan.upsert({ where: { companyId }, create: { companyId, code: "CODEEXPORT" }, update: { code: "CODEEXPORT" } });
    await p.invitationSuivi.create({ data: { inviteurId: companyId, inviteId: autre.companyId, code: "CODEEXPORT" } });

    const res = await agent.get("/v1/me/export").expect(200);
    const json = res.body as { sessions: { ipAddress: string | null }[]; listeAttente: { metier: string }[]; signalements: { message: string }[]; companies: Record<string, unknown>[] };
    expect(json.sessions.length).toBeGreaterThan(0);
    expect(json.listeAttente).toMatchObject([{ metier: "missions", departement: "22", consentementVersion: "2026-12-12" }]);
    expect(json.signalements).toMatchObject([{ page: "/chantiers", message: "Le bouton ne répond pas" }]);
    const c = json.companies[0]!;
    expect(c).toMatchObject({
      name: "Toitures Complet",
      telephoneVerifie: "0612345678",
      abonnement: { statut: "actif", formule: "pro", tarif: "lancement" },
      factures: [{ numero: "F-EXPORT-0001", ttcCentimes: 2388 }],
      emailsRecus: [{ de: "comptoir@negoce-export.fr", objet: "Votre devis ardoises", texte: "Bonjour, voici notre devis.", fichiers: [{ nom: "devis-negoce.pdf", type: "application/pdf", taille: 17 }] }],
      messagesEnvoyes: [{ destinataire: "comptoir@negoce-export.fr", texte: "Merci, je regarde." }],
      site: { adresse: "toitures-complet-export", accroche: "Couvreur à Paimpol" },
      siteRealisations: [{ titre: "Longère en ardoise", commune: "Paimpol" }],
      sitePhotos: [{ legende: "Vue du faîtage", largeur: 1600 }],
      siteDemandes: [{ nom: "Mme Le Goff", message: "Pouvez-vous passer voir ma toiture ?" }],
      achatsGroupes: [{ designation: "Ardoise 32 × 22", lieu: "Paimpol (22500)", statut: "confirme" }],
      reglagesNotifications: { conseils: true, adresseNotifications: "alertes@toitures.fr" },
      invitation: { code: "CODEEXPORT" },
    });
    expect(c.invitesLe).toHaveLength(1);
    // Jamais le contenu d'un fichier, un identifiant du prestataire de paiement, un jeton, ni rien d'une autre entreprise.
    const brut = JSON.stringify(json);
    for (const interdit of ["CONTENU-DU-FICHIER", "CAPTURE-ECRAN", "cus_secret_export", "sub_secret_export", "Ardoise du voisin", "Toitures Voisin", "voisin@toitures.fr", "\"token\"", "\"jeton\""]) expect(brut).not.toContain(interdit);
    // Le PDF lisible porte les mêmes rubriques.
    const pdf = await agent.get("/v1/me/export.pdf").buffer(true).parse((r, cb) => {
      const morceaux: Buffer[] = [];
      r.on("data", (x: Buffer) => morceaux.push(x));
      r.on("end", () => cb(null, Buffer.concat(morceaux)));
    }).expect(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    // L'autre entreprise ne reçoit rien de celle-ci.
    const voisin = JSON.stringify((await autre.agent.get("/v1/me/export").expect(200)).body);
    for (const interdit of ["Toitures Complet", "Mme Le Goff", "F-EXPORT-0001", "comptoir@negoce-export.fr", "CODEEXPORT"]) expect(voisin).not.toContain(interdit);
  });
});

describe("e-mails : désabonnement en un clic", { timeout: 120_000 }, () => {
  it("le lien de chaque notification coupe les e-mails suivants ; Compte les remet", async () => {
    const adresse = "3 rue des Ajoncs, 22300 Lannion";
    const A = await couvreurAvecListe(ctx, "stop@toitures.fr", "Toitures Stop", adresse, [{ libelle: ARDOISE, quantite: "2400", unite: "pièces" }]);
    // La demande de prix à deux négoces ; chaque chiffrage prévient l'artisan par e-mail, avec le lien qui coupe les e-mails.
    const envoi = await A.agent.post(`/v1/projects/${A.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: A.articles, negoces: [{ nom: "Négoce Stop 1", email: "n1-stop@negoce.fr" }, { nom: "Négoce Stop 2", email: "n2-stop@negoce.fr" }] }).expect(201);
    expect(envoi.body.destinataires).toHaveLength(2);
    const chiffrer = async (email: string, prix: number) => {
      const j = /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(mailsVers(ctx, email).at(-1)!.text)![1]!;
      const cles = ((await serveur().get(`/v1/public/chiffrer/${j}`).expect(200)).body.lignes as { cle: string }[]).map((l) => l.cle);
      await serveur().post(`/v1/public/chiffrer/${j}`).send({ conditionsAcceptees: true, prix: Object.fromEntries(cles.map((c) => [c, prix])), livraisonHt: 0, delaiJours: 2, validiteJours: 14 }).expect(200);
    };
    const avantNotif = mailsVers(ctx, A.email).length;
    await chiffrer("n1-stop@negoce.fr", 0.92);
    const notif = mailsVers(ctx, A.email).slice(avantNotif).at(-1)!;
    const jeton = lien(notif.text, /Ne plus recevoir ces e-mails : \S+\/emails\/stop\/([A-Za-z0-9_.-]+)/);
    expect(jeton).not.toBeNull();
    // La page ne coupe rien au chargement ; le bouton, si.
    expect((await serveur().get(`/v1/emails/stop/${jeton}`).expect(200)).body).toMatchObject({ entreprise: "Toitures Stop", coupes: false });
    await serveur().post(`/v1/emails/stop/${jeton}`).expect(200);
    expect((await A.agent.get("/v1/me/emails").expect(200)).body).toEqual({ actifs: false });
    const apresStop = mailsVers(ctx, A.email).length;
    await chiffrer("n2-stop@negoce.fr", 0.95);
    expect(mailsVers(ctx, A.email).length).toBe(apresStop);
    // Un jeton faux : rien.
    await serveur().post("/v1/emails/stop/faux").expect(404);
    await A.agent.put("/v1/me/emails").send({ actifs: true }).expect(200);
    expect((await A.agent.get("/v1/me/emails").expect(200)).body).toEqual({ actifs: true });
  });
});

describe("négoce : opposition, liste d'exclusion, export, suppression", { timeout: 120_000 }, () => {
  it("« Ne plus jamais être contacté » : un autre artisan qui rajoute le même e-mail n'envoie aucune invitation", async () => {
    const A = await artisan("oppo-a@toitures.fr", "Toitures Oppo A");
    await A.agent.post(`/v1/groupe/negoces?maintenant=${AVANT}`).send({ nom: "Négoce Refus", email: "refus@negoce.fr", familles: ["couverture"] }).expect(201);
    // Un seul e-mail au négoce (16 novembre 2026) : l'ajout n'envoie plus d'invitation. Le lien d'opposition (le même jeton
    // que celui des e-mails de clôture) reste valable.
    expect(mailsVers(ctx, "refus@negoce.fr")).toHaveLength(0);
    const compte = await ctx.prisma.compteNegoce.findFirstOrThrow({ where: { email: "refus@negoce.fr" } });
    const jeton = signerJetonNegoce(ctx.app.get<AppConfig>(CONFIG).authSecret, { sorte: "opposition", compteId: compte.id }, new Date(AVANT));
    const page = (await serveur().get(`/v1/negoce/opposition/${jeton}?maintenant=${AVANT}`).expect(200)).body;
    expect(JSON.stringify(page)).not.toMatch(/Toitures Oppo A/);
    await serveur().post(`/v1/negoce/opposition/${jeton}?maintenant=${AVANT}`).expect(200);
    expect(await ctx.prisma.exclusionContact.count({ where: { sorte: "email", source: "opposition" } })).toBeGreaterThan(0);

    const B = await artisan("oppo-b@toitures.fr", "Toitures Oppo B");
    const avantAjout = mailsVers(ctx, "refus@negoce.fr").length;
    await B.agent.post(`/v1/groupe/negoces?maintenant=${AVANT}`).send({ nom: "Négoce Refus", email: "REFUS@negoce.fr", familles: ["couverture"] }).expect(201);
    expect(mailsVers(ctx, "refus@negoce.fr").length).toBe(avantAjout);
  });

  it("export JSON et PDF du négoce, puis suppression : exclusion, preuve des conditions, plus de session", async () => {
    const A = await artisan("sup-a@toitures.fr", "Toitures Sup", "3 rue des Ajoncs, 29600 Morlaix");
    await A.agent.post(`/v1/groupe/negoces?maintenant=${AVANT}`).send({ nom: "Négoce Sup", email: "sup@negoce.fr", familles: ["couverture"] }).expect(201);
    const { cookie } = await inscrireNegoce(ctx, "sup@negoce.fr", { depot: "ZA du Port, 29600 Morlaix", enseigne: "Négoce Sup", departements: ["29"], maintenant: AVANT });
    const json = (await serveur().get(`/v1/negoce/export?maintenant=${AVANT}`).set("cookie", cookie).expect(200)).body;
    expect(JSON.stringify(json)).toMatch(/sup@negoce\.fr/);
    expect(JSON.stringify(json)).not.toMatch(/Toitures Sup/);
    const pdf = await serveur().get(`/v1/negoce/export.pdf?maintenant=${AVANT}`).set("cookie", cookie).buffer(true).parse((res, cb) => {
      const morceaux: Buffer[] = [];
      res.on("data", (c: Buffer) => morceaux.push(c));
      res.on("end", () => cb(null, Buffer.concat(morceaux)));
    }).expect(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");

    await serveur().delete(`/v1/negoce/compte?maintenant=${AVANT}`).set("cookie", cookie).expect(200);
    expect(await ctx.prisma.compteNegoce.findFirst({ where: { email: "sup@negoce.fr" } })).toBeNull();
    expect(await ctx.prisma.preuveAcceptation.count({ where: { sorte: "conditions_negoce" } })).toBeGreaterThan(0);
    expect(await ctx.prisma.negoce.count({ where: { email: "sup@negoce.fr" } })).toBe(0);
    await serveur().get(`/v1/negoce/export?maintenant=${AVANT}`).set("cookie", cookie).expect(401);
    // Rajouté par un artisan : aucune invitation.
    const avantAjout = mailsVers(ctx, "sup@negoce.fr").length;
    await A.agent.post(`/v1/groupe/negoces?maintenant=${AVANT}`).send({ nom: "Négoce Sup", email: "sup@negoce.fr", familles: ["couverture"] }).expect(201);
    expect(mailsVers(ctx, "sup@negoce.fr").length).toBe(avantAjout);
  });
});

describe("les purges du registre, dates forcées", { timeout: 60_000 }, () => {
  it("fichier de devis après 30 jours, invités après 12 mois, archives après 10 ans, preuves après 5 ans", async () => {
    const { agent } = await artisan("purge@toitures.fr", "Toitures Purge");
    const projectId = (await agent.post("/v1/projects").send({ name: "Chantier" }).expect(201)).body.id as string;
    const pdf = await makePdf(["devis"]);
    const doc = (await agent.post(`/v1/projects/${projectId}/documents`).field("purpose", "client_quote").attach("file", Buffer.from(pdf), { filename: "devis.pdf", contentType: "application/pdf" }).expect(201)).body as { id?: string; document?: { id: string } };
    const docId = doc.id ?? doc.document!.id;
    await ctx.prisma.document.update({ where: { id: docId }, data: { createdAt: new Date("2026-09-01T00:00:00Z") } });
    await agent.post(`/v1/groupe/negoces?maintenant=${AVANT}`).send({ nom: "Négoce Muet", email: "muet@negoce.fr", familles: ["couverture"] }).expect(201);
    await ctx.prisma.compteNegoce.updateMany({ where: { email: "muet@negoce.fr" }, data: { createdAt: new Date("2025-09-01T00:00:00Z") } });
    await ctx.prisma.archiveCommande.create({ data: { sorte: "cycle", mois: "2016-01-01", negoceNom: "Ancien", totalHt: 10, commandeLe: new Date("2016-01-05T00:00:00Z"), artisan: "x", archiveLe: new Date("2016-01-05T00:00:00Z") } });
    await ctx.prisma.preuveAcceptation.create({ data: { sorte: "cgu", version: "2020-01-01", accepteLe: new Date("2020-01-01T00:00:00Z"), email: "empreinte", finCompteLe: new Date("2021-01-01T00:00:00Z") } });

    const r = (await purge("2026-10-24T03:00:00.000Z")).body.registre as Record<string, number>;
    expect(r.fichiersDevis).toBeGreaterThanOrEqual(1);
    expect(r.invitesEffaces).toBeGreaterThanOrEqual(1);
    expect(r.archives).toBeGreaterThanOrEqual(1);
    expect(r.preuves).toBeGreaterThanOrEqual(1);
    expect(await ctx.prisma.documentBlob.findUnique({ where: { documentId: docId } })).toBeNull();
    // Le texte anonymisé reste : la liste se relit encore.
    expect(await ctx.prisma.documentPage.count({ where: { processing: { documentId: docId } } })).toBeGreaterThan(0);
    expect(await ctx.prisma.compteNegoce.findFirst({ where: { email: "muet@negoce.fr" } })).toBeNull();
    expect(await ctx.prisma.negoce.findFirst({ where: { email: "muet@negoce.fr" } })).toMatchObject({ compteId: null });
    // Sans le secret de la tâche, rien.
    await serveur().get("/v1/internal/purge-inactive").expect(403);
  });
});
