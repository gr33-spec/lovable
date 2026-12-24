import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { makePdf, type FixtureRow } from "./support/pdf-fixtures.js";
import { QUESTION_EXPOSITION, CHOIX } from "./support/exposition.js";

let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});
async function artisan(): Promise<Agent> {
  process.env.ASSISTANT_IA = "off";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, "pieces@toitures.fr", "Toitures Pieces", ["roofing"])).agent;
}
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { id: string; projetId: string; phase: string; questions: Q[]; lignes: { id: string; libelle: string; quantite: string | number | null; unite?: string | null }[]; message?: string; boutons?: string[]; conflit?: unknown; ajoutees?: unknown; conflits?: unknown; piece?: unknown };
async function jusquALaListe(agent: Agent, id: string, e: Ecran): Promise<Ecran> {
  for (let i = 0; i < 15 && e.phase === "questions"; i++) {
    const q = e.questions.find((x) => x.id.startsWith("engine:"));
    if (!q) break;
    const longueur = /longueur|surface|combien/i.test(q.texte) && !q.boutons?.length;
    const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur: q.id === QUESTION_EXPOSITION ? "3" : longueur ? "12" : CHOIX.includes(q.id.replace(/^engine:/, "")) ? null : (q.boutons?.[0]?.valeur ?? null), ...(longueur ? { unite: "m" } : {}) }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    e = r.body as Ecran;
  }
  const suggestions = ((e as unknown as { ecran?: { suggestions?: unknown[] } }).ecran?.suggestions ?? []).length > 0;
  const fin = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send(suggestions ? { reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] } : {});
  expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
  return fin.body as Ecran;
}
const DICTEE = "Couverture ardoise 32x22, 120 m², deux pans, rampant 10 m, gouttière zinc, faîtage";
const DEVIS: FixtureRow[] = [
  ["ARD", "Couverture ardoise naturelle 33x23", "120 m²", "1,00", "120,00"],
  ["GOU", "Gouttière zinc demi-ronde dév. 25", "12 ml", "1,00", "12,00"],
  ["FEN", "Fenêtre de toit 78x98", "2 u", "1,00", "2,00"],
];

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
type Message = { de: string; canal: string; texte: string; piece?: { nom: string; type: string } };
type Champ = { cle: string; libelle: string; valeur: string; affichee?: string; origine: string };
const discussion = async (agent: Agent, id: string) => (await agent.get(`/v1/quantitatifs/${id}/discussion`)).body as { messages: Message[] };
const champs = async (agent: Agent, id: string) => ((await agent.get(`/v1/quantitatifs/${id}/fiche`)).body as { rubriques: { champs: Champ[] }[] }).rubriques.flatMap((r) => r.champs);
const libelles = (e: Ecran) => e.lignes.map((l) => l.libelle);
const joindre = (agent: Agent, id: string, fichier: Buffer, nom: string, type = "application/pdf") => agent.post(`/v1/quantitatifs/${id}/pieces?ecran=1`).attach("file", fichier, { filename: nom, contentType: type });
async function chantier(agent: Agent): Promise<Ecran> {
  const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE, canal: "voix" });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
  return jusquALaListe(agent, res.body.id as string, res.body as Ecran);
}
const devis = async () => Buffer.from(await makePdf(["devis"], DEVIS));
const BOUTONS = ["Je garde 33×23 (devis)", "Je garde 32×22 (ce que tu m'as dit)"];

/**
 * UNE PHOTO OU UN DEVIS AJOUTÉ À LA MÊME DISCUSSION (Greg, 24 décembre 2026 : « Mobiiz l'intègre à la même fiche et complète
 * ou corrige la même liste, sans repartir de zéro et sans créer de doublons »), par l'API. L'IA est jouée par le code.
 */
