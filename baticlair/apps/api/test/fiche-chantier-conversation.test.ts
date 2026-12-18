import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { QUESTION_EXPOSITION, CHOIX } from "./support/exposition.js";

/**
 * LA FICHE CHANTIER, PAR L'API (Greg, 29 novembre 2026, test réel à la voix : « pente 30° », puis « finalement, la pente est à
 * 45° », et une liste qui n'avait plus rien de cohérent : unités fausses, articles en double, phrase envoyée brute).
 * Chaque phrase devient des modifications de la fiche ; la liste se recalcule en entier ; elle est la même que celle de la
 * fiche corrigée donnée directement ; le contrôle final passe avant l'envoi. L'IA est jouée par son double (zéro appel).
 * `PDF_SORTIE=<dossier>` : les PDF des deux conversations réelles rejouées y sont écrits.
 */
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

async function artisan(ia: "on" | "off" = "off"): Promise<Agent> {
  process.env.ASSISTANT_IA = ia;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, `fiche-${ia}@toitures.fr`, "Toitures Fiche", ["roofing"])).agent;
}

type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { id: string; projetId: string; phase: string; questions: Q[]; lignes: { id: string; libelle: string; quantite: string | number | null; unite?: string | null }[]; message?: string; boutons?: string[] };

/** Répond aux questions du moteur (premier bouton ; une longueur sans bouton : 12 m), puis calcule, sans suggestion. */
async function jusquALaListe(agent: Agent, id: string, e: Ecran): Promise<Ecran> {
  for (let i = 0; i < 15 && e.phase === "questions"; i++) {
    const q = e.questions.find((x) => x.id.startsWith("engine:"));
    if (!q) break;
    const longueur = /longueur|surface|combien/i.test(q.texte) && !q.boutons?.length;
    const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: q.id === QUESTION_EXPOSITION ? "3" : longueur ? "12" : ((CHOIX.includes(q.id.replace(/^engine:/, "")) ? null : q.boutons?.[0]?.valeur ?? null)), ...(longueur ? { unite: "m" } : {}) }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    e = r.body as Ecran;
  }
  const suggestions = ((e as unknown as { ecran?: { suggestions?: unknown[] } }).ecran?.suggestions ?? []).length > 0;
  const fin = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send(suggestions ? { reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] } : {});
  expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
  return fin.body as Ecran;
}
const liste = (e: Ecran) => e.lignes.map((l) => `${l.libelle} = ${l.quantite ?? ""} ${l.unite ?? ""}`.trim());

async function dicter(agent: Agent, dictee: string): Promise<Ecran> {
  const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
  return jusquALaListe(agent, res.body.id as string, res.body as Ecran);
}
async function dire(agent: Agent, e: Ecran, texte: string): Promise<Ecran> {
  const r = await agent.post(`/v1/quantitatifs/${e.id}/dire?ecran=1`).send({ texte });
  expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
  const apres = await jusquALaListe(agent, e.id, r.body as Ecran);
  return { ...apres, message: (r.body as Ecran).message ?? "", boutons: (r.body as Ecran).boutons ?? [] };
}

async function pdf(agent: Agent, e: Ecran, nom: string): Promise<void> {
  const dossier = process.env.PDF_SORTIE;
  if (!dossier) return;
  const r = await agent.get(`/v1/projects/${e.projetId}/demande-de-devis.pdf?apercu=1`).buffer(true);
  expect(r.status).toBe(200);
  mkdirSync(dossier, { recursive: true });
  writeFileSync(join(dossier, nom), r.body as Buffer);
}

const GREG = "je dois environ 50 m² d'ardoise 32x22 la pente est à 30° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux châtia";

