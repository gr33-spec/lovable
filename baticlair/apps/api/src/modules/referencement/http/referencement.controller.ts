import { Controller, Get, Header, Inject } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { Public } from "../../identity/index.js";

/**
 * LE PLAN DU SITE DES SITES D'ARTISANS (Greg, 8 décembre 2026, référencement de lancement) : `GET /v1/public/sitemap-sites`
 * rend l'adresse et la date de chaque site PUBLIC (visible et non masqué par l'admin), pour le `sitemap.xml` de mobiiz.fr.
 * Un site dépublié ou masqué sort de la liste tout seul. Rien d'autre que ce que montre déjà la page publique. Tant que
 * Greg n'a pas ouvert les sites aux moteurs (`PAGES_ENTREPRISES_INDEXEES=on`, production), la liste est vide.
 */
@Controller("v1/public")
export class ReferencementController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Public()
  @Throttle({ default: HOURLY(120) })
  @Get("sitemap-sites")
  @Header("Cache-Control", "public, max-age=600, s-maxage=600")
  async sitemapSites(): Promise<{ sites: { adresse: string; modifieLe: string }[] }> {
    if (process.env.PAGES_ENTREPRISES_INDEXEES !== "on") return { sites: [] };
    const pages = await this.prisma.pageEntreprise.findMany({
      where: { visible: true, masqueeLe: null },
      select: { adresse: true, publieLe: true, updatedAt: true },
      orderBy: { adresse: "asc" },
      take: 45000,
    });
    return { sites: pages.map((p) => ({ adresse: p.adresse, modifieLe: (p.publieLe ?? p.updatedAt).toISOString() })) };
  }
}
