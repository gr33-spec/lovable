import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { dicter as dicterAuServeur, dire as direAuServeur, sortirLaListe, toucherLeDoute } from "./support/parler.js";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";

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
  ConversationDouble.repliques.clear();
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

type Ecran = { id: string; projetId: string; phase: string; lignes: { id: string; libelle: string; quantite: string | number | null; unite?: string | null }[]; message?: string; boutons?: string[] };

/** Répond aux questions du moteur (premier bouton ; une longueur sans bouton : 12 m), puis calcule, sans suggestion. */
/** La liste sortie : plus aucune question, comme « Voir ma liste ». */
async function jusquALaListe(agent: Agent, id: string, e: Ecran): Promise<Ecran> {
  if (e.phase !== "questions") return e;
  const r = await sortirLaListe(agent, id);
  expect(r.fini, r.body.message as string).toBe(true);
  return r.body as Ecran;
}
const liste = (e: Ecran) => e.lignes.map((l) => `${l.libelle} = ${l.quantite ?? ""} ${l.unite ?? ""}`.trim());

async function dicter(agent: Agent, dictee: string): Promise<Ecran> {
  const res = await dicterAuServeur(agent, dictee);
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
  return jusquALaListe(agent, res.body.id as string, res.body as Ecran);
}
async function dire(agent: Agent, e: Ecran, texte: string): Promise<Ecran> {
  const r = await direAuServeur(agent, e.id, texte);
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
  it("la dictée de Greg du 29 novembre : une pente dite, puis une autre, ne change plus rien ; même liste qu'une dictée sans pente (Greg, 25 décembre 2026)", async () => {
    const agent = await artisan();
    const e = await dicter(agent, GREG);
    const apres = await dire(agent, e, "finalement la pente est à 45°");
    // Ni question ni phrase sur la pente : elle est ignorée.
    expect(apres.message).not.toMatch(/pente|45/i);
    // Jamais la phrase dans la liste, jamais un doublon, jamais de m².
    expect(liste(apres).join(" | ")).not.toMatch(/finalement|pente/i);
    expect(new Set(liste(apres)).size).toBe(liste(apres).length);
    expect(liste(apres).join(" | ")).not.toMatch(/m²/);
    const direct = await dicter(agent, GREG.replace("la pente est à 30° ", ""));
    expect(liste(apres)).toEqual(liste(direct));
    await pdf(agent, apres, "conversation-1-greg-29-novembre.pdf");
  }, 180_000);

  it("une deuxième conversation réelle : retrait, ajout, « je me suis trompé, 16 m pas 14 m »", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "80 m² d'ardoise 30 par 20, 3 chatières, 14 mètres de fêtage en zinc");
    const un = await dire(agent, e, "enlève les chatières");
    expect(liste(un).join(" | ")).not.toMatch(/chati/i);
    const deux = await dire(agent, un, "ajoute un Velux 78x98");
    expect(liste(deux).join(" | ")).toMatch(/MK04/);
    const trois = await dire(agent, deux, "je me suis trompé, 16 m pas 14 m");
    const direct = await dicter(agent, "80 m² d'ardoise 30x20, 16 mètres de faîtage en zinc, un Velux 78x98");
    expect(liste(trois)).toEqual(liste(direct));
    await pdf(agent, trois, "conversation-2-retrait-ajout-correction.pdf");
  }, 180_000);

  it("une phrase qui ne dit rien : rien n'est ajouté", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "50 m² d'ardoise 32x22");
    const apres = await dire(agent, e, "bon ben voilà quoi");
    expect(liste(apres)).toEqual(liste(e));
  }, 120_000);

  it("un doute « en plus ou à la place ? » : deux boutons, la liste ne bouge pas, et le bouton touché vaut sa modification", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "50 m² d'ardoise 32x22");
    ConversationDouble.jouer("ajoute 20 m² d'ardoise", { dit: "", gestes: [{ g: "doute", question: "20 m² d'ardoise : en plus, ou à la place ?", choix: ["En plus (70 m² en tout)", "À la place (20 m²)"] }] });
    const q = await direAuServeur(agent, e.id, "ajoute 20 m² d'ardoise");
    expect(q.question?.boutons.map((b) => b.label)).toEqual(["En plus (70 m² en tout)", "À la place (20 m²)"]);
    expect(liste(q.body as Ecran)).toEqual(liste(e));
    const element = (await agent.get(`/v1/quantitatifs/${e.id}/fiche`)).body.rubriques.flatMap((r: { champs: { cle: string }[] }) => r.champs).find((c: { cle: string }) => c.cle.startsWith("mesure:")).cle.slice(7) as string;
    ConversationDouble.jouer("En plus (70 m² en tout)", { dit: "C'est fait.", gestes: [{ g: "change", id: element, quantite: "70", unite: "m²" }] });
    const r = await toucherLeDoute(agent, e.id, "En plus (70 m² en tout)");
    expect(liste(r.body as Ecran)).toEqual(liste(await dicter(agent, "70 m² d'ardoise 32x22")));
  }, 180_000);

  it("un nombre inventé par le cerveau est refusé par le code : la ligne entre sans lui, rien d'autre", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "50 m² d'ardoise 32x22");
    ConversationDouble.jouer("finalement 60 m² d'ardoise au lieu de 50", { dit: "C'est fait.", gestes: [{ g: "ajoute", ligne: "Gouttière zinc, 37 m" }] });
    const apres = await dire(agent, e, "finalement 60 m² d'ardoise au lieu de 50");
    expect(liste(apres).join(" | ")).not.toMatch(/37/);
  }, 120_000);

  it("avertir sans imposer (Greg, 13 décembre 2026) : une pente faible pour le format n'arrête plus l'envoi, sans alerte (13 décembre 2026, soir)", async () => {
    const agent = await artisan();
    const e = await dicter(agent, "60 m² d'ardoise 32x22 Espagne 1er choix avec une pente de 20°");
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

    // LE BOUTON DU CONTRÔLE PASSE PAR LA CONVERSATION, SANS AUCUN APPEL À L'IA (27 décembre 2026) : une seule ligne, l'envoi s'ouvre.
    const vue = (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`)).body as { doute: { question: string; boutons: string[] } };
    expect(vue.doute.boutons.length).toBeGreaterThanOrEqual(2);
    const ia = vi.spyOn(ConversationDouble.prototype, "repondre");
    const regle = await toucherLeDoute(agent, e.id, vue.doute.boutons[0]!);
    expect(regle.erreur).toBeNull();
    expect(ia).not.toHaveBeenCalled();
    expect((regle.body as { doute: unknown }).doute).toBeNull();
    expect((regle.body as Ecran).lignes.filter((l) => /chati/i.test(l.libelle)).length, liste(regle.body as Ecran).join(" | ")).toBe(1);
    expect((await agent.post(`/v1/quantitatifs/${e.id}/validation?ecran=1`)).status).toBe(200);
  }, 120_000);
});

describe("un seul chemin : une liste saisie à la main passe aussi par la fiche", () => {
  it("lignes reprises telles quelles : « mets 6 sacs de colle », « ajoute 2 chatières », « enlève la colle » ; rien ne disparaît en route", async () => {
    const agent = await artisan();
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Sac de colle C2", quantite: "4", unite: "u" }, { libelle: "Rouleau de bande", quantite: "2", unite: "u" }] });
    expect(res.status).toBe(201);
    const e = res.body as Ecran;
    const un = await dire(agent, e, "mets 6 sacs de colle");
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
