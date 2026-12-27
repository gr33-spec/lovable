import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModuleBuilder } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.js";
import { PrismaService } from "../../src/platform/database/prisma.service.js";
import type { CapturingEmailSender } from "../../src/platform/email/capturing-email.sender.js";
import { EMAIL_SENDER } from "../../src/platform/tokens.js";

export const WEB_ORIGIN = "http://localhost:3000";

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  emails: CapturingEmailSender;
}

// Le code SMS du groupé (18 décembre 2026) : coupé pour les tests d'avant ; ses propres tests l'allument.
process.env.CODE_SMS_GROUPE ??= "off";
// L'e-mail confirmé avant l'envoi (26 décembre 2026) : coupé pour les tests d'avant ; ses propres tests l'allument.
process.env.EMAIL_CONFIRME_ENVOI ??= "off";

/** L'application derrière un agent HTTP (`support/parler.ts` allume la conversation et confirme les e-mails sans demander `ctx`). */
export const applicationsDesServeurs = new WeakMap<object, INestApplication>();

export async function createTestApp(customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b): Promise<TestContext> {
  const moduleRef = await customize(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app);
  await app.init();
  applicationsDesServeurs.set(app.getHttpServer() as object, app);
  return { app, prisma: app.get(PrismaService), emails: app.get(EMAIL_SENDER) };
}

/** Vide toutes les tables (hors historique des migrations) entre deux tests. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
}

export type Agent = ReturnType<typeof request.agent>;

/** Crée un compte et renvoie un agent HTTP qui garde le cookie de session. */
export async function signUp(app: INestApplication, email: string, name = "Artisan Test"): Promise<Agent> {
  const agent = request.agent(app.getHttpServer());
  const res = await agent
    .post("/v1/auth/sign-up/email")
    .set("origin", WEB_ORIGIN)
    .send({ email, password: "motdepasse-solide", name });
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status} ${res.text}`);
  return agent;
}

/** Compte + entreprise : l'état normal après l'onboarding. */
export async function signUpWithCompany(app: INestApplication, email: string, companyName: string, trades: string[] = ["roofing"]) {
  const agent = await signUp(app, email);
  // Un métier pas encore ouvert ne s'inscrit plus (Greg, 25 décembre 2026) : ces jeux de test sont des comptes D'AVANT, qui
  // gardent leur métier en base.
  const autre = trades.some((t) => t !== "roofing");
  const res = await agent.post("/v1/companies").send({ name: companyName, trades: autre ? ["roofing"] : trades });
  if (res.status !== 201) throw new Error(`company creation failed: ${res.status} ${res.text}`);
  if (autre) await app.get(PrismaService).company.update({ where: { id: res.body.id as string }, data: { trades } });
  return { agent, companyId: res.body.id as string };
}

/**
 * Au lancement, seuls les couvreurs ont la lecture et les calculs ; une liste à la main d'un autre métier passe telle quelle
 * (Greg, 11 décembre 2026). Les tests qui éprouvent les calculs d'un autre métier l'ouvrent comme l'admin le fera un jour :
 * le département de l'entreprise, et l'annonce d'ouverture de son métier.
 */
export async function ouvrirLesMetiers(prisma: { company: { updateMany: (a: unknown) => Promise<unknown>; findMany: (a: unknown) => Promise<{ trades: string[] }[]> }; annonceOuverture: { findMany: (a?: unknown) => Promise<{ metier: string }[]>; create: (a: unknown) => Promise<unknown> } }) {
  await prisma.company.updateMany({ where: { departement: null }, data: { departement: "22" } });
  const deja = new Set((await prisma.annonceOuverture.findMany({})).map((a) => a.metier));
  for (const t of new Set((await prisma.company.findMany({ select: { trades: true } })).flatMap((c) => c.trades))) {
    if (deja.has(t) || t === "roofing") continue;
    await prisma.annonceOuverture.create({ data: { metier: t, departements: ["22"], auteur: "admin@example.fr", total: 0 } });
    deja.add(t);
  }
}
