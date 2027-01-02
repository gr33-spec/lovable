import type { Prisma } from "../../../generated/prisma/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { DomainError } from "../../../platform/errors/domain-error.js";
import { EN_COURS_COMPTEES_MS, type AnalysisKind, type AnalysisRecord, type AnalysisRepository, type ChantiersCommences } from "../application/analysis.repository.js";

const FIELDS = {
  id: true,
  companyId: true,
  userId: true,
  projectId: true,
  documentId: true,
  kind: true,
  status: true,
  billable: true,
  billingMonth: true,
  costMicroUsd: true,
  startedAt: true,
  readingStats: true,
} as const;

/**
 * Un chantier compte UNE fois, quel que soit le nombre de devis, de photos et de phrases : ses documents lus (ou en lecture), ses listes
 * photographiées, sa conversation (`chantier_commence`). Une lecture sans chantier (d'avant) compte pour une.
 */
async function lesChantiers(db: Pick<Prisma.TransactionClient, "$queryRaw">, companyId: string, sauf: string | null = null): Promise<ChantiersCommences> {
  const depuis = new Date(Date.now() - EN_COURS_COMPTEES_MS);
  const lignes = await db.$queryRaw<{ projet: string | null; n: number }[]>`
    SELECT projet::text AS projet, max(n)::int AS n FROM (
      SELECT "projectId" AS projet, "poids" AS n FROM "ai_analysis" WHERE "companyId" = ${companyId}::uuid AND ("billable" OR ("status" = 'started' AND "startedAt" >= ${depuis})) AND (${sauf}::uuid IS NULL OR "id" <> ${sauf}::uuid)
      UNION ALL SELECT "project_id", 1 FROM "chantier_commence" WHERE "company_id" = ${companyId}::uuid
      UNION ALL SELECT "projectId", 1 FROM "ai_execution" WHERE "companyId" = ${companyId}::uuid AND "task" = 'lecture_liste' AND "status" = 'success' AND "projectId" IS NOT NULL
    ) c GROUP BY projet
    UNION ALL SELECT NULL, count(*)::int FROM "ai_execution" WHERE "companyId" = ${companyId}::uuid AND "status" = 'success' AND ("task" = 'aide_ecriture_page' OR ("task" = 'lecture_liste' AND "projectId" IS NULL))`;
  return { total: lignes.reduce((t, l) => t + l.n, 0), projets: new Set(lignes.flatMap((l) => (l.projet ? [l.projet] : []))) };
}

export class PrismaAnalysisRepository implements AnalysisRepository {
  constructor(private readonly prisma: PrismaService) {}

  chantiersCommences(companyId: string): Promise<ChantiersCommences> {
    return lesChantiers(this.prisma, companyId);
  }

  findByDocument(companyId: string, documentId: string): Promise<AnalysisRecord | null> {
    return this.prisma.aiAnalysis.findFirst({ where: { companyId, documentId }, select: FIELDS });
  }

  async monthlyLimit(companyId: string): Promise<number | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { monthlyAnalysisLimit: true } });
    return c?.monthlyAnalysisLimit ?? null;
  }

  create(data: { companyId: string; userId: string | null; projectId: string; documentId: string; kind: AnalysisKind; poids?: number }): Promise<AnalysisRecord> {
    return this.prisma.aiAnalysis.create({ data: { ...data, status: "started" }, select: FIELDS });
  }

  async reserver(
    data: { companyId: string; userId: string | null; projectId: string; documentId: string; kind: AnalysisKind; poids: number },
    existante: AnalysisRecord | null,
    mois: string,
    verifier: (prises: { mois: number; chantiers: ChantiersCommences }) => void,
  ): Promise<AnalysisRecord> {
    return this.prisma.$transaction(async (tx) => {
      // Un verrou par entreprise, relâché en fin de transaction : deux réservations de la même entreprise passent l'une après l'autre.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`analyse:${data.companyId}`}::text))`;
      const depuis = new Date(Date.now() - EN_COURS_COMPTEES_MS);
      // Relue SOUS le verrou (contre-vérification du 27 novembre 2026) : une lecture de ce document déjà en cours n'est jamais
      // relancée une seconde fois, même par dix appuis au même instant (dix appels IA pour une analyse).
      const actuelle = existante ? await tx.aiAnalysis.findUnique({ where: { id: existante.id }, select: { status: true, startedAt: true } }) : null;
      if (actuelle?.status === "started" && actuelle.startedAt >= depuis) throw new DomainError("request_in_progress", "Reading already in progress", { raison: "lecture_en_cours" });
      const [chantiers, duMois, enCours] = await Promise.all([
        lesChantiers(tx, data.companyId, existante?.id ?? null),
        tx.aiAnalysis.aggregate({ where: { companyId: data.companyId, billingMonth: mois, billable: true }, _sum: { poids: true } }),
        tx.aiAnalysis.aggregate({ where: { companyId: data.companyId, status: "started", startedAt: { gte: depuis }, ...(existante ? { id: { not: existante.id } } : {}) }, _sum: { poids: true } }),
      ]);
      const enCoursPoids = enCours._sum.poids ?? 0;
      verifier({ chantiers, mois: (duMois._sum.poids ?? 0) + enCoursPoids });
      return existante
        ? tx.aiAnalysis.update({ where: { id: existante.id }, data: { status: "started", userId: data.userId, completedAt: null, startedAt: new Date(), poids: data.poids }, select: FIELDS })
        : tx.aiAnalysis.create({ data: { ...data, status: "started" }, select: FIELDS });
    });
  }

  restart(id: string, userId: string | null, poids?: number): Promise<AnalysisRecord> {
    return this.prisma.aiAnalysis.update({ where: { id }, data: { status: "started", userId, completedAt: null, startedAt: new Date(), ...(poids ? { poids } : {}) }, select: FIELDS });
  }

  async complete(id: string, billingMonth: string, at: Date, billable = true): Promise<AnalysisRecord> {
    const current = await this.prisma.aiAnalysis.findUniqueOrThrow({ where: { id }, select: { billingMonth: true } });
    return this.prisma.aiAnalysis.update({
      where: { id },
      // Le mois de décompte est fixé une fois pour toutes, à la première réussite.
      data: { status: "completed", billable, billingMonth: current.billingMonth ?? billingMonth, completedAt: at },
      select: FIELDS,
    });
  }

  async markBillable(id: string): Promise<void> {
    await this.prisma.aiAnalysis.update({ where: { id }, data: { billable: true } });
  }

  async saveReadingStats(id: string, stats: object): Promise<void> {
    await this.prisma.aiAnalysis.update({ where: { id }, data: { readingStats: stats as Prisma.InputJsonValue } });
  }

  fail(id: string, at: Date): Promise<AnalysisRecord> {
    return this.prisma.aiAnalysis.update({ where: { id }, data: { status: "failed", completedAt: at }, select: FIELDS });
  }
}
