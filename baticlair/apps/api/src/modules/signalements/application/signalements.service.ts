import type { AdresseAlerte } from "../../../platform/alerts/adresse-alerte.js";
import type { AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import type { AppLogger } from "../../../platform/logging/logger.js";

/**
 * SIGNALEMENT DE BUGS (Greg, 13 novembre 2026) : « Bouton « Signaler un problème » partout dans l'appli et côté négoce,
 * avec capture d'écran et page concernée jointes automatiquement. Accusé de réception automatique immédiat à l'utilisateur
 * (« Merci, on regarde »). Alerte e-mail à moi avec le résumé de l'agent reparateur et un lien pour valider la correction.
 * Une fois corrigé et déployé, mail automatique à l'utilisateur (« C'est corrigé, merci »). Liste des signalements dans
 * l'espace admin (statut : nouveau, en cours, corrigé). »
 *
 * Rien n'est corrigé sans l'accord de Greg : le réparateur écrit son résumé (Greg reçoit l'e-mail et le lien), Greg valide
 * la correction, puis le passage à « corrigé » envoie UNE fois l'e-mail à l'utilisateur.
 */
export const STATUTS_SIGNALEMENT = ["nouveau", "en_cours", "corrige"] as const;
export type StatutSignalement = (typeof STATUTS_SIGNALEMENT)[number];
export const GRAVITES_SIGNALEMENT = ["bloquant", "genant", "detail"] as const;
export const LIBELLES_GRAVITE: Record<(typeof GRAVITES_SIGNALEMENT)[number], string> = { bloquant: "Bloquant", genant: "Gênant", detail: "Détail" };
/** Une capture tient dans le corps d'une requête (1 Mo) : l'écran la réduit avant de l'envoyer. */
export const CAPTURE_MAX_OCTETS = 650_000;
const TYPES_IMAGE = ["image/jpeg", "image/png", "image/webp"] as const;

/** L'accusé de réception (Greg, 9 décembre 2026 : « Merci, on a bien reçu ton signalement ») ; un négoce est vouvoyé. */
export const OBJET_ACCUSE = "Merci, on a bien reçu ton signalement";
export const OBJET_ACCUSE_VOUS = "Merci, nous avons bien reçu votre signalement";
export const OBJET_REGLE = "C'est réglé, merci pour ta remontée";
export const OBJET_REGLE_VOUS = "C'est réglé, merci pour votre remontée";

const JOUR_LONG = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

/**
 * « C'EST RÉGLÉ » (Greg, 9 décembre 2026) : le message proposé, déjà rempli et modifiable. Un négoce (ou une personne sans
 * compte) est vouvoyé, comme ses autres e-mails.
 */
export function messageRegle(p: { prenom: string | null; le: Date; vouvoyer: boolean }): string {
  const bonjour = p.prenom?.trim() ? `Bonjour ${p.prenom.trim()},` : "Bonjour,";
  const date = JOUR_LONG.format(p.le);
  return p.vouvoyer
    ? `${bonjour} le souci que vous nous avez signalé le ${date} est réglé. Merci pour votre remontée, ça nous aide à améliorer Mobiiz !\n\nL'équipe Mobiiz`
    : `${bonjour} le souci que tu nous as signalé le ${date} est réglé. Merci pour ta remontée, ça nous aide à améliorer Mobiiz !\n\nL'équipe Mobiiz`;
}

/** La page concernée : le chemin seul, jamais un paramètre d'adresse ni un jeton (un lien de négoce porte un secret). */
export function pageSure(page: string): string {
  const chemin = (page.split(/[?#]/)[0] ?? "").trim() || "/";
  return chemin
    .split("/")
    .map((morceau) => (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(morceau) ? ":id" : morceau.length >= 20 && /^[A-Za-z0-9_-]+$/.test(morceau) ? ":jeton" : morceau))
    .join("/")
    .slice(0, 200);
}

/** Une image envoyée en « data: » : son type et ses octets, ou un refus dit clairement. */
export function lireCapture(dataUrl: string | null | undefined): { type: string; octets: Buffer } | null {
  if (!dataUrl) return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || !(TYPES_IMAGE as readonly string[]).includes(m[1]!)) throw validationFailed("Unsupported capture", { reason: "capture_invalide", message: "La capture doit être une image (JPEG, PNG ou WebP)." });
  const octets = Buffer.from(m[2]!, "base64");
  if (octets.length > CAPTURE_MAX_OCTETS) throw validationFailed("Capture too large", { reason: "capture_trop_lourde", message: "La capture est trop lourde." });
  return { type: m[1]!, octets };
}

export interface NouveauSignalement {
  message: string;
  page: string;
  origine: "artisan" | "negoce" | "public";
  email?: string | null;
  contexte?: string | null;
  capture?: string | null;
  companyId?: string | null;
  userId?: string | null;
}

export class SignalementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: TransactionalEmailSender,
    private readonly config: AppConfig,
    private readonly logger: AppLogger,
    private readonly adresse: AdresseAlerte | null = null,
  ) {}

  /**
   * Qui reçoit l'alerte : l'adresse des alertes (réglée dans l'admin, sinon l'adresse fixe, sinon le premier admin) ET
   * contact@ (Greg, 9 décembre 2026). Sans aucune, rien ne part.
   */
  private async destinatairesDesAlertes(): Promise<string[]> {
    if (this.adresse) return this.adresse.destinataires();
    const repli = this.config.alerts.email ?? this.config.groupe.admins[0] ?? null;
    return [...new Set([repli, this.config.contact?.adresses[0] ?? null].filter((a): a is string => !!a))];
  }
  private lienAdmin(id: string): string {
    return `${this.config.webAppUrl}/admin/signalements?id=${id}`;
  }
  /** Un e-mail de signalement ne doit jamais faire échouer le signalement lui-même. */
  private async envoyer(email: { to: string; subject: string; text: string; sansCompte?: boolean }): Promise<void> {
    try {
      await this.emails.send(email);
    } catch (e) {
      this.logger.error({ err: e }, `signalement : e-mail « ${email.subject} » non parti`);
    }
  }

  async creer(n: NouveauSignalement): Promise<{ id: string; accuse: boolean }> {
    const capture = lireCapture(n.capture);
    const page = pageSure(n.page);
    const email = n.email?.trim().toLowerCase() || null;
    const s = await this.prisma.signalement.create({
      data: {
        origine: n.origine,
        page,
        message: n.message.trim(),
        email,
        companyId: n.companyId ?? null,
        userId: n.userId ?? null,
        contexte: n.contexte?.slice(0, 300) ?? null,
        ...(capture ? { capture: new Uint8Array(capture.octets), captureType: capture.type } : {}),
      },
      select: { id: true },
    });
    // 1. L'accusé de réception, tout de suite.
    // Un négoce est vouvoyé (recette du 13 novembre 2026).
    const tu = n.origine === "artisan";
    if (email)
      await this.envoyer({
        to: email,
        subject: tu ? OBJET_ACCUSE : OBJET_ACCUSE_VOUS,
        // Un visiteur sans compte n'a pas de réglages d'e-mails : pas de « Gérer tes e-mails » dans le pied.
        sansCompte: !n.companyId && n.origine !== "negoce",
        text: tu
          ? `Bonjour,\n\nMerci, on a bien reçu ton signalement :\n\n« ${n.message.trim().slice(0, 500)} »\n\nOn regarde, et on te prévient dès que c'est réglé.\n\nL'équipe Mobiiz`
          : `Bonjour,\n\nMerci, nous avons bien reçu votre signalement :\n\n« ${n.message.trim().slice(0, 500)} »\n\nNous regardons, et nous vous prévenons dès que c'est réglé.\n\nL'équipe Mobiiz`,
      });
    // 2. L'alerte à Greg (et à contact@) : qui, où, quand, et les liens vers le signalement et la fiche de l'artisan.
    const entreprise = n.companyId ? await this.prisma.company.findUnique({ where: { id: n.companyId }, select: { name: true } }).catch(() => null) : null;
    const qui = n.companyId ? `${entreprise?.name?.trim() || "Artisan sans nom"} · fiche : ${this.config.webAppUrl}/admin/artisans/${n.companyId}` : n.origine === "negoce" ? `un négoce${email ? ` (${email})` : ""}` : `un visiteur${email ? ` (${email})` : ""}`;
    for (const greg of await this.destinatairesDesAlertes())
      await this.envoyer({
        to: greg,
        subject: `Nouveau signalement : ${page}`,
        text: `Un problème vient d'être signalé.\n\nPar : ${qui}\nÉcran : ${page}\nLe : ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date())}\nMessage : ${n.message.trim().slice(0, 1500)}\nCapture d'écran : ${capture ? "jointe au signalement" : "aucune"}\n\nLe voir dans l'espace admin : ${this.lienAdmin(s.id)}\n\nL'agent réparateur l'analyse quand tu le demandes ; rien n'est corrigé sans ton accord.`,
      });
    return { id: s.id, accuse: !!email };
  }

  async lister(statut?: StatutSignalement) {
    const rows = await this.prisma.signalement.findMany({
      where: statut ? { statut } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, createdAt: true, statut: true, origine: true, page: true, message: true, email: true, contexte: true, captureType: true, resume: true, gravite: true, correctionValidee: true, corrigeLe: true, mailCorrigeLe: true, companyId: true, userId: true, prevenuLe: true, messagePrevenu: true },
    });
    const comptes = await this.prisma.signalement.groupBy({ by: ["statut"], _count: { _all: true } });
    const ids = [...new Set(rows.map((r) => r.companyId).filter((x): x is string => !!x))];
    const entreprises = new Map((await this.prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, prenom: true } })).map((c) => [c.id, c]));
    // Le prénom : celui de l'entreprise, sinon le premier mot du nom du compte qui a signalé (« Jean Martin » → Jean).
    const userIds = [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
    const noms = new Map((await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return {
      signalements: rows.map(({ captureType, companyId, userId, ...r }) => {
        const c = companyId ? entreprises.get(companyId) : undefined;
        const prenom = c?.prenom?.trim() || (userId ? (noms.get(userId) ?? "").trim().split(/\s+/)[0] : "") || null;
        return { ...r, capture: !!captureType, artisan: c ? { id: c.id, entreprise: c.name.trim() || "Artisan sans nom" } : null, messagePropose: messageRegle({ prenom, le: r.createdAt, vouvoyer: r.origine !== "artisan" }) };
      }),
      comptes: Object.fromEntries(STATUTS_SIGNALEMENT.map((st) => [st, comptes.find((c) => c.statut === st)?._count._all ?? 0])),
    };
  }

  async capture(id: string): Promise<{ type: string; octets: Buffer }> {
    const s = await this.prisma.signalement.findUnique({ where: { id }, select: { capture: true, captureType: true } }).catch(() => null);
    if (!s?.capture || !s.captureType) throw notFound("Capture");
    return { type: s.captureType, octets: Buffer.from(s.capture) };
  }

  /**
   * Le suivi par l'admin. Le résumé du réparateur prévient Greg (e-mail avec le lien pour valider la correction) ; « corrigé »
   * n'est accepté qu'après la validation de Greg et envoie UNE fois « C'est corrigé, merci » à l'utilisateur.
   */
  async suivre(id: string, m: { statut?: StatutSignalement; resume?: string; gravite?: (typeof GRAVITES_SIGNALEMENT)[number]; validerLaCorrection?: boolean; prevenir?: string | null }, maintenant = new Date()) {
    const avant = await this.prisma.signalement.findUnique({ where: { id } }).catch(() => null);
    if (!avant) throw notFound("Signalement");
    const validee = m.validerLaCorrection ? maintenant : avant.correctionValidee;
    if (m.statut === "corrige" && !validee) throw validationFailed("Fix not approved", { reason: "correction_non_validee", message: "Valide d'abord la correction proposée." });
    const resume = m.resume?.trim();
    const apres = await this.prisma.signalement.update({
      where: { id },
      data: {
        ...(m.statut ? { statut: m.statut } : resume && avant.statut === "nouveau" ? { statut: "en_cours" } : {}),
        ...(resume !== undefined ? { resume: resume || null } : {}),
        ...(m.gravite ? { gravite: m.gravite } : {}),
        ...(m.validerLaCorrection ? { correctionValidee: maintenant } : {}),
        ...(m.statut === "corrige" && !avant.corrigeLe ? { corrigeLe: maintenant } : {}),
      },
    });
    // Le résumé du réparateur, nouveau ou changé : Greg reçoit l'e-mail avec le lien pour valider la correction.
    if (resume && resume !== avant.resume) {
      const gravite = apres.gravite ? LIBELLES_GRAVITE[apres.gravite as keyof typeof LIBELLES_GRAVITE] : "à estimer";
      for (const greg of await this.destinatairesDesAlertes())
        await this.envoyer({ to: greg, subject: `Signalement analysé (${gravite}) : ${apres.page}`, text: `Le réparateur a analysé le signalement.\n\nPage : ${apres.page}\nGravité : ${gravite}\n\n${resume.slice(0, 3000)}\n\nValider la correction : ${this.lienAdmin(id)}\n\nRien n'est corrigé tant que tu n'as pas validé.` });
    }
    // « C'EST RÉGLÉ » (Greg, 9 décembre 2026 ; avant : « C'est corrigé, merci » partait tout seul) : seulement si l'admin a
    // choisi « Envoyer », avec le message qu'il a relu ; UNE fois, dans la cloche de l'artisan et par e-mail.
    let prevenu = false;
    const texte = m.prevenir?.trim();
    if (texte && apres.statut === "corrige" && !apres.prevenuLe) {
      const pris = await this.prisma.signalement.updateMany({ where: { id, prevenuLe: null }, data: { prevenuLe: maintenant, messagePrevenu: texte.slice(0, 2000), mailCorrigeLe: maintenant } });
      if (pris.count === 1) {
        prevenu = true;
        const tu = apres.origine === "artisan";
        if (apres.companyId)
          await ecrireAlerte(this.prisma, apres.companyId, { categorie: "conseils", genre: "information", titre: "C'est réglé", detail: texte.replace(/\s+/g, " ").slice(0, 160), action: "Voir", href: "/", cle: `signalement-regle:${id}` }).catch((e: unknown) => this.logger.error({ err: e }, "signalement : cloche non écrite"));
        if (apres.email) await this.envoyer({ to: apres.email, subject: tu ? OBJET_REGLE : OBJET_REGLE_VOUS, text: texte.replace(/ L'équipe Mobiiz$/, "\n\nL'équipe Mobiiz"), sansCompte: !apres.companyId && apres.origine !== "negoce" });
      }
    }
    const fin = await this.prisma.signalement.findUnique({ where: { id }, select: { prevenuLe: true } });
    return { id, statut: apres.statut, correctionValidee: !!apres.correctionValidee, prevenu, prevenuLe: fin?.prevenuLe?.toISOString() ?? null };
  }
}
