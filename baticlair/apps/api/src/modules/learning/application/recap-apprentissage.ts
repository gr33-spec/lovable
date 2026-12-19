import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import type { AppLogger } from "../../../platform/logging/logger.js";
import { phraseAdmin } from "./habitudes.service.js";

const CLE = "recap_apprentissage";
export const RECAP_INTERVALLE_MS = 24 * 3_600_000;

interface Etat {
  dernierEnvoi?: string | null;
  /** Les règles déjà annoncées (encore à valider) : jamais annoncées deux fois. */
  annoncees?: string[];
}

/**
 * LE RÉCAPITULATIF DE L'APPRENTISSAGE (Greg, 5 décembre 2026 : « Quand une nouvelle règle attend ma validation dans Admin ›
 * Pilotage › Apprentissage, envoie-moi un e-mail […]. Un récapitulatif par jour au maximum, pas un e-mail par règle. »).
 * Ne touche à aucune règle : il lit seulement les règles globales « proposées » et prévient l'adresse des alertes (admin ›
 * Réglages). Déclenché quand une règle est proposée et par la tâche du soir ; au plus un e-mail par 24 heures, et seulement
 * s'il y a une règle pas encore annoncée. Les règles proposées pendant les 24 heures partent dans le récapitulatif suivant.
 */
export class RecapApprentissage {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: TransactionalEmailSender,
    private readonly destinataire: () => Promise<string | null>,
    private readonly webAppUrl: string,
    private readonly logger: AppLogger | null = null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Envoie le récapitulatif s'il est dû. Rend le nombre de règles annoncées (0 : rien n'est parti). Jamais une erreur. */
  async envoyerSiDu(): Promise<number> {
    try {
      return await this.envoyer();
    } catch (err) {
      this.logger?.warn({ err }, "récapitulatif de l'apprentissage non envoyé");
      return 0;
    }
  }

  private async envoyer(): Promise<number> {
    const maintenant = this.now();
    // Sous verrou : deux réponses notées au même instant ne font jamais deux e-mails.
    const reserve = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CLE}))`;
      const p = await tx.parametreGroupe.findUnique({ where: { cle: CLE } });
      const avant = ((p?.valeur as Etat | null) ?? {}) as Etat;
      if (avant.dernierEnvoi && maintenant.getTime() - new Date(avant.dernierEnvoi).getTime() < RECAP_INTERVALLE_MS) return null;
      const proposees = await tx.regleApprise.findMany({ where: { portee: "global", statut: "proposee" }, orderBy: { createdAt: "asc" } });
      const deja = new Set(avant.annoncees ?? []);
      const nouvelles = proposees.filter((r) => !deja.has(r.id));
      if (nouvelles.length === 0) return null;
      // Seules les règles encore à valider restent dans la liste : elle ne grossit jamais.
      const apres: Etat = { dernierEnvoi: maintenant.toISOString(), annoncees: proposees.map((r) => r.id) };
      await tx.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur: apres as object }, update: { valeur: apres as object } });
      return { avant, nouvelles, enAttente: proposees.length };
    });
    if (!reserve) return 0;
    const to = await this.destinataire();
    try {
      if (!to) throw new Error("aucune adresse d'alerte");
      await this.emails.send({ to, ...recapEmail(reserve.nouvelles.map(phraseAdmin), reserve.enAttente, this.webAppUrl), mustDeliver: true });
    } catch (err) {
      // Pas parti : l'état d'avant revient, le prochain déclenchement réessaie.
      const valeur = JSON.parse(JSON.stringify(reserve.avant)) as object;
      await this.prisma.parametreGroupe.update({ where: { cle: CLE }, data: { valeur } }).catch(() => undefined);
      throw err;
    }
    return reserve.nouvelles.length;
  }
}

/** L'e-mail : la ou les règles nouvelles en une phrase chacune, le lien vers l'admin. */
export function recapEmail(regles: readonly { phrase: string; metier: string; artisans: number }[], enAttente: number, webAppUrl: string): { subject: string; text: string } {
  const n = regles.length;
  const subject = n === 1 ? "Une nouvelle règle attend ta validation" : `${n} nouvelles règles attendent ta validation`;
  const autres = enAttente - n;
  const text = [
    "Bonjour,",
    "",
    n === 1 ? "Une nouvelle règle attend ta validation dans Admin › Pilotage › Apprentissage :" : `${n} nouvelles règles attendent ta validation dans Admin › Pilotage › Apprentissage :`,
    "",
    ...regles.map((r) => `- ${r.phrase} (${r.metier}, ${r.artisans} ${r.artisans > 1 ? "artisans" : "artisan"})`),
    ...(autres > 0 ? ["", `${autres === 1 ? "Une autre règle attend" : `${autres} autres règles attendent`} toujours ta décision.`] : []),
    "",
    "Pour valider ou refuser :",
    `${webAppUrl}/admin/pilotage#apprentissage`,
    "",
    "Rien ne s'applique sans ta validation. Tu reçois au plus un récapitulatif par jour.",
  ].join("\n");
  return { subject, text };
}
