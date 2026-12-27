import { ficheDeLaDictee, ROOFING_REFERENTIAL, type Geste } from "@baticlair/domain";
import { ConversationDouble } from "../../src/modules/interpretation/infrastructure/conversation-double.js";
import { ReglageAssistantIa } from "../../src/platform/reglages/reglage-assistant-ia.js";
import { PrismaService } from "../../src/platform/database/prisma.service.js";
import { TakeoffService } from "../../src/modules/takeoff/index.js";
import type { TenantContext } from "../../src/modules/tenancy/domain/tenant-context.js";
import { DiscussionChantier } from "../../src/modules/quantitatifs/application/discussion-chantier.js";
import { applicationsDesServeurs, type Agent } from "./test-app.js";

/**
 * CE QUE DIT L'ARTISAN, DANS LES TESTS (27 décembre 2026) : tout passe par `POST /v1/quantitatifs/parler`, le seul chemin. Sans
 * réplique écrite (`ConversationDouble.jouer`), le double lit la phrase par le code ; aucun appel IA. La réponse a la forme
 * d'avant pour les tests des règles : `status`, et `body` = le quantitatif de la fin, avec la phrase et les boutons de Mobiiz.
 */
export type QuestionPosee = { cle: string; texte: string; boutons: { label: string; valeur: string }[] } | null;
export type LigneDite = { id: string; nom: string; quantite: string | null; etat: string; manque: string | null; infos: { texte: string }[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Reponse = { status: number; body: any; dit: string[]; lignes: LigneDite[]; question: QuestionPosee; fini: boolean; erreur: { raison: string; phrase: string } | null };

const prets = new WeakSet<object>();
/** L'assistant allumé (les tests le gardent éteint par défaut) et les e-mails confirmés : ce qu'il faut pour parler. */
async function allumer(agent: Agent): Promise<void> {
  const serveur = (agent as unknown as { app: object }).app;
  const app = applicationsDesServeurs.get(serveur);
  if (!app) return;
  if (!prets.has(serveur)) {
    prets.add(serveur);
    app.get(ReglageAssistantIa).actif = async () => true;
  }
  await app.get(PrismaService).user.updateMany({ data: { emailVerified: true } });
}

export async function parler(agent: Agent, corps: Record<string, unknown>): Promise<Reponse> {
  await allumer(agent);
  const r = await agent
    .post("/v1/quantitatifs/parler")
    .buffer(true)
    .parse((res, cb) => {
      let t = "";
      res.setEncoding("utf8");
      res.on("data", (d: string) => (t += d));
      res.on("end", () => cb(null, t));
    })
    .send(corps);
  const texte = String(r.body);
  if (r.status !== 200) return { status: r.status, body: JSON.parse(texte || "null"), dit: [], lignes: [], question: null, fini: false, erreur: null };
  const ev = texte.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown> & { type: string });
  const tableau = ev.filter((e) => e.type === "tableau").at(-1) as { lignes: LigneDite[]; question: QuestionPosee; fini: boolean } | undefined;
  const fin = ev.find((e) => e.type === "fin") as { quantitatif: Record<string, unknown> } | undefined;
  const erreur = ev.find((e) => e.type === "erreur") as { raison: string; phrase: string } | undefined;
  const dit = ev.filter((e) => e.type === "dit").map((e) => e.texte as string);
  const question = tableau?.question ?? null;
  return { status: 200, body: { ...fin?.quantitatif, message: erreur?.phrase ?? dit.join(" "), boutons: question?.boutons.map((b) => b.label) ?? [] }, dit, lignes: tableau?.lignes ?? [], question, fini: tableau?.fini ?? false, erreur: erreur ?? null };
}

type Options = { canal?: "voix" | "texte"; projetId?: string };
/** La première phrase d'un chantier : elle le crée. */
export const dicter = (agent: Agent, texte: string, o: Options = {}) => parler(agent, { texte, canal: o.canal ?? "voix", ...(o.projetId ? { projetId: o.projetId } : {}) });
/** Une phrase de plus sur un chantier. */
export const dire = (agent: Agent, id: string, texte: string, o: Options = {}) => parler(agent, { id, texte, canal: o.canal ?? "texte" });
/** Un bouton d'un doute (le contrôle avant l'envoi, un conflit de pièce jointe), touché à l'écran. */
export const toucherLeDoute = (agent: Agent, id: string, libelle: string) => parler(agent, { id, texte: libelle, canal: "texte", touche: { cle: "doute", valeur: libelle } });
/** Une première phrase que le cerveau a déjà rangée, un article par ligne : chaque ligne est un geste, sans repasser par le lecteur de dictées. */
export function dicterLigneParLigne(agent: Agent, texte: string, o: Options = {}) {
  const f = ficheDeLaDictee(ROOFING_REFERENTIAL, texte);
  const valeur = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "value" in v ? String(v.value) : null);
  ConversationDouble.jouer(texte, {
    dit: "Ok, je note.",
    gestes: [
      ...f.lecture.lignes.map((l): Geste => ({ g: "ajoute", ligne: l.designation, article: { article: l.designation, quantite: l.quantite, unite: l.unite, longueur: null } })),
      ...Object.entries(f.donnees).flatMap(([k, v]): Geste[] => { const x = valeur(v); return x && /^(?:param|chantier):/.test(k) ? [{ g: "donnee", cle: k, valeur: x }] : []; }),
    ],
  });
  return dicter(agent, texte, o);
}
/** « Sors-moi la liste » : plus aucune question, la liste est calculée (le bouton « Voir ma liste » de l'écran). */
export const sortirLaListe = (agent: Agent, id: string) => dire(agent, id, "sors-moi la liste");
/** Répond aux questions de Mobiiz, une à la fois, jusqu'à la liste. `choisir` : la valeur touchée (`null` : « je ne sais pas »). */
export async function repondreATout(agent: Agent, depart: Reponse, choisir: (q: NonNullable<QuestionPosee>) => string | null = (q) => (q.cle === "oublis" ? "rien" : (q.boutons[0]?.valeur ?? "12"))): Promise<Reponse & { posees: string[] }> {
  const posees: string[] = [];
  const id = depart.body.id as string;
  let t = depart;
  for (let i = 0; i < 15 && t.question; i++) {
    const q = t.question;
    posees.push(q.texte);
    const valeur = choisir(q);
    t = await parler(agent, { id, texte: q.boutons.find((b) => b.valeur === valeur)?.label ?? valeur ?? "Je ne sais pas", canal: "texte", touche: { cle: q.cle, valeur } });
  }
  return { ...t, posees };
}
/**
 * Une fiche posée telle que la dictée la lit par le code (pans un par un, bords tirés du toit), pour les tests de la FICHE
 * elle-même : le chantier naît par la conversation, puis le service enregistre cette fiche à sa place. Aucun chemin de l'appli.
 */
