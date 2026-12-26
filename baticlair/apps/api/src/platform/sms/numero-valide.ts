import { portableE164 } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";
import { validationFailed } from "../errors/domain-error.js";

/**
 * Un numéro déjà validé par code SMS ne change que par un nouveau code (Greg, 18 décembre 2026) : le profil et la
 * confirmation d'entreprise refusent de l'écraser (raison `telephone_a_valider`) ; l'écran fait valider le nouveau.
 */
export async function exigerNumeroInchange(prisma: PrismaService, companyId: string, nouveau: string | null | undefined): Promise<void> {
  const c = await prisma.company.findUnique({ where: { id: companyId }, select: { telephoneVerifie: true } });
  if (!c?.telephoneVerifie) return;
  if (portableE164(nouveau) === c.telephoneVerifie) return;
  throw validationFailed("Phone change needs an SMS code", { reason: "telephone_a_valider", field: "phone", message: "Pour changer de numéro, valide le nouveau avec le code reçu par SMS." });
}
