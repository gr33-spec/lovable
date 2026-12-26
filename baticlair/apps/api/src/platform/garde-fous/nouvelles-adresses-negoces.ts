import { createHash } from "node:crypto";
import { debutDuJourAParis, jourAParis } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";
import { DomainError } from "../errors/domain-error.js";

/**
 * PAS DE RELAIS DE SPAM (recette de nuit, 25 décembre 2026, faille n° 4 de l'attaquant) : un compte ajoutait autant
 * d'adresses qu'il voulait comme « négoces » et leur écrivait au nom de Mobiiz ; la seule limite était par adresse IP.
 * Règle : un compte ajoute au plus 30 NOUVELLES adresses de négoces par jour (jour de Paris), que ce soit en créant une
 * fiche, en changeant l'e-mail d'une fiche ou en tapant une adresse dans une demande. 30 : un artisan a quelques négoces,
 * et une demande part à 5 au plus ; même un carnet entier saisi le premier jour tient dessous. La même adresse ne compte
 * qu'une fois par jour ; supprimer une fiche ne rend pas sa place.
 * Rien de neuf en base : une ligne par adresse dans `alerte_envoyee` (clé « adresse-negoce:<compte>:<jour>:<empreinte> »,
 * jamais l'adresse en clair), effacée à 30 jours avec les autres.
 */
export const NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR = 30;
export const PHRASE_TROP_D_ADRESSES = `Tu as déjà ajouté ${NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR} nouvelles adresses de négoces aujourd'hui. Tu pourras en ajouter d'autres demain.`;

const empreinte = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);

/** Compte cette adresse comme nouvelle pour aujourd'hui, ou refuse (429, phrase claire) quand le compte en a déjà 30. */
export async function compterNouvelleAdresseDeNegoce(prisma: PrismaService, companyId: string, email: string, maintenant: Date = new Date()): Promise<void> {
  const prefixe = `adresse-negoce:${companyId}:${jourAParis(maintenant)}:`;
  const cle = `${prefixe}${empreinte(email)}`;
  await prisma.$transaction(async (tx) => {
    // Deux ajouts au même instant : un seul compte à la fois par entreprise (le nombre est relu sous le verrou).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`adresse-negoce:${companyId}`}))`;
    if (await tx.alerteEnvoyee.findUnique({ where: { cle }, select: { cle: true } })) return;
    const deja = await tx.alerteEnvoyee.count({ where: { cle: { startsWith: prefixe }, derniereLe: { gte: debutDuJourAParis(maintenant) } } });
    if (deja >= NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR) {
      throw new DomainError("too_many_requests", "Too many new supplier addresses today", { reason: "nouvelles_adresses_negoces", limite: NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR, phrase: PHRASE_TROP_D_ADRESSES });
    }
    await tx.alerteEnvoyee.create({ data: { cle, derniereLe: maintenant } });
  });
}
