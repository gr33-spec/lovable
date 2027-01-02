import { adresseNueEntrante, raisonPourAdmin, SEUIL_VOLUME_HEURE, volumeAnormal, type VerdictEntrant } from "@baticlair/domain";
import type { Alerter } from "../alerts/alerter.js";
import type { PrismaService } from "../database/prisma.service.js";
import type { AppLogger } from "../logging/logger.js";
import type { EmailRecu } from "./contact-entrant.js";

/**
 * LE JOURNAL DES E-MAILS ENTRANTS (Greg, 22 novembre 2026 : « rien n'est supprimé en silence ; tout ce qui est bloqué va
 * dans Indésirables et dans une liste admin, avec la raison ; alerte admin si une adresse reçoit un volume anormal »).
 * Chaque message reçu sur contact@ ou sur une adresse Mobiiz est noté avec son verdict ; au-delà de 30 messages dans
 * l'heure sur la même adresse, une alerte part à l'admin (une par sorte et par dix minutes, comme les autres).
 */
export class JournalEntrants {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerter: Alerter | null,
    private readonly logger: AppLogger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async noter(e: { adresse: string; companyId?: string | null; recu: Pick<EmailRecu, "from" | "subject" | "authentification">; verdict: VerdictEntrant; emailId: string | null }): Promise<string> {
    const adresse = adresseNueEntrante(e.adresse);
    const a = e.recu.authentification ?? null;
    const ligne = await this.prisma.emailEntrant.create({
      data: {
        adresse,
        companyId: e.companyId ?? null,
        de: e.recu.from.slice(0, 300),
        // RÈGLE CHANGÉE (2 janvier 2027, RGPD) : avant, l'objet de chaque e-mail reçu restait 12 mois dans ce journal technique, que
        // personne n'affiche → il n'y est plus écrit (le message, lui, est chez l'artisan). La colonne reste, vide.
        objet: "",
        suspect: e.verdict.suspect,
        raisons: e.verdict.raisons,
        piecesBloquees: e.verdict.piecesBloquees,
        spf: a?.spf ?? null,
        dkim: a?.dkim ?? null,
        dmarc: a?.dmarc ?? null,
        emailId: e.emailId,
        recuLe: this.now(),
      },
    });
    const depuis = new Date(this.now().getTime() - 3_600_000);
    const n = await this.prisma.emailEntrant.count({ where: { adresse, recuLe: { gte: depuis } } });
    if (volumeAnormal(n)) {
      this.logger.warn({ adresse, n }, "e-mails entrants : volume anormal");
      this.alerter?.alert("email_entrant", `Volume anormal : ${n} e-mails reçus en une heure sur ${adresse} (seuil : ${SEUIL_VOLUME_HEURE}). Voir Admin › E-mails bloqués.`);
    }
    return ligne.id;
  }

  /** Relie la ligne du journal à la copie rangée chez l'artisan (débloquer, supprimer sans ouvrir). */
  async relier(id: string, emailRecuId: string): Promise<void> {
    await this.prisma.emailEntrant.update({ where: { id }, data: { emailRecuId } });
  }

  /**
   * La liste de l'admin : les messages suspects, du plus récent au plus ancien. RÈGLE CHANGÉE (Greg, 24 décembre 2026) :
   * avant, l'objet, le nom des pièces bloquées et, avec un motif, le contenu → l'expéditeur, l'adresse visée, la date et la
   * raison du blocage, rien d'autre. `chezArtisan` : une copie attend dans le dossier « Bloqués » d'un artisan (débloquable).
   */
  async suspects(take = 200) {
    const liste = await this.prisma.emailEntrant.findMany({ where: { suspect: true }, orderBy: { recuLe: "desc" }, take, select: { id: true, adresse: true, de: true, raisons: true, spf: true, dkim: true, dmarc: true, recuLe: true, emailRecuId: true } });
    // Le nom d'une pièce jointe est du contenu : l'admin lit « Pièce jointe dangereuse », jamais son nom.
    return liste.map((m) => ({ id: m.id, adresse: m.adresse, de: m.de, raisons: m.raisons.map(raisonPourAdmin), spf: m.spf, dkim: m.dkim, dmarc: m.dmarc, recuLe: m.recuLe.toISOString(), chezArtisan: !!m.emailRecuId }));
  }

  /** Débloquer sans ouvrir : la copie de l'artisan sort de « Bloqués » vers ses Reçus ; la ligne quitte la liste. */
  async debloquer(id: string): Promise<boolean> {
    const m = await this.prisma.emailEntrant.findFirst({ where: { id, suspect: true }, select: { emailRecuId: true } });
    if (!m?.emailRecuId) return false;
    await this.prisma.$transaction([
      this.prisma.emailRecuArtisan.updateMany({ where: { id: m.emailRecuId, indesirable: true }, data: { indesirable: false, indesirablePar: null } }),
      this.prisma.emailEntrant.update({ where: { id }, data: { suspect: false } }),
    ]);
    return true;
  }

  /** Supprimer sans ouvrir : la copie de l'artisan (encore bloquée) et la ligne du journal. */
  async supprimer(id: string): Promise<boolean> {
    const m = await this.prisma.emailEntrant.findFirst({ where: { id, suspect: true }, select: { emailRecuId: true } });
    if (!m) return false;
    await this.prisma.$transaction([
      ...(m.emailRecuId ? [this.prisma.emailRecuArtisan.deleteMany({ where: { id: m.emailRecuId, indesirable: true, indesirablePar: "mobiiz" } })] : []),
      this.prisma.emailEntrant.delete({ where: { id } }),
    ]);
    return true;
  }
}
