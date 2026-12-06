import { quantiteDuBesoin as quantiteDuBesoinV1 } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import { isUuid } from "../../../platform/validation/ids.js";
import type { ReviewedTakeoff } from "../../takeoff/index.js";
import type { TenantContext } from "../../tenancy/index.js";

/**
 * TOUTES les lignes à acheter de la liste, même vagues ou à régler (elles s'affichent « À préciser », jamais cachées) ;
 * la quantité et l'unité de la commande quand elles sont sûres. Le tri d'après le catalogue actif se fait ensuite.
 */
export async function toutesLesLignes(
  prisma: PrismaService,
  reviewed: (tenant: TenantContext, takeoffId: string) => Promise<ReviewedTakeoff>,
  tenant: TenantContext,
  projectId: string,
): Promise<{ key: string; designation: string; quantite: number | null; unite: string; aRegler: boolean }[]> {
  if (!isUuid(projectId)) throw notFound("Project");
  const project = await prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { id: true } });
  if (!project) throw notFound("Project");
  const takeoff = await prisma.takeoff.findFirst({ where: { projectId, companyId: tenant.companyId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (!takeoff) return [];
  const r = await reviewed(tenant, takeoff.id);
  const aAcheter = r.purchase.toBuy.map((item) => {
    const aRegler = item.state !== "ready" || (item.waitsOn?.length ?? 0) > 0 || (item.toConfirm?.length ?? 0) > 0;
    const q = quantiteDuBesoinV1(item.order, item.quantity);
    return { key: item.key, designation: item.label, quantite: q ? Number(q.quantite) : null, unite: q?.unite ?? item.order?.unit ?? "", aRegler };
  });
  // Les lignes « à faire chiffrer » (gris) aussi : jamais une ligne qui disparaît.
  const aChiffrer = r.purchase.toQuote.map((item) => ({ key: `quote:${item.key}`, designation: item.label, quantite: null, unite: "", aRegler: false }));
  return [...aAcheter, ...aChiffrer];
}
