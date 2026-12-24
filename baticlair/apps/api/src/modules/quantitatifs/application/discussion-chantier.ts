import { lectureDepuisLignes, originesApres, ORIGINES_DE_CHAMP, type EngineAnswer, type FicheDeChantier, type LectureDevis, type OrigineDeChamp, type OriginesDeFiche } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

/**
 * LA DISCUSSION D'UN CHANTIER, GARDÉE EN BASE (Greg, 24 décembre 2026 : « une discussion = un chantier = une fiche chantier =
 * un quantitatif »). Deux choses, et rien d'autre :
 *  - les MESSAGES (table `message_discussion`) : ce que l'artisan a dit, écrit, envoyé ou modifié à la main, et ce que
 *    Mobiiz a répondu, pour rouvrir la discussion telle qu'elle a été laissée ;
 *  - l'ORIGINE de chaque donnée de la fiche (colonne `takeoff.origines`) : dite à la voix, écrite, lue sur une photo ou un
 *    devis, modifiée à la main, valeur par défaut.
 * Ni l'un ni l'autre n'entre dans le calcul : la liste vient toujours de la fiche, par le moteur.
 */
export type AuteurDeMessage = "artisan" | "mobiiz";
export type CanalDeMessage = "voix" | "texte" | "photo" | "devis" | "main" | "systeme";

export interface MessageANoter {
  de: AuteurDeMessage;
  canal: CanalDeMessage;
  texte: string;
  piece?: { nom: string; type: string } | undefined;
  /** Repère d'un message qui se remplace (la réponse à une question) : renvoyé à l'identique, rien ; changé, il est récrit. */
  cle?: string | undefined;
  /** Avec un repère : le message n'est que récrit s'il existe (une réponse changée après coup), jamais ajouté. */
  seulementRecrit?: boolean | undefined;
}

export interface MessageDeDiscussion {
  id: string;
  de: AuteurDeMessage;
  canal: CanalDeMessage;
  texte: string;
  piece?: { nom: string; type: string };
  date: string;
}

/** Un message ne garde jamais plus que ce qu'un écran montre. */
export const LONGUEUR_MAX_MESSAGE = 4000;
export const LIMITE_DISCUSSION = 100;
export const LIMITE_MAX_DISCUSSION = 200;

/** Le type d'une pièce jointe d'après son nom (le fichier n'est jamais gardé dans le message). */
export function typeDeLaPiece(nom: string): string {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(nom)?.[1]?.toLowerCase() ?? "";
  const types: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
  return types[ext] ?? "application/octet-stream";
}

/** Ce que la fiche d'un quantitatif enregistré contient, sans rien calculer : sa lecture (ou ses lignes) et ses réponses. */
export interface FicheEnregistree {
  lecture: LectureDevis | null;
  answers: Record<string, EngineAnswer>;
  lines: readonly { id: string; designation: string; quantityRaw: string | null; unitRaw: string | null; origin: string }[];
}

export function ficheBrute(t: FicheEnregistree): FicheDeChantier {
  const lecture = t.lecture ?? lectureDepuisLignes(t.lines.filter((l) => l.origin !== "manual").map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })));
  return { lecture, donnees: { ...t.answers } };
}

function origines(brut: unknown): OriginesDeFiche {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return {};
  const out: OriginesDeFiche = {};
  for (const [cle, v] of Object.entries(brut as Record<string, unknown>)) {
    const o = v as { source?: unknown; date?: unknown } | null;
    if (o && typeof o.source === "string" && (ORIGINES_DE_CHAMP as readonly string[]).includes(o.source) && typeof o.date === "string") out[cle] = { source: o.source as OrigineDeChamp, date: o.date };
  }
  return out;
}

/** Le premier message d'un document déposé : son nom seulement (le fichier reste au chantier, jamais dans le message). */
export function messageDuDocument(nom: string, texte = "Devis envoyé"): MessageANoter {
  const type = typeDeLaPiece(nom);
  const photo = type.startsWith("image/");
  return { de: "artisan", canal: photo ? "photo" : "devis", texte: photo && texte === "Devis envoyé" ? "Photo envoyée" : texte, piece: { nom, type } };
}

/**
 * Une question répondue, en deux messages : la question (Mobiiz) puis la réponse (l'artisan), avec les mots du bouton
 * touché. Chacun porte son repère : la même réponse renvoyée ne fait pas deux messages, une réponse changée récrit la sienne.
 */
export function messagesDesReponses(
  questions: readonly { key: string; text: string; question?: { text: string; unit?: string; options?: readonly { label: string; value: string }[] } }[],
  reponses: readonly { question: string; valeur: string | null; unite?: string | undefined }[],
): MessageANoter[] {
  return reponses.flatMap((r) => {
    const d = questions.find((x) => x.key === r.question);
    if (!d) return [];
    const q = d.question;
    const bouton = r.valeur === null ? null : q?.options?.find((o) => o.value === r.valeur || o.label === r.valeur);
    const unite = r.unite ?? q?.unit;
    const dit = r.valeur === null ? "Je ne sais pas" : r.valeur === "ok" && !q ? "C'est bon" : (bouton?.label ?? `${r.valeur}${unite && unite !== "u" && /^[\d.,\s]+$/.test(r.valeur) ? ` ${unite.replace("m2", "m²")}` : ""}`);
    return [
      { de: "mobiiz" as const, canal: "systeme" as const, texte: q?.text ?? d.text, cle: `question:${r.question}` },
      { de: "artisan" as const, canal: "texte" as const, texte: dit, cle: `reponse:${r.question}` },
    ];
  });
}

