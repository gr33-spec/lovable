import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { distanceAuLogoMobiiz, EMPREINTES_MOBIIZ, empreintesImage, estLogoMobiiz, SEUIL_LOGO_MOBIIZ } from "../src/platform/images/logo-mobiiz.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE LOGO MOBIIZ N'EST JAMAIS LE LOGO D'UN ARTISAN (Greg, 6 décembre 2026, capture iPhone : le site de test de BATI INVEST
 * portait le logo de Mobiiz). Refusé à l'envoi ; un logo déjà en place qui est celui de Mobiiz ne s'affiche nulle part (site,
 * PDF au négoce) : le nom de l'entreprise à la place, et le profil dit « Ajoute ton propre logo ».
 */
const PUBLIC = path.resolve(__dirname, "../../web/public");
/**
 * Le nouveau logo officiel (Greg, 12 décembre 2026) et les icônes, servis par le site ; les anciens logos ne sont plus servis
 * mais restent refusés comme logo d'artisan : gardés dans `test/fixtures/anciens-logos-mobiiz` (« ancien/… »), avec l'icône aux
 * casques noirs essayée puis retirée le 12 décembre 2026 (l'icône d'appli reste le pictogramme d'origine, servi par le site).
 */
const ANCIENS = path.resolve(__dirname, "fixtures/anciens-logos-mobiiz");
const FICHIERS = ["marque/logo-mobiiz-clair.png", "marque/logo-mobiiz-sombre.png", "marque/logo-email.png", "marque/icone-1024.png", "icon-192.png", "icon-512.png", "icon-512-maskable.png", "apple-touch-icon.png", "ancien/logo-actuel-clair.png", "ancien/logo-actuel-sombre.png", "ancien/logo-clair.png", "ancien/logo-sombre.png", "ancien/logo-mono.png", "ancien/icone-casques-noirs-1024.png", "ancien/icone-casques-noirs-192.png", "ancien/icone-casques-noirs-180.png"];
const fichier = (f: string) => new Uint8Array(readFileSync(f.startsWith("ancien/") ? path.join(ANCIENS, f.slice(7)) : path.join(PUBLIC, f)));

async function logoTexte(texte: string, couleur: string, fond: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="728" height="166"><rect width="100%" height="100%" fill="${fond}"/><text x="10" y="140" font-family="Arial Black, sans-serif" font-weight="900" font-size="150" fill="${couleur}">${texte}</text></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

describe("la reconnaissance du logo de Mobiiz", () => {
  it("les empreintes de référence sont celles des fichiers de Mobiiz (rien d'écrit à la main)", async () => {
    const calculees = new Set<string>();
    for (const f of FICHIERS) for (const h of await empreintesImage(fichier(f))) calculees.add(h.toString(16).padStart(16, "0"));
    expect([...calculees].sort()).toEqual([...EMPREINTES_MOBIIZ].sort());
  });

  it("chaque logo et icône de Mobiiz est reconnu, tel quel, réduit en JPEG, ou posé avec des marges blanches", async () => {
    for (const f of FICHIERS) {
      const b = fichier(f);
      expect(await estLogoMobiiz(b), f).toBe(true);
      const reduit = new Uint8Array(await sharp(b).flatten({ background: "#ffffff" }).resize(200).jpeg({ quality: 60 }).toBuffer());
      expect(await estLogoMobiiz(reduit), `${f} réduit`).toBe(true);
    }
    for (const f of ["marque/logo-mobiiz-clair.png", "marque/logo-mobiiz-sombre.png", "ancien/logo-actuel-clair.png", "ancien/logo-clair.png", "marque/icone-1024.png"]) {
      const marges = new Uint8Array(await sharp(fichier(f)).flatten({ background: "#ffffff" }).extend({ top: 120, bottom: 120, left: 60, right: 60, background: "#ffffff" }).resize(400).jpeg({ quality: 70 }).toBuffer());
      expect(await estLogoMobiiz(marges), `${f} avec marges`).toBe(true);
    }
  });

  it("un logo d'artisan n'est jamais pris pour celui de Mobiiz : lettres, initiales, fond jaune, une photo, une couleur pleine", async () => {
    const autres: Uint8Array[] = [new Uint8Array(readFileSync(path.resolve(__dirname, "../../web/e2e/fixtures/chantier-toiture.jpg")))];
    for (const t of ["Mobiz", "Dupont", "LE GOFF", "Toitures 22", "BATI INVEST", "Hobbiz", "MB"]) for (const [c, f] of [["#000", "#fff"], ["#fff", "#000"], ["#000", "#FFC800"], ["#FFC800", "#000"]]) autres.push(await logoTexte(t, c!, f!));
    for (const fond of ["#ffffff", "#000000", "#FFC800", "#1D3557"]) autres.push(new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 3, background: fond } }).png().toBuffer()));
    for (const a of autres) expect(await distanceAuLogoMobiiz(a)).toBeGreaterThan(SEUIL_LOGO_MOBIIZ);
  });
});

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
const anon = () => request(ctx.app.getHttpServer());

describe("le logo de Mobiiz dans un profil d'artisan", () => {
  it("refusé à l'envoi, avec sa phrase ; un vrai logo passe", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin");
    const refus = await a.agent.put("/v1/company/logo").attach("file", Buffer.from(fichier("marque/logo-mobiiz-clair.png")), "logo.png").expect(400);
    expect(refus.body.error.details).toMatchObject({ reason: "logo_mobiiz" });
    expect(refus.body.error.details.phrase).toMatch(/^C'est le logo de Mobiiz : ajoute ton propre logo\./);
    expect((await a.agent.get("/v1/company/profile").expect(200)).body.hasLogo).toBe(false);
    const vrai = await sharp(Buffer.from(await logoTexte("Martin", "#1D3557", "#fff"))).png().toBuffer();
    const p = (await a.agent.put("/v1/company/logo").attach("file", vrai, "logo.png").expect(200)).body;
    expect(p.hasLogo).toBe(true);
    expect(p.logoMobiiz).toBeUndefined();
  });

  it("un logo de Mobiiz déjà en place (envoyé avant) : jamais affiché sur le site ni dans le PDF ; le profil le signale ; le retirer efface le signal", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin");
    // Comme le profil de test BATI INVEST : le fichier de Mobiiz enregistré avant la règle (jamais regardé).
    await ctx.prisma.company.update({ where: { id: a.companyId }, data: { logo: Buffer.from(fichier("marque/icone-1024.png")), logoType: "image/png", logoMobiiz: null } });
    const profil = (await a.agent.get("/v1/company/profile").expect(200)).body;
    expect(profil).toMatchObject({ hasLogo: false, logoMobiiz: true });
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: a.companyId } })).logoMobiiz).toBe(true);
    // Le site : le nom seul, aucune adresse de logo ; l'adresse publique du logo répond 404.
    const page = (await a.agent.patch("/v1/ma-page").send({ visible: true }).expect(200)).body;
    expect(page.contenu.logo).toBeNull();
    expect(page.profil.logo).toBe(false);
    expect((await anon().get(`/v1/public/pages/${page.reglages.adresse}`).expect(200)).body.contenu.logo).toBeNull();
    await anon().get(`/v1/public/pages/${page.reglages.adresse}/logo`).expect(404);
    // Retiré (« Retirer le logo » du profil) : plus de signal.
    const apres = (await a.agent.delete("/v1/company/logo").expect(200)).body;
    expect(apres).toMatchObject({ hasLogo: false });
    expect(apres.logoMobiiz).toBeUndefined();
  });
});
