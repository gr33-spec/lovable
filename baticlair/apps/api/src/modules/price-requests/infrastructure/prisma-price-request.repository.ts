import { Prisma } from "../../../generated/prisma/client.js";
import { logoDeMobiiz } from "../../../platform/images/logo-mobiiz.js";
import { prenomDe } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { isUuid } from "../../../platform/validation/ids.js";
import type { TenantContext } from "../../tenancy/index.js";
import type { RequestedLine } from "../application/price-request-email.js";
import type { SupplierPacket } from "../application/supplier-packet.js";
import type {
  OrderFeedback,
  PriceRequestRecord,
  PriceRequestRepository,
  RecipientStatus,
  Sender,
  ValidatedTakeoff,
} from "../application/price-request.repository.js";

const INCLUDE = {
  recipients: {
    orderBy: [{ createdAt: "asc" as const }, { supplier: { name: "asc" as const } }, { id: "asc" as const }],
    include: {
      supplier: {
        select: {
          id: true,
          name: true,
          contactName: true,
          email: true,
          phone: true,
        },
      },
      document: { select: { id: true, originalName: true, status: true } },
    },
  },
};

interface Row {
  id: string;
  projectId: string;
  takeoffId: string;
  lines: unknown;
  packet: unknown;
  message: string | null;
  dueDate: Date | null;
  createdAt: Date;
  classifiedAt: Date | null;
  retainedSupplierIds: string[];
  itemKeys: string[];
  lot: string | null;
  orderFeedback?: unknown;
  autresNegocesChoix?: string | null;
  suiviRappelLe?: Date | null;
  regleLe?: Date | null;
  recipients: {
    id: string;
    status: RecipientStatus;
    sentAt: Date | null;
    etiquette?: string | null;
    reponduLe?: Date | null;
    commandeLe?: Date | null;
    livraisonSouhaitee?: Date | null;
    refuseLe?: Date | null;
    intention?: string | null;
    intentionLe?: Date | null;
    refusMotif?: string | null;
    precisionQuestion?: string | null;
    precisionDemandeeLe?: Date | null;
    precisionReponse?: string | null;
    precisionRepondueLe?: Date | null;
    livraisons?: string | null;
    minimumCommandeHt?: unknown;
    dechargement?: string | null;
    rappelMiLe?: Date | null;
    rappelVeilleLe?: Date | null;
    supplier: {
      id: string;
      name: string;
      contactName: string | null;
      email: string;
      phone: string | null;
    };
    document: { id: string; originalName: string; status: string } | null;
  }[];
}

function lines(value: unknown): RequestedLine[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw: unknown) => {
    const l = (raw ?? {}) as Record<string, unknown>;
    return {
      designation: typeof l.designation === "string" ? l.designation : "",
      quantity: typeof l.quantity === "string" ? l.quantity : null,
      unit: typeof l.unit === "string" ? l.unit : null,
      reference: typeof l.reference === "string" ? l.reference : null,
      ...(l.basis === "work" ? { basis: "work" as const } : {}),
      ...(Array.isArray(l.section) ? { section: l.section.filter((t): t is string => typeof t === "string") } : {}),
      ...(typeof l.mergedFrom === "number" && l.mergedFrom > 1 ? { mergedFrom: l.mergedFrom } : {}),
    };
  });
}

