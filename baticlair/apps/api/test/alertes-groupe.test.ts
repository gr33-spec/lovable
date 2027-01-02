/**
 * LES ALERTES DU GROUPÉ, VERSION FINALE (Greg, 27 décembre 2026 : « trois moments seulement : ajouté, envoyé, prix reçus ;
 * plus un rappel la veille de l'envoi si des lignes "Dispo en groupé" ne sont pas ajoutées »), sur une horloge fixée.
 * RÈGLE CHANGÉE : avant (9 décembre 2026), cinq alertes : « Groupé ouvert dans le 22 », « Un couvreur du 22 vient de
 * s'ajouter », « Le groupé part », « Clôture dans 48 h », « Ton offre est arrivée ».
 * - activer une famille, ajouter un article : AUCUNE alerte aux autres artisans (ancien supprimé) ;
 * - « ajouté » : l'e-mail « Ajouté au groupé du … » à celui qui ajoute ;
 * - le rappel de la veille : seulement à qui a une ligne du catalogue pas encore ajoutée, une fois par envoi, jamais aux
 *   participants, jamais pour un chantier d'un autre département ;
 * - « envoyé » : à chaque participant ; heures calmes : posé la nuit, parti le matin ;
 * - la vignette (fermable, jamais celle d'un autre), l'e-mail du matin, le bouton de l'admin du site de test.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aParis, jourAParis } from "@baticlair/domain";
import type { CapturingPushSender } from "../src/platform/push/web-push.sender.js";
import { PUSH_SENDER } from "../src/platform/tokens.js";
import { doubleAuthentification } from "./support/admin.js";
import { SIRET_ARTISAN } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
let push: CapturingPushSender;
const VARS = ["SIRETS_DE_TEST", "GROUPE", "ZONES_ACTIVES", "CRON_SECRET", "EMAIL_DOMAINE", "ACHATS_GROUPES_V1", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));

/** Le prochain mercredi à 10 h, heure de Paris (après aujourd'hui). */
function prochainMercredi(): Date {
  let d = new Date(Date.now() + 86_400_000);
  // Le scénario dure trois semaines : jamais dans la pause des fêtes (24 décembre – 1er janvier, Greg, 19 décembre 2026).
  const dansLesFetes = (x: Date) => { const md = jourAParis(x).slice(5); return md >= "12-01" || md <= "01-05"; };
  while (new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short" }).format(d) !== "Wed" || dansLesFetes(d) || dansLesFetes(new Date(d.getTime() + 21 * 86_400_000))) d = new Date(d.getTime() + 86_400_000);
  return aParis(jourAParis(d), 10 * 60);
}
const MERCREDI = prochainMercredi();
const plus = (jours: number, heure: number, minute = 0) => aParis(jourAParis(new Date(MERCREDI.getTime() + jours * 86_400_000)), heure * 60 + minute);

beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.SIRETS_DE_TEST = SIRET_ARTISAN;
  process.env.ZONES_ACTIVES = "22";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.GROUPE_ADMINS = "greg@mobiiz.test";
  vi.useFakeTimers({ toFake: ["Date"], now: MERCREDI });
  ctx = await createTestApp();
  push = ctx.app.get(PUSH_SENDER);
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

let compteur = 0;
const cle = () => `cle-alertes-${compteur++}`;
const PRECISIONS = { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" };
const ARDOISE = (b: Record<string, unknown> = {}) => ({ type: "ardoise", attributs: PRECISIONS, quantite: 2400, unite: "piece", reception: "livraison", lieu: "Lannion (22300)", dateBesoin: "2027-02-01", ...b });
const confirmer = (agent: Agent) => agent.post("/v1/ag/besoins").send({ besoins: [ARDOISE()], confirmation: true, cleIdempotence: cle() });
const device = (n: number) => ({ endpoint: `https://push.example.net/send/${n}`, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
const cron = () => request(ctx.app.getHttpServer()).get("/v1/internal/achats-groupes-v1/alertes").set("authorization", "Bearer secret-de-la-tache");

async function entreprise(email: string, nom: string, adresse = "12 rue du Port, 22300 Lannion") {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await agent.patch("/v1/company/profile").send({ name: nom, address: adresse, siret: SIRET_ARTISAN, phone: null, email: null }).expect(200);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date(Date.now() - 60_000) } });
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.post("/v1/ag/habilitation").send({ role: "dirigeant" }).expect(200);
  return { agent, companyId, email };
}

const alertesDe = (companyId: string, type?: string) => ctx.prisma.alerteGroupe.findMany({ where: { companyId, ...(type ? { type } : {}) }, orderBy: { createdAt: "asc" } });

describe("les alertes du groupé : trois moments et le rappel de la veille", () => {
  it("rien à l'ouverture ni à l'ajout d'un autre ; rappel la veille pour une ligne pas encore ajoutée ; « envoyé » aux participants, après la nuit", async () => {
    const g = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    const a = await entreprise("a@toitures.test", "Toitures Armor");
    const b = await entreprise("b@toitures.test", "Couverture Bréhat");
    const c = await entreprise("c@toitures.test", "Charpente Côtes");
    const d = await entreprise("d@toitures.test", "Dormant SARL");
    const e = await entreprise("e@toitures.test", "Finistère Toits", "3 quai Est, 29200 Brest");
    expect((await d.agent.post("/v1/me/notifications/push").send(device(1))).body).toEqual({ subscribed: true });

    // MERCREDI 10 h : la famille Ardoise est activée. Ancien supprimé : plus de « Groupé ouvert dans le 22 ».
    const ardoise = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
    await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
    await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
    await cron().expect(200);
    expect(await ctx.prisma.alerteGroupe.count()).toBe(0);

    // A, B et C ajoutent : « ajouté » à chacun (son e-mail), rien aux autres (plus de « Un couvreur vient de s'ajouter »,
    // plus de « Le groupé part » au troisième).
    for (const x of [a, b, c]) await confirmer(x.agent).expect(201);
    for (const x of [a, b, c]) expect(ctx.emails.lastTo(x.email)?.subject).toMatch(/^Ajouté au groupé du \d+ \p{L}+$/u);
    expect(await ctx.prisma.alerteGroupe.count()).toBe(0);
    expect(push.sent).toEqual([]);

    // D et E ont chacun une liste avec de l'ardoise du catalogue, pas encore ajoutée. E est dans le 29 (fermé).
    const listeDe = async (x: { agent: Agent }) => (await x.agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "1800", unite: "pièces" }] }).expect(201)).body.projetId as string;
    const projetD = await listeDe(d);
    await listeDe(e);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { familleId: ardoise.id, statut: "ouverte" } });

    // Cinq jours avant l'envoi : aucun rappel.
    await cron().expect(200);
    expect(await ctx.prisma.alerteGroupe.count()).toBe(0);

    // MARDI 10 h, LA VEILLE (l'envoi tombe dans 30 h) : le rappel part à D seulement, sur son chantier, une seule fois.
    vi.setSystemTime(plus(6, 10));
    await ctx.prisma.agSession.update({ where: { id: session.id }, data: { clotureLe: new Date(Date.now() + 30 * 3_600_000) } });
    await ctx.prisma.project.updateMany({ data: { lastActivityAt: new Date() } });
    await cron().expect(200);
    await cron().expect(200);
    const rappels = await alertesDe(d.companyId, "rappel");
    expect(rappels).toHaveLength(1);
    expect(rappels[0]).toMatchObject({ titre: "Le groupé part demain", href: `/chantiers/${projetD}`, envoyeeLe: expect.any(Date) });
    expect(rappels[0]!.texte).toMatch(/^Ardoise 32 × 22 est dans ta liste : un toucher pour l'ajouter avant l'envoi du \d+ \p{L}+\.$/u);
    for (const x of [a, b, c, e]) expect(await alertesDe(x.companyId)).toEqual([]);
    // Le téléphone de D, la cloche, la vignette « Ajouter ».
    expect(push.sent.map((n) => n.message.title)).toEqual(["Le groupé part demain"]);
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: d.companyId, titre: "Le groupé part demain" } })).toBe(1);
    const v = (await d.agent.get("/v1/ag/alerte").expect(200)).body.alerte;
    expect(v).toMatchObject({ id: rappels[0]!.id, type: "rappel", action: "Ajouter", href: `/chantiers/${projetD}` });
    // A ne ferme jamais la vignette d'une autre entreprise ; D la ferme pour de bon.
    await a.agent.post(`/v1/ag/alerte/${v.id}/fermer`).expect(404);
    await d.agent.post(`/v1/ag/alerte/${v.id}/fermer`).expect(200);
    expect((await d.agent.get("/v1/ag/alerte").expect(200)).body.alerte).toBeNull();

    // MARDI 23 h : l'admin lance l'envoi (A a invité son négoce). « Envoyé » est posé pour A, B et C, mais ne part pas
    // la nuit ; il part au matin.
    vi.setSystemTime(plus(6, 23));
    const negoce = (await a.agent.post("/v1/suppliers").send({ name: "Négoce Breizh", email: "devis@breizh-negoce.test", specialites: [] }).expect(201)).body;
    const besoinA = await ctx.prisma.besoinGroupeV1.findFirstOrThrow({ where: { companyId: a.companyId } });
    await a.agent.put(`/v1/ag/besoins/${besoinA.id}/invitations`).send({ supplierIds: [negoce.id] }).expect(200);
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    expect((await g.post(`/v1/admin/ag/sessions/${session.id}/cloture`).expect(200)).body.etat).toBe("consultation");
    for (const x of [a, b, c]) expect((await alertesDe(x.companyId, "depart"))[0]).toMatchObject({ titre: "C'est envoyé aux négoces", texte: "Groupé ardoise : 3 couvreurs. Tes prix arrivent sous quelques jours.", envoyeeLe: null, perdueLe: null });
    expect(await alertesDe(d.companyId, "depart")).toEqual([]);
    vi.setSystemTime(plus(7, 7, 30));
    await cron().expect(200);
    // MERCREDI 7 h 30 : l'e-mail du matin de D reprend le rappel, une fois.
    const mail = ctx.emails.lastTo(d.email)!;
    expect(mail.text).toContain("Le groupé part demain");
    const combien = ctx.emails.sent.length;
    await cron().expect(200);
    expect(ctx.emails.sent.length).toBe(combien);

    for (const x of [a, b, c]) expect((await alertesDe(x.companyId, "depart"))[0]).toMatchObject({ envoyeeLe: expect.any(Date), perdueLe: null });
    expect((await a.agent.get("/v1/ag/alerte").expect(200)).body.alerte).toMatchObject({ type: "depart", action: "Voir", href: "/achats-groupes" });
    // Jamais un nom d'entreprise dans une alerte.
    const tout = JSON.stringify(await ctx.prisma.alerteGroupe.findMany());
    for (const nom of ["Armor", "Bréhat", "Côtes", "Dormant"]) expect(tout).not.toContain(nom);

    // Le bouton de l'admin du site de test.
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    const maintenant = (await g.post("/v1/admin/ag/sessions/alertes/maintenant").expect(200)).body;
    expect(maintenant).toMatchObject({ ouvertures: 0, rappels: expect.any(Number), parties: expect.any(Number), emails: expect.any(Number) });
  });
});
