import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appareilDe, estUnRobot, pageMesuree, provenanceDe } from "@baticlair/domain";
import { AudienceService } from "../src/modules/audience/application/audience.service.js";
import { purgerSelonLeRegistre } from "../src/modules/privacy/application/purges.js";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LA MESURE D'AUDIENCE MAISON (Greg, 18 décembre 2026) : sans cookie, sans adresse IP ni empreinte gardée ; un visiteur
 * unique par jour (empreinte salée du jour, effacée chaque nuit) ; robots, admin et propriétaire du site exclus ; les sites
 * des artisans comptés à part ; la carte « Visiteurs » de l'admin et la tête de « Où ils décrochent ».
 */
let ctx: TestContext;
const avant = process.env.GROUPE_ADMINS;
beforeAll(async () => {
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.GROUPE_ADMINS;
  else process.env.GROUPE_ADMINS = avant;
});
beforeEach(async () => resetDatabase(ctx.prisma));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const visite = (chemin: string, ua: string, ip: string, provenance?: string, agent?: ReturnType<typeof request.agent>) =>
  (agent ?? request(ctx.app.getHttpServer())).post("/v1/public/visite").set("origin", "https://test.mobiiz.fr").set("user-agent", ua).set("x-forwarded-for", ip).send({ chemin, provenance }).expect(204);

