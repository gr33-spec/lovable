/**
 * RETOUR DE GREG (12 novembre 2026, capture de l'assistant) : « Ici, je veux une IA connectée. Quand je parle ça doit
 * retranscrire et convertir en quantitatif, l'IA doit poser des questions si besoin (comme un salarié de comptoir). »
 * `POST /v1/assistant/description`. Éteint par défaut : le code seul lit la phrase, rien ne coûte. Allumé : le modèle
 * découpe et questionne, le code revalide (règle numéro un). Ici le modèle est joué par son double : zéro appel payant.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

const DICTEE = "J'aurais besoin de 52 m² d'ardoise 32 22 premier choix d'Espagne j'ai besoin d'une gouttière de 25 gouttières à braise";
const dit = (...t: string[]) => ({ echanges: t.map((texte, i) => ({ de: i % 2 === 0 ? "artisan" : "assistant", texte })) });

let ctx: TestContext | null = null;
const avant = { ASSISTANT_IA: process.env.ASSISTANT_IA };
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function artisan(assistant: "on" | "off") {
  process.env.ASSISTANT_IA = assistant;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"])).agent;
}
const appels = () => ctx!.prisma.aiExecution.count({ where: { task: "assistant_description" } });

describe("l'assistant connecté à l'IA", () => {
  it("EN DIRECT (Greg, 14 novembre 2026) : les étapes arrivent une à une, puis la réponse relue par le code ; un article flou ou inconnu se demande avant d'entrer, une question à la fois", async () => {
    const agent = await artisan("on");
    const lire = async (...phrases: string[]) => {
      const r = await agent.post("/v1/assistant/description/flux").send(dit(...phrases)).buffer(true).parse((res, fin) => { let t = ""; res.setEncoding("utf8"); res.on("data", (c: string) => (t += c)); res.on("end", () => fin(null, t)); }).expect(200);
      expect(r.headers["content-type"]).toMatch(/application\/x-ndjson/);
      return (r.body as string).trim().split("\n").map((l) => JSON.parse(l) as { etape?: { cle: string; titre: string; detail: string }; fin?: { ia: boolean; lignes: { libelle: string }[]; questions: { texte: string; choix: string[] }[] } });
    };
    const un = await lire("Ardoise 5 et fruitier");
    expect(un.filter((e) => e.etape).map((e) => e.etape!.titre)).toEqual(["Réflexion…", "Lecture de ta demande…", "Vérification des quantités…", "Terminé"]);
    for (const e of un.filter((x) => x.etape)) expect(e.etape!.detail.length).toBeGreaterThan(10);
    const fin1 = un.at(-1)!.fin!;
    // Rien n'entre dans la liste : la question d'abord, une seule.
    expect(fin1).toMatchObject({ ia: true, lignes: [] });
    expect(fin1.questions).toEqual([{ texte: "Quelle ardoise : format, origine, choix ?", choix: ["32×22 Espagne 1er choix", "40×22 Espagne 1er choix"], ligne: null }]);
    const fin2 = (await lire("Ardoise 5 et fruitier", fin1.questions[0]!.texte, "32×22 Espagne 1er choix")).at(-1)!.fin!;
    expect(fin2.lignes.map((l) => l.libelle)).toEqual(["Ardoise naturelle 32×22 Espagne 1er choix"]);
    // Le mot inconnu n'est jamais remplacé par un article : il se demande, avec les mots de l'artisan.
    expect(fin2.questions.map((q) => q.texte)).toEqual(["« fruitier », tu veux dire quoi ?"]);
    expect(JSON.stringify(fin2.lignes)).not.toMatch(/fruit/i);
    expect(await appels()).toBe(2);
  });

  it("EN DIRECT, éteint : les étapes disent que le code lit seul, aucun appel", async () => {
    const agent = await artisan("off");
    const r = await agent.post("/v1/assistant/description/flux").send(dit("10 sacs de colle")).buffer(true).parse((res, fin) => { let t = ""; res.setEncoding("utf8"); res.on("data", (c: string) => (t += c)); res.on("end", () => fin(null, t)); }).expect(200);
    const lignes = (r.body as string).trim().split("\n").map((l) => JSON.parse(l));
    expect(lignes.map((e: { etape?: { cle: string } }) => e.etape?.cle ?? "fin")).toEqual(["reflexion", "lecture", "termine", "fin"]);
    expect(lignes.at(-1).fin.ia).toBe(false);
    expect(await appels()).toBe(0);
  });

  it("éteint (par défaut) : le code seul lit la phrase, aucun appel", async () => {
    const agent = await artisan("off");
    const r = (await agent.post("/v1/assistant/description").send(dit(DICTEE)).expect(200)).body;
    expect(r.ia).toBe(false);
    expect(r.questions).toEqual([]);
    // DEUX MATÉRIAUX NE FUSIONNENT JAMAIS (Greg, 12 décembre 2026) : sans le modèle, l'ardoise et la gouttière font deux
    // lignes (avant : une seule ligne « Ardoise … j'ai besoin d'une gouttière… »).
    expect(r.lignes.map((l: { libelle: string }) => l.libelle)).toEqual(["Ardoise 32 22 premier choix d'Espagne", "Gouttière de 25 gouttières à braise"]);
    expect(await appels()).toBe(0);
  });

  it("allumé : la phrase dictée devient deux articles, avec la question du comptoir ; la réponse complète la ligne", async () => {
    const agent = await artisan("on");
    const r = (await agent.post("/v1/assistant/description").send(dit(DICTEE)).expect(200)).body;
    expect(r.ia).toBe(true);
    expect(r.lignes).toEqual([
      { libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "52", unite: "m²" },
      { libelle: "Gouttière havraise développé 25", quantite: null, unite: null },
    ]);
    expect(r.nature).toBe("texte");
    expect(r.questions).toEqual([{ texte: "En quelle matière ?", choix: ["Zinc", "Cuivre", "PVC"], ligne: 1 }]);
    const suite = (await agent.post("/v1/assistant/description").send(dit(DICTEE, r.questions[0].texte, "zinc")).expect(200)).body;
    expect(suite.lignes[1]).toEqual({ libelle: "Gouttière havraise zinc développé 25", quantite: null, unite: null });
    // La matière dite, il reste la longueur : elle se demande sur la ligne, jamais devinée.
    expect(suite.questions).toEqual([{ texte: "Quelle longueur, en mètres ?", choix: [], ligne: 1 }]);
    // Chaque message est compté au journal des appels (plafond et coût).
    expect(await appels()).toBe(2);
  });

  it("RÈGLE NUMÉRO UN : un article que l'artisan n'a pas dit est écarté par le code, et il le sait", async () => {
    const agent = await artisan("on");
    const r = (await agent.post("/v1/assistant/description").send(dit(`${DICTEE} invente`)).expect(200)).body;
    expect(r.lignes.map((l: { libelle: string }) => l.libelle)).toEqual(["Ardoise naturelle 32×22 Espagne 1er choix", "Gouttière havraise développé 25"]);
    expect(JSON.stringify(r)).not.toMatch(/Crochets|950/);
    expect(r.message).toMatch(/Je n'ai pas tout retenu/);
  });

  it("le budget du jour, et lui seul (audit du 18 décembre 2026) : réglé à 0 dans l'admin, plus aucun appel, le code seul répond", async () => {
    const agent = await artisan("on");
    expect((await agent.post("/v1/assistant/description").send(dit(DICTEE)).expect(200)).body.ia).toBe(true);
    await ctx!.prisma.parametreGroupe.upsert({ where: { cle: "ia:budget_jour" }, create: { cle: "ia:budget_jour", valeur: { eur: 0 } }, update: { valeur: { eur: 0 } } });
    expect((await agent.post("/v1/assistant/description").send(dit(DICTEE)).expect(200)).body.ia).toBe(false);
    await ctx!.prisma.parametreGroupe.delete({ where: { cle: "ia:budget_jour" } });
    expect(await appels()).toBe(1);
  });

  // Les premiers octets d'un JPEG : le double de test ne regarde que le nom du fichier.
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

  it("PHOTO DE TOIT (Greg, 21 décembre 2026 ; avant, le 7 décembre : rien) : ce qui se voit, le nombre de ce qui se compte, jamais une surface", async () => {
    const agent = await artisan("on");
    // Le double de test donne 80 m² et une question de surface : la surface ne passe jamais, la question non plus.
    const r = (await agent.post("/v1/assistant/photo").attach("file", JPEG, { filename: "toiture.jpg", contentType: "image/jpeg" }).expect(200)).body;
    expect(r).toMatchObject({ ia: true, nature: "chantier" });
    expect(r.lignes).toEqual([
      { libelle: "Couverture ardoise naturelle", quantite: null, unite: null },
      { libelle: "Fenêtres de toit", quantite: "2", unite: "pièces" },
      { libelle: "Chatières", quantite: "4", unite: "pièces" },
      { libelle: "Faîtage terre cuite", quantite: null, unite: null },
    ]);
    expect(r.questions.map((q: { texte: string }) => q.texte)).toEqual(["Je ne vois qu'un pan : tu refais aussi l'arrière ?"]);
    expect(r.message).toMatch(/^Sur ta photo, je vois/);
    // L'ancienne suite (« ce qui a été vu » renvoyé au serveur) n'existe plus : refusée.
    await agent.post("/v1/assistant/description").send({ echanges: [{ de: "photo", texte: "Ardoise naturelle" }, { de: "artisan", texte: "85 m²" }] }).expect(400);
  });

  it("PHOTO d'une liste, d'un devis ou d'autre chose : rien n'est recopié, l'écran sait quoi en faire ; éteint : comme avant", async () => {
    const agent = await artisan("on");
    const photo = (nom: string) => agent.post("/v1/assistant/photo").attach("file", JPEG, { filename: nom, contentType: "image/jpeg" });
    expect((await photo("liste-papier.jpg").expect(200)).body).toMatchObject({ ia: true, nature: "liste", lignes: [], questions: [] });
    expect((await photo("devis.jpg").expect(200)).body).toMatchObject({ ia: true, nature: "devis", lignes: [] });
    expect((await photo("chat.jpg").expect(200)).body).toMatchObject({ ia: true, nature: "autre", lignes: [], message: "Je ne vois ni chantier ni liste sur cette photo." });
    // Un fichier qui n'est pas une image, ou aucune photo : refusé avant tout appel.
    const avant = await appels();
    expect((await agent.post("/v1/assistant/photo").attach("file", Buffer.from("%PDF-1.4"), { filename: "toiture.jpg", contentType: "image/jpeg" }).expect(400)).body.error.details.reason).toBe("photo_illisible");
    await agent.post("/v1/assistant/photo").send({}).expect(400);
    expect(await appels()).toBe(avant);
    await ctx!.app.close();
    const eteint = await artisan("off");
    expect((await eteint.post("/v1/assistant/photo").attach("file", JPEG, { filename: "toiture.jpg", contentType: "image/jpeg" }).expect(200)).body).toEqual({ ia: false, nature: null, lignes: [], questions: [], message: "" });
    expect(await appels()).toBe(0);
  });

  it("L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026) : une réponse, jamais un article, aucun appel ; s'il insiste, recadré puis « je raccroche »", async () => {
    const agent = await artisan("on");
    const avantAppels = await appels();
    const un = (await agent.post("/v1/assistant/description").send(dit("Est-ce que tu m'entends et est-ce que tu comprends ce que je te dis")).expect(200)).body;
    expect(un).toMatchObject({ horsSujet: true, lignes: [], questions: [] });
    expect(un.message).toMatch(/^Oui, je t'entends et je te comprends\. On fait quel quantitatif aujourd'hui/);
    const deux = (await agent.post("/v1/assistant/description").send(dit("Bonjour", un.message, "tu comprends ce que je dis ?")).expect(200)).body;
    expect(deux.message).toMatch(/tu pars un peu en vrille.*Restons focus/);
    const trois = (await agent.post("/v1/assistant/description").send(dit("Bonjour", un.message, "tu comprends ce que je dis ?", deux.message, "parle-moi du match de foot d'hier soir")).expect(200)).body;
    expect(trois.message).toMatch(/^Bon, je raccroche\. Reviens quand tu as un chantier/);
    // Aucun jeton dépensé pour la discussion.
    expect(await appels()).toBe(avantAppels);
    // Un vrai besoin repart tout de suite au modèle.
    const besoin = (await agent.post("/v1/assistant/description").send(dit("Bonjour", un.message, DICTEE)).expect(200)).body;
    expect(besoin.horsSujet).toBeUndefined();
    expect(besoin.lignes.length).toBeGreaterThan(0);
  });

  it("le dernier message doit être celui de l'artisan ; sans session, refusé", async () => {
    const agent = await artisan("on");
    await agent.post("/v1/assistant/description").send({ echanges: [{ de: "assistant", texte: "Quel développé ?" }] }).expect(400);
    const { default: request } = await import("supertest");
    await request(ctx!.app.getHttpServer()).post("/v1/assistant/description").send(dit(DICTEE)).expect(401);
  });
});
