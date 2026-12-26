import { FIXATIONS_DU_BOIS_DEPART, fixationsValides, reglerLesFixationsDuBois, type FixationDuBois } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "fixations_du_bois";
const CACHE_MS = 15_000;

/**
 * LA TABLE DES POINTES, RÉGLÉE DANS L'ADMIN (Greg, 26 décembre 2026 : « une table des fixations dans la base de référence,
 * modifiable par l'admin »). Le choix vit en base (`parametre_groupe`) et s'applique sans redéploiement, en quinze secondes ; tant
 * que rien n'est réglé, ou si le réglage est illisible, la table de départ du moteur. Posée juste avant chaque calcul.
 */
export class ReglageFixations {
  private lu = 0;

  constructor(private readonly prisma: PrismaService) {}

  private async choix(): Promise<FixationDuBois[] | null> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
    return p ? fixationsValides((p.valeur as { table?: unknown } | null)?.table) : null;
  }

  /** La table en service posée dans le moteur. Jamais une erreur : une base en panne garde la dernière table. */
  async poser(): Promise<void> {
    if (Date.now() - this.lu < CACHE_MS) return;
    await this.choix()
      .then((t) => {
        reglerLesFixationsDuBois(t);
        this.lu = Date.now();
      })
      .catch(() => undefined);
  }

  async etat(): Promise<{ table: readonly FixationDuBois[]; source: "admin" | "defaut" }> {
    const t = await this.choix();
    return { table: t ?? FIXATIONS_DU_BOIS_DEPART, source: t ? "admin" : "defaut" };
  }

  async regler(table: FixationDuBois[]): Promise<{ table: readonly FixationDuBois[]; source: "admin" }> {
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur: { table } as never }, update: { valeur: { table } as never } });
    reglerLesFixationsDuBois(table);
    this.lu = Date.now();
    return { table, source: "admin" };
  }
}