describe("la mesure d'audience maison", { timeout: 120_000 }, () => {
  it("le rangement : pages, sites, robots, appareil, provenance", () => {
    expect(pageMesuree("/")).toEqual({ page: "accueil" });
    expect(pageMesuree("/tarifs?x=1")).toEqual({ page: "tarifs" });
    expect(pageMesuree("/mentions-legales")).toEqual({ page: "legales" });
    expect(pageMesuree("/e/toits-a")).toEqual({ site: "toits-a" });
    expect(pageMesuree("/chantiers")).toBeNull();
    expect(estUnRobot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(estUnRobot("facebookexternalhit/1.1")).toBe(true);
    expect(estUnRobot(IPHONE)).toBe(false);
    expect(appareilDe(IPHONE)).toBe("telephone");
    expect(appareilDe(MAC)).toBe("ordinateur");
    expect(provenanceDe(undefined)).toBe("direct");
    expect(provenanceDe("https://www.google.fr/")).toBe("google");
    expect(provenanceDe("https://m.facebook.com/x")).toBe("facebook");
    expect(provenanceDe("https://www.qwant.com/?q=couvreur")).toBe("autre_moteur");
    expect(provenanceDe("https://test.mobiiz.fr/e/toits-a", "test.mobiiz.fr")).toBe("site_artisan");
    expect(provenanceDe("https://test.mobiiz.fr/tarifs", "test.mobiiz.fr")).toBe("interne");
    expect(provenanceDe("https://exemple.org/")).toBe("autre_site");
  });

  it("un visiteur par jour, rien d'identifiant gardé, robots exclus, sites à part", async () => {
    const a = await signUpWithCompany(ctx.app, "a-audience@example.com", "Toits A");
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toits-a", visible: true, publieLe: new Date() } });
    await visite("/", IPHONE, "203.0.113.7", "https://www.google.fr/");
    await visite("/", IPHONE, "203.0.113.7", "https://www.google.fr/");
    await visite("/tarifs", MAC, "198.51.100.2");
    await visite("/", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "66.249.66.1");
    await visite("/chantiers", MAC, "198.51.100.2");
    await visite("/e/toits-a", IPHONE, "203.0.113.7", "https://m.facebook.com/");
    await visite("/e/inconnu", IPHONE, "203.0.113.9");

    const lignes = await ctx.prisma.visiteJour.findMany({ orderBy: [{ cle: "asc" }] });
    const accueil = lignes.find((l) => l.cle === "accueil")!;
    expect(accueil).toMatchObject({ provenance: "google", appareil: "telephone", vues: 2, visiteurs: 1 });
    expect(lignes.find((l) => l.cle === "tarifs")).toMatchObject({ provenance: "direct", appareil: "ordinateur", vues: 1, visiteurs: 1 });
    // Le même visiteur sur un site d'artisan compte pour ce site (portée à part).
    expect(lignes.find((l) => l.cle === `site:${a.companyId}`)).toMatchObject({ pageEntrepriseId: a.companyId, provenance: "facebook", visiteurs: 1 });
    expect(lignes).toHaveLength(3);
    // Rien d'identifiant en clair : seules des empreintes SHA-256.
    const empreintes = await ctx.prisma.visiteEmpreinte.findMany();
    expect(empreintes.every((e) => /^[0-9a-f]{64}$/.test(e.empreinte))).toBe(true);
    expect(JSON.stringify(await ctx.prisma.visiteJour.findMany())).not.toMatch(/203\.0\.113|iPhone|google\.fr/);
  });

  it("ni l'admin ni le propriétaire du site ne comptent ; un site retiré non plus", async () => {
    const a = await signUpWithCompany(ctx.app, "a2-audience@example.com", "Toits A");
    const b = await signUpWithCompany(ctx.app, "b2-audience@example.com", "Toits B");
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toits-a", visible: true, publieLe: new Date() } });
    await ctx.prisma.pageEntreprise.create({ data: { companyId: b.companyId, adresse: "toits-b", visible: false } });
    const g = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    await visite("/", MAC, "192.0.2.1", undefined, g.agent);
    await visite("/e/toits-a", IPHONE, "192.0.2.2", undefined, a.agent);
    await visite("/e/toits-b", IPHONE, "192.0.2.3");
    expect(await ctx.prisma.visiteJour.count()).toBe(0);
  });

  it("le sel du jour change : le même visiteur compte le lendemain ; la nuit efface sels et empreintes", async () => {
    const service = ctx.app.get(AudienceService);
    const v = { chemin: "/", provenance: null, ip: "203.0.113.7", ua: IPHONE, hote: "test.mobiiz.fr", qui: null };
    expect(await service.compter(v, new Date("2026-12-17T10:00:00Z"))).toBe(true);
    expect(await service.compter(v, new Date("2026-12-18T10:00:00Z"))).toBe(true);
    const lignes = await ctx.prisma.visiteJour.findMany({ orderBy: { jour: "asc" } });
    expect(lignes.map((l) => l.visiteurs)).toEqual([1, 1]);
    const sels = await ctx.prisma.visiteSel.findMany();
    expect(new Set(sels.map((s) => s.sel)).size).toBe(sels.length);
    await purgerSelonLeRegistre(ctx.prisma, new Date("2026-12-19T03:00:00Z"));
    expect(await ctx.prisma.visiteSel.count()).toBe(0);
    expect(await ctx.prisma.visiteEmpreinte.count()).toBe(0);
    expect(await ctx.prisma.visiteJour.count()).toBe(2);
  });

  it("la carte « Visiteurs » de l'admin et la tête de « Où ils décrochent »", async () => {
    const a = await signUpWithCompany(ctx.app, "a3-audience@example.com", "Toits A");
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toits-a", visible: true, publieLe: new Date() } });
    await visite("/", IPHONE, "203.0.113.7", "https://www.google.fr/");
    await visite("/", MAC, "198.51.100.2");
    await visite("/e/toits-a", IPHONE, "203.0.113.8");
    const g = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    await doubleAuthentification(ctx, g.agent, "greg@example.fr");
    const t = (await g.agent.get("/v1/admin/vue/tableau?periode=7j").expect(200)).body as { cartes: { cle: string; valeur: number; details: { libelle: string; valeur: number }[] }[] };
    const carte = t.cartes.find((c) => c.cle === "visiteurs")!;
    expect(carte.valeur).toBe(2);
    expect(carte.details).toEqual([
      { libelle: "Téléphone", valeur: 1 },
      { libelle: "Ordinateur", valeur: 1 },
      { libelle: "Sites des artisans", valeur: 1 },
    ]);
    const d = (await g.agent.get("/v1/admin/vue/tableau/visiteurs?periode=7j").expect(200)).body as { liste: { titre: string; valeur: string }[] };
    expect(d.liste.map((l) => l.titre)).toEqual(expect.arrayContaining(["Page d'accueil", "Google", "Toits A"]));
    const p = (await g.agent.get("/v1/admin/vue/parcours?periode=7j").expect(200)).body as { etapes: { cle: string; nombre: number }[] };
    expect(p.etapes[0]).toEqual({ cle: "visiteurs", nombre: 2 });
    expect(p.etapes[1]!.cle).toBe("inscrits");
  });
});
