/**
 * LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026, « go pour coder ») : de bout en bout, sur une horloge fixée.
 * - A1 « Groupé ouvert dans le 22 » à l'activation, aux couvreurs du département (pas aux autres départements) ;
 * - au plus UNE alerte par jour et par artisan : la seconde du jour est perdue ;
 * - A2 « Un couvreur du 22 vient de s'ajouter » : jamais à l'auteur, jamais à qui n'est pas venu depuis 60 jours, au plus
 *   deux par session ; A3 « Le groupé part » au minimum atteint ; A4 « Clôture dans 48 h » ;
 * - heures calmes : rien la nuit ni le dimanche, l'alerte part le lundi à 7 h 30 ;
 * - l'e-mail : UNIQUEMENT « Ton groupé du jour », une fois par jour ;
 * - la notification du téléphone (Web Push, capturée), la cloche, la vignette (une à la fois, fermable) ;
 * - la grille de Profil › Notifications ; le bouton de l'admin du site de test ; jamais un nom d'entreprise.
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

describe("les alertes du groupé, de bout en bout", () => {
  it("ouverture, une par jour, s'ajoute (2 au plus, 60 jours), le groupé part, heures calmes, rappel 48 h, e-mail du matin, vignette, réglages", async () => {
    const g = await signUp(ctx.app, "greg@mobiiz.test", "Greg");
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    const a = await entreprise("a@toitures.test", "Toitures Armor");
    const b = await entreprise("b@toitures.test", "Couverture Bréhat");
    const c = await entreprise("c@toitures.test", "Charpente Côtes");
    const d = await entreprise("d@toitures.test", "Dormant SARL");
    const e = await entreprise("e@toitures.test", "Finistère Toits", "3 quai Est, 29200 Brest");
    // D n'est pas venu depuis 90 jours.
    await ctx.prisma.user.update({ where: { email: d.email }, data: { lastSeenAt: new Date(MERCREDI.getTime() - 90 * 86_400_000) } });
    await ctx.prisma.user.update({ where: { email: c.email }, data: { lastSeenAt: new Date(MERCREDI.getTime() - 86_400_000) } });
    expect((await a.agent.post("/v1/me/notifications/push").send(device(1))).body).toEqual({ subscribed: true });

    // MERCREDI 10 h : la famille Ardoise est activée → A1 aux couvreurs du 22, tout de suite (téléphone, cloche, vignette).
    const ardoise = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Ardoise", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
    await g.post(`/v1/admin/ag/sessions/familles/${ardoise.id}/references`).send({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" }).expect(201);
    await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
    const session = await ctx.prisma.agSession.findFirstOrThrow({ where: { familleId: ardoise.id, statut: "ouverte" } });
    const jourCloture = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(session.clotureLe);
    for (const x of [a, b, c, d]) expect((await alertesDe(x.companyId, "ouverture"))[0]).toMatchObject({ titre: "Groupé ouvert dans le 22", texte: `Ardoise 32 × 22 : clôture le ${jourCloture}. Ajoute tes quantités.`, envoyeeLe: MERCREDI });
    expect(await alertesDe(e.companyId)).toEqual([]);
    const notif = push.sent.find((p) => p.target.endpoint === device(1).endpoint)!;
    expect(notif.message).toMatchObject({ title: "Groupé ouvert dans le 22", body: `Ardoise 32 × 22 : clôture le ${jourCloture}. Ajoute tes quantités.` });
    expect(notif.message.url).toBe("/achats-groupes?ajouter=1&type=ardoise&format=32x22&origine=espagne&qualite=1");
    expect(await ctx.prisma.alerteCourte.count({ where: { companyId: a.companyId, titre: "Groupé ouvert dans le 22" } })).toBe(1);
    const vignette = (await a.agent.get("/v1/ag/alerte").expect(200)).body.alerte;
    expect(vignette).toMatchObject({ type: "ouverture", titre: "Groupé ouvert dans le 22", action: "Ajouter", clotureLe: session.clotureLe.toISOString() });
    // Activer deux fois n'annonce jamais deux fois.
    await g.patch(`/v1/admin/ag/sessions/familles/${ardoise.id}`).send({ actif: true }).expect(200);
    expect(await ctx.prisma.alerteGroupe.count({ where: { type: "ouverture" } })).toBe(4);

    // A s'ajoute (même jour) : B et C ont déjà eu leur alerte du jour, l'ajout est perdu ; D (90 jours) n'a rien ; A rien.
    await confirmer(a.agent).expect(201);
    expect((await alertesDe(b.companyId, "ajout"))[0]).toMatchObject({ titre: "Un couvreur du 22 vient de s'ajouter", envoyeeLe: null, perdueLe: expect.any(Date) });
    expect(await alertesDe(d.companyId, "ajout")).toEqual([]);
    expect(await alertesDe(a.companyId, "ajout")).toEqual([]);

    // JEUDI 10 h : B s'ajoute : 2 artisans, le minimum (3 depuis le 26 décembre 2026) n'est pas atteint ; C reçoit l'ajout.
    vi.setSystemTime(plus(1, 10));
    await confirmer(b.agent).expect(201);
    expect(await alertesDe(a.companyId, "depart")).toEqual([]);
    const ajoutC = (await alertesDe(c.companyId, "ajout")).filter((x) => x.envoyeeLe);
    expect(ajoutC).toHaveLength(1);
    expect(ajoutC[0]!.texte).toMatch(/^Ardoise 32 × 22\. Toi aussi \? Clôture dans \d+ j\.$/);
    // Jamais un nom d'entreprise dans une alerte.
    expect(JSON.stringify(await ctx.prisma.alerteGroupe.findMany())).not.toMatch(/Toitures|Bréhat|Charpente|Dormant|Finistère/);

    // VENDREDI puis SAMEDI : deux autres s'ajoutent ; C ne reçoit pas plus de deux « s'ajoute » dans la session.
    const f = await entreprise("f@toitures.test", "Faîtage Fréhel");
    vi.setSystemTime(plus(2, 10));
    await confirmer(f.agent).expect(201);
    // F est le troisième : « Le groupé part ».
    expect((await alertesDe(a.companyId, "depart"))[0]).toMatchObject({ titre: "Le groupé part", texte: "Ardoise : 3 artisans dedans. Les négoces seront consultés à la clôture.", envoyeeLe: expect.any(Date) });
    const h = await entreprise("h@toitures.test", "Hermine Couverture");
    vi.setSystemTime(plus(3, 10));
    await confirmer(h.agent).expect(201);
    expect((await alertesDe(c.companyId, "ajout")).filter((x) => !x.perdueLe)).toHaveLength(2);

    // B coupe « Nouveau groupé ouvert » sur tous les canaux ; l'offre reste toujours « Dans l'appli ».
    const reglages = (await b.agent.get("/v1/alertes/reglages").expect(200)).body;
    expect(reglages.groupeCanaux.ajout).toEqual({ telephone: true, appli: true, email: false });
    const r = (await b.agent.put("/v1/alertes/reglages").send({ ...reglages, groupeCanaux: { ...reglages.groupeCanaux, ouverture: { telephone: false, appli: false, email: false }, offre: { telephone: true, appli: false, email: true } } }).expect(200)).body;
    expect(r.groupeCanaux.ouverture).toEqual({ telephone: false, appli: false, email: false });
    expect(r.groupeCanaux.offre.appli).toBe(true);

    // SAMEDI 21 h : la famille Bois est activée. Heures calmes : rien ne part, ni le soir, ni le dimanche → lundi 7 h 30.
    vi.setSystemTime(plus(3, 21));
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    const bois = (await g.post("/v1/admin/ag/sessions/familles").send({ metier: "roofing", nom: "Bois de couverture", departements: ["22"], rythmeJours: 15, minimumArtisans: 3 }).expect(201)).body;
    await g.post(`/v1/admin/ag/sessions/familles/${bois.id}/references`).send({ type: "liteau", attributs: { format: "27x40" }, uniteComparaison: "m" }).expect(201);
    await g.patch(`/v1/admin/ag/sessions/familles/${bois.id}`).send({ actif: true }).expect(200);
    const boisA = (await alertesDe(a.companyId, "ouverture")).find((x) => x.titre === "Groupé ouvert dans le 22" && /^Liteau/.test(x.texte))!;
    expect(boisA).toMatchObject({ envoyeeLe: null, prevueLe: plus(5, 7, 30) });
    expect(await alertesDe(b.companyId, "ouverture")).toHaveLength(1);
    vi.setSystemTime(plus(4, 12));
    await a.agent.get("/v1/ag/alerte").expect(200);
    await cron().expect(200);
    expect((await ctx.prisma.alerteGroupe.findUniqueOrThrow({ where: { id: boisA.id } })).envoyeeLe).toBeNull();

    // LUNDI 7 h 35 : la tâche du matin envoie l'alerte, puis UN e-mail « Ton groupé du jour » ; une seconde tâche : rien.
    vi.setSystemTime(plus(5, 7, 35));
    ctx.emails.sent.length = 0;
    await cron().expect(200);
    expect((await ctx.prisma.alerteGroupe.findUniqueOrThrow({ where: { id: boisA.id } })).envoyeeLe).toEqual(plus(5, 7, 35));
    const mail = ctx.emails.lastTo(a.email)!;
    expect(mail.subject).toBe("Ton groupé du jour");
    expect(mail.text).toContain("Groupé ouvert dans le 22");
    expect(mail.text).toContain("Ajoute tes quantités.");
    expect(mail.html).toContain("Voir le groupé");
    // Jamais un e-mail pour « s'ajoute » ni « le groupé part ».
    expect(ctx.emails.sent.some((m) => /vient de s'ajouter|Le groupé part/.test(m.text))).toBe(false);
    const avantMails = ctx.emails.sent.length;
    await cron().expect(200);
    expect(ctx.emails.sent.length).toBe(avantMails);

    // MARDI 10 h : la clôture tombe dans 30 h → « Clôture dans 48 h » à chaque participant, sur son article.
    vi.setSystemTime(plus(6, 10));
    await ctx.prisma.agSession.update({ where: { id: session.id }, data: { clotureLe: new Date(Date.now() + 30 * 3_600_000) } });
    await cron().expect(200);
    const rappel = (await alertesDe(f.companyId, "rappel"))[0]!;
    expect(rappel).toMatchObject({ titre: "Clôture dans 48 h", envoyeeLe: expect.any(Date) });
    expect(rappel.texte).toMatch(/^Vérifie ta quantité d'ardoise 32 × 22 avant le \d+ \p{L}+\.$/u);
    expect(await alertesDe(c.companyId, "rappel")).toEqual([]);

    // La vignette : la dernière alerte ; ✕ la ferme pour de bon.
    const v = (await f.agent.get("/v1/ag/alerte").expect(200)).body.alerte;
    expect(v).toMatchObject({ id: rappel.id, type: "rappel", action: "Voir", href: expect.stringMatching(/^\/achats-groupes\/besoins\//) });
    await f.agent.post(`/v1/ag/alerte/${v.id}/fermer`).expect(200);
    expect((await f.agent.get("/v1/ag/alerte").expect(200)).body.alerte?.id).not.toBe(v.id);
    // F ne ferme jamais la vignette d'une autre entreprise.
    const rappelA = (await alertesDe(a.companyId, "rappel"))[0]!;
    await f.agent.post(`/v1/ag/alerte/${rappelA.id}/fermer`).expect(404);
    expect((await ctx.prisma.alerteGroupe.findUniqueOrThrow({ where: { id: rappelA.id } })).vignetteFermeeLe).toBeNull();

    // Le bouton de l'admin du site de test.
    await doubleAuthentification(ctx, g, "greg@mobiiz.test");
    const maintenant = (await g.post("/v1/admin/ag/sessions/alertes/maintenant").expect(200)).body;
    expect(maintenant).toMatchObject({ ouvertures: expect.any(Number), rappels: expect.any(Number), parties: expect.any(Number), emails: expect.any(Number) });
  });
});