export async function chantierDeLaFiche(agent: Agent, texte: string): Promise<Reponse["body"]> {
  const app = applicationsDesServeurs.get((agent as unknown as { app: object }).app)!;
  ConversationDouble.jouer(texte, { dit: "Ok, je note.", gestes: [{ g: "ajoute", ligne: "Couverture" }] });
  const id = (await dicter(agent, texte, { canal: "voix" })).body.id as string;
  const prisma = app.get(PrismaService);
  const { takeoffId, companyId } = await prisma.quantitatif.findUniqueOrThrow({ where: { id } });
  const membre = await prisma.membership.findFirstOrThrow({ where: { companyId }, include: { company: true } });
  const tenant = { companyId, userId: membre.userId, role: membre.role, trades: membre.company.trades } as TenantContext;
  const takeoffs = app.get(TakeoffService);
  const { fiche: avant } = await takeoffs.ficheSansCalcul(tenant, takeoffId!);
  const apres = ficheDeLaDictee(ROOFING_REFERENTIAL, texte);
  await prisma.takeoff.update({ where: { id: takeoffId! }, data: { origines: {} } });
  await takeoffs.enregistrerLaFiche(tenant, takeoffId!, avant, { ...apres, lecture: { ...avant.lecture, lignes: apres.lecture.lignes } }, { dUnCoup: true });
  await new DiscussionChantier(prisma).suivreLesOrigines(companyId, takeoffId!, null, "voix");
  return (await agent.get(`/v1/quantitatifs/${id}?ecran=1`)).body;
}
