import { suiviDuChantier, type Suivi } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import type { ReviewedTakeoff } from "../../takeoff/index.js";

const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/**
 * LE SUIVI FAÇON COLIS (nouveau cap du 22 octobre 2026) : « sur chaque chantier : Liste prête → Prix demandés → Prix
 * reçus → Commandé, avec une phrase sur ce qui se passe et quoi faire ». Lu dans la base, sans IA : la liste du chantier,
 * ses demandes de prix aux négoces, les devis reçus, la commande.
 */
export class SuiviService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviewed: (tenant: TenantContext, takeoffId: string) => Promise<ReviewedTakeoff>,
  ) {}

  async suivi(tenant: TenantContext, projectId: string): Promise<Suivi> {
    if (!isUuid(projectId)) throw notFound("Project");
    const project = await this.prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { id: true } });
    if (!project) throw notFound("Project");
    const takeoff = await this.prisma.takeoff.findFirst({ where: { projectId, companyId: tenant.companyId }, orderBy: { createdAt: "desc" }, select: { id: true, calculatedAt: true, status: true } });
    let liste = false;
    // Plan « finition », bloc 5 : avant « Calculer ma liste », la liste n'est pas prête (le suivi cochait « Liste prête »
    // au-dessus des questions). Une liste validée avant que le calcul soit daté compte comme calculée.
    const questions = !!takeoff && !takeoff.calculatedAt && takeoff.status !== "validated";
    let lignesARegler = 0;
    if (takeoff) {
      const r = await this.reviewed(tenant, takeoff.id).catch(() => null);
      const rows = r ? r.purchase.screen.groups.flatMap((g) => g.rows) : [];
      liste = !questions && rows.length > 0;
      lignesARegler = rows.filter((row) => row.status === "check").length;
    }
    // L'envoi seul : chaque négoce à qui la demande est partie, et les devis reçus (déposés ou lus).
    const demandesSeul = await this.prisma.priceRequest.findMany({
      where: { projectId, companyId: tenant.companyId },
      select: { classifiedAt: true, retainedSupplierIds: true, orderFeedback: true, regleLe: true, recipients: { select: { status: true, documentId: true } } },
    });
    const envoyes = demandesSeul.flatMap((d) => d.recipients).filter((x) => x.status === "sent" || x.status === "received" || x.documentId);
    const recus = envoyes.filter((x) => x.documentId || x.status === "received");
    const offres = recus.length
      ? await this.prisma.supplierOffer.findMany({ where: { companyId: tenant.companyId, documentId: { in: recus.map((x) => x.documentId).filter((id): id is string => !!id) } }, select: { totalHT: true } })
      : [];
    const totaux = offres.map((o) => Number((o.totalHT ?? "").replace(",", "."))).filter((n) => Number.isFinite(n) && n > 0);
    const commande = demandesSeul.some((d) => d.orderFeedback !== null || (d.classifiedAt !== null && d.retainedSupplierIds.length > 0));
    const regle = demandesSeul.length > 0 && demandesSeul.every((d) => d.regleLe !== null);
    const meilleur = totaux.length ? `${euros(Math.min(...totaux))} HT` : null;
    return suiviDuChantier({ liste, questions, lignesARegler, demandes: envoyes.length, devis: recus.length, commande, regle, meilleur });
  }

  /**
   * « C'EST RÉGLÉ » DEPUIS LE CHANTIER (Greg, 26 décembre 2026) : dès qu'un devis est arrivé, l'artisan qui a commandé par
   * téléphone, ou qui abandonne, termine le chantier d'un toucher (avant : seulement 7 jours après, par le rappel de suivi).
   * Toutes les demandes du chantier passent « réglées » ; rien n'est envoyé à personne.
   */
  async regler(tenant: TenantContext, projectId: string): Promise<Suivi> {
    assertCanWrite(tenant);
    if (!isUuid(projectId)) throw notFound("Project");
    const project = await this.prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { id: true } });
    if (!project) throw notFound("Project");
    await this.prisma.priceRequest.updateMany({ where: { projectId, companyId: tenant.companyId, regleLe: null }, data: { regleLe: new Date() } });
    return this.suivi(tenant, projectId);
  }
}
