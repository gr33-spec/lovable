import { objetRecapitulatif, PIED_NOTIFICATION_MESSAGE, quandEnvoyer, texteNotification, type NotificationMessage, type SorteNotificationMessage } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";
import type { TransactionalEmailSender } from "../email/email.port.js";

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * UN E-MAIL À CHAQUE NOUVEAU MESSAGE (Greg, 6 décembre 2026, règle générale). Chaque message qui arrive dans Mobiiz (client
 * du site, réponse d'un client, négoce, achat groupé, Mission) est SIGNALÉ ici : il entre dans une file par entreprise.
 * L'e-mail part tout de suite si le dernier est parti il y a 15 minutes ou plus ; sinon il attend et part en UN
 * récapitulatif avec ceux qui arrivent d'ici là (la tâche de production toutes les 5 minutes, ou le message suivant).
 * Rien ne part si l'artisan a coupé ces e-mails (Profil › Notifications) ou s'est opposé en un clic ; rien ne part non plus
 * pour un message qu'il a déjà vu dans sa messagerie. L'adresse : celle qu'il a choisie, sinon celle de l'inscription.
 * Une panne de l'envoi laisse les messages dans la file : ils repartent au passage suivant.
 */
export class NotificationsMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: TransactionalEmailSender,
    private readonly webAppUrl: string,
    /** Le lien « Ne plus recevoir ces e-mails » (opposition en un clic) ; absent en test unitaire. */
    private readonly lienStop: ((companyId: string) => string) | null = null,
    /** Jamais un e-mail de notification vers une adresse Mobiiz (boucle). */
    private readonly domaineInterne: string | null = null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** L'adresse qui reçoit les e-mails de notification : celle choisie dans le profil, sinon celle de l'inscription. */
  async adresseDe(companyId: string): Promise<string | null> {
    const interne = (a: string) => !!this.domaineInterne && a.toLowerCase().endsWith(`@${this.domaineInterne}`);
    const r = await this.prisma.reglageAlertes.findUnique({ where: { companyId }, select: { adresseNotifications: true } });
    if (r?.adresseNotifications && !interne(r.adresseNotifications)) return r.adresseNotifications;
    const p = await this.prisma.membership.findFirst({ where: { companyId, role: "owner" }, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } });
    const a = p?.user.email ?? null;
    return a && !interne(a) ? a : null;
  }

  private async coupe(companyId: string): Promise<boolean> {
    const [r, c] = await Promise.all([
      this.prisma.reglageAlertes.findUnique({ where: { companyId }, select: { emailsMessages: true } }),
      this.prisma.company.findUnique({ where: { id: companyId }, select: { emailsCoupesLe: true } }),
    ]);
    return r?.emailsMessages === false || !!c?.emailsCoupesLe;
  }

  /** Un message est arrivé : il entre dans la file (une seule fois par `cle`), puis la file part si c'est l'heure. */
  async signaler(companyId: string, cle: string, m: NotificationMessage): Promise<void> {
    if (await this.coupe(companyId)) return;
    await this.prisma.notificationMessage.createMany({
      data: [{ companyId, cle: cle.slice(0, 200), sorte: m.sorte, expediteur: m.expediteur.slice(0, 120), extrait: m.extrait.slice(0, 400), href: m.href.slice(0, 300), creeLe: this.now() }],
      skipDuplicates: true,
    });
    await this.envoyerSiPossible(companyId);
    // Au passage, les récapitulatifs qui attendent ailleurs (le site de test n'a pas de tâche planifiée).
    await this.envoyerEchus(10, companyId).catch(() => undefined);
  }

  /** L'artisan a ouvert sa messagerie : ce qui attendait dans la file n'a plus besoin d'e-mail. */
  async vu(companyId: string): Promise<void> {
    await this.prisma.notificationMessage.updateMany({ where: { companyId, envoyeLe: null, annuleLe: null }, data: { annuleLe: this.now() } });
  }

  /** La file d'une entreprise part si le dernier e-mail date de 15 minutes ou plus. Rend le nombre de messages envoyés. */
  async envoyerSiPossible(companyId: string): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        // Deux messages au même instant : un seul envoi (verrou par entreprise, relu sous le verrou).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`notif-msg:${companyId}`}))`;
        const maintenant = this.now();
        const dernier = await tx.notificationMessage.findFirst({ where: { companyId, envoyeLe: { not: null } }, orderBy: { envoyeLe: "desc" }, select: { envoyeLe: true } });
        if (!quandEnvoyer(dernier?.envoyeLe ?? null, maintenant).maintenant) return 0;
        const enAttente = await tx.notificationMessage.findMany({ where: { companyId, envoyeLe: null, annuleLe: null }, orderBy: { creeLe: "asc" }, take: 30 });
        if (enAttente.length === 0) return 0;
        const to = (await this.coupe(companyId)) ? null : await this.adresseDe(companyId);
        if (!to) {
          await tx.notificationMessage.updateMany({ where: { id: { in: enAttente.map((n) => n.id) } }, data: { annuleLe: maintenant } });
          return 0;
        }
        const messages: NotificationMessage[] = enAttente.map((n) => ({ sorte: n.sorte as SorteNotificationMessage, expediteur: n.expediteur, extrait: n.extrait, href: n.href }));
        const { texte, bouton } = texteNotification(messages, (href) => `${this.webAppUrl}${href}`);
        const stop = this.lienStop ? `\n\nNe plus recevoir ces e-mails : ${this.lienStop(companyId)}` : "";
        // Une panne lève : la transaction est annulée, les messages restent dans la file (ils repartent au passage suivant).
        await this.email.send({ to, subject: objetRecapitulatif(messages), text: `${texte}\n\n${PIED_NOTIFICATION_MESSAGE}${stop}`, html: htmlNotification(messages, bouton), mustDeliver: true });
        await tx.notificationMessage.updateMany({ where: { id: { in: enAttente.map((n) => n.id) } }, data: { envoyeLe: maintenant } });
        return enAttente.length;
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  }

  /** Les récapitulatifs dus (15 minutes passées) ; la tâche de production le lance toutes les 5 minutes. */
  async envoyerEchus(limite = 200, sauf: string | null = null): Promise<{ entreprises: number; messages: number }> {
    const lignes = await this.prisma.notificationMessage.findMany({ where: { envoyeLe: null, annuleLe: null, ...(sauf ? { companyId: { not: sauf } } : {}) }, distinct: ["companyId"], select: { companyId: true }, take: limite });
    let messages = 0;
    let entreprises = 0;
    for (const { companyId } of lignes) {
      const n = await this.envoyerSiPossible(companyId).catch(() => 0);
      if (n > 0) {
        entreprises++;
        messages += n;
      }
    }
    return { entreprises, messages };
  }
}

