/**
 * « TON SITE EST EN LIGNE » (Greg, 9 décembre 2026) : juste après la PREMIÈRE publication, un e-mail court (bravo, le lien,
 * « Voir mon site », l'astuce SMS ou WhatsApp et « Copier le lien ») ; une seule fois, jamais à chaque republication ;
 * même mise en page que les autres e-mails (logo, clair et sombre).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emailSiteEnLigne } from "../src/modules/page-entreprise/application/page-entreprise.service.js";
import { miseEnPage } from "../src/platform/email/mise-en-page.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const avant = process.env.SITE_PUBLICATION_PAYANTE;

beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.SITE_PUBLICATION_PAYANTE;
  else process.env.SITE_PUBLICATION_PAYANTE = avant;
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  delete process.env.SITE_PUBLICATION_PAYANTE;
});

const enLigne = () => ctx.emails.sent.filter((m) => m.subject === "Ton site est en ligne");

describe("E-mail « Ton site est en ligne »", () => {
  it("part à la première publication, avec le nom, le lien, « Voir mon site » et « Copier le lien » ; jamais à la republication", async () => {
    const a = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toits Martin", ["roofing"]);
    ctx.emails.sent.length = 0;
    await a.agent.patch("/v1/ma-page").send({ accroche: "Premier texte" }).expect(200);
    expect(enLigne()).toHaveLength(0);
    await a.agent.post("/v1/ma-page/publication").expect(201);
    const mails = enLigne();
    expect(mails).toHaveLength(1);
    const m = mails[0]!;
    expect(m.to).toBe("a@exemple.fr");
    expect(m.text).toContain("Bravo, le site de Toits Martin est en ligne.");
    expect(m.text).toMatch(/\/e\/toits-martin\b/);
    expect(m.text).toContain("Voir mon site : ");
    expect(m.text).toContain("SMS ou WhatsApp");
    expect(m.text).toMatch(/Copier le lien : \S+\/mon-site\?partager=1/);
    expect(m.html).toContain(">Voir mon site</a>");
    expect(m.html).toContain(">Copier le lien</a>");

    // Republier, retirer puis remettre en ligne : plus jamais d'e-mail.
    await a.agent.patch("/v1/ma-page").send({ accroche: "Deuxième texte" }).expect(200);
    await a.agent.post("/v1/ma-page/publication").expect(201);
    await a.agent.delete("/v1/ma-page/publication").expect(200);
    await a.agent.post("/v1/ma-page/publication").expect(201);
    expect(enLigne()).toHaveLength(1);
  });

  it("deux publications au même instant n'envoient qu'un seul e-mail", async () => {
    const a = await signUpWithCompany(ctx.app, "b@exemple.fr", "Ardoises Le Gall", ["roofing"]);
    ctx.emails.sent.length = 0;
    await Promise.all([a.agent.post("/v1/ma-page/publication"), a.agent.post("/v1/ma-page/publication")]);
    expect(enLigne()).toHaveLength(1);
  });

  it("publication réservée au Pro et refusée : aucun e-mail", async () => {
    process.env.SITE_PUBLICATION_PAYANTE = "on";
    const a = await signUpWithCompany(ctx.app, "c@exemple.fr", "Toits Martin", ["roofing"]);
    ctx.emails.sent.length = 0;
    await a.agent.post("/v1/ma-page/publication").expect(403);
    expect(enLigne()).toHaveLength(0);
  });

  it("même mise en page que les autres e-mails : logo, clair et sombre, bouton jaune lisible en sombre", () => {
    const m = miseEnPage(emailSiteEnLigne("https://test.mobiiz.fr", "toits-martin", "Toits Martin", "a@exemple.fr"), "https://test.mobiiz.fr");
    expect(m.html).toContain("/marque/logo-email.png");
    expect(m.html).toContain('<meta name="color-scheme" content="light dark">');
    expect(m.html).toContain("prefers-color-scheme: dark");
    expect(m.html).toMatch(/class="m-bouton"[^>]*>Voir mon site</);
    expect(m.html).toMatch(/class="m-contour"[^>]*>Copier le lien</);
    expect(m.html).toContain('href="https://test.mobiiz.fr/e/toits-martin"');
    expect(m.html).toContain('href="https://test.mobiiz.fr/mon-site?partager=1"');
  });
});
