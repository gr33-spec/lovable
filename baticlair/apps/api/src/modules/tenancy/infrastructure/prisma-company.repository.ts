import { randomBytes } from "node:crypto";
import { codeInvitationDe } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { logoDeMobiiz } from "../../../platform/images/logo-mobiiz.js";
import { exigerNumeroInchange } from "../../../platform/sms/numero-valide.js";
import type { CompanyMembershipView, CompanyProfile, CompanyRepository } from "../application/company.repository.js";

export class PrismaCompanyRepository implements CompanyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async profile(companyId: string): Promise<CompanyProfile | null> {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true, address: true, siret: true, phone: true, contactEmail: true, logoType: true, logoMobiiz: true },
    });
    if (!c) return null;
    // Le logo de Mobiiz n'est jamais celui de l'entreprise (Greg, 6 décembre 2026) : il ne compte pas, et le profil le dit.
    const mobiiz = !!c.logoType && (await logoDeMobiiz(this.prisma, companyId, c.logoMobiiz));
    return { name: c.name, address: c.address, siret: c.siret, phone: c.phone, email: c.contactEmail, hasLogo: !!c.logoType && !mobiiz, ...(mobiiz ? { logoMobiiz: true } : {}) };
  }

  async setProfile(companyId: string, p: Omit<CompanyProfile, "hasLogo" | "logoMobiiz">): Promise<void> {
    // Greg, 14 novembre 2026 (un seul compte par SIRET vérifié) : un SIRET qui change n'est plus « vérifié » ; il se
    // revérifie (avant : on pouvait vérifier son SIRET, puis en écrire un autre et rester « Entreprise vérifiée »).
    const avant = await this.prisma.company.findUnique({ where: { id: companyId }, select: { siret: true, phone: true } });
    if ((avant?.phone ?? null) !== (p.phone ?? null)) await exigerNumeroInchange(this.prisma, companyId, p.phone);
    const change = (avant?.siret ?? null) !== (p.siret ?? null);
    await this.prisma.company.update({
      where: { id: companyId },
      data: { name: p.name, address: p.address, siret: p.siret, phone: p.phone, contactEmail: p.email, ...(change ? { siretVerifieLe: null } : {}) },
    });
  }

  async logo(companyId: string): Promise<{ bytes: Uint8Array; type: string } | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { logo: true, logoType: true } });
    return c?.logo && c.logoType ? { bytes: new Uint8Array(c.logo), type: c.logoType } : null;
  }

  async setLogo(companyId: string, logo: { bytes: Uint8Array; type: string } | null): Promise<void> {
    await this.prisma.company.update({
      where: { id: companyId },
      data: logo ? { logo: Buffer.from(logo.bytes), logoType: logo.type, logoMobiiz: false } : { logo: null, logoType: null, logoMobiiz: null },
    });
  }

  async createWithOwner(name: string, ownerUserId: string, trades: string[], departement: string | null = null, extra: { phone: string | null; parcoursInscription: string | null } = { phone: null, parcoursInscription: null }): Promise<CompanyMembershipView> {
    const company = await this.prisma.company.create({
      data: { name, trades, departement, phone: extra.phone, parcoursInscription: extra.parcoursInscription, memberships: { create: { userId: ownerUserId, role: "owner" } } },
    });
    // LE CODE DE PARRAINAGE DÈS L'INSCRIPTION (Greg, 29 novembre 2026), affiché nulle part de plus. Un échec (code déjà pris,
    // très rare) ne bloque jamais l'inscription : le code se crée alors à la première demande, comme avant.
    await this.prisma.invitationArtisan.create({ data: { companyId: company.id, code: codeInvitationDe(randomBytes(10)) } }).catch(() => undefined);
    return { companyId: company.id, companyName: company.name, role: "owner", trades: company.trades };
  }

  async setDepartement(companyId: string, departement: string): Promise<void> {
    await this.prisma.company.update({ where: { id: companyId }, data: { departement } });
  }

  async setTrades(companyId: string, trades: string[]): Promise<void> {
    await this.prisma.company.update({ where: { id: companyId }, data: { trades } });
  }

  async listMembershipsOfUser(userId: string): Promise<CompanyMembershipView[]> {
    const rows = await this.prisma.membership.findMany({
      where: { userId },
      include: { company: { select: { name: true, trades: true, prenom: true } } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => ({ companyId: m.companyId, companyName: m.company.name, role: m.role, trades: m.company.trades, prenom: m.company.prenom }));
  }

  async findMembership(userId: string, companyId: string): Promise<CompanyMembershipView | null> {
    const m = await this.prisma.membership.findUnique({
      where: { companyId_userId: { companyId, userId } },
      include: { company: { select: { name: true, trades: true, prenom: true } } },
    });
    return m ? { companyId: m.companyId, companyName: m.company.name, role: m.role, trades: m.company.trades, prenom: m.company.prenom } : null;
  }
}