/** Le corps HTML (dans la mise en page commune) : l'expéditeur, le début du message cité, le bouton jaune. */
function htmlNotification(messages: readonly NotificationMessage[], bouton: { libelle: string; url: string }): string {
  const p = (t: string) => `<p style="margin:0 0 14px">${t}</p>`;
  const cite = (t: string) => `<div class="m-citation" style="margin:0 0 16px;padding:10px 14px;border-left:3px solid #FED206;background:#FBFAF6;color:#3A3A36">${echapper(t || "(sans texte)")}</div>`;
  const blocs: string[] = [p("Bonjour,")];
  if (messages.length === 1) {
    const m = messages[0]!;
    const qui = `<strong>${echapper(m.expediteur)}</strong>`;
    blocs.push(p(m.sorte === "client" ? `${qui} t'a écrit depuis ton site :` : m.sorte === "client_reponse" ? `${qui} t'a répondu :` : `${qui}${m.sorte === "negoce" ? ", négoce" : m.sorte === "groupe" ? "" : m.sorte === "mission" ? ", entreprise" : ""} :`), cite(m.extrait));
  } else {
    blocs.push(p(`Tu as ${messages.length} nouveaux messages sur Mobiiz :`));
    blocs.push(`<ul style="margin:0 0 16px;padding:0;list-style:none">${messages.map((m) => `<li style="padding:8px 0;border-top:1px solid #EEEEEE"><strong>${echapper(m.expediteur)}</strong>${m.sorte === "client" || m.sorte === "client_reponse" ? ", client" : m.sorte === "negoce" ? ", négoce" : m.sorte === "groupe" ? "" : m.sorte === "mission" ? ", entreprise" : ""} : « ${echapper(m.extrait || "(sans texte)")} »</li>`).join("")}</ul>`);
  }
  blocs.push(`<p style="margin:0 0 16px"><a class="m-bouton" href="${echapper(bouton.url)}" style="display:inline-block;padding:13px 24px;border-radius:12px;background:#FED206;color:#141414;font-weight:800;text-decoration:none">${echapper(bouton.libelle)}</a></p>`);
  blocs.push(`<p class="m-pied" style="margin:0;font-size:12px;color:#6B6B66">${echapper(PIED_NOTIFICATION_MESSAGE)}</p>`);
  return blocs.join("");
}
