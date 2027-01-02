import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { DomainError, notFound } from "../../../platform/errors/domain-error.js";
import { PHRASE_EMAIL_POUR_ENVOYER } from "../../../platform/cycle/apres-confirmation-email.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import { assertCanWrite, type MembershipRole, type TenantContext } from "../../tenancy/index.js";
import type { PriceRequestsService } from "./price-requests.service.js";

/** Au-delà, une demande oubliée ne part plus toute seule : la liste a pu changer. */
const ATTENTE_MAX_JOURS = 7;
/** Le lien repart au plus toutes les dix minutes quand l'artisan retouche « Envoyer ». */
const LIEN_MINUTES = 10;

/**
 * « CONFIRME TON E-MAIL POUR ENVOYER » (Greg, 26 décembre 2026) : l'artisan prépare tout sans rien confirmer ; à l'envoi, sa
 * demande attend, un lien part à son adresse, et dès qu'il l'ouvre la demande part toute seule, une seule fois.
 */
export class EnvoisEnAttente {
  constructor(
    private readonly prisma: PrismaService,
    private readonly demandes: PriceRequestsService,
    private readonly lien: (email: string, projectId: string) => Promise<unknown>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private filtre(companyId: string) {
    return { status: "to_send" as const, attendEmailLe: { gt: new Date(this.now().getTime() - ATTENTE_MAX_JOURS * 86_400_000) }, priceRequest: { companyId } };
  }

  /** « Envoyer » sans e-mail confirmé : toute la demande attend, le lien part. Rend le refus à dire à l'écran. */
  async mettre(tenant: TenantContext, recipientId: string, email: string): Promise<DomainError> {
    assertCanWrite(tenant);
    const r = await this.prisma.priceRequestRecipient.findFirst({ where: { id: recipientId, priceRequest: { companyId: tenant.companyId } }, select: { priceRequestId: true, priceRequest: { select: { projectId: true } } } }).catch(() => null);
    if (!r) throw notFound("PriceRequestRecipient");
    const dernier = await this.prisma.priceRequestRecipient.findFirst({ where: { attendEmailLe: { not: null }, priceRequest: { companyId: tenant.companyId } }, orderBy: { attendEmailLe: "desc" }, select: { attendEmailLe: true } });
    const maintenant = this.now();
    await this.prisma.priceRequestRecipient.updateMany({ where: { priceRequestId: r.priceRequestId, status: "to_send", attendEmailLe: null }, data: { attendEmailLe: maintenant } });
    if (!dernier?.attendEmailLe || maintenant.getTime() - dernier.attendEmailLe.getTime() > LIEN_MINUTES * 60_000) await this.lien(email, r.priceRequest.projectId).catch(() => undefined);
    return new DomainError("forbidden", "Email not confirmed", { reason: "email_a_confirmer", phrase: PHRASE_EMAIL_POUR_ENVOYER });
  }

  async etat(tenant: TenantContext, confirme: boolean): Promise<{ confirme: boolean; enAttente: number; projectId: string | null; rates: number }> {
    const xs = await this.prisma.priceRequestRecipient.findMany({ where: this.filtre(tenant.companyId), select: { priceRequest: { select: { projectId: true } } }, orderBy: { attendEmailLe: "desc" } });
    // Un envoi raté pendant la confirmation : l'écran ne doit pas dire « ta demande est partie ».
    const rates = confirme && !xs.length ? await this.prisma.alerteCourte.count({ where: { companyId: tenant.companyId, cle: { startsWith: "envoi-attente:" }, createdAt: { gt: new Date(this.now().getTime() - 3_600_000) } } }) : 0;
    return { confirme, enAttente: xs.length, projectId: xs[0]?.priceRequest.projectId ?? null, rates };
  }

  async renvoyerLeLien(tenant: TenantContext, email: string): Promise<{ envoye: true }> {
    const { projectId } = await this.etat(tenant, false);
    await this.lien(email, projectId ?? "");
    return { envoye: true };
  }

  /** Fait partir ce qui attend. Appelé par la confirmation, et par l'écran si elle n'a pas pu le faire ; jamais en double. */
  async partir(tenant: TenantContext): Promise<{ partis: number; rates: number }> {
    const xs = await this.prisma.priceRequestRecipient.findMany({ where: this.filtre(tenant.companyId), select: { id: true, supplier: { select: { name: true } }, priceRequest: { select: { projectId: true } } }, orderBy: { createdAt: "asc" } });
    let partis = 0;
    let rates = 0;
    for (const x of xs) {
      try {
        await this.demandes.send(tenant, x.id);
        partis++;
      } catch {
        rates++;
        await ecrireAlerte(this.prisma, tenant.companyId, { categorie: "prix", genre: "action", titre: "Une demande n'est pas partie", detail: `Renvoie-la à ${x.supplier.name}`.slice(0, 120), action: "Ouvrir", href: `/chantiers/${x.priceRequest.projectId}`, cle: `envoi-attente:${x.id}` }).catch(() => false);
      }
      await this.prisma.priceRequestRecipient.update({ where: { id: x.id }, data: { attendEmailLe: null } }).catch(() => undefined);
    }
    return { partis, rates };
  }

  /** L'adresse vient d'être confirmée : ce qui attend dans chacune de ses entreprises part. */
  async apresConfirmation(userId: string): Promise<void> {
    const ms = await this.prisma.membership.findMany({ where: { userId }, select: { role: true, companyId: true, company: { select: { trades: true } } } });
    for (const m of ms) if (m.role !== "viewer") await this.partir({ companyId: m.companyId, userId, role: m.role as MembershipRole, trades: m.company.trades });
  }
}
