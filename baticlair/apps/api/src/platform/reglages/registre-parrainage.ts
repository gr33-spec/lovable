import {
  phraseRecompense,
  programmeParrainageOuvert,
  REGLAGE_PARRAINAGE_DEFAUT,
  reglageParrainageLu,
  type ReglageParrainage,
} from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

/** Un paiement Stripe confirmé, tel que la facture d'abonnement l'a enregistré. */
export type PaiementConfirme = {
  companyId: string;
  /** La facture Stripe (in_…) : un même paiement n'est jamais noté deux fois. */
  ref: string;
  formule: string | null;
  periodicite: "mensuel" | "annuel" | null;
  tarif: string | null;
  htCentimes: number | null;
  ttcCentimes: number;
  le: Date;
};

/** Un paiement rendu par Stripe (`charge.refunded`) : le total rendu sur ce paiement à ce jour. */
export type RemboursementConfirme = {
  companyId: string;
  /** Le paiement (ch_…) : un remboursement partiel suivi d'un autre met la même ligne à jour. */
  ref: string;
  refFacture: string | null;
  totalRenduCentimes: number;
  le: Date;
};

/**
 * LE REGISTRE ET LE RÉGLAGE DU PARRAINAGE (Greg, 29 novembre 2026). Le registre est un journal : il note les paiements
 * Stripe confirmés d'un filleul et ses remboursements, avec la version du réglage du jour. Il ne calcule, n'affiche à un
 * artisan, n'envoie ni ne verse RIEN, programme ouvert ou fermé : la récompense sera codée à l'ouverture, sur ce journal.
 * Une entreprise sans parrain n'écrit rien. Jamais une erreur vers le paiement : l'appelant l'attrape et la signale.
 */
export class RegistreParrainage {
  constructor(private readonly prisma: PrismaService) {}

  /** Le réglage en service (la dernière version), ou le défaut : programme FERMÉ. */
  async reglage(): Promise<{ version: number | null; reglage: ReglageParrainage; le: string | null; auteur: string | null }> {
    const v = await this.prisma.parrainageReglage.findFirst({ orderBy: { version: "desc" } });
    if (!v) return { version: null, reglage: REGLAGE_PARRAINAGE_DEFAUT, le: null, auteur: null };
    return { version: v.version, reglage: reglageParrainageLu(v.valeur), le: v.createdAt.toISOString(), auteur: v.auteur };
  }

  /** Enregistrer un réglage (déjà vérifié) : une nouvelle version, les anciennes restent telles quelles. */
  async regler(r: ReglageParrainage, auteur: string | null) {
    const v = await this.prisma.parrainageReglage.create({ data: { valeur: r as object, auteur } });
    return { version: v.version, reglage: r, le: v.createdAt.toISOString(), auteur };
  }

  async ouvert(): Promise<boolean> {
    return programmeParrainageOuvert((await this.reglage()).reglage);
  }

  private async invitationDe(companyId: string) {
    return this.prisma.invitationSuivi.findUnique({ where: { inviteId: companyId }, select: { id: true } });
  }

  /** Un paiement confirmé : noté une fois, avec son rang chez le filleul. Sans parrain : rien. */
  async noterPaiement(p: PaiementConfirme): Promise<{ note: boolean }> {
    const inv = await this.invitationDe(p.companyId);
    if (!inv) return { note: false };
    if (await this.prisma.parrainagePaiement.findUnique({ where: { refExterne: p.ref }, select: { id: true } })) return { note: false };
    const { version, reglage } = await this.reglage();
    const avant = await this.prisma.parrainagePaiement.count({ where: { invitationId: inv.id, nature: "paiement" } });
    try {
      await this.prisma.parrainagePaiement.create({
        data: {
          invitationId: inv.id,
          nature: "paiement",
          rang: avant + 1,
          formule: p.formule,
          periodicite: p.periodicite,
          tarif: p.tarif,
          montantHtCentimes: p.htCentimes,
          montantTtcCentimes: p.ttcCentimes,
          refExterne: p.ref,
          survenuLe: p.le,
          reglageVersion: version,
          programmeOuvert: programmeParrainageOuvert(reglage),
        },
      });
    } catch (e) {
      // Deux livraisons du même événement au même instant : la seconde trouve la ligne déjà là (clé unique).
      if ((e as { code?: string }).code === "P2002") return { note: false };
      throw e;
    }
    return { note: true };
  }

  /** Un remboursement confirmé : une ligne par paiement rendu, mise à jour quand Stripe rend encore. Sans parrain : rien. */
  async noterRemboursement(r: RemboursementConfirme): Promise<{ note: boolean }> {
    const inv = await this.invitationDe(r.companyId);
    if (!inv || r.totalRenduCentimes <= 0) return { note: false };
    const { version, reglage } = await this.reglage();
    const ref = `remboursement:${r.ref}`;
    await this.prisma.parrainagePaiement.upsert({
      where: { refExterne: ref },
      create: {
        invitationId: inv.id,
        nature: "remboursement",
        montantTtcCentimes: r.totalRenduCentimes,
        refExterne: ref,
        refFacture: r.refFacture,
        survenuLe: r.le,
        reglageVersion: version,
        programmeOuvert: programmeParrainageOuvert(reglage),
      },
      update: { montantTtcCentimes: r.totalRenduCentimes, survenuLe: r.le, ...(r.refFacture ? { refFacture: r.refFacture } : {}) },
    });
    return { note: true };
  }

  /** La page admin « Parrainage » : le réglage, ses versions, et le registre en chiffres et en lignes (les plus récentes). */
  async vueAdmin() {
    const [enService, versions, lignes, filleuls, payants] = await Promise.all([
      this.reglage(),
      this.prisma.parrainageReglage.findMany({ orderBy: { version: "desc" }, take: 20 }),
      this.prisma.parrainagePaiement.findMany({
        orderBy: { survenuLe: "desc" },
        take: 100,
        select: {
          nature: true,
          rang: true,
          formule: true,
          periodicite: true,
          tarif: true,
          montantHtCentimes: true,
          montantTtcCentimes: true,
          survenuLe: true,
          reglageVersion: true,
          programmeOuvert: true,
          invitation: { select: { inviteur: { select: { name: true } }, invite: { select: { name: true } } } },
        },
      }),
      this.prisma.invitationSuivi.count(),
      this.prisma.invitationSuivi.count({ where: { paiements: { some: { nature: "paiement" } } } }),
    ]);
    const nom = (n: string | null | undefined) => (n && n.trim() ? n : "Entreprise sans nom");
    return {
      ...enService,
      phrase: phraseRecompense(enService.reglage),
      versions: versions.map((v) => ({ version: v.version, le: v.createdAt.toISOString(), auteur: v.auteur, ouvert: programmeParrainageOuvert(reglageParrainageLu(v.valeur)), phrase: phraseRecompense(reglageParrainageLu(v.valeur)) })),
      chiffres: { filleuls, filleulsPayants: payants },
      registre: lignes.map((l) => ({
        nature: l.nature,
        rang: l.rang,
        formule: l.formule,
        periodicite: l.periodicite,
        tarif: l.tarif,
        htCentimes: l.montantHtCentimes,
        ttcCentimes: l.montantTtcCentimes,
        le: l.survenuLe.toISOString(),
        reglageVersion: l.reglageVersion,
        programmeOuvert: l.programmeOuvert,
        parrain: nom(l.invitation.inviteur.name),
        filleul: nom(l.invitation.invite.name),
      })),
    };
  }
}
