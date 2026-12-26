import { METIERS_CATALOGUE, METIERS_TOUJOURS_OUVERTS, type MetierCatalogue, type MetiersOuverts } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "metiers_ouverts";
const CACHE_MS = 15_000;

/**
 * LES MÉTIERS OUVERTS, RÉGLÉS DANS L'ADMIN (Greg, 8 décembre 2026 : « Couverture seule au lancement ; les autres restent
 * dans le code, fermés, et s'ouvrent depuis l'admin »). Le choix de l'admin vit en base (`parametre_groupe`) et s'applique
 * sans redéploiement (quinze secondes au plus, le temps du cache). Tant que l'admin n'a rien choisi, `METIERS_OUVERTS_DEPART`
 * fait foi (sans réglage : Couverture et Zinguerie). Jamais une application sans métier : la couverture et sa zinguerie restent ouvertes.
 */
export class ReglageMetiers {
  private cache: { le: number; ouverts: MetiersOuverts } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly parDefaut: MetiersOuverts,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async choix(): Promise<MetiersOuverts | null> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
    const v = (p?.valeur as { ouverts?: unknown } | null)?.ouverts;
    if (v === "tous") return "tous";
    if (!Array.isArray(v)) return null;
    const codes = v.filter((x): x is MetierCatalogue => typeof x === "string" && (METIERS_CATALOGUE as readonly string[]).includes(x));
    return codes.length ? codes : null;
  }

  /** Les métiers ouverts maintenant. Jamais une erreur : une base en panne garde la dernière valeur, sinon le défaut. */
  async ouverts(): Promise<MetiersOuverts> {
    const t = this.now().getTime();
    if (this.cache && t - this.cache.le < CACHE_MS) return this.cache.ouverts;
    const ouverts = await this.choix()
      .then((c) => c ?? this.parDefaut)
      .catch(() => this.cache?.ouverts ?? this.parDefaut);
    this.cache = { le: t, ouverts };
    return ouverts;
  }

  /** La dernière valeur connue, sans attendre (et relue en tâche de fond quand elle a vieilli). */
  dernier(): MetiersOuverts {
    if (!this.cache || this.now().getTime() - this.cache.le >= CACHE_MS) void this.ouverts();
    return this.cache?.ouverts ?? this.parDefaut;
  }

  async etat(): Promise<{ ouverts: MetiersOuverts; source: "admin" | "defaut"; metiers: readonly MetierCatalogue[] }> {
    const c = await this.choix();
    return { ouverts: c ?? this.parDefaut, source: c === null ? "defaut" : "admin", metiers: METIERS_CATALOGUE };
  }

  async regler(ouverts: MetiersOuverts): Promise<{ ouverts: MetiersOuverts; source: "admin" }> {
    const propres: MetiersOuverts = ouverts === "tous" ? "tous" : [...new Set<MetierCatalogue>([...METIERS_TOUJOURS_OUVERTS, ...ouverts.filter((m) => (METIERS_CATALOGUE as readonly string[]).includes(m))])];
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur: { ouverts: propres } as never }, update: { valeur: { ouverts: propres } as never } });
    this.cache = { le: this.now().getTime(), ouverts: propres };
    return { ouverts: propres, source: "admin" };
  }
}
