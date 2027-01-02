import { Packs } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "packs_metiers";
const CACHE_MS = 15_000;

export interface EtatDesPacks extends Packs.OuvertureDesPacks {
  source: "admin" | "defaut";
}

/**
 * L'INTERRUPTEUR DES PACKS MÉTIER, DANS L'ADMIN (décision de Greg, 24 décembre 2026 : « Les autres métiers sont préparés
 * derrière un interrupteur, visibles seulement sur les comptes de test. Aucun artisan ne doit les voir tant que je ne les
 * ouvre pas »). Le choix de l'admin vit en base (`parametre_groupe`, aucune migration) et s'applique en quinze secondes ;
 * sans choix, `PACKS_METIERS` et `COMPTES_TEST_METIERS` font foi (coupé, aucun compte). FERMÉ PAR DÉFAUT : une base en
 * panne sans valeur connue = fermé.
 */
export class ReglagePacks {
  private cache: { le: number; etat: Packs.OuvertureDesPacks } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly parDefaut: Packs.OuvertureDesPacks,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async choix(): Promise<Packs.OuvertureDesPacks | null> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
    const v = p?.valeur as { actif?: unknown; comptesDeTest?: unknown } | null;
    if (!v || typeof v.actif !== "boolean" || !Array.isArray(v.comptesDeTest)) return null;
    return { actif: v.actif, comptesDeTest: Packs.lireLesComptesDeTest(v.comptesDeTest.filter((x): x is string => typeof x === "string").join(",")) };
  }

  async ouverture(): Promise<Packs.OuvertureDesPacks> {
    const t = this.now().getTime();
    if (this.cache && t - this.cache.le < CACHE_MS) return this.cache.etat;
    const etat = await this.choix()
      .then((c) => c ?? this.parDefaut)
      .catch(() => this.cache?.etat ?? Packs.PACKS_FERMES);
    this.cache = { le: t, etat };
    return etat;
  }

  async etat(): Promise<EtatDesPacks> {
    const c = await this.choix();
    return { ...(c ?? this.parDefaut), source: c === null ? "defaut" : "admin" };
  }

  async regler(actif: boolean, comptes: readonly string[]): Promise<EtatDesPacks> {
    const etat = { actif, comptesDeTest: Packs.lireLesComptesDeTest(comptes.join(",")) };
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur: etat }, update: { valeur: etat } });
    this.cache = { le: this.now().getTime(), etat };
    return { ...etat, source: "admin" };
  }
}
