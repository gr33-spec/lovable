import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { chantierDeLaFiche, dicter, dire as direAuServeur, repondreATout } from "./support/parler.js";
import { QUESTION_EXPOSITION, CHOIX } from "./support/exposition.js";

/**
 * LA DISCUSSION D'UN CHANTIER (Greg, 24 décembre 2026 : « une discussion = un chantier = une fiche chantier = un quantitatif »),
 * par l'API : chaque message est gardé dans l'ordre, la discussion se rouvre telle qu'elle a été laissée, un champ de la fiche
 * modifié à la main passe par le chemin d'une correction dite, et une modification à la main n'est jamais écrasée ni doublée
 * par la suite de la discussion. L'IA est jouée par le code (zéro appel).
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
  return (await signUpWithCompany(ctx.app, "discussion@toitures.fr", "Toitures Discussion", ["roofing"])).agent;
}
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { id: string; projetId: string; phase: string; questions: Q[]; lignes: { id: string; libelle: string; quantite: string | number | null; unite?: string | null }[]; message?: string };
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
const liste = (e: Ecran) => e.lignes.map((l) => `${l.libelle} = ${l.quantite ?? ""} ${l.unite ?? ""}`.trim());

type Message = { id: string; de: string; canal: string; texte: string; piece?: { nom: string; type: string }; date: string };
type Champ = { cle: string; libelle: string; valeur: string; affichee?: string; unite?: string; origine: string; modifiable: boolean };
type Fiche = { metier: string; rubriques: { cle: string; titre: string; champs: Champ[] }[]; manques: { cle: string; libelle: string }[] };

const DICTEE = "Couverture ardoise 32x22, 120 m², deux pans, rampant 10 m, gouttière zinc, faîtage";
async function chantier(agent: Agent, canal: "voix" | "texte" = "voix"): Promise<Ecran> {
  // Les gestes du cerveau : ni la gouttière ni le faîtage n'ont de longueur dite, le moteur la tire du toit à chaque calcul.
  ConversationDouble.jouer(DICTEE, {
    dit: "Ok, je note.",
    gestes: [
      { g: "ajoute", ligne: "Couverture ardoise 32x22, 120 m²" },
      { g: "ajoute", ligne: "Gouttière zinc" },
      { g: "ajoute", ligne: "Faîtage" },
      { g: "donnee", cle: "param:nb_pans", valeur: "2" },
      { g: "donnee", cle: "param:longueur_rampant", valeur: "10" },
    ],
  });
  const res = await dicter(agent, DICTEE, { canal });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
  // Les oublis proposés sont refusés d'un toucher ; la liste est prête.
  const fin = await repondreATout(agent, res);
  expect(fin.fini, fin.body.message as string).toBe(true);
  return fin.body as Ecran;
}
/** Le même chantier, dont le faîtage et la gouttière sont tirés du toit par le moteur : ils suivent le rampant corrigé. */
const avecBords = async (agent: Agent): Promise<Ecran> => { const e = (await chantierDeLaFiche(agent, DICTEE)) as Ecran; return jusquALaListe(agent, e.id, e); };
const discussion = async (agent: Agent, id: string, suite = "") => (await agent.get(`/v1/quantitatifs/${id}/discussion${suite}`)).body as { messages: Message[]; total: number; plusAnciens: boolean };
const fil = (d: { messages: Message[] }) => d.messages.map((m) => `${m.de}/${m.canal}: ${m.texte}`);
const fiche = async (agent: Agent, id: string) => (await agent.get(`/v1/quantitatifs/${id}/fiche`)).body as Fiche;
const champ = (f: Fiche, cle: string) => f.rubriques.flatMap((r) => r.champs).find((c) => c.cle === cle);
const dire = async (agent: Agent, id: string, texte: string, canal?: "voix" | "texte") => {
  const r = await direAuServeur(agent, id, texte, { ...(canal ? { canal } : {}) });
  expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBe(200);
  return jusquALaListe(agent, id, r.body as Ecran);
};
const corriger = async (agent: Agent, id: string, correction: Record<string, unknown>) => {
  const r = await agent.post(`/v1/quantitatifs/${id}/corrections?ecran=1`).send(correction);
  expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
  return r.body as Ecran;
};
const quantite = (e: Ecran, re: RegExp) => e.lignes.find((l) => re.test(l.libelle))?.quantite;

