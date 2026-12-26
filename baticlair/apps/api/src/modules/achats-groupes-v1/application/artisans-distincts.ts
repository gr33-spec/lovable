import { artisansReels, type ArtisanDuGroupe } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

type Tx = Parameters<Extract<Parameters<PrismaService["$transaction"]>[0], (...a: never[]) => unknown>>[0];
type Db = Tx | PrismaService;

/** Les SIRET fictifs partagés par les comptes du site de test (le démarrage les refuse en production). */
export const siretsDeTest = () => (process.env.SIRETS_DE_TEST ?? "").split(",").map((x) => x.replace(/\D/g, "")).filter(Boolean);

/** L'identité des entreprises participantes, pour compter les artisans et écarter un négoce qui serait l'un d'eux. */
export async function lireLesArtisans(db: Db, companyIds: readonly string[]): Promise<ArtisanDuGroupe[]> {
  const ids = [...new Set(companyIds)];
  if (!ids.length) return [];
  const cs = await db.company.findMany({
    where: { id: { in: ids } },
    select: { id: true, siret: true, contactEmail: true, telephoneVerifie: true, telephoneVerifieLe: true, memberships: { select: { user: { select: { id: true, email: true } } } } },
  });
  return cs.map((c) => ({
    companyId: c.id,
    siret: c.siret,
    telephone: c.telephoneVerifieLe ? c.telephoneVerifie : null,
    personnes: c.memberships.map((m) => m.user.id),
    emails: [...c.memberships.map((m) => m.user.email), c.contactEmail].filter((e): e is string => !!e),
  }));
}

/** Compte → artisan réel (une même personne ou entreprise n'a qu'une clé). */
export const lireLesArtisansReels = async (db: Db, companyIds: readonly string[]) => artisansReels(await lireLesArtisans(db, companyIds), siretsDeTest());
