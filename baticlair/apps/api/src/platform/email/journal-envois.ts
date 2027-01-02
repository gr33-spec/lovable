import type { PrismaService } from "../database/prisma.service.js";
import type { AppLogger } from "../logging/logger.js";
import type { TransactionalEmail, TransactionalEmailSender } from "./email.port.js";
import { sansLiensDuNegoce } from "./liens-du-negoce.js";

/**
 * « ENVOYÉS », COMME GMAIL (Greg, 22 novembre 2026) : tout ce qui part au nom de l'artisan est noté, une fois parti pour de
 * vrai (jamais avant : un envoi refusé n'est pas « envoyé »). Le texte tel qu'écrit (pas la mise en page), le nom des
 * pièces jointes (jamais leur contenu). Une panne du journal ne bloque jamais l'envoi.
 *
 * RÈGLES CHANGÉES (recette du 1er janvier 2027) : la copie ne garde plus les liens personnels du négoce (`sansLiensDuNegoce`) ;
 * le bon de commande PDF est gardé tel qu'il est parti (`message_envoye_fichier`), pour que l'artisan le rouvre.
 */
export function avecJournalDesEnvois<T extends TransactionalEmailSender>(sender: T, prisma: PrismaService, logger: AppLogger): T {
  const envoyer = sender.send.bind(sender);
  sender.send = async (email: TransactionalEmail) => {
    await envoyer(email);
    const e = email.envoi;
    if (!e) {
      await noterEmailMobiiz(prisma, email).catch((err: unknown) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, "E-mail de Mobiiz non noté sur la fiche"));
      return;
    }
    await prisma.messageEnvoye
      .create({
        data: {
          companyId: e.companyId,
          projectId: e.projectId ?? null,
          recipientId: e.recipientId ?? null,
          repondA: e.repondA ?? null,
          messageSiteId: e.messageSiteId ?? null,
          sorte: e.sorte,
          destinataire: e.destinataire ? `${e.destinataire} <${email.to}>` : email.to,
          objet: email.subject.slice(0, 500),
          texte: sansLiensDuNegoce(email.text).slice(0, 50_000),
          pieces: (email.attachments ?? []).map((a) => a.filename).slice(0, 20),
          ...(e.sorte === "commande" ? { fichiers: { create: fichiersDuBon(email) } } : {}),
        },
      })
      .catch((err: unknown) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, "Envoi non noté dans « Envoyés »"));
  };
  return sender;
}

/** Le bon de commande (PDF) joint à l'e-mail de commande : ses octets, tels qu'ils sont partis. */
function fichiersDuBon(email: TransactionalEmail) {
  return (email.attachments ?? [])
    .filter((a) => a.contentType === "application/pdf")
    .slice(0, 3)
    .map((a) => {
      const contenu = new Uint8Array(Buffer.from(a.contentBase64, "base64"));
      return { nom: a.filename.slice(0, 200), type: a.contentType, taille: contenu.length, contenu };
    });
}

/**
 * LES E-MAILS DE MOBIIZ À UN ARTISAN (Greg, 9 décembre 2026) : pour l'aider au téléphone (« tu as reçu le lien le 12 »), la
 * fiche de l'admin liste l'objet et la date de chaque e-mail que Mobiiz lui a envoyé. Jamais le texte. Le destinataire est
 * reconnu par l'adresse de son compte ou celle de son entreprise.
 */
async function noterEmailMobiiz(prisma: PrismaService, email: TransactionalEmail): Promise<void> {
  const to = email.to.trim().toLowerCase();
  const [comptes, entreprises, reglages] = await Promise.all([
    prisma.membership.findMany({ where: { user: { email: { equals: to, mode: "insensitive" } } }, select: { companyId: true }, take: 5 }),
    prisma.company.findMany({ where: { contactEmail: { equals: to, mode: "insensitive" } }, select: { id: true }, take: 5 }),
    prisma.reglageAlertes.findMany({ where: { adresseNotifications: { equals: to, mode: "insensitive" } }, select: { companyId: true }, take: 5 }),
  ]);
  const ids = [...new Set([...comptes.map((m) => m.companyId), ...entreprises.map((c) => c.id), ...reglages.map((r) => r.companyId)])];
  if (ids.length === 0) return;
  await prisma.emailMobiiz.createMany({ data: ids.map((companyId) => ({ companyId, objet: email.subject.slice(0, 300) })) });
}
