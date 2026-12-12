import type { MetadataRoute } from "next";
import { indexationActive, ORIGINE_PRODUCTION, PAGES_INDEXABLES, sitesArtisansIndexes } from "@/lib/indexation";

/**
 * sitemap.xml (Greg, 28 novembre 2026 ; 8 décembre 2026 : les sites des artisans) : les pages ouvertes aux moteurs
 * (`PAGES_INDEXABLES`), puis chaque site d'artisan PUBLIC (visible, non masqué), lu dans l'API à chaque heure : un site
 * publié y entre tout seul, un site dépublié ou masqué en sort. Vide hors de mobiiz.fr en production ; sans les sites tant
 * que Greg ne les a pas ouverts (`PAGES_ENTREPRISES_INDEXEES=on`).
 */
export const revalidate = 3600;

const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

async function sitesPublics(): Promise<MetadataRoute.Sitemap> {
  try {
    const res = await fetch(`${API_URL}/v1/public/sitemap-sites`, { headers: { accept: "application/json" }, next: { revalidate: 3600 } });
    if (!res.ok) return [];
    const corps = (await res.json()) as { sites?: { adresse: string; modifieLe: string }[] };
    return (corps.sites ?? [])
      .filter((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.adresse))
      .map((s) => ({ url: `${ORIGINE_PRODUCTION}/e/${s.adresse}`, lastModified: new Date(s.modifieLe) }));
  } catch {
    // Une API en panne ne casse jamais le plan du site : les pages de Mobiiz restent.
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!indexationActive(process.env)) return [];
  const pages = PAGES_INDEXABLES.map((p) => ({ url: `${ORIGINE_PRODUCTION}${p === "/" ? "" : p}` }));
  return sitesArtisansIndexes(process.env) ? [...pages, ...(await sitesPublics())] : pages;
}
