import { loadConfig } from "../src/platform/config/config.js";
import { AdminVueService } from "../src/modules/admin-vue/application/admin-vue.service.js";
import { QuestionAdminService } from "../src/modules/admin-vue/application/question-admin.service.js";
import type { LecteurIa } from "../src/platform/ai/lecteur-ia.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * L'ASSISTANT IA ALLUMÉ PAR DÉFAUT, ET SON INTERRUPTEUR D'URGENCE (Greg, 7 décembre 2026 : « allumé par défaut, en prod
 * comme sur le test ; aucune action manuelle au lancement ; un interrupteur dans l'admin pour l'éteindre »). Sans
 * `ASSISTANT_IA`, il est allumé ; l'admin l'éteint d'un clic (au journal), le code seul répond alors, sans aucun appel ;
 * un artisan ne touche pas à l'interrupteur. Le modèle est joué par son double : zéro appel payant.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "GROUPE_ADMINS", "ASSISTANT_IA"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  delete process.env.ASSISTANT_IA;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const LIGNES = [{ libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "10", unite: "pièces" }];
const dit = { echanges: [{ de: "artisan", texte: "Ardoise 5 et fruitier" }] };
const appels = () => ctx.prisma.aiExecution.count({ where: { task: "assistant_description" } });

describe("l'assistant IA du quantitatif : allumé par défaut, interrupteur d'urgence", { timeout: 120_000 }, () => {
  it("sans réglage, il est allumé ; l'admin l'éteint d'un clic ; le code répond seul ; un artisan ne peut pas", async () => {
    expect(loadConfig({ ...process.env, ASSISTANT_IA: undefined }).ai.assistant).toBe(true);
    const greg = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
    const artisan = await couvreurAvecListe(ctx, "artisan@example.fr", "Toitures Martin", "8 rue du Port, 22500 Paimpol", LIGNES);

    // Allumé par défaut : le modèle (son double) répond.
    expect((await artisan.agent.post("/v1/assistant/description").send(dit).expect(200)).body.ia).toBe(true);
    expect(await appels()).toBe(1);

    // Un artisan ne lit ni ne change l'interrupteur.
    expect((await artisan.agent.get("/v1/admin/vue/reglages/assistant-ia")).status).toBeGreaterThanOrEqual(401);
    expect((await artisan.agent.post("/v1/admin/vue/reglages/assistant-ia").send({ actif: false })).status).toBeGreaterThanOrEqual(401);

    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    expect((await greg.agent.get("/v1/admin/vue/reglages/assistant-ia").expect(200)).body).toEqual({ actif: true, source: "defaut" });
    expect((await greg.agent.post("/v1/admin/vue/reglages/assistant-ia").send({ actif: false }).expect(200)).body).toEqual({ actif: false, source: "admin" });
    expect(await ctx.prisma.journalAdmin.count({ where: { action: "assistant_ia_eteint" } })).toBe(1);

    // Éteint : le code seul lit la phrase, aucun appel de plus.
    expect((await artisan.agent.post("/v1/assistant/description").send(dit).expect(200)).body.ia).toBe(false);
    expect(await appels()).toBe(1);

    // Rallumé d'un clic : le modèle répond de nouveau.
    await greg.agent.post("/v1/admin/vue/reglages/assistant-ia").send({ actif: true }).expect(200);
    expect((await artisan.agent.post("/v1/assistant/description").send(dit).expect(200)).body.ia).toBe(true);
  });

  it("« Pose ta question » de l'admin suit le même interrupteur (Greg, 8 décembre 2026) : éteint, le code répond seul, aucun appel", async () => {
    let lectures = 0;
    const lecteur = {
      provider: "fake",
      model: "double",
      read: async () => {
        lectures += 1;
        return { provider: "fake", model: "double", usage: { inputTokens: 1, outputTokens: 1 }, status: "success", output: { reponse: "Réponse du modèle." }, errorCode: null, durationMs: 1 };
      },
    } as unknown as LecteurIa;
    let actif = true;
    const service = new QuestionAdminService(ctx.app.get(AdminVueService), ctx.prisma, lecteur, null, { actif: async () => actif });
    expect(await service.repondre("Combien d'inscrits ?", "inconnu")).toEqual({ reponse: "Réponse du modèle.", ia: true });
    expect(lectures).toBe(1);
    actif = false;
    const r = await service.repondre("Combien d'inscrits ?", "inconnu");
    expect(r.ia).toBe(false);
    expect(r.reponse.length).toBeGreaterThan(0);
    expect(lectures).toBe(1);
  });
});
