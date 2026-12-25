import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CodeSmsService, PHRASE_TROP_DE_SMS, SMS_PAR_COMPTE_ET_PAR_JOUR } from "../src/modules/achats-groupes-v1/application/code-sms.service.js";
import { secretInterneValide } from "../src/platform/http/secret-interne.js";
import type { SmsSender } from "../src/platform/sms/sms.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * DURCISSEMENTS DE LA RECETTE DE NUIT (25 décembre 2026) : le secret des tâches planifiées comparé en temps constant,
 * 5 SMS par compte et par jour, une limite propre sur les deux tâches du groupé qui n'en avaient pas.
 */
describe("le secret des routes internes", () => {
  it("seul « Bearer <secret> » exact passe ; sans secret posé, rien ne passe", () => {
    const secret = "secret-de-la-tache";
    expect(secretInterneValide(`Bearer ${secret}`, secret)).toBe(true);
    for (const faux of [undefined, null, "", secret, `bearer ${secret}`, `Bearer ${secret} `, `Bearer ${secret}x`, `Bearer ${secret.slice(0, -1)}`, "Bearer ", "Bearer undefined"]) {
      expect(secretInterneValide(faux, secret), String(faux)).toBe(false);
    }
    expect(secretInterneValide("Bearer ", "")).toBe(false);
    expect(secretInterneValide("Bearer undefined", undefined)).toBe(false);
    expect(secretInterneValide("Bearer null", null)).toBe(false);
  });

  it("plus aucune comparaison directe du secret dans le serveur (sauf le fichier d'une autre discussion, à reprendre)", () => {
    const fichiers: string[] = [];
    const lire = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = path.join(dossier, nom);
        if (statSync(chemin).isDirectory()) {
          if (nom !== "generated") lire(chemin);
        } else if (nom.endsWith(".ts") && /authorization\s*[!=]==?\s*`Bearer/.test(readFileSync(chemin, "utf8"))) fichiers.push(path.relative(path.join(__dirname, ".."), chemin));
      }
    };
    lire(path.join(__dirname, "../src"));
    expect(fichiers).toEqual(["src/modules/page-entreprise/http/page-entreprise.controller.ts"]);
  });
});

describe("les tâches planifiées du groupé", () => {
  let ctx: TestContext;
  const avant = process.env.CRON_SECRET;
  beforeAll(async () => {
    process.env.CRON_SECRET = "secret-de-la-tache";
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
    if (avant === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = avant;
  });
  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
  });

  it("refusées sans le secret ou avec un secret faux, ouvertes avec le bon", async () => {
    const http = () => request(ctx.app.getHttpServer());
    for (const route of ["/v1/internal/achats-groupes-v1/rappels", "/v1/internal/achats-groupes-v1/alertes"]) {
      expect((await http().get(route)).status).toBe(403);
      expect((await http().get(route).set("authorization", "Bearer secret-de-la-tachX")).status).toBe(403);
      expect((await http().get(route).set("authorization", "secret-de-la-tache")).status).toBe(403);
      expect((await http().get(route).set("authorization", "Bearer secret-de-la-tache")).status).toBe(200);
    }
  });

  it("les deux routes ont leur limite propre (60 par heure), écrite sur la route", () => {
    const source = readFileSync(path.join(__dirname, "../src/modules/achats-groupes-v1/http/achats-groupes-v1.controller.ts"), "utf8");
    for (const route of ["achats-groupes-v1/rappels", "achats-groupes-v1/alertes"]) {
      expect(source).toMatch(new RegExp(`@Throttle\\(\\{ default: HOURLY\\(60\\) \\}\\)\\s+@Get\\("${route}"\\)`));
    }
  });

  it("5 SMS par compte et par jour, tous numéros confondus : le 6e ne part pas", async () => {
    const { companyId } = await signUpWithCompany(ctx.app, "sms@example.fr", "Couverture SMS");
    await ctx.prisma.company.update({ where: { id: companyId }, data: { phone: "06 12 34 56 78" } });
    const partis: string[] = [];
    const sms: SmsSender = { reel: true, envoyer: async (numero: string) => (partis.push(numero), true) } as SmsSender;
    const horloge = { le: new Date("2026-12-25T09:00:00Z") };
    const service = new CodeSmsService(ctx.prisma, sms, { production: false, secret: "s".repeat(32), domaine: "mobiiz.fr" }, () => horloge.le);
    const tenant = { companyId, userId: "u-sms", role: "owner" } as never;
    expect(SMS_PAR_COMPTE_ET_PAR_JOUR).toBe(5);
    // Un numéro différent à chaque fois : l'attente de 60 secondes (même numéro) ne joue pas.
    for (let i = 0; i < 5; i++) await service.envoyer(tenant, "telephone", `06 11 11 11 1${i}`);
    expect(partis).toHaveLength(5);
    await expect(service.envoyer(tenant, "telephone", "06 22 22 22 22")).rejects.toMatchObject({ code: "too_many_requests", details: { reason: "sms_du_jour", message: PHRASE_TROP_DE_SMS } });
    // L'autre objet (la validation d'une publication) compte dans le même plafond.
    await expect(service.envoyer(tenant, "groupe")).rejects.toMatchObject({ code: "too_many_requests" });
    expect(partis).toHaveLength(5);
    expect(await ctx.prisma.codeSms.count({ where: { companyId } })).toBe(5);
    // Le lendemain (jour de Paris), le compte repart à zéro.
    horloge.le = new Date("2026-12-26T09:00:00Z");
    await service.envoyer(tenant, "telephone", "06 22 22 22 22");
    expect(partis).toHaveLength(6);
  });
});
