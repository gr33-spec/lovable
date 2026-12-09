import type { PrismaService } from "../database/prisma.service.js";

/**
 * LES ERREURS TECHNIQUES RATTACHÉES À L'ARTISAN (Greg, 9 décembre 2026) : un écran qui plante, un envoi abandonné, une
 * erreur serveur, notés sur l'entreprise connectée pour l'aider au téléphone (fiche Admin › Artisans). Le strict nécessaire
 * (RGPD) : l'écran ou la route (chemin seul), un message déjà nettoyé, jamais le contenu d'un devis ni d'un message. Les
 * erreurs identiques d'une entreprise font une seule ligne, avec leur nombre ; une erreur réglée qui revient redevient
 * « nouveau ». Jamais bloquant : une panne de ce journal ne change rien à la réponse.
 */
export const SORTES_ERREUR_ARTISAN = ["ecran", "serveur", "envoi"] as const;
export type SorteErreurArtisan = (typeof SORTES_ERREUR_ARTISAN)[number];
export const STATUTS_ERREUR_ARTISAN = ["nouveau", "en_cours", "regle"] as const;

export interface ErreurANoter {
  companyId: string;
  userId?: string | null;
  sorte: SorteErreurArtisan;
  page: string;
  message: string;
  /** Ce qui rend deux erreurs identiques (la route, l'écran et le message) ; jamais un identifiant de requête. */
  cle: string;
}

export async function noterErreurArtisan(prisma: PrismaService, e: ErreurANoter, maintenant = new Date()): Promise<void> {
  const cle = `${e.sorte}:${e.cle}`.slice(0, 300);
  await prisma.erreurArtisan.upsert({
    where: { companyId_cle: { companyId: e.companyId, cle } },
    create: { companyId: e.companyId, userId: e.userId ?? null, sorte: e.sorte, page: e.page.slice(0, 200), message: e.message.slice(0, 300), cle, premiereLe: maintenant, derniereLe: maintenant },
    update: { nombre: { increment: 1 }, derniereLe: maintenant, statut: "nouveau", ...(e.userId ? { userId: e.userId } : {}) },
  });
}

/** L'entreprise d'un compte connecté (la première, comme l'écran) ; aucune : null. */
export async function entrepriseDuCompte(prisma: PrismaService, userId: string): Promise<string | null> {
  const m = await prisma.membership.findFirst({ where: { userId }, orderBy: { createdAt: "asc" }, select: { companyId: true } });
  return m?.companyId ?? null;
}

export const lienFicheArtisan = (webAppUrl: string, companyId: string) => `${webAppUrl}/admin/artisans/${companyId}`;

/** Jamais de donnée de client dans une alerte ni dans une erreur notée : ni e-mail, ni numéro, ni identifiant. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<e-mail>")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id")
    .replace(/\d[\d .-]{5,}\d/g, "<nombre>");
}
