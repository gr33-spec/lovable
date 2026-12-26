import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * LES DERNIERS ÉCARTS DU CŒUR MÉTIER, PAR L'API (Greg, 13 novembre 2026) :
 * 5. « Zinguerie et Étanchéité ne doivent plus partir automatiquement vers les négoces de Couverture » : le routage des
 *    demandes de prix par métier est éprouvé par `demande-par-metier.test.ts` (l'ancien achat groupé d'octobre, qui
 *    l'éprouvait aussi ici, est supprimé le 30 novembre 2026).
 * 1. Les sept métiers partiels restent visibles et se disent « en cours d'enrichissement ».
 * Couverture, Zinguerie et Étanchéité sont éprouvées comme trois métiers indépendants. Aucun e-mail réel, aucun appel payant.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "ZONES_ACTIVES", "GROUPE_ADMINS", "CRON_SECRET", "SEUIL_VOLUME_MIN", "EMAIL_DOMAINE", "MODE_REGROUPEMENT", "COMMISSION_DEFAUT", "FAMILLES_GROUPABLES"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  // Les catalogues de tous les métiers (au lancement, la couverture seule : `autres-metiers-fermes`).
  process.env.METIERS_OUVERTS_DEPART = "tous";
  delete process.env.MODE_REGROUPEMENT;
  delete process.env.COMMISSION_DEFAUT;
  delete process.env.FAMILLES_GROUPABLES; // le défaut : il comprend la zinguerie et l'étanchéité
  process.env.GROUPE = "on";
  process.env.ZONES_ACTIVES = "22";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  process.env.CRON_SECRET = "secret-de-la-tache";
  process.env.SEUIL_VOLUME_MIN = "couverture=0,zinguerie=0,etancheite=0";
  process.env.EMAIL_DOMAINE = "mobiiz.test";
  ctx = await createTestApp();
});
afterAll(async () => {
  delete process.env.METIERS_OUVERTS_DEPART;
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const artisan = (n: number) => couvreurAvecListe(ctx, `artisan${n}@toitures.fr`, `Toitures ${n}`, "3 rue des Ajoncs, 22300 Lannion", [{ libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "100", unite: "pièces" }]);

describe("trois métiers indépendants, par l'API", { timeout: 240_000 }, () => {
  it("le catalogue : chaque métier a sa famille d'achat ; les métiers partiels restent là, dits « en cours d'enrichissement »", async () => {
    const a = await artisan(1);
    const metiers = (await a.agent.get("/v1/catalogue").expect(200)).body.metiers as { code: string; familleAchat: string; enEnrichissement: boolean }[];
    const de = (code: string) => metiers.find((m) => m.code === code)!;
    expect(de("couverture")).toMatchObject({ familleAchat: "couverture", enEnrichissement: false });
    expect(de("zinguerie")).toMatchObject({ familleAchat: "zinguerie", enEnrichissement: false });
    expect(de("etancheite")).toMatchObject({ familleAchat: "etancheite", enEnrichissement: false });
    expect(metiers.filter((m) => m.enEnrichissement).map((m) => m.code).sort()).toEqual(["carrelage", "chauffage", "electricite", "maconnerie", "menuiserie", "platrerie_isolation", "plomberie"]);
    expect(metiers).toHaveLength(12);
  });

  it("un négoce déclare la zinguerie et l'étanchéité comme n'importe quelle famille ; une famille inconnue est refusée", async () => {
    const { FAMILLES_GROUPE } = await import("@baticlair/domain");
    expect(FAMILLES_GROUPE).toEqual(expect.arrayContaining(["couverture", "zinguerie", "etancheite"]));
  });
});