describe("une pièce jointe rejoint la même fiche", () => {
  it("la voix puis un devis PDF : le même quantitatif, aucun doublon, un conflit à deux boutons, l'origine « devis », les messages", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    const p = await joindre(agent, e.id, await devis(), "devis-client.pdf");
    expect(p.status, JSON.stringify(p.body).slice(0, 300)).toBe(200);
    expect(p.body.id).toBe(e.id);
    expect(await ctx!.prisma.quantitatif.count()).toBe(1);
    expect(p.body.piece).toEqual({ nom: "devis-client.pdf", type: "application/pdf", nature: "devis" });
    // Ce que le devis apporte de plus est ajouté ; ce qui y était déjà (ardoise, gouttière) ne revient pas en double.
    expect(p.body.ajoutees).toEqual([{ libelle: "Fenêtre de toit 78x98", quantite: "2", unite: "u" }]);
    const apres = libelles(p.body as Ecran);
    expect(apres.filter((l) => /^Ardoises/.test(l))).toHaveLength(1);
    expect(apres.filter((l) => /^Gouttière/.test(l))).toHaveLength(1);
    expect(apres.some((l) => /^Fenêtre de toit 78x98/.test(l))).toBe(true);
    // Le format diffère : jamais écrasé en silence. Une question, deux boutons ; la liste garde 32×22 en attendant.
    expect(p.body.conflits).toEqual([{ libelle: "Format", element: "Couverture ardoise 32x22", ancienne: "32×22", nouvelle: "33×23", question: "Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ?", boutons: BOUTONS }]);
    expect(p.body.boutons).toEqual(BOUTONS);
    expect(p.body.conflit).toEqual({ question: "Le devis dit 33×23, tu m'avais dit 32×22. Je garde lequel ?", boutons: BOUTONS, restants: 0 });
    expect(apres.some((l) => /32×22/.test(l))).toBe(true);
    // La discussion rouverte montre la pièce et la réponse de Mobiiz, et la question attend toujours.
    const fil = (await discussion(agent, e.id)).messages;
    expect(fil.at(-2)).toMatchObject({ de: "artisan", canal: "devis", piece: { nom: "devis-client.pdf", type: "application/pdf" } });
    expect(fil.at(-1)).toMatchObject({ de: "mobiiz", texte: p.body.message });
    expect(p.body.message).toMatch(/^Devis lu : j'ai ajouté Fenêtre de toit 78x98 \(2\)/);
    expect((await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`)).body.conflit.boutons).toEqual(BOUTONS);
    // Le bouton touché (écran des réponses) : le format du devis entre dans la fiche, avec son origine.
    const r = await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "conflit", valeur: BOUTONS[0] }] });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    expect(r.body.message).toBe("C'est noté : je garde 33×23.");
    expect(r.body.conflit).toBeUndefined();
    expect(libelles(r.body as Ecran).some((l) => /33×23/.test(l))).toBe(true);
    expect(libelles(r.body as Ecran).some((l) => /32×22/.test(l))).toBe(false);
    const origines = (await champs(agent, e.id)).filter((c) => c.origine === "devis").map((c) => `${c.libelle} ${c.affichee ?? c.valeur}`);
    expect(origines.some((o) => /33\s?[x×]\s?23/.test(o))).toBe(true);
    expect(origines.some((o) => /Fenêtre de toit/i.test(o))).toBe(true);
    // Plus de conflit : une réponse « conflit » de plus est refusée.
    await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "conflit", valeur: BOUTONS[0] }] }).expect(400);
  });

  it("le conflit se tranche aussi avec des mots ; parler d'autre chose ne le perd pas ; un bouton inconnu est refusé", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    await joindre(agent, e.id, await devis(), "devis-client.pdf").expect(200);
    expect((await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "conflit", valeur: "40×22" }] })).status).toBe(400);
    // Une autre phrase : elle est traitée, et la question du conflit revient à la fin avec ses boutons.
    const autre = await agent.post(`/v1/quantitatifs/${e.id}/dire?ecran=1`).send({ texte: "ajoute 4 chatières" });
    expect(autre.status, JSON.stringify(autre.body).slice(0, 300)).toBe(200);
    expect(autre.body.message).toMatch(/Le devis dit 33×23, tu m'avais dit 32×22\. Je garde lequel \?$/);
    expect(autre.body.boutons).toEqual(BOUTONS);
    expect(autre.body.conflit.boutons).toEqual(BOUTONS);
    const mots = await agent.post(`/v1/quantitatifs/${e.id}/dire?ecran=1`).send({ texte: "garde ce que je t'ai dit" });
    expect(mots.status).toBe(200);
    expect(mots.body.message).toBe("C'est noté : je garde 32×22.");
    expect(mots.body.conflit).toBeUndefined();
    expect(libelles(mots.body as Ecran).some((l) => /32×22/.test(l))).toBe(true);
    expect((await champs(agent, e.id)).filter((c) => /33\s?[x×]\s?23/.test(`${c.affichee ?? c.valeur}`))).toEqual([]);
  });

  it("le même devis deux fois : rien n'est relu ni ajouté ; un devis de plus sur le chantier rejoint le même quantitatif", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    // Le même fichier, octet pour octet (un PDF régénéré porte une autre date de création).
    const fichier = await devis();
    const un = await joindre(agent, e.id, fichier, "devis-client.pdf").expect(200);
    const lectures = await ctx!.prisma.aiAnalysis.count();
    const deux = await joindre(agent, e.id, fichier, "devis-client.pdf").expect(200);
    expect(deux.body.message).toMatch(/^Ce devis est déjà dans ta fiche : je n'ai rien changé\./);
    expect(deux.body.ajoutees).toEqual([]);
    expect(libelles(deux.body as Ecran)).toEqual(libelles(un.body as Ecran));
    expect(await ctx!.prisma.aiAnalysis.count()).toBe(lectures);
    // UN CHANTIER = UN QUANTITATIF : le dépôt d'un devis, d'une liste ou d'une description sur ce chantier ne crée rien.
    const autre: FixtureRow[] = [["CHA", "Chatière ardoise", "4 u", "1,00", "4,00"]];
    const depot = await agent.post("/v1/quantitatifs?ecran=1").field("projetId", e.projetId).attach("file", Buffer.from(await makePdf(["devis"], autre)), { filename: "second.pdf", contentType: "application/pdf" });
    expect(depot.status, JSON.stringify(depot.body).slice(0, 300)).toBeLessThan(300);
    expect(depot.body.id).toBe(e.id);
    const dictee = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "ajoute 2 sorties de toit", projetId: e.projetId });
    expect(dictee.status, JSON.stringify(dictee.body).slice(0, 300)).toBeLessThan(300);
    expect(dictee.body.id).toBe(e.id);
    expect(await ctx!.prisma.quantitatif.count()).toBe(1);
    expect(await ctx!.prisma.takeoff.count()).toBe(1);
  });

  it("une photo de chantier ne mesure rien : ce qui s'y voit est proposé, sans quantité ni dimension, et n'entre que sur « oui »", async () => {
    process.env.ASSISTANT_IA = "on";
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const agent = (await signUpWithCompany(ctx.app, "photo@toitures.fr", "Toitures Photo", ["roofing"])).agent;
    const e = await chantier(agent);
    const p = await joindre(agent, e.id, JPEG, "toiture.jpg", "image/jpeg");
    expect(p.status, JSON.stringify(p.body).slice(0, 300)).toBe(200);
    expect(p.body.piece).toMatchObject({ nom: "toiture.jpg", nature: "chantier" });
    expect(p.body.ajoutees).toEqual([]);
    expect(libelles(p.body as Ecran)).toEqual(libelles(e));
    // Ce que la fiche a déjà (la couverture, le faîtage) n'est pas reproposé ; aucun chiffre dans ce qui est proposé.
    expect(p.body.proposees.length).toBeGreaterThan(0);
    for (const mot of p.body.proposees as string[]) expect(mot).not.toMatch(/\d/);
    expect(p.body.proposees.join(" ")).not.toMatch(/ardoise/i);
    expect(p.body.boutons).toEqual(["Oui, ajoute-les", "Non, rien"]);
    expect(p.body.message).not.toMatch(/\d\s?m²/);
    const non = await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "conflit", valeur: "Non, rien" }] });
    expect(non.status).toBeLessThan(300);
    expect(non.body.message).toBe("D'accord, je n'ajoute rien.");
    expect(libelles(non.body as Ecran)).toEqual(libelles(e));
    await ctx.app.close();
    ctx = null;
    process.env.ASSISTANT_IA = "off";
  });

  it("refus : un fichier qui n'est ni une image ni un PDF, aucun fichier, et le quantitatif d'une autre entreprise", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    expect((await joindre(agent, e.id, Buffer.from("bonjour"), "note.txt", "text/plain")).status).toBe(422);
    expect((await agent.post(`/v1/quantitatifs/${e.id}/pieces`).send({})).status).toBe(400);
    const autre = (await signUpWithCompany(ctx!.app, "autre@toitures.fr", "Toitures Autre", ["roofing"])).agent;
    expect((await joindre(autre, e.id, await devis(), "devis.pdf")).status).toBe(404);
    expect(await ctx!.prisma.messageDiscussion.count({ where: { pieceNom: { not: null } } })).toBe(0);
  });
});