describe("la fiche chantier, par l'API", () => {
  it("la dictée de Greg du 29 novembre : « finalement la pente est à 45° » change la pente, rien d'autre ; même liste qu'une dictée directe à 45°", async () => {
    const agent = await artisan();
    const e = await dicter(agent, GREG);
    // RÈGLE CHANGÉE (13 décembre 2026) : l'exposition ne se demande plus, site exposé par défaut (le plus prudent) : à 30°, le
    // recouvrement monte de 10 % et le crochet passe de 13 à 14 cm (avant : la réponse « 3 » à la question de l'exposition).
    expect(liste(e).join(" | ")).toMatch(/longueur 14 cm/);
    const apres = await dire(agent, e, "finalement la pente est à 45°");
    expect(apres.message).toBe("Compris : pente 45° au lieu de 30°. Je recalcule.");
    // Jamais la phrase dans la liste, jamais un doublon, jamais de m².
    expect(liste(apres).join(" | ")).not.toMatch(/finalement|pente est/i);
    expect(new Set(liste(apres)).size).toBe(liste(apres).length);
    expect(liste(apres).join(" | ")).not.toMatch(/m²/);
    const direct = await dicter(agent, GREG.replace("30°", "45°"));
    expect(liste(apres)).toEqual(liste(direct));
    await pdf(agent, apres, "conversation-1-greg-29-novembre.pdf");
  }, 180_000);

  it("une deuxième conversation réelle : retrait, ajout, « je me suis trompé, 16 m pas 14 m »", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "80 m² d'ardoise 30 par 20, 3 chatières, 14 mètres de fêtage en zinc");
    const un = await dire(agent, e, "enlève les chatières");
    expect(un.message).toBe("Compris : je retire « Chatières ». Je recalcule.");
    const deux = await dire(agent, un, "ajoute un Velux 78x98");
    expect(deux.message).toBe("Compris : j'ajoute « un Velux 78x98 ». Je recalcule.");
    const trois = await dire(agent, deux, "je me suis trompé, 16 m pas 14 m");
    expect(trois.message).toMatch(/^Compris : faîtage en zinc : 16 m au lieu de 14 m\./);
    const direct = await dicter(agent, "80 m² d'ardoise 30x20, 16 mètres de faîtage en zinc, un Velux 78x98");
    expect(liste(trois)).toEqual(liste(direct));
    await pdf(agent, trois, "conversation-2-retrait-ajout-correction.pdf");
  }, 180_000);

  it("une phrase qui ne dit rien : une question, et rien n'est ajouté", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "50 m² d'ardoise 32x22");
    const apres = await dire(agent, e, "bon ben voilà quoi");
    expect(apres.message).toMatch(/^Je n'ai pas compris/);
    expect(liste(apres)).toEqual(liste(e));
  }, 120_000);

  it("un doute « en plus ou à la place ? » : deux boutons, et le bouton touché vaut sa modification", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "50 m² d'ardoise 32x22");
    const q = await dire(agent, e, "ajoute 20 m² d'ardoise");
    expect(q.boutons).toEqual(["En plus (70 m² en tout)", "À la place (20 m²)"]);
    expect(liste(q)).toEqual(liste(e));
    const r = await dire(agent, q, "En plus (70 m² en tout)");
    expect(r.message).toBe("Compris : ardoise 32x22 : 70 m² au lieu de 50 m². Je recalcule.");
    expect(liste(r)).toEqual(liste(await dicter(agent, "70 m² d'ardoise 32x22")));
  }, 180_000);

  it("par l'IA (son double) : la phrase comprise, et une modification inventée refusée par le code", async () => {
    const agent = await artisan("on");
    const e = await dicter(agent, "50 m² d'ardoise 32x22 pente 30°");
    const apres = await dire(agent, e, "invente : finalement la pente est à 45°");
    expect(apres.message).toBe("Compris : pente 45° au lieu de 30°. Je recalcule.");
    expect(await ctx!.prisma.aiExecution.count({ where: { task: "comprehension_fiche" } })).toBe(1);
    expect(liste(apres).join(" | ")).not.toMatch(/Edilians|invente/i);
  }, 120_000);

  it("avertir sans imposer (Greg, 13 décembre 2026) : une pente faible pour le format n'arrête plus l'envoi, sans alerte (13 décembre 2026, soir)", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "60 m² d'ardoise 32x22 avec une pente de 20°");
    const ok = await agent.post(`/v1/quantitatifs/${e.id}/validation?ecran=1`);
    expect(ok.status, JSON.stringify(ok.body).slice(0, 300)).toBe(200);
    expect(JSON.stringify(ok.body)).not.toMatch(/controle_final|il faut 25° au moins|24[.,]23/);
  }, 120_000);
});