/** Le contenu fournisseur tel qu'enregistré ; une forme inattendue vaut « pas de contenu ». */
function packet(value: unknown): SupplierPacket | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  if (typeof p.entreprise !== "string" || typeof p.chantier !== "string" || typeof p.date !== "string") return null;
  return {
    entreprise: p.entreprise,
    chantier: p.chantier,
    commune: typeof p.commune === "string" ? p.commune : null,
    date: p.date,
    articles: strings(p.articles),
    a_chiffrer: strings(p.a_chiffrer),
    resume: strings(p.resume),
    ...(typeof p.bref_negoce === "string" ? { bref_negoce: p.bref_negoce } : {}),
    detail: Array.isArray(p.detail)
      ? p.detail
          .filter((d): d is Record<string, unknown> => !!d && typeof d === "object")
          .map((d) => ({ libelle: typeof d.libelle === "string" ? d.libelle : "", mesure: typeof d.mesure === "string" ? d.mesure : null, precisions: strings(d.precisions) }))
      : [],
    joindre_detail: p.joindre_detail !== false,
    question_lien: typeof p.question_lien === "string" ? p.question_lien : null,
    ...(Array.isArray(p.croquis) && p.croquis.length > 0
      ? {
          croquis: p.croquis
            .filter((c): c is Record<string, unknown> => !!c && typeof c === "object" && typeof (c as Record<string, unknown>).id === "string")
            .map((c) => ({ article: String(c.article ?? ""), id: String(c.id), nom: String(c.nom ?? ""), commentaire: typeof c.commentaire === "string" ? c.commentaire : null })),
        }
      : {}),
    // §45 : le tableau des fournitures, la phrase et la signature du mail, la référence du chantier.
    ...(Array.isArray(p.fournitures)
      ? {
          fournitures: p.fournitures
            .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
            .map((f) => ({
              designation: typeof f.designation === "string" ? f.designation : "",
              quantite: typeof f.quantite === "string" ? f.quantite : "",
              precision: typeof f.precision === "string" ? f.precision : null,
              ...(f.consommable === true ? { consommable: true } : {}),
              ...(typeof f.cle === "string" ? { cle: f.cle } : {}),
            })),
        }
      : {}),
    ...(typeof p.phrase === "string" ? { phrase: p.phrase } : {}),
    // Les versions après l'envoi (24 décembre 2026) : la version, la liste entière figée, et la mise à jour dite au négoce.
    ...(typeof p.version === "number" ? { version: p.version } : {}),
    ...(Array.isArray(p.liste_figee)
      ? {
          liste_figee: p.liste_figee
            .filter((l): l is Record<string, unknown> => !!l && typeof l === "object")
            .map((l) => ({ cle: typeof l.cle === "string" ? l.cle : "", libelle: typeof l.libelle === "string" ? l.libelle : "", quantite: typeof l.quantite === "string" ? l.quantite : null, unite: typeof l.unite === "string" ? l.unite : null })),
        }
      : {}),
    ...(p.mise_a_jour && typeof p.mise_a_jour === "object" && typeof (p.mise_a_jour as Record<string, unknown>).version === "number"
      ? { mise_a_jour: { version: (p.mise_a_jour as { version: number }).version, changements: strings((p.mise_a_jour as Record<string, unknown>).changements) } }
      : {}),
    ...(p.expediteur && typeof p.expediteur === "object"
      ? (() => {
          const e = p.expediteur as Record<string, unknown>;
          const str = (v: unknown) => (typeof v === "string" ? v : null);
          return { expediteur: { nom: str(e.nom) ?? "", adresse: str(e.adresse), siret: str(e.siret), telephone: str(e.telephone), email: str(e.email), ...(str(e.emailReponse) ? { emailReponse: str(e.emailReponse) } : {}) } };
        })()
      : {}),
    ...(typeof p.reference === "string" ? { reference: p.reference } : {}),
    ...(typeof p.message === "string" ? { message: p.message } : {}),
    ...(typeof p.mail === "string" ? { mail: p.mail } : {}),
    ...(typeof p.echeance === "string" ? { echeance: p.echeance } : {}),
    ...(p.ratios_en_validation === true ? { ratios_en_validation: true } : {}),
    // Lot final : le prénom de l'artisan, la famille de la demande, le tutoiement.
    ...(typeof p.prenom === "string" ? { prenom: p.prenom } : {}),
    ...(typeof p.famille === "string" ? { famille: p.famille } : {}),
    ...(p.tutoie === true ? { tutoie: true } : {}),
  };
}

