import { titreLisible } from "@baticlair/domain";
import { Prisma } from "../../../generated/prisma/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { isUuid } from "../../../platform/validation/ids.js";
import type { TenantContext } from "../../tenancy/index.js";
import type { Project } from "../domain/project.js";
import type {
  EtapeDemande,
  NewProject,
  ProjectListQuery,
  ProjectPage,
  ProjectPatch,
  ProjectRepository,
} from "../application/project.repository.js";

/** Échappe les jokers de LIKE : « 100% » cherche littéralement « 100% ». */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export class PrismaProjectRepository implements ProjectRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(tenant: TenantContext, data: NewProject): Promise<Project> {
    return this.prisma.project.create({
      data: { ...data, companyId: tenant.companyId, createdById: tenant.userId },
    });
  }

  findById(tenant: TenantContext, id: string): Promise<Project | null> {
    if (!isUuid(id)) return Promise.resolve(null);
    return this.prisma.project.findFirst({ where: { id, companyId: tenant.companyId } });
  }

  /**
   * Liste paginée par curseur, du plus récemment travaillé au plus ancien.
   * La recherche utilise l'index trigramme sans accents (voir la migration
   * *_project_activity_idempotency) : rapide même avec des années de chantiers.
   */
  async list(tenant: TenantContext, query: ProjectListQuery): Promise<ProjectPage> {
    const conditions: Prisma.Sql[] = [Prisma.sql`"companyId" = ${tenant.companyId}::uuid`];
    if (query.etape) {
      conditions.push(etapeSql(query.etape));
    } else if (query.status !== "all") {
      conditions.push(Prisma.sql`"status" = ${query.status}::"ProjectStatus"`);
    }
    for (const word of query.search ?? []) {
      // RETROUVER SON QUANTITATIF (Greg, 24 décembre 2026) : la recherche lit aussi les MATÉRIAUX de la liste (« ardoise »,
      // « volige »), en plus du nom, du client et de l'adresse.
      // Le titre parlant aussi ; « 32x22 » et « 32×22 » sont le même mot.
      const mot = Prisma.sql`'%' || immutable_unaccent(replace(lower(${escapeLike(word)}), '×', 'x')) || '%'`;
      conditions.push(
        Prisma.sql`(immutable_unaccent(lower("name" || ' ' || coalesce("clientName", '') || ' ' || coalesce("address", '')))
          LIKE '%' || immutable_unaccent(lower(${escapeLike(word)})) || '%'
          OR immutable_unaccent(replace(lower(coalesce("titre_auto", '')), '×', 'x')) LIKE ${mot}
          OR EXISTS (SELECT 1 FROM "takeoff" t JOIN "takeoff_line" l ON l."takeoffId" = t."id"
            WHERE t."projectId" = "project"."id" AND immutable_unaccent(replace(lower(l."designation"), '×', 'x')) LIKE ${mot}))`,
      );
    }
    // Greg, 19 novembre 2026 : une liste faite pour un besoin groupé, jamais partie chez un négoce, vit dans Demandes › Groupées.
    if (query.groupe === "a-finir") conditions.push(Prisma.sql`"origine" = 'achat-groupe' AND NOT ${PARTIE} AND NOT ${AVEC_BESOIN}`);
    else if (query.groupe !== "toutes") conditions.push(Prisma.sql`("origine" IS NULL OR ${PARTIE})`);
    // Tri « A à Z » (Greg, 24 décembre 2026) : par le nom, sans accents ni majuscules ; le curseur porte alors le nom.
    const parNom = query.tri === "nom";
    const CLE_NOM = Prisma.sql`immutable_unaccent(lower(coalesce(nullif("titre_auto", ''), "name")))`;
    if (query.cursor) {
      conditions.push(
        parNom
          ? Prisma.sql`(${CLE_NOM}, "id") > (immutable_unaccent(lower(${query.cursor.name ?? ""})), ${query.cursor.id}::uuid)`
          : Prisma.sql`("lastActivityAt", "id") < (${query.cursor.lastActivityAt}, ${query.cursor.id}::uuid)`,
      );
    }

    const rows = await this.prisma.$queryRaw<(Project & { titreAuto: string | null })[]>`
      SELECT "id", "companyId", "name", "clientName", "address", "siteNotes", "trade", "status",
             "createdAt", "updatedAt", "lastActivityAt", "titre_auto" AS "titreAuto"
      FROM "project"
      WHERE ${Prisma.join(conditions, " AND ")}
      ORDER BY ${parNom ? Prisma.sql`${CLE_NOM} ASC, "id" ASC` : Prisma.sql`"lastActivityAt" DESC, "id" DESC`}
      LIMIT ${query.limit + 1}`;

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last ? { lastActivityAt: last.lastActivityAt, id: last.id, ...(parNom ? { name: last.titreAuto || last.name } : {}) } : null,
    };
  }

  async update(tenant: TenantContext, id: string, patch: ProjectPatch): Promise<Project | null> {
    if (!isUuid(id)) return null;
    // Un nom choisi par l'artisan (différent de l'actuel) : le titre fait par le code s'efface pour de bon.
    const actuel = patch.name === undefined ? null : await this.prisma.project.findFirst({ where: { id, companyId: tenant.companyId }, select: { name: true } });
    const nomChoisi = actuel !== null && patch.name !== actuel.name && patch.name !== titreLisible(actuel.name);
    // updateMany filtre sur l'entreprise : impossible de modifier le chantier d'un autre tenant.
    const { count } = await this.prisma.project.updateMany({
      where: { id, companyId: tenant.companyId },
      data: { ...patch, ...(nomChoisi ? { titreAuto: "" } : {}), lastActivityAt: new Date() },
    });
    return count === 0 ? null : this.findById(tenant, id);
  }
}