describe("le même contrôle sur tous les chemins d'envoi (Greg, 29 novembre 2026)", () => {
  it("« Envoyer une partie », l'envoi à un négoce et le PDF téléchargé : une pente faible n'arrête rien (avertir sans imposer, 13 décembre 2026)", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "60 m² d'ardoise 32x22 avec une pente de 20° et 12 m de gouttière zinc demi-ronde dév. 33");
    const ardoise = e.lignes.find((l) => /ardoise/i.test(l.libelle));
    const autre = e.lignes.find((l) => /goutti/i.test(l.libelle));
    expect(ardoise, liste(e).join(" | ")).toBeTruthy();
    expect(autre, liste(e).join(" | ")).toBeTruthy();
    const s = (await agent.post("/v1/suppliers").send({ name: "Kerbrat", email: "devis@kerbrat.example" }).expect(201)).body as { id: string };
    expect((await agent.get(`/v1/projects/${e.projetId}/demande-de-devis.pdf?apercu=1`)).status).toBe(200);
    const partie = await agent.post(`/v1/projects/${e.projetId}/price-requests`).send({ supplierIds: [s.id], articles: [ardoise!.id, autre!.id] });
    expect(partie.status, JSON.stringify(partie.body).slice(0, 300)).toBe(201);
    const destinataire = (partie.body as { recipients: { id: string }[] }).recipients[0]!.id;
    const envoi = await agent.post(`/v1/price-request-recipients/${destinataire}/send`);
    expect(envoi.status, JSON.stringify(envoi.body).slice(0, 300)).toBeLessThan(500);
    expect(JSON.stringify(envoi.body)).not.toMatch(/controle_final/);
  }, 120_000);
});

describe("un vrai défaut mathématique bloque toujours (Greg, 13 décembre 2026, soir)", () => {
  // Mobiiz ne vérifie plus le chantier (pente, pose), mais un défaut de calcul reste bloquant sur TOUS les chemins : la
  // validation, l'envoi d'une partie, l'envoi à un négoce et le PDF téléchargé.
  it("un article dit deux fois (doublon) : validation, envoi d'une partie et PDF refusés (controle_final)", async () => {
    const agent = await artisan();
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Rouleau de bande", quantite: "2", unite: "u" }] });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const un = await dire(agent, res.body as Ecran, "ajoute 2 chatières");
    const e = await dire(agent, un, "ajoute aussi 3 chatières");
    expect(e.lignes.filter((l) => /chati/i.test(l.libelle)).length, liste(e).join(" | ")).toBe(2);
    const chatieres = e.lignes.find((l) => /chati/i.test(l.libelle));
    expect(chatieres, liste(e).join(" | ")).toBeTruthy();
    const ko = await agent.post(`/v1/quantitatifs/${e.id}/validation?ecran=1`);
    expect(ko.status, JSON.stringify(ko.body).slice(0, 300)).toBe(400);
    expect(JSON.stringify(ko.body)).toMatch(/controle_final/);
    const s = (await agent.post("/v1/suppliers").send({ name: "Kerbrat", email: "devis@kerbrat.example" }).expect(201)).body as { id: string };
    const partie = await agent.post(`/v1/projects/${e.projetId}/price-requests`).send({ supplierIds: [s.id], articles: e.lignes.filter((l) => /chati/i.test(l.libelle)).map((l) => l.id) });
    expect(partie.status, JSON.stringify(partie.body).slice(0, 300)).toBe(400);
    expect(JSON.stringify(partie.body)).toMatch(/controle_final/);
    const pdfTelecharge = await agent.get(`/v1/projects/${e.projetId}/demande-de-devis.pdf`);
    expect(pdfTelecharge.status).toBe(400);
    // Le PDF ne se télécharge qu'après la validation, que le contrôle refuse : il reste fermé.
    expect(JSON.stringify(pdfTelecharge.body)).toMatch(/controle_final|takeoff_not_validated/);
  }, 120_000);
});

describe("un seul chemin : une liste saisie à la main passe aussi par la fiche", () => {
  it("lignes reprises telles quelles : « mets 6 sacs de colle », « ajoute 2 chatières », « enlève la colle » ; rien ne disparaît en route", async () => {
    const agent = await artisan();
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Sac de colle C2", quantite: "4", unite: "u" }, { libelle: "Rouleau de bande", quantite: "2", unite: "u" }] });
    expect(res.status).toBe(201);
    const e = res.body as Ecran;
    const un = await dire(agent, e, "mets 6 sacs de colle");
    expect(un.message).toMatch(/^Compris : sac de colle C2 : 6/);
    expect(liste(un).join(" | ")).toMatch(/Sac de colle C2 = 6/);
    const deux = await dire(agent, un, "ajoute 2 chatières");
    expect(liste(deux).join(" | ")).toMatch(/Rouleau de bande = 2/);
    expect(liste(deux).join(" | ")).toMatch(/Sac de colle C2 = 6/);
    expect(liste(deux).join(" | ")).toMatch(/Chatières = 2/);
    const trois = await dire(agent, deux, "enlève la colle");
    expect(liste(trois).join(" | ")).not.toMatch(/colle/i);
    expect(liste(trois).join(" | ")).toMatch(/Rouleau de bande = 2/);
  }, 120_000);
});