export class DiscussionChantier {
  constructor(private readonly prisma: PrismaService) {}

  /** Garde des messages, dans l'ordre donné. Un message à repère déjà gardé n'est pas doublé : il est récrit s'il a changé. */
  async noter(q: { id: string; companyId: string }, messages: readonly MessageANoter[]): Promise<void> {
    for (const m of messages) {
      const texte = m.texte.trim().slice(0, LONGUEUR_MAX_MESSAGE);
      if (!texte) continue;
      const data = { auteur: m.de, canal: m.canal, texte, pieceNom: m.piece?.nom.slice(0, 300) ?? null, pieceType: m.piece?.type.slice(0, 100) ?? null };
      if (m.cle) {
        const deja = await this.prisma.messageDiscussion.findFirst({ where: { quantitatifId: q.id, companyId: q.companyId, cle: m.cle }, select: { id: true, texte: true, canal: true } });
        if (deja) {
          if (deja.texte !== texte || deja.canal !== m.canal) await this.prisma.messageDiscussion.updateMany({ where: { id: deja.id, companyId: q.companyId }, data: { texte, canal: m.canal } });
          continue;
        }
        if (m.seulementRecrit) continue;
      }
      await this.prisma.messageDiscussion.create({ data: { ...data, companyId: q.companyId, quantitatifId: q.id, cle: m.cle ?? null } });
    }
  }

  /** Les messages, du plus ancien au plus récent : les `limite` derniers, ou ceux d'avant le message `avant`. */
  async lire(q: { id: string; companyId: string }, options: { limite?: number | undefined; avant?: string | undefined } = {}): Promise<{ messages: MessageDeDiscussion[]; total: number; plusAnciens: boolean }> {
    const limite = Math.min(Math.max(options.limite ?? LIMITE_DISCUSSION, 1), LIMITE_MAX_DISCUSSION);
    const where = { quantitatifId: q.id, companyId: q.companyId };
    const borne = options.avant ? await this.prisma.messageDiscussion.findFirst({ where: { ...where, id: options.avant }, select: { rang: true } }) : null;
    // Un repère inconnu (ou d'une autre discussion) ne rend rien : jamais les messages d'un autre.
    if (options.avant && !borne) return { messages: [], total: await this.prisma.messageDiscussion.count({ where }), plusAnciens: false };
    const [rows, total] = await Promise.all([
      this.prisma.messageDiscussion.findMany({ where: { ...where, ...(borne ? { rang: { lt: borne.rang } } : {}) }, orderBy: { rang: "desc" }, take: limite + 1 }),
      this.prisma.messageDiscussion.count({ where }),
    ]);
    const page = rows.slice(0, limite).reverse();
    return {
      messages: page.map((r) => ({
        id: r.id,
        de: r.auteur as AuteurDeMessage,
        canal: r.canal as CanalDeMessage,
        texte: r.texte,
        ...(r.pieceNom ? { piece: { nom: r.pieceNom, type: r.pieceType ?? typeDeLaPiece(r.pieceNom) } } : {}),
        date: r.createdAt.toISOString(),
      })),
      total,
      plusAnciens: rows.length > limite,
    };
  }

  /** Les origines gardées d'une fiche (vide pour un quantitatif d'avant : l'origine se déduit). */
  async origines(companyId: string, takeoffId: string): Promise<OriginesDeFiche> {
    const row = await this.prisma.takeoff.findFirst({ where: { id: takeoffId, companyId }, select: { origines: true } });
    return origines(row?.origines);
  }

  /**
   * Après un changement : chaque donnée posée ou changée depuis `avant` prend la source du changement (`originesApres`).
   * La fiche d'après est relue en base, sans calcul. `avant` nul : tout ce que la fiche contient vient de cette source.
   */
  async suivreLesOrigines(companyId: string, takeoffId: string, avant: FicheEnregistree | null, source: OrigineDeChamp, date = new Date()): Promise<void> {
    const row = await this.prisma.takeoff.findFirst({
      where: { id: takeoffId, companyId },
      select: { origines: true, answers: true, lecture: true, lines: { select: { id: true, designation: true, quantityRaw: true, unitRaw: true, origin: true }, orderBy: { position: "asc" } } },
    });
    if (!row) return;
    const deja = origines(row.origines);
    const apres = ficheBrute({ lecture: (row.lecture as unknown as LectureDevis | null) ?? null, answers: (row.answers ?? {}) as Record<string, EngineAnswer>, lines: row.lines });
    const suite = originesApres(deja, avant ? ficheBrute(avant) : null, apres, source, date.toISOString());
    if (JSON.stringify(suite) === JSON.stringify(deja)) return;
    await this.prisma.takeoff.updateMany({ where: { id: takeoffId, companyId }, data: { origines: suite } });
  }
}
