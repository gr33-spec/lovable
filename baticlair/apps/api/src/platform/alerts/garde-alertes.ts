import type { PrismaService } from "../database/prisma.service.js";
import type { GardeAlertes } from "./alerter.js";

/**
 * LE REGROUPEMENT DES ALERTES EN BASE (Greg, 9 décembre 2026 : « pas 50 e-mails ») : le serveur tourne en plusieurs copies,
 * la mémoire d'une seule ne suffit pas. Une ligne par sorte d'alerte (ou par erreur identique), verrouillée le temps de
 * décider : la première de la période part, les suivantes sont comptées et dites dans la prochaine.
 */
export function gardeAlertesEnBase(prisma: PrismaService): GardeAlertes {
  return (cle, calmeMs, maintenant) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO "alerte_envoyee" ("cle", "derniere_le", "sautees") VALUES (${cle}, to_timestamp(0), 0) ON CONFLICT ("cle") DO NOTHING`;
      const [ligne] = await tx.$queryRaw<{ derniere_le: Date; sautees: number }[]>`SELECT "derniere_le", "sautees" FROM "alerte_envoyee" WHERE "cle" = ${cle} FOR UPDATE`;
      if (ligne && maintenant.getTime() - ligne.derniere_le.getTime() < calmeMs) {
        await tx.$executeRaw`UPDATE "alerte_envoyee" SET "sautees" = "sautees" + 1 WHERE "cle" = ${cle}`;
        return { envoyer: false, sautees: 0 };
      }
      await tx.$executeRaw`UPDATE "alerte_envoyee" SET "derniere_le" = ${maintenant}, "sautees" = 0 WHERE "cle" = ${cle}`;
      return { envoyer: true, sautees: ligne?.sautees ?? 0 };
    });
}
