import type { AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { STATUTS_ERREUR_ARTISAN } from "../../../platform/support/erreurs-artisan.js";
import type { Auth } from "../../identity/index.js";

/**
 * LE SUPPORT D'UN ARTISAN (Greg, 9 décembre 2026) : les gestes que l'admin peut faire depuis la fiche, chacun confirmé à
 * l'écran et noté au journal de l'admin (`support:<geste>`, la cible est l'entreprise). INTERDIT : lire ses messages avec
 * les négoces ou ses clients, se connecter à sa place ; aucun geste ici ne le permet.
 */
export const ACTIONS_SUPPORT = ["lien_mot_de_passe", "email_confirmation", "depublier_site", "republier_site", "suspendre", "reactiver"] as const;
export type ActionSupport = (typeof ACTIONS_SUPPORT)[number];

export const PHRASES_SUPPORT: Record<ActionSupport, string> = {
  lien_mot_de_passe: "Le lien « Choisis ton mot de passe » est parti.",
  email_confirmation: "L'e-mail de confirmation est reparti.",
  depublier_site: "Son site n'est plus en ligne. Rien n'est effacé.",
  republier_site: "Son site est de nouveau en ligne, tel qu'il était publié.",
  suspendre: "Compte suspendu : il ne peut plus se connecter. Rien n'est effacé.",
  reactiver: "Compte réactivé : il peut de nouveau se connecter.",
};

const refus = (message: string) => validationFailed(message, { reason: "geste_impossible", message });

export class SupportArtisanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: Auth,
    private readonly config: AppConfig,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async entreprise(id: string) {
    const c = await this.prisma.company.findUnique({ where: { id }, select: { id: true, suspenduLe: true, memberships: { orderBy: { createdAt: "asc" }, select: { user: { select: { id: true, email: true, emailVerified: true } } } } } }).catch(() => null);
    if (!c) throw notFound("Artisan");
    return c;
  }

  /** La note interne (« appelé le 12, problème de logo ») : jamais montrée à l'artisan. Vide : effacée. */
  async noter(id: string, texte: string, par: string) {
    await this.entreprise(id);
    const t = texte.trim();
    if (!t) {
      await this.prisma.noteAdminArtisan.deleteMany({ where: { companyId: id } });
      return { note: null };
    }
    const n = await this.prisma.noteAdminArtisan.upsert({ where: { companyId: id }, create: { companyId: id, texte: t, modifiePar: par, modifieLe: this.now() }, update: { texte: t, modifiePar: par, modifieLe: this.now() } });
    return { note: { texte: n.texte, modifieLe: n.modifieLe.toISOString(), modifiePar: n.modifiePar } };
  }

  async agir(id: string, action: ActionSupport): Promise<{ fait: ActionSupport; phrase: string }> {
    const c = await this.entreprise(id);
    const principal = c.memberships[0]?.user;
    switch (action) {
      case "lien_mot_de_passe": {
        if (!principal) throw refus("Ce compte n'a pas d'adresse e-mail.");
        await this.auth.api.requestPasswordReset({ body: { email: principal.email, redirectTo: `${this.config.webAppUrl}/nouveau-mot-de-passe` } });
        break;
      }
      case "email_confirmation": {
        if (!principal) throw refus("Ce compte n'a pas d'adresse e-mail.");
        if (principal.emailVerified) throw refus("Son adresse e-mail est déjà confirmée.");
        await this.auth.api.sendVerificationEmail({ body: { email: principal.email, callbackURL: `${this.config.webAppUrl}/` } });
        break;
      }
      case "depublier_site": {
        const p = await this.prisma.pageEntreprise.findUnique({ where: { companyId: id }, select: { visible: true } });
        if (!p?.visible) throw refus("Son site n'est pas en ligne.");
        await this.prisma.pageEntreprise.update({ where: { companyId: id }, data: { visible: false } });
        break;
      }
      case "republier_site": {
        // Ce qui avait été publié revient, jamais le brouillon : l'admin ne met rien en ligne que l'artisan n'a pas publié.
        const p = await this.prisma.pageEntreprise.findUnique({ where: { companyId: id }, select: { visible: true, publie: true, masqueeLe: true } });
        if (!p?.publie) throw refus("Son site n'a jamais été publié.");
        if (p.masqueeLe) throw refus("Son site est masqué par la modération (Admin › Pages publiques).");
        if (p.visible) throw refus("Son site est déjà en ligne.");
        await this.prisma.pageEntreprise.update({ where: { companyId: id }, data: { visible: true } });
        break;
      }
      case "suspendre": {
        if (c.suspenduLe) throw refus("Ce compte est déjà suspendu.");
        await this.prisma.$transaction([
          this.prisma.company.update({ where: { id }, data: { suspenduLe: this.now() } }),
          // Déconnecté partout tout de suite ; une nouvelle connexion est refusée tant que le compte est suspendu.
          this.prisma.session.deleteMany({ where: { userId: { in: c.memberships.map((m) => m.user.id) } } }),
        ]);
        break;
      }
      case "reactiver": {
        if (!c.suspenduLe) throw refus("Ce compte n'est pas suspendu.");
        await this.prisma.company.update({ where: { id }, data: { suspenduLe: null } });
        break;
      }
    }
    return { fait: action, phrase: PHRASES_SUPPORT[action] };
  }

  /** LES ERREURS TECHNIQUES : la liste de toutes les entreprises (lien vers la fiche), et leur état. */
  async erreurs() {
    const lignes = await this.prisma.erreurArtisan.findMany({ orderBy: { derniereLe: "desc" }, take: 200, select: { id: true, sorte: true, page: true, message: true, nombre: true, premiereLe: true, derniereLe: true, statut: true, company: { select: { id: true, name: true } } } });
    return { erreurs: lignes.map((e) => ({ id: e.id, sorte: e.sorte, page: e.page, message: e.message, nombre: e.nombre, premiereLe: e.premiereLe.toISOString(), derniereLe: e.derniereLe.toISOString(), statut: e.statut, artisan: { id: e.company.id, entreprise: e.company.name } })) };
  }

  async suivreErreur(id: string, statut: (typeof STATUTS_ERREUR_ARTISAN)[number]) {
    const r = await this.prisma.erreurArtisan.updateMany({ where: { id }, data: { statut } });
    if (r.count === 0) throw notFound("Erreur");
    return { id, statut };
  }
}