/* « Mes demandes » : l'étape d'un dossier, d'après ses demandes de prix (mêmes règles que `ListesService.resumes`). */
const PARTIE = Prisma.sql`EXISTS (SELECT 1 FROM "price_request" pr JOIN "price_request_recipient" r ON r."priceRequestId" = pr."id"
  WHERE pr."projectId" = "project"."id" AND (r."status" <> 'to_send' OR r."sentAt" IS NOT NULL))`;
const AVEC_BESOIN = Prisma.sql`EXISTS (SELECT 1 FROM "besoin_groupe_v1" b WHERE b."project_id" = "project"."id")`;
const REPONDUE = Prisma.sql`EXISTS (SELECT 1 FROM "price_request" pr JOIN "price_request_recipient" r ON r."priceRequestId" = pr."id"
  WHERE pr."projectId" = "project"."id" AND (r."status" = 'received' OR r."reponduLe" IS NOT NULL OR r."documentId" IS NOT NULL))`;
const RETENUE = Prisma.sql`EXISTS (SELECT 1 FROM "price_request" pr
  WHERE pr."projectId" = "project"."id" AND (pr."classifiedAt" IS NOT NULL OR cardinality(pr."retainedSupplierIds") > 0))`;

function etapeSql(etape: EtapeDemande): Prisma.Sql {
  const enCours = Prisma.sql`"status" = 'active'::"ProjectStatus"`;
  switch (etape) {
    case "a-preparer":
      return Prisma.sql`(${enCours} AND NOT ${PARTIE})`;
    case "parties":
      return PARTIE;
    case "envoyees":
      return Prisma.sql`(${enCours} AND ${PARTIE} AND NOT ${REPONDUE} AND NOT ${RETENUE})`;
    case "reponses":
      return Prisma.sql`(${enCours} AND ${REPONDUE} AND NOT ${RETENUE})`;
    case "terminees":
      return Prisma.sql`("status" = 'archived'::"ProjectStatus" OR ${RETENUE})`;
  }
}
