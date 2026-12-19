import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { CONDITIONS_NEGOCE_MAJEURE, CONDITIONS_NEGOCE_VERSION } from "@baticlair/domain";
import { ARDOISE, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * LES CONDITIONS SUR LA PAGE DE CHIFFRAGE (Greg, 30 novembre 2026 : « case obligatoire « J'accepte les conditions » avec
 * lien vers le texte, redemandée à chaque version majeure »). Règle changée : avant, la réacceptation n'était vérifiée
 * qu'au dépôt d'une grille de l'ancien groupé (supprimé le 30 novembre), donc plus nulle part. Maintenant : sans la case,
 * l'offre est refusée ; cochée une fois, elle vaut pour toutes les demandes de cette adresse ; une acceptation plus
 * ancienne que la version majeure la redemande. L'e-mail du négoce n'est gardé que par son empreinte.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
});

const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;
const srv = () => request(ctx.app.getHttpServer());

it("sans la case, refusée ; cochée une fois, elle vaut pour la demande suivante ; une version majeure plus récente la redemande", { timeout: 120_000 }, async () => {
  const A = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", [{ libelle: ARDOISE, quantite: "1000", unite: "pièces" }]);
  const envoyer = async () => {
    await A.agent.post(`/v1/projects/${A.projectId}/demandes-perso`).send({ but: "chiffrer", accord: true, articles: A.articles, negoces: [{ nom: "Négoce Alpha", email: "Alpha@Negoce.fr" }] }).expect(201);
    return lien(mailsVers(ctx, "alpha@negoce.fr").at(-1)!.text)!;
  };
  const offre = (jeton: string, cle: string, extra: Record<string, unknown> = {}) => srv().post(`/v1/public/chiffrer/${jeton}`).send({ prix: { [cle]: 1 }, livraisonHt: 0, delaiJours: 2, validiteJours: 14, ...extra });

  // 1. Première demande : la page demande la case, avec la version en cours.
  const j1 = await envoyer();
  const p1 = (await srv().get(`/v1/public/chiffrer/${j1}`).expect(200)).body as { conditions: { version: string; aAccepter: boolean }; lignes: { cle: string }[] };
  expect(p1.conditions).toEqual({ version: CONDITIONS_NEGOCE_VERSION, aAccepter: true });
  const cle = p1.lignes[0]!.cle;
  // Sans la case (ou décochée) : refusée, rien n'est enregistré.
  expect((await offre(j1, cle)).body.error.details).toMatchObject({ reason: "conditions_a_accepter" });
  expect((await offre(j1, cle, { conditionsAcceptees: false })).status).toBe(400);
  expect(await ctx.prisma.priceRequestRecipient.count({ where: { reponduLe: { not: null } } })).toBe(0);
  // Cochée : l'offre part ; l'acceptation est gardée, sans l'e-mail en clair.
  await offre(j1, cle, { conditionsAcceptees: true }).expect(200);
  const faites = await ctx.prisma.acceptationConditionsNegoce.findMany();
  expect(faites).toHaveLength(1);
  expect(faites[0]).toMatchObject({ version: CONDITIONS_NEGOCE_VERSION, source: "chiffrage" });
  expect(JSON.stringify(faites)).not.toMatch(/negoce\.fr/i);

  // 2. Demande suivante pour la même adresse : plus de case, l'offre passe sans elle.
  const j2 = await envoyer();
  expect((await srv().get(`/v1/public/chiffrer/${j2}`).expect(200)).body.conditions.aAccepter).toBe(false);
  await offre(j2, cle).expect(200);
  expect(await ctx.prisma.acceptationConditionsNegoce.count()).toBe(1);

  // 3. Une version majeure plus récente que l'acceptation : la case revient.
  await ctx.prisma.acceptationConditionsNegoce.updateMany({ data: { version: "2026-01-01" } });
  expect("2026-01-01" < CONDITIONS_NEGOCE_MAJEURE).toBe(true);
  const j3 = await envoyer();
  expect((await srv().get(`/v1/public/chiffrer/${j3}`).expect(200)).body.conditions.aAccepter).toBe(true);
  expect((await offre(j3, cle)).status).toBe(400);
  await offre(j3, cle, { conditionsAcceptees: true }).expect(200);
});
