import { signUpWithCompany, type TestContext } from "./test-app.js";

/** Les briques communes des tests : un couvreur avec sa liste, les e-mails reçus. */
export const ARDOISE = "Ardoise naturelle 32×22 Espagne 1er choix";
export const LITEAU = "Liteau sapin traité 27×38";
export const CROCHET = "Crochet inox 100 mm";
export const SIRET_ARTISAN = "73282932000074";

export async function couvreurAvecListe(ctx: TestContext, email: string, nom: string, adresse: string, lignes: { libelle: string; quantite: string; unite: string }[], telephone: string | null = null) {
  const { agent, companyId } = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await ctx.prisma.company.update({ where: { id: companyId }, data: { siret: SIRET_ARTISAN, siretVerifieLe: new Date() } });
  // Données de test : e-mail confirmé comme par le lien d'inscription (exigé pour un achat groupé, 1er novembre 2026).
  await ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
  await agent.patch("/v1/company/profile").send({ name: nom, address: adresse, siret: SIRET_ARTISAN, phone: telephone, email: null }).expect(200);
  const q = (await agent.post("/v1/quantitatifs").send({ lignes }).expect(201)).body as { id: string; projetId: string };
  await agent.patch(`/v1/projects/${q.projetId}`).send({ address: adresse }).expect(200);
  const toBuy = (await agent.get(`/v1/projects/${q.projetId}/takeoff`).expect(200)).body.takeoff.purchase.toBuy as { key: string; label: string }[];
  return { agent, companyId, projectId: q.projetId, articles: toBuy.map((b) => b.key), email };
}

export const mailsVers = (ctx: TestContext, email: string) => ctx.emails.sent.filter((m) => m.to.toLowerCase() === email.toLowerCase());

/**
 * Un TROISIÈME ARTISAN (Greg, 26 décembre 2026 : 3 artisans distincts au moins) pour les tests écrits à deux : une autre
 * entreprise, dans le même regroupement, sans quantité (les totaux attendus ne bougent pas) et sans livraison.
 */
export async function troisiemeArtisan(prisma: TestContext["prisma"], besoinId: string): Promise<string> {
  const b = await prisma.besoinGroupeV1.findUniqueOrThrow({ where: { id: besoinId } });
  const c = await prisma.company.create({ data: { name: "Troisième artisan", siret: "55500011100018" } });
  await prisma.besoinGroupeV1.create({
    data: {
      achatId: b.achatId, companyId: c.id, designation: b.designation, attributs: b.attributs as object, quantite: 0, quantiteSaisie: 0, uniteSaisie: b.uniteSaisie,
      reception: "retrait", lieu: b.lieu, dateBesoin: b.dateBesoin, statut: b.statut, confirmeLe: b.confirmeLe, reconfirmeLe: b.reconfirmeLe,
    },
  });
  return c.id;
}
