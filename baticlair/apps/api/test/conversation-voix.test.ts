import { describe, expect, it } from "vitest";
import type { PrismaService } from "../src/platform/database/prisma.service.js";
import { CONSIGNES_CONVERSATION, ConversationVoixService, DUREE_MAX_CONVERSATION_MIN, coutMicroUsd, plafondConversationMicroUsd, type LireJson } from "../src/modules/voix/application/conversation-voix.js";

/**
 * LA CONVERSATION EN DIRECT (Greg, 24 décembre 2026) : la clé n'est jamais montrée au téléphone (le serveur échange l'offre
 * WebRTC), les droits et budgets sont vérifiés AVANT, le modèle ne touche au chantier que par l'outil `agir`.
 */
type Ligne = { costMicroUsd: bigint; task: string; companyId: string; userId: string | null; createdAt: Date };

function monter(o: { cle?: string; dejaUsd?: number; dejaCompteUsd?: number; abonne?: { atteint: boolean } | "sans" | null; budgetOk?: boolean; panne?: boolean } = {}) {
  const horloge = { le: new Date("2026-12-25T09:00:00Z") };
  // Une petite table en mémoire : les lignes créées se relisent (ouvertures et usages), comme en base.
  const lignes: Ligne[] = [];
  const appels: { url: string; corps: string; auth: string }[] = [];
  type Ou = { companyId?: string; userId?: string; task?: string | { in: string[] }; createdAt?: { gte: Date } };
  const garde = (ou: Ou) => (l: Ligne) =>
    (!ou.companyId || l.companyId === ou.companyId) &&
    (!ou.userId || l.userId === ou.userId) &&
    (!ou.task || (typeof ou.task === "string" ? l.task === ou.task : ou.task.in.includes(l.task))) &&
    (!ou.createdAt || l.createdAt >= ou.createdAt.gte);
  const table = {
    // Les plafonds du mois (sans « userId ») gardent les montants posés par le test ; le plafond d'une conversation lit la table.
    aggregate: async ({ where }: { where: Ou }) => {
      if (typeof where.task === "string") return { _sum: { costMicroUsd: lignes.filter(garde(where)).reduce((t, l) => t + l.costMicroUsd, 0n) } };
      return { _sum: { costMicroUsd: BigInt(Math.round(((where.companyId ? o.dejaCompteUsd : o.dejaUsd) ?? 0) * 1_000_000)) } };
    },
    create: async ({ data }: { data: Omit<Ligne, "createdAt"> }) => (lignes.push({ ...data, createdAt: new Date(horloge.le) }), { id: "x" }),
    findFirst: async ({ where }: { where: Ou }) => lignes.filter(garde(where)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
  };
  const prisma = { aiExecution: table, $executeRaw: async () => 0, $transaction: async (f: (tx: unknown) => unknown) => f({ aiExecution: table, $executeRaw: async () => 0 }) } as unknown as PrismaService;
  const lire: LireJson = async (url, init) => {
    appels.push({ url, corps: String(init.body), auth: String(init.headers.Authorization) });
    if (o.panne) return { ok: false, status: 500, text: async () => "panne" };
    if (url.endsWith("/client_secrets")) return { ok: true, status: 200, text: async () => JSON.stringify({ value: "ek_temporaire", expires_at: 1 }) };
    return { ok: true, status: 201, text: async () => "v=0\r\no=- reponse" };
  };
  const veille = { autorise: async () => o.budgetOk ?? true, oublier: () => undefined };
  const s = new ConversationVoixService(prisma, veille, 1, { ...(o.cle === "" ? {} : { cle: "cle-serveur" }), plafondEur: 10, gratuitEur: 0.5, modele: "gpt-realtime-mini", voix: "marin" }, async () => (o.abonne === undefined ? { atteint: false } : o.abonne), lire, () => horloge.le);
  const notes = () => lignes.filter((l) => l.task === "voix_conversation");
  const avancer = (minutes: number) => (horloge.le = new Date(horloge.le.getTime() + minutes * 60_000));
  return { s, notes, lignes, appels, avancer };
}

describe("la conversation en direct", () => {
  it("échange l'offre du téléphone depuis le serveur, avec une clé éphémère ; la vraie clé ne sort jamais", async () => {
    const { s, appels } = monter();
    const r = await s.ouvrir("c1", "v=0\r\no=- offre");
    expect(r).toEqual({ ok: true, sdp: "v=0\r\no=- reponse", modele: "gpt-realtime-mini" });
    expect(appels[0]!.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect(appels[0]!.auth).toBe("Bearer cle-serveur");
    const corps = JSON.parse(appels[0]!.corps) as { session: { tools: { name: string }[]; instructions: string; audio: { output: { voice: string } } } };
    expect(corps.session.tools.map((t) => t.name)).toEqual(["agir"]);
    // Tout ce que dit l'artisan passe par le moteur (vraies conversations du 26 décembre 2026).
    expect(corps).toMatchObject({ session: { tool_choice: "required" } });
    expect(corps.session.audio.output.voice).toBe("marin");
    expect(appels[1]!.url).toBe("https://api.openai.com/v1/realtime/calls");
    expect(appels[1]!.auth).toBe("Bearer ek_temporaire");
    expect(JSON.stringify(r)).not.toContain("cle-serveur");
    expect(JSON.stringify(r)).not.toContain("ek_temporaire");
  });

  it("la règle d'or est dans les consignes : jamais de calcul, tout passe par l'outil agir", () => {
    expect(CONSIGNES_CONVERSATION).toMatch(/ne calcules JAMAIS/);
    expect(CONSIGNES_CONVERSATION).toMatch(/outil agir/);
  });

  it("sans clé, au-delà des plafonds ou du budget du jour : refusée avant tout appel", async () => {
    for (const [o, raison] of [
      [{ cle: "" }, "coupee"],
      [{ dejaUsd: 9.9 }, "plafond"],
      [{ abonne: { atteint: true } }, "plafond"],
      [{ abonne: null, dejaCompteUsd: 0.6 }, "plafond"],
      [{ budgetOk: false }, "plafond"],
    ] as const) {
      const { s, appels } = monter(o);
      expect(await s.ouvrir("c1", "v=0 offre")).toEqual({ ok: false, raison });
      expect(appels).toHaveLength(0);
    }
  });

  it("un compte d'admin sans plafond n'est jamais pris pour un compte gratuit (26 décembre 2026)", async () => {
    const { s } = monter({ abonne: "sans", dejaCompteUsd: 3 });
    expect((await s.ouvrir("c1", "v=0 offre")).ok).toBe(true);
  });

  it("une panne d'OpenAI : la raison, et l'écran reprend la conversation d'avant", async () => {
    const { s } = monter({ panne: true });
    expect(await s.ouvrir("c1", "v=0 offre")).toEqual({ ok: false, raison: "panne" });
  });

  const reponse = { audioEntree: 1000, audioEntreeCache: 0, texteEntree: 2000, texteEntreeCache: 0, audioSortie: 1000, texteSortie: 100, secondesTranscrites: 60 };
  const enorme = { audioEntree: 5_000_000, audioEntreeCache: 5_000_000, texteEntree: 5_000_000, texteEntreeCache: 5_000_000, audioSortie: 5_000_000, texteSortie: 5_000_000, secondesTranscrites: 7200 };

  it("ce que l'écran déclare pendant SA conversation est compté (prix du modèle mini), borné", async () => {
    const { s, notes, lignes } = monter();
    await s.ouvrir("c1", "v=0 offre", "u1");
    expect(lignes.map((l) => [l.task, Number(l.costMicroUsd), l.companyId, l.userId])).toEqual([["voix_ouverture", 0, "c1", "u1"]]);
    expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: true, microUsd: 35_940 });
    // 1000×10 + 2000×0,6 + 1000×20 + 100×2,4 = 31 440 micro-dollars, + 1 min de transcription (4 500).
    expect(Number(notes()[0]!.costMicroUsd)).toBe(35_940);
    expect(notes()[0]!.task).toBe("voix_conversation");
    expect(coutMicroUsd({ audioEntree: 5e9, audioEntreeCache: 0, texteEntree: 0, texteEntreeCache: 0, audioSortie: 5e9, texteSortie: 0, secondesTranscrites: 0 })).toBe(2_000_000);
  });

  /**
   * RECETTE DE NUIT, 25 DÉCEMBRE 2026 (faille n° 7 de l'attaquant) : un compte déclarait des jetons sans avoir ouvert de
   * conversation, et chaque appel comptait jusqu'à 2 $ dans le budget IA du jour de tout le monde.
   */
  it("sans conversation ouverte par le serveur pour ce compte : refusé, rien n'est compté", async () => {
    const { s, lignes } = monter();
    expect(await s.noter("c1", "u1", enorme)).toEqual({ compte: false, raison: "sans_conversation" });
    expect(lignes).toHaveLength(0);
    // La conversation d'un AUTRE compte, ou d'un autre utilisateur du même compte, n'ouvre rien.
    await s.ouvrir("c2", "v=0 offre", "u2");
    expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: false, raison: "sans_conversation" });
    expect(await s.noter("c2", "u9", reponse)).toEqual({ compte: false, raison: "sans_conversation" });
    expect(lignes.filter((l) => l.task === "voix_conversation")).toHaveLength(0);
  });

  it("une ouverture refusée ou en panne n'autorise aucune déclaration", async () => {
    for (const o of [{ panne: true }, { budgetOk: false }, { dejaUsd: 9.9 }]) {
      const { s, lignes } = monter(o);
      await s.ouvrir("c1", "v=0 offre", "u1");
      expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: false, raison: "sans_conversation" });
      expect(lignes).toHaveLength(0);
    }
  });

  it("fonction éteinte (pas de clé) : refusé, rien n'est compté", async () => {
    const { s, lignes } = monter({ cle: "" });
    expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: false, raison: "coupee" });
    expect(lignes).toHaveLength(0);
  });

  it("le total d'une conversation est plafonné selon son âge : 100 déclarations énormes ne comptent pas plus", async () => {
    const { s, notes, avancer } = monter();
    await s.ouvrir("c1", "v=0 offre", "u1");
    avancer(2);
    // À 2 minutes : 0,10 $ + 2 × 0,15 $ = 0,40 $ au plus, quoi que l'écran déclare.
    expect(plafondConversationMicroUsd(2)).toBe(400_000);
    expect(await s.noter("c1", "u1", enorme)).toEqual({ compte: true, microUsd: 400_000 });
    for (let i = 0; i < 100; i++) expect(await s.noter("c1", "u1", enorme)).toEqual({ compte: false, raison: "plafond" });
    expect(notes().reduce((t, l) => t + Number(l.costMicroUsd), 0)).toBe(400_000);
    // Jamais plus de 2 $ par conversation, même très longue.
    expect(plafondConversationMicroUsd(60)).toBe(2_000_000);
    expect(plafondConversationMicroUsd(1e9)).toBe(2_000_000);
  });

  it("passé 65 minutes, la conversation est finie : plus rien n'est compté ; une nouvelle ouverture repart de zéro", async () => {
    const { s, notes, avancer } = monter();
    await s.ouvrir("c1", "v=0 offre", "u1");
    avancer(DUREE_MAX_CONVERSATION_MIN + 1);
    expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: false, raison: "sans_conversation" });
    await s.ouvrir("c1", "v=0 offre", "u1");
    expect(await s.noter("c1", "u1", reponse)).toEqual({ compte: true, microUsd: 35_940 });
    expect(notes()).toHaveLength(1);
  });
});