describe("la discussion d'un chantier, par l'API", () => {
  it("chaque message est gardé dans l'ordre : la description, les questions et leurs réponses, les phrases et les réponses de Mobiiz", async () => {
    const agent = await artisan();
    const e = await chantier(agent, "voix");
    expect(fil(await discussion(agent, e.id))).toEqual([
      `artisan/voix: ${DICTEE}`,
      "mobiiz/systeme: Ok, je note. Je t'ajoute aussi : liteaux, contre-liteaux, écran sous-toiture, crochets de gouttière, naissances et talons ?",
      "artisan/texte: Non, c'est bon",
      "mobiiz/systeme: Voilà ta liste.",
    ]);
    await dire(agent, e.id, "la surface fait 100 m², pas 120", "voix");
    // Une réponse donnée sur sa ligne : la question et sa réponse, gardées.
    const repondre = async (valeur: string) => {
      const r = await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "engine:param:qualite_ardoise", valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    };
    await repondre("1");
    const d = await discussion(agent, e.id);
    expect(fil(d).slice(4)).toEqual([
      "artisan/voix: la surface fait 100 m², pas 120",
      "mobiiz/systeme: C'est fait.",
      "mobiiz/systeme: Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ?",
      "artisan/texte: Espagne 1er choix",
    ]);
    expect(d.total).toBe(8);
    expect(d.plusAnciens).toBe(false);
    // Une réponse changée après coup récrit SON message : jamais un message de plus.
    await repondre("2");
    const apres = await discussion(agent, e.id);
    expect(apres.total).toBe(8);
    expect(fil(apres)[7]).toBe("artisan/texte: Ardoise NF (type Cupa)");
    // Par pages : les deux derniers, puis ceux d'avant.
    const page = await discussion(agent, e.id, "?limite=2");
    expect(page.messages.map((m) => m.id)).toEqual(apres.messages.slice(6).map((m) => m.id));
    expect(page.plusAnciens).toBe(true);
    const precedente = await discussion(agent, e.id, `?limite=3&avant=${page.messages[0]!.id}`);
    expect(precedente.messages.map((m) => m.id)).toEqual(apres.messages.slice(3, 6).map((m) => m.id));
    expect((await agent.get(`/v1/quantitatifs/${e.id}/discussion?limite=0`)).status).toBe(400);
  }, 120_000);

  it("la fiche dit d'où vient chaque donnée : la voix, une réponse écrite, une valeur par défaut, puis la main", async () => {
    const agent = await artisan();
    const e = await chantier(agent, "voix");
    const f = await fiche(agent, e.id);
    expect(f.metier).toBe("roofing");
    expect(f.rubriques.map((r) => r.cle)).toEqual(["toit", "materiau", "faitage", "zinguerie"]);
    expect(champ(f, "mesure:ia1:1")).toMatchObject({ libelle: "Surface", valeur: "120", unite: "m²", origine: "voix" });
    expect(champ(f, "param:longueur_rampant")).toMatchObject({ valeur: "10", unite: "m", origine: "voix" });
    expect(champ(f, "param:longueur_rampant")!.affichee).toBeUndefined();
    expect(champ(f, "param:nb_pans")).toMatchObject({ valeur: "2", affichee: "Deux pans", origine: "voix" });
    await agent.post(`/v1/quantitatifs/${e.id}/reponses?ecran=1`).send({ reponses: [{ question: "engine:param:qualite_ardoise", valeur: "1" }] }).expect((r) => expect(r.status).toBeLessThan(300));
    expect(champ(await fiche(agent, e.id), "param:qualite_ardoise")).toMatchObject({ affichee: "Espagne 1er choix", origine: "texte" });
    expect(champ(f, "param:pureau")).toMatchObject({ origine: "defaut" });
    expect(f.rubriques.find((r) => r.cle === "zinguerie")!.champs.map((c) => c.cle)).toContain("mesure:ia2:1");
    // Une phrase écrite le lendemain : sa donnée est « écrite », le reste garde son origine.
    await dire(agent, e.id, "la surface fait 100 m², pas 120");
    const g = await fiche(agent, e.id);
    expect(champ(g, "mesure:ia1:1")).toMatchObject({ valeur: "100", origine: "texte" });
    expect(champ(g, "param:longueur_rampant")).toMatchObject({ origine: "voix" });
  }, 120_000);

  it("rouvrir la discussion rend le même état : la liste, la fiche et les messages", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    await dire(agent, e.id, "ajoute 10 sacs de colle");
    const lire = async () => ({
      q: (await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`)).body as Ecran,
      d: await discussion(agent, e.id),
      f: await fiche(agent, e.id),
    });
    const un = await lire();
    const deux = await lire();
    expect(deux).toEqual(un);
    expect(un.q.phase).toBe("resultat");
    expect(un.d.messages.length).toBeGreaterThan(4);
    // Par le chantier (la liste des discussions) : le même quantitatif.
    const parChantier = await agent.get(`/v1/quantitatifs?projetId=${e.projetId}&ecran=1`);
    expect(parChantier.status).toBe(200);
    expect(JSON.stringify(parChantier.body)).toContain(e.id);
  }, 120_000);

  it("en cours de questions, la question en attente se retrouve à la réouverture", async () => {
    const agent = await artisan();
    const res = await dicter(agent, DICTEE);
    expect(res.status).toBe(200);
    const id = res.body.id as string;
    const rouvert = (await agent.get(`/v1/quantitatifs/${id}?ecran=1`)).body as Ecran;
    expect(rouvert.phase).toBe("questions");
    expect(rouvert.questions.map((q) => q.id)).toEqual((res.body as Ecran).questions.map((q) => q.id));
    // La question en attente, telle que l'écran de la conversation la relit.
    expect(res.question).not.toBeNull();
    expect((await agent.get(`/v1/quantitatifs/${id}/conversation`)).body.question).toEqual(res.question);
    // La fiche dit aussi ce qui manque encore.
    expect((await fiche(agent, id)).manques.length).toBeGreaterThan(0);
  }, 120_000);

  it("un champ de la fiche modifié à la main : même résultat qu'une correction dite, liste recalculée, message gardé, origine « main »", async () => {
    const agent = await artisan();
    const e = await avecBords(agent);
    expect(quantite(e, /^Faîtières/)).toBe(18);
    const p = await agent.patch(`/v1/quantitatifs/${e.id}/fiche?ecran=1`).send({ cle: "param:longueur_rampant", valeur: "8" });
    expect(p.status, JSON.stringify(p.body).slice(0, 300)).toBe(200);
    expect(p.body.message).toBe("Modifié à la main : Longueur du rampant 10 m → 8 m");
    const aLaMain = await jusquALaListe(agent, e.id, p.body as Ecran);
    expect(quantite(aLaMain, /^Faîtières/)).toBe(23);
    expect(champ(await fiche(agent, e.id), "param:longueur_rampant")).toMatchObject({ valeur: "8", origine: "main" });
    expect(fil(await discussion(agent, e.id)).at(-1)).toBe("artisan/main: Modifié à la main : Longueur du rampant 10 m → 8 m");
    // Retirer la donnée : elle n'est plus « dite » (elle redevient une valeur par défaut ou une question), jamais « main ».
    const retiree = await agent.patch(`/v1/quantitatifs/${e.id}/fiche?ecran=1`).send({ cle: "param:longueur_rampant", valeur: null });
    expect(retiree.status, JSON.stringify(retiree.body).slice(0, 300)).toBe(200);
    expect(retiree.body.message).toBe("Retiré à la main : Longueur du rampant 8 m");
    expect(champ(await fiche(agent, e.id), "param:longueur_rampant")?.origine ?? "defaut").toBe("defaut");
    // La même correction, dite : la même liste.
    const autre = await artisan();
    const dit = await dire(autre, (await avecBords(autre)).id, "le rampant fait 8 m, pas 10");
    expect(liste(dit)).toEqual(liste(aLaMain));
    // Une valeur que le moteur refuse, une clé inconnue : rien ne change.
    const agent2 = autre;
    const refusee = await agent2.patch(`/v1/quantitatifs/${dit.id}/fiche`).send({ cle: "param:longueur_rampant", valeur: "beaucoup" });
    expect(refusee.status).toBe(400);
    expect(JSON.stringify(refusee.body)).toContain("valeur");
    expect((await agent2.patch(`/v1/quantitatifs/${dit.id}/fiche`).send({ cle: "param:inconnue", valeur: "3" })).status).toBe(404);
    expect((await agent2.patch(`/v1/quantitatifs/${dit.id}/fiche`).send({ cle: "mesure:voix:99", valeur: "3" })).status).toBe(404);
    expect(liste((await agent2.get(`/v1/quantitatifs/${dit.id}?ecran=1`)).body as Ecran)).toEqual(liste(dit));
    // La mesure d'un élément, et le retrait d'un élément.
    const surface = await agent2.patch(`/v1/quantitatifs/${dit.id}/fiche?ecran=1`).send({ cle: "mesure:voix:1", valeur: "100" });
    expect(surface.status, JSON.stringify(surface.body).slice(0, 300)).toBe(200);
    expect(surface.body.message).toBe("Modifié à la main : Surface 120 m² → 100 m²");
    const sansFaitage = await agent2.patch(`/v1/quantitatifs/${dit.id}/fiche?ecran=1`).send({ cle: "mots:voix:3", valeur: null });
    expect(sansFaitage.status, JSON.stringify(sansFaitage.body).slice(0, 300)).toBe(200);
    expect(sansFaitage.body.message).toBe("Retiré à la main : Faîtage");
    expect(liste(await jusquALaListe(agent2, dit.id, sansFaitage.body as Ecran)).some((l) => /^Faîtières/.test(l))).toBe(false);
  }, 180_000);

  it("une quantité fixée à la main n'est jamais écrasée par la suite : ni par une phrase, ni par un champ de la fiche", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    const faitieres = e.lignes.find((l) => /^Faîtières/.test(l.libelle))!;
    const fixe = await corriger(agent, e.id, { action: "fixer_quantite", id: faitieres.id, quantite: "20", unite: "pièces" });
    expect(quantite(fixe, /^Faîtières/)).toBe(20);
    expect(fil(await discussion(agent, e.id)).at(-1)).toBe("artisan/main: Modifié à la main : Faîtières, 20 pièces");
    const apresPhrase = await dire(agent, e.id, "ajoute 10 sacs de colle");
    expect(quantite(apresPhrase, /^Faîtières/)).toBe(20);
    const p = await agent.patch(`/v1/quantitatifs/${e.id}/fiche?ecran=1`).send({ cle: "param:longueur_rampant", valeur: "8" });
    expect(p.status).toBe(200);
    expect(quantite(await jusquALaListe(agent, e.id, p.body as Ecran), /^Faîtières/)).toBe(20);
    const apresSurface = await dire(agent, e.id, "la surface fait 100 m², pas 120");
    expect(quantite(apresSurface, /^Faîtières/)).toBe(20);
  }, 180_000);

  it("une ligne ajoutée à la main reste, une seule fois, après une phrase et après un champ modifié", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    const ajoutee = await corriger(agent, e.id, { action: "ajouter", ligne: { libelle: "Bâche de protection 8 x 10 m", quantite: "2", unite: "pièces" } });
    const baches = (x: Ecran) => x.lignes.filter((l) => /Bâche de protection/.test(l.libelle));
    expect(baches(ajoutee)).toHaveLength(1);
    expect(fil(await discussion(agent, e.id)).at(-1)).toBe("artisan/main: Ajouté à la main : 2 pièces Bâche de protection 8 x 10 m");
    const apresPhrase = await dire(agent, e.id, "ajoute 10 sacs de colle");
    expect(baches(apresPhrase)).toHaveLength(1);
    expect(baches(apresPhrase)[0]!.quantite).toBe(baches(ajoutee)[0]!.quantite);
    const p = await agent.patch(`/v1/quantitatifs/${e.id}/fiche?ecran=1`).send({ cle: "mesure:ia1:1", valeur: "100" });
    expect(p.status).toBe(200);
    const apresChamp = await jusquALaListe(agent, e.id, p.body as Ecran);
    expect(baches(apresChamp)).toHaveLength(1);
    // Aucune ligne en double dans la liste.
    expect(new Set(liste(apresChamp)).size).toBe(liste(apresChamp).length);
    // La ligne à la main n'est pas un élément de la fiche (elle ne se recalcule pas), mais elle est dans la liste rouverte.
    expect(baches((await agent.get(`/v1/quantitatifs/${e.id}?ecran=1`)).body as Ecran)).toHaveLength(1);
  }, 180_000);

  it("le dernier mot de l'artisan gagne : une mesure redite après une correction à la main de la même ligne est prise", async () => {
    const agent = await artisan();
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ lignes: [{ libelle: "Sacs de colle", quantite: "10", unite: "sacs" }, { libelle: "Bâche de protection", quantite: "2", unite: "pièces" }] });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const e = await jusquALaListe(agent, res.body.id as string, res.body as Ecran);
    const colle = e.lignes.find((l) => /colle/i.test(l.libelle))!;
    const fixe = await corriger(agent, e.id, { action: "fixer_quantite", id: colle.id, quantite: "12", unite: "sacs" });
    expect(quantite(fixe, /colle/i)).toBe(12);
    // Une autre phrase ne touche pas à la quantité tapée.
    expect(quantite(await dire(agent, e.id, "ajoute 3 rouleaux de scotch"), /colle/i)).toBe(12);
    // Il redit la quantité : c'est elle qui vaut, jamais l'ancienne valeur tapée.
    expect(quantite(await dire(agent, e.id, "mets 15 sacs de colle"), /colle/i)).toBe(15);
  }, 180_000);

  it("la liste donnée au cerveau contient la ligne ajoutée à la main (il ne la rajoute donc pas) ; la fiche, elle, ne la prend pas pour un élément dit", async () => {
    const agent = await artisan("on");
    const e = await chantier(agent);
    await corriger(agent, e.id, { action: "ajouter", ligne: { libelle: "Bâche de protection 8 x 10 m", quantite: "2", unite: "pièces" } });
    const cerveau = vi.spyOn(ConversationDouble.prototype, "repondre");
    const r = (await direAuServeur(agent, e.id, "la surface fait 100 m², pas 120", { canal: "voix" })).body as Ecran;
    expect(JSON.stringify(cerveau.mock.calls[0])).toContain("Bâche de protection 8 x 10 m");
    cerveau.mockRestore();
    expect(r.lignes.filter((l) => /Bâche de protection/.test(l.libelle))).toHaveLength(1);
    const f = await fiche(agent, e.id);
    expect(JSON.stringify(f)).not.toContain("Bâche");
    const messages = fil(await discussion(agent, e.id));
    expect(messages).toContain("artisan/main: Ajouté à la main : 2 pièces Bâche de protection 8 x 10 m");
    expect(messages.at(-2)).toBe("artisan/voix: la surface fait 100 m², pas 120");
    // La surface redite à la voix garde son origine.
    expect(champ(f, "mesure:ia1:1")).toMatchObject({ valeur: "100", origine: "voix" });
  }, 180_000);

  it("la discussion et la fiche d'une autre entreprise n'existent pas", async () => {
    const agent = await artisan();
    const e = await chantier(agent);
    const autre = (await signUpWithCompany(ctx!.app, "autre@toitures.fr", "Toitures Autre", ["roofing"])).agent;
    expect((await autre.get(`/v1/quantitatifs/${e.id}/discussion`)).status).toBe(404);
    expect((await autre.get(`/v1/quantitatifs/${e.id}/fiche`)).status).toBe(404);
    expect((await autre.patch(`/v1/quantitatifs/${e.id}/fiche`).send({ cle: "param:longueur_rampant", valeur: "8" })).status).toBe(404);
    const parle = await direAuServeur(autre, e.id, "ajoute 10 sacs de colle");
    expect(parle.status === 404 || parle.erreur !== null, JSON.stringify(parle)).toBe(true);
    expect(parle.lignes).toEqual([]);
    expect(champ(await fiche(agent, e.id), "param:longueur_rampant")).toMatchObject({ valeur: "10" });
    expect((await discussion(agent, e.id)).total).toBe(4);
    // Les messages partent avec le quantitatif.
    await ctx!.prisma.quantitatif.deleteMany({ where: { id: e.id } });
    expect(await ctx!.prisma.messageDiscussion.count({ where: { quantitatifId: e.id } })).toBe(0);
  }, 120_000);
});