function toRecord(row: Row): PriceRequestRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    takeoffId: row.takeoffId,
    lines: lines(row.lines),
    packet: packet(row.packet),
    message: row.message,
    dueDate: row.dueDate,
    createdAt: row.createdAt,
    classifiedAt: row.classifiedAt,
    retainedSupplierIds: row.retainedSupplierIds,
    itemKeys: row.itemKeys,
    lot: row.lot,
    orderFeedback: (row.orderFeedback ?? null) as OrderFeedback | null,
    // Greg, 16 novembre 2026 : après la commande, la date souhaitée et « Prévenir les autres négoces consultés ? » ;
    // le rappel de suivi à 7 jours et « C'est réglé ».
    apresCommande: row.recipients.some((r) => r.commandeLe)
      ? {
          livraisonSouhaitee: row.recipients.find((r) => r.commandeLe)?.livraisonSouhaitee ?? null,
          autres: row.recipients.filter((r) => !r.commandeLe && r.sentAt && !r.refuseLe && !r.reponduLe && r.status !== "received").length,
          autresChoix: row.autresNegocesChoix === "oui" || row.autresNegocesChoix === "non" ? row.autresNegocesChoix : null,
        }
      : null,
    suivi: { rappelLe: row.suiviRappelLe ?? null, regleLe: row.regleLe ?? null },
    recipients: row.recipients.map((r) => ({
      id: r.id,
      supplier: r.supplier,
      // Devis reçu puis supprimé du chantier : on revient à « envoyée ». Une réponse par le lien de chiffrage (sans PDF)
      // reste « reçue » (Greg, 28 octobre 2026, point 7).
      status: r.status === "received" && !r.document && !r.reponduLe ? "sent" : r.status,
      sentAt: r.sentAt,
      etiquette: r.etiquette ?? null,
      rappelLe: r.rappelVeilleLe ?? r.rappelMiLe ?? null,
      // Recette n° 2 du 14 novembre 2026 : la vraie commande (bon de commande parti au négoce).
      commandeLe: r.commandeLe ?? null,
      negoce: {
        intentionLe: r.intention === "repondra" ? (r.intentionLe ?? null) : null,
        refusMotif: r.refuseLe ? (r.refusMotif ?? null) : null,
        precision: r.precisionQuestion ? { question: r.precisionQuestion, demandeeLe: r.precisionDemandeeLe ?? null, reponse: r.precisionReponse ?? null, repondueLe: r.precisionRepondueLe ?? null } : null,
        conditions: { livraisons: r.livraisons ?? null, minimumCommandeHt: r.minimumCommandeHt == null ? null : Number(r.minimumCommandeHt), dechargement: r.dechargement ?? null },
      },
      document: r.document
        ? {
            id: r.document.id,
            name: r.document.originalName,
            status: r.document.status,
          }
        : null,
    })),
  };
}

