import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ARDOISE, LITEAU, couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { horlogeAu } from "./support/horloge-decalee.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

horlogeAu("2026-11-05T09:00:00.000Z");

/**
 * DROIT DE LA CONCURRENCE (Greg, 24 octobre 2026) : les prix d'un négoce ne sont JAMAIS communiqués à un autre négoce,
 * ni pendant ni après la consultation. Le test lit tout ce que le négoce B peut voir (sa page de chiffrage avant et après
 * la commande chez A, chaque e-mail reçu, « prévenir les autres négoces » compris) et cherche les prix et le nom du
 * négoce A : rien ne doit sortir. (Réécrit le 30 novembre 2026 sur la demande de prix : l'ancienne commande du mois et ses
 * grilles sont supprimées ; le groupé par sessions a son propre test, `sessions-achats-groupes.test.ts`.)
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
});

/** Les prix de A, écrits de toutes les façons qu'un écran ou un e-mail pourrait les montrer. */
const PRIX_A = /0,8731|0\.8731|873,1|Négoce Alpha/;
const lien = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)?.[1] ?? null;

it("rien du prix ni du nom d'un négoce n'atteint un autre négoce, pendant ni après la consultation", { timeout: 120_000 }, async () => {
  const A = await couvreurAvecListe(ctx, "a@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", [
    { libelle: ARDOISE, quantite: "1000", unite: "pièces" },
    { libelle: LITEAU, quantite: "100", unite: "m" },
  ]);
  const envoi = (
    await A.agent
      .post(`/v1/projects/${A.projectId}/demandes-perso`)
      .send({ but: "commander", accord: true, articles: A.articles, dateBesoin: "2099-12-01", negoces: [{ nom: "Négoce Alpha", email: "alpha@negoce.fr" }, { nom: "Négoce Beta", email: "beta@negoce.fr" }] })
      .expect(201)
  ).body;
  const srv = () => request(ctx.app.getHttpServer());
  const jetonA = lien(mailsVers(ctx, "alpha@negoce.fr").at(-1)!.text)!;
  const jetonB = lien(mailsVers(ctx, "beta@negoce.fr").at(-1)!.text)!;
  const cles = ((await srv().get(`/v1/public/chiffrer/${jetonA}`).expect(200)).body.lignes as { cle: string }[]).map((l) => l.cle);
  await srv().post(`/v1/public/chiffrer/${jetonA}`).send({ conditionsAcceptees: true, prix: { [cles[0]!]: 0.8731, [cles[1]!]: 1 }, livraisonHt: 0, delaiJours: 2, validiteJours: 14 }).expect(200);
  await srv().post(`/v1/public/chiffrer/${jetonB}`).send({ conditionsAcceptees: true, prix: { [cles[0]!]: 0.95, [cles[1]!]: 1.2 }, livraisonHt: 40, delaiJours: 3, validiteJours: 14 }).expect(200);

  // Pendant la consultation : la page de B ne dit rien de A.
  expect(JSON.stringify((await srv().get(`/v1/public/chiffrer/${jetonB}`).expect(200)).body)).not.toMatch(PRIX_A);

  // A commande chez Alpha, puis prévient les autres négoces consultés : Beta lit que la demande est close, sans prix ni nom.
  const vue = (await A.agent.get(`/v1/demandes-perso/${envoi.id}`).expect(200)).body;
  const alpha = vue.offres.find((o: { nom: string }) => o.nom === "Négoce Alpha").recipientId as string;
  await A.agent.post(`/v1/demandes-perso/${envoi.id}/commander`).send({ recipientId: alpha, livraisonSouhaitee: "2099-12-03" }).expect(200);
  await A.agent.post(`/v1/demandes-perso/${envoi.id}/prevenir-autres`).send({ prevenir: true }).expect(200);
  // Sa page de chiffrage se ferme (ou ne dit rien de A).
  expect(JSON.stringify((await srv().get(`/v1/public/chiffrer/${jetonB}`)).body)).not.toMatch(PRIX_A);
  const mailsB = mailsVers(ctx, "beta@negoce.fr").map((m) => `${m.subject}\n${m.text}\n${m.html ?? ""}\n${(m.attachments ?? []).map((p) => Buffer.from(p.contentBase64, "base64").toString("latin1")).join("\n")}`);
  // La demande, puis le message poli « demande close ».
  expect(mailsB.length).toBeGreaterThanOrEqual(2);
  expect(mailsB.join("\n")).not.toMatch(PRIX_A);
  // Et l'inverse : Alpha ne voit pas le prix de Beta.
  expect(JSON.stringify((await srv().get(`/v1/public/chiffrer/${jetonA}`)).body)).not.toMatch(/0,95|0\.95|Négoce Beta/);
});
