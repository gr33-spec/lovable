import type { PrismaService } from "../database/prisma.service.js";

const CLE = "assistant_ia_actif";
const CACHE_MS = 15_000;

/**
 * L'INTERRUPTEUR D'URGENCE DE L'ASSISTANT IA (Greg, 7 décembre 2026 : « allumé par défaut, en prod comme sur le test ;
 * un interrupteur dans l'admin pour l'éteindre, panne IA ou coûts »). Le choix de l'admin vit en base (`parametre_groupe`)
 * et s'applique sans redéploiement (quinze secondes au plus, le temps du cache de chaque serveur). Tant que l'admin n'a rien
 * choisi, `ASSISTANT_IA` fait foi (allumé si absent). Éteint : le code seul répond (assistant, fiche chantier, cerveau,
 * « Pose ta question »), rien n'est dépensé, et une photo de chantier reçoit la même phrase (filet de sécurité de l'écran).
 */
export class ReglageAssistantIa {
  private cache: { le: number; actif: boolean } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly parDefaut: boolean,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async choix(): Promise<boolean | null> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
    const v = (p?.valeur as { actif?: unknown } | null)?.actif;
    return typeof v === "boolean" ? v : null;
  }

  /** L'assistant est-il allumé maintenant ? Jamais une erreur : une base en panne garde la dernière valeur, sinon le défaut. */
  async actif(): Promise<boolean> {
    const t = this.now().getTime();
    if (this.cache && t - this.cache.le < CACHE_MS) return this.cache.actif;
    const actif = await this.choix()
      .then((c) => c ?? this.parDefaut)
      .catch(() => this.cache?.actif ?? this.parDefaut);
    this.cache = { le: t, actif };
    return actif;
  }

  async etat(): Promise<{ actif: boolean; source: "admin" | "defaut" }> {
    const c = await this.choix();
    return { actif: c ?? this.parDefaut, source: c === null ? "defaut" : "admin" };
  }

  async regler(actif: boolean): Promise<{ actif: boolean; source: "admin" }> {
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur: { actif } }, update: { valeur: { actif } } });
    this.cache = { le: this.now().getTime(), actif };
    return { actif, source: "admin" };
  }
}