export class PrismaPriceRequestRepository implements PriceRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async validatedTakeoff(tenant: TenantContext, projectId: string, options: { anyStatus?: boolean } = {}): Promise<ValidatedTakeoff | null> {
    if (!isUuid(projectId)) return null;
    const row = await this.prisma.takeoff.findFirst({
      where: { projectId, companyId: tenant.companyId, ...(options.anyStatus ? {} : { status: "validated" }) },
      orderBy: options.anyStatus ? { createdAt: "desc" } : { validatedAt: "desc" },
      include: { lines: { orderBy: { position: "asc" } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      trade: row.trade,
      lines: row.lines.map((l) => ({
        id: l.id,
        designation: l.designation,
        quantity: l.quantityRaw,
        unit: l.unitRaw,
        reference: l.reference,
        section: Array.isArray(l.section) ? l.section.filter((t): t is string => typeof t === "string") : [],
        role: l.role === "measure" || l.role === "purchase" || l.role === "undetermined" ? l.role : null,
      })),
    };
  }

  async itemSketches(tenant: TenantContext, projectId: string): Promise<{ id: string; nom: string; itemKey: string; note: string | null }[]> {
    if (!isUuid(projectId)) return [];
    const rows = await this.prisma.document.findMany({
      where: { projectId, companyId: tenant.companyId, purpose: "sketch", itemKey: { not: null } },
      select: { id: true, originalName: true, itemKey: true, note: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({ id: r.id, nom: r.originalName, itemKey: r.itemKey!, note: r.note }));
  }

  async saveMail(tenant: TenantContext, projectId: string, mail: string | null): Promise<void> {
    await this.prisma.project.updateMany({ where: { id: projectId, companyId: tenant.companyId }, data: { mailNegoce: mail } });
  }

  async saveModele(tenant: TenantContext, m: { message?: string | undefined; tutoie?: boolean | undefined }): Promise<void> {
    await this.prisma.company.update({ where: { id: tenant.companyId }, data: { ...(m.message !== undefined ? { modeleMessage: m.message } : {}), ...(m.tutoie !== undefined ? { tutoieNegoces: m.tutoie } : {}) } });
  }

  async sender(tenant: TenantContext, projectId: string): Promise<Sender | null> {
    const [company, user, project] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: tenant.companyId },
        select: { name: true, address: true, siret: true, phone: true, contactEmail: true, logo: true, logoType: true, logoMobiiz: true, prenom: true, modeleMessage: true, tutoieNegoces: true, trades: true },
      }),
      this.prisma.user.findUnique({
        where: { id: tenant.userId },
        select: { name: true, email: true },
      }),
      isUuid(projectId)
        ? this.prisma.project.findFirst({
            where: { id: projectId, companyId: tenant.companyId },
            select: { id: true, name: true, address: true, siteNotes: true, trade: true, mailNegoce: true },
          })
        : Promise.resolve(null),
    ]);
    if (!company || !project) return null;
    return {
      companyName: company.name,
      senderName: user?.name ?? "",
      prenom: company.prenom ?? prenomDe(user?.name),
      trade: project.trade ?? company.trades[0] ?? null,
      modeleMessage: company.modeleMessage,
      tutoie: company.tutoieNegoces,
      mailNegoce: project.mailNegoce,
      project: { id: project.id, name: project.name, address: project.address, siteNotes: project.siteNotes },
      // Recette n° 2 (14 novembre 2026) : l'e-mail IMPRIMÉ (PDF, bon) n'est jamais l'e-mail de connexion de l'artisan (« Ton
      // e-mail, lui, n'est jamais donné ») : seulement l'e-mail de contact de l'entreprise, s'il l'a rempli. `emailReponse`
      // ne sert que d'adresse de réponse de secours (en-tête du mail), quand l'adresse Mobiiz n'existe pas.
      company: { address: company.address, siret: company.siret, phone: company.phone, email: company.contactEmail ?? null, emailReponse: company.contactEmail ?? user?.email ?? null },
      logo: company.logo && company.logoType && !(await logoDeMobiiz(this.prisma, tenant.companyId, company.logoMobiiz)) ? { bytes: new Uint8Array(company.logo), type: company.logoType } : null,
    };
  }

  async entreprise(tenant: TenantContext) {
    const [company, user] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true, address: true, siret: true, phone: true, contactEmail: true, logo: true, logoType: true, logoMobiiz: true } }),
      this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { name: true, email: true } }),
    ]);
    if (!company) return null;
    return {
      companyName: company.name,
      senderName: user?.name ?? "",
      // Recette n° 2 (14 novembre 2026) : l'e-mail IMPRIMÉ (PDF, bon) n'est jamais l'e-mail de connexion de l'artisan (« Ton
      // e-mail, lui, n'est jamais donné ») : seulement l'e-mail de contact de l'entreprise, s'il l'a rempli. `emailReponse`
      // ne sert que d'adresse de réponse de secours (en-tête du mail), quand l'adresse Mobiiz n'existe pas.
      company: { address: company.address, siret: company.siret, phone: company.phone, email: company.contactEmail ?? null, emailReponse: company.contactEmail ?? user?.email ?? null },
      logo: company.logo && company.logoType && !(await logoDeMobiiz(this.prisma, tenant.companyId, company.logoMobiiz)) ? { bytes: new Uint8Array(company.logo), type: company.logoType } : null,
    };
  }

  async derniereDemande(tenant: TenantContext) {
    const r = await this.prisma.priceRequest.findFirst({ where: { companyId: tenant.companyId, packet: { not: Prisma.DbNull } }, orderBy: { createdAt: "desc" }, select: { projectId: true, packet: true } });
    return r?.packet ? { projectId: r.projectId, packet: r.packet as unknown as SupplierPacket } : null;
  }

  async create(
    tenant: TenantContext,
    data: {
      projectId: string;
      takeoffId: string;
      lines: RequestedLine[];
      message: string | null;
      dueDate: Date | null;
      supplierIds: string[];
      packet: SupplierPacket;
      itemKeys?: string[];
      lot?: string;
    },
  ): Promise<PriceRequestRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.priceRequest.create({
        data: {
          companyId: tenant.companyId,
          projectId: data.projectId,
          takeoffId: data.takeoffId,
          lines: data.lines.map((l) => ({ ...l })),
          packet: JSON.parse(JSON.stringify(data.packet)) as object,
          message: data.message,
          dueDate: data.dueDate,
          itemKeys: data.itemKeys ?? [],
          lot: data.lot ?? null,
          createdById: tenant.userId,
          recipients: {
            create: data.supplierIds.map((supplierId) => ({ supplierId })),
          },
        },
        include: INCLUDE,
      });
      await tx.project.update({
        where: { id: data.projectId, companyId: tenant.companyId },
        data: { lastActivityAt: new Date() },
      });
      return created;
    });
    return toRecord(row);
  }

  async addRecipients(tenant: TenantContext, requestId: string, supplierIds: string[]): Promise<void> {
    const request = await this.prisma.priceRequest.findFirst({
      where: { id: requestId, companyId: tenant.companyId },
      select: { id: true },
    });
    if (!request) return;
    await this.prisma.priceRequestRecipient.createMany({
      data: supplierIds.map((supplierId) => ({
        priceRequestId: request.id,
        supplierId,
      })),
      skipDuplicates: true,
    });
  }

  async listByProject(tenant: TenantContext, projectId: string): Promise<PriceRequestRecord[]> {
    if (!isUuid(projectId)) return [];
    const rows = await this.prisma.priceRequest.findMany({
      where: { projectId, companyId: tenant.companyId },
      orderBy: { createdAt: "desc" },
      include: INCLUDE,
    });
    return rows.map(toRecord);
  }

  async findById(tenant: TenantContext, id: string): Promise<PriceRequestRecord | null> {
    if (!isUuid(id)) return null;
    const row = await this.prisma.priceRequest.findFirst({
      where: { id, companyId: tenant.companyId },
      include: INCLUDE,
    });
    return row ? toRecord(row) : null;
  }

  async findByRecipient(tenant: TenantContext, recipientId: string): Promise<PriceRequestRecord | null> {
    if (!isUuid(recipientId)) return null;
    const row = await this.prisma.priceRequest.findFirst({
      where: {
        companyId: tenant.companyId,
        recipients: { some: { id: recipientId } },
      },
      include: INCLUDE,
    });
    return row ? toRecord(row) : null;
  }

  async findByDocument(tenant: TenantContext, documentId: string): Promise<PriceRequestRecord | null> {
    if (!isUuid(documentId)) return null;
    const row = await this.prisma.priceRequest.findFirst({
      where: { companyId: tenant.companyId, recipients: { some: { documentId } } },
      include: INCLUDE,
    });
    return row ? toRecord(row) : null;
  }

  async setStatus(tenant: TenantContext, recipientId: string, status: RecipientStatus): Promise<void> {
    const maintenant = new Date();
    // L'INSTANTANÉ À L'ENVOI (Greg, 1er novembre 2026) : ce que l'artisan savait du négoce quand la demande est partie
    // (nom, e-mail, spécialités, articles envoyés), figé ; une fiche corrigée plus tard ne réécrit jamais l'histoire.
    const instantane =
      status === "sent"
        ? await this.prisma.priceRequestRecipient
            .findFirst({ where: { id: recipientId, priceRequest: { companyId: tenant.companyId } }, select: { supplier: { select: { name: true, email: true, specialites: true } }, priceRequest: { select: { itemKeys: true } } } })
            .then((r) => (r ? { nom: r.supplier.name, email: r.supplier.email, specialites: r.supplier.specialites, articles: r.priceRequest.itemKeys, le: maintenant.toISOString() } : null))
        : null;
    await this.prisma.priceRequestRecipient.updateMany({
      where: { id: recipientId, priceRequest: { companyId: tenant.companyId } },
      data: {
        status,
        ...(status === "sent" ? { sentAt: maintenant, ...(instantane ? { instantane } : {}) } : status === "to_send" ? { sentAt: null } : {}),
      },
    });
  }

  async setEtiquette(tenant: TenantContext, recipientId: string, etiquette: string): Promise<void> {
    await this.prisma.priceRequestRecipient.updateMany({ where: { id: recipientId, priceRequest: { companyId: tenant.companyId } }, data: { etiquette } });
  }

  async attachDocument(tenant: TenantContext, recipientId: string, documentId: string): Promise<void> {
    await this.prisma.priceRequestRecipient.updateMany({
      where: { id: recipientId, priceRequest: { companyId: tenant.companyId } },
      data: { documentId, status: "received" },
    });
  }

  async delete(tenant: TenantContext, id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    const { count } = await this.prisma.priceRequest.deleteMany({
      where: { id, companyId: tenant.companyId },
    });
    return count > 0;
  }

  async classify(tenant: TenantContext, id: string, retainedSupplierIds: string[] | null): Promise<void> {
    await this.prisma.priceRequest.updateMany({
      where: { id, companyId: tenant.companyId },
      data: retainedSupplierIds ? { classifiedAt: new Date(), retainedSupplierIds } : { classifiedAt: null, retainedSupplierIds: [] },
    });
  }

  async setOrderFeedback(tenant: TenantContext, id: string, feedback: OrderFeedback | null): Promise<void> {
    await this.prisma.priceRequest.updateMany({
      where: { id, companyId: tenant.companyId },
      data: { orderFeedback: feedback ? (feedback as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
  }

  async attachQuoteDetail(tenant: TenantContext): Promise<boolean> {
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { attachQuoteDetail: true } });
    return c?.attachQuoteDetail ?? true;
  }

  async setAttachQuoteDetail(tenant: TenantContext, value: boolean): Promise<void> {
    await this.prisma.company.update({ where: { id: tenant.companyId }, data: { attachQuoteDetail: value } });
  }

  async reglagesPdf(tenant: TenantContext): Promise<{ modele: string | null; couleur: string | null }> {
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { pdfModele: true, pdfCouleur: true } });
    return { modele: c?.pdfModele ?? null, couleur: c?.pdfCouleur ?? null };
  }

  async setReglagesPdf(tenant: TenantContext, r: { modele?: string | undefined; couleur?: string | undefined }): Promise<void> {
    await this.prisma.company.update({ where: { id: tenant.companyId }, data: { ...(r.modele !== undefined ? { pdfModele: r.modele } : {}), ...(r.couleur !== undefined ? { pdfCouleur: r.couleur } : {}) } });
  }
}
