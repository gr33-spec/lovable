import { adresseNue, etiquetteDansObjet, lireAdresseMobiiz, nomExpediteur, objetAvecRepere, texteDuHtml as texteDuHtmlDuDomaine } from "@baticlair/domain";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { alertePropositionNegoce, extraitDuMessage, raisonPourAdmin } from "@baticlair/domain";
import { verdictDuRecu } from "../../../platform/email/contact-entrant.js";
import type { JournalEntrants } from "../../../platform/email/journal-entrants.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EmailRecu, LecteurEmailRecu } from "../../../platform/email/contact-entrant.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { imageMimeType, looksLikePdf } from "../../documents/index.js";
import { estExclu } from "../../privacy/index.js";
import type { AppLogger } from "../../../platform/logging/logger.js";
import type { NotificationsGroupeService } from "../../../platform/notifications/notifications-artisan.js";
import type { NotificationsMessagesService } from "../../../platform/notifications/notifications-messages.js";
import type { PriceRequestsService } from "../../price-requests/index.js";
import type { TenantContext } from "../../tenancy/index.js";
import type { AdresseMobiizService } from "./adresse-mobiiz.service.js";

/** Une demande (un négoce d'une demande de prix) proposée pour classer un e-mail. */
export interface DemandeDevinee {
  recipientId: string;
  projectId: string;
  chantier: string;
  negoce: string;
  envoyeeLe: string | null;
  recue: boolean;
}
/** « Autre demande » : une ligne par demande de prix (jamais une par négoce), avec ses négoces. */
export interface DemandeAChoisir {
  priceRequestId: string;
  projectId: string;
  chantier: string;
  envoyeeLe: string | null;
  negoces: { recipientId: string; negoce: string; reconnu: boolean }[];
}
export interface PropositionsDeClassement {
  /** 2 ou 3 demandes devinées, de la plus probable à la moins probable. */
  devinees: DemandeDevinee[];
  /** Toutes les demandes récentes, une ligne par demande, les plus récentes en haut. */
  demandes: DemandeAChoisir[];
  /** L'expéditeur est un négoce connu (son adresse, son domaine professionnel, ou une adresse apprise), prouvé. */
  suggestion: { recipientId: string; raison: string } | null;
}
const DEMANDES_RECENTES_JOURS = 120;
/** Une seule demande ENVOYÉE dans ces derniers jours suffit à ranger tout seul (Greg, 11 décembre 2026). */
const DEMANDE_UNIQUE_JOURS = 30;
/** Une adresse de messagerie grand public ne dit rien de la société : jamais de reconnaissance sur ce seul nom de domaine. */
export const MESSAGERIES_PUBLIQUES = new Set(["gmail.com", "googlemail.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "neuf.fr", "laposte.net", "laposte.fr", "hotmail.fr", "hotmail.com", "outlook.fr", "outlook.com", "live.fr", "live.com", "msn.com", "yahoo.fr", "yahoo.com", "icloud.com", "me.com", "bbox.fr", "aol.com", "gmx.fr", "gmx.com", "protonmail.com", "proton.me", "club-internet.fr", "numericable.fr", "aliceadsl.fr", "orange.com"]);

/** Au-delà, les pièces jointes d'un e-mail reçu ne sont pas gardées (nommées « trop lourdes »). */
export const RECU_MAX_OCTETS = 10 * 1024 * 1024;

export interface EmailRecuVue {
  id: string;
  de: string;
  /** Le nom affiché de l'expéditeur (« Négoce Dupont »), sinon son adresse. */
  expediteur: string;
  objet: string;
  texte: string | null;
  recuLe: string;
  luLe: string | null;
  /** La demande à laquelle il est rattaché (le négoce et le chantier), sinon null : il est dans « Reçus ». */
  demande: { recipientId: string; projectId: string; negoce: string; chantier: string } | null;
  fichiers: { id: string; nom: string; type: string; taille: number; devisRecu: boolean }[];
  tropLourdes: string[];
  /** Rangé dans les Indésirables (Greg, 22 novembre 2026). */
  indesirable: boolean;
  /** Classé tout seul par Mobiiz (Greg, 11 décembre 2026) : « rangé par Mobiiz », toujours modifiable. */
  rangeParMobiiz: boolean;
  /** « Aucune, c'est un simple message » : il n'attend plus d'être relié à une demande. */
  simpleMessage: boolean;
  /** Bloqué par Mobiiz comme suspect (Greg, 24 décembre 2026) : dossier « Bloqués », pièces jamais téléchargeables. */
  bloque?: boolean;
  raison?: string;
  piecesBloquees?: string[];
}

/** Un e-mail BLOQUÉ par Mobiiz (suspect), pas un indésirable signalé par l'artisan. */
function bloqueParMobiiz(e: { indesirable: boolean; indesirablePar?: string | null }): boolean {
  return e.indesirable && e.indesirablePar === "mobiiz";
}

type Evenement = { email_id?: string; from?: string; to?: string[] | string; subject?: string; created_at?: string };

/**
 * R7 : LES RÉPONSES DES NÉGOCES ARRIVENT DANS MOBIIZ. Un e-mail reçu sur une adresse Mobiiz est gardé (corps et pièces
 * jointes), rattaché à sa demande quand l'étiquette de réponse ou le repère de l'objet la nomme (un PDF joint devient
 * alors le devis reçu du négoce, comme déposé à la main), sinon posé dans « Reçus » pour être rattaché d'un tap ; et
 * l'artisan est prévenu (push et e-mail à son adresse personnelle), jamais à une adresse Mobiiz (pas de boucle).
 */
export class ReponsesRecuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adresses: AdresseMobiizService,
    private readonly priceRequests: PriceRequestsService,
    private readonly notifications: NotificationsGroupeService,
    private readonly domaine: string | null,
    private readonly logger: AppLogger,
    private readonly now: () => Date = () => new Date(),
    /** Les adresses d'envoi de l'application (contact@, l'adresse de réponse) : un e-mail parti d'elles n'est jamais repris. */
    private readonly adressesInternes: readonly string[] = [],
    /** Le journal des entrants (Greg, 22 novembre 2026) : verdict, liste de l'admin, volume anormal. */
    private readonly journal: JournalEntrants | null = null,
    /** L'envoi des réponses écrites dans Mobiiz (Greg, 22 novembre 2026). */
    private readonly mailer: TransactionalEmailSender | null = null,
    /** L'e-mail unique de notification de message (Greg, 6 décembre 2026). */
    private readonly messages: NotificationsMessagesService | null = null,
    /** Production Vercel : la recette interne n'y entre jamais chez un artisan (Greg, 11 décembre 2026). */
    private readonly enProduction = false,
    /**
     * L'avis « adresse inconnue » au négoce part vraiment (Greg, 24 décembre 2026) : en production, ou quand les e-mails ne
     * quittent pas la machine (capture des tests, console). Sur le site de test (Resend), il est SIMULÉ : noté au journal
     * technique, jamais envoyé.
     */
    private readonly avisNegoceReel = false,
  ) {}

  /** Le webhook : null quand l'e-mail ne vise aucune adresse Mobiiz (la suite du routage décide). */
  async recevoir(evenement: Evenement, lecteur: LecteurEmailRecu): Promise<{ traite: boolean; raison?: string; id?: string; rattache?: boolean } | null> {
    if (!this.domaine) return null;
    const to = Array.isArray(evenement.to) ? evenement.to : evenement.to ? [evenement.to] : [];
    const cible = lireAdresseMobiiz(to, this.domaine);
    if (!cible) return null;
    const companyId = await this.adresses.entrepriseDe(cible.adresse);
    // Correction après test de Greg (30 octobre 2026) : une adresse que personne n'a ne perd jamais l'e-mail.
    if (!companyId) return this.mettreDeCote(evenement, to, lecteur);
    return this.ranger(companyId, cible, evenement, lecteur);
  }

  /** L'e-mail d'une adresse inconnue, gardé pour l'admin (corps, noms des pièces jointes, identifiant Resend). */
  private async mettreDeCote(evenement: Evenement, to: string[], lecteur: LecteurEmailRecu) {
    const lu = evenement.email_id ? await lecteur.lire(evenement.email_id).catch(() => null) : null;
    const m = await this.prisma.emailMisDeCote.create({
      data: {
        adresse: to.map(adresseNue).find((a) => a.endsWith(`@${this.domaine}`)) ?? to.join(", "),
        de: evenement.from ?? "",
        objet: lu?.subject ?? evenement.subject ?? "",
        texte: lu ? (lu.text ?? texteDuHtml(lu.html)) : null,
        emailId: evenement.email_id ?? null,
        pieces: lu ? [...lu.attachments.map((p) => p.filename), ...lu.tropLourdes] : [],
        recuLe: dateLisible(lu?.date ?? evenement.created_at, this.now()),
      },
    });
    this.logger.warn({ id: m.id }, "adresse mobiiz: e-mail mis de côté (adresse inconnue)");
    await this.prevenirLExpediteur(m.id, m.de, m.recuLe).catch((err: unknown) => this.logger.warn({ err }, "adresse mobiiz: avis au négoce non envoyé"));
    return { traite: false, raison: "adresse_inconnue", misDeCote: true, id: m.id };
  }

  /**
   * L'AVIS AU NÉGOCE (Greg, 24 décembre 2026) : « Adresse inconnue chez Mobiiz, vérifie l'adresse de ton client. » Une fois
   * par expéditeur et par 24 heures (jamais une rafale), jamais à une adresse de Mobiiz ni à un robot (pas de boucle), et
   * sans rien redire de l'e-mail reçu.
   */
  private async prevenirLExpediteur(id: string, de: string, recuLe: Date): Promise<void> {
    const vers = adresseNue(de);
    if (!vers.includes("@") || !this.mailer) return;
    if ((this.domaine && vers.endsWith(`@${this.domaine}`)) || this.adressesInternes.includes(vers)) return;
    if (/^(mailer-daemon|postmaster|no-?reply|ne-?pas-?repondre|bounce)/i.test(vers)) return;
    const recent = await this.prisma.emailMisDeCote.count({ where: { id: { not: id }, de, recuLe: { gte: new Date(recuLe.getTime() - 24 * 3600_000) } } });
    if (recent > 0) return;
    const avis = {
      to: vers,
      subject: "Adresse inconnue chez Mobiiz",
      text: "Bonjour,\n\nAdresse inconnue chez Mobiiz, vérifie l'adresse de ton client.\n\nTon message n'a été remis à personne.",
      // Un expéditeur externe n'a pas de compte : pas de « Gérer tes e-mails » vers `/compte` dans le pied.
      sansCompte: true,
    };
    if (!this.avisNegoceReel) {
      this.logger.info({ id }, "adresse mobiiz: avis « adresse inconnue » au négoce simulé (site de test, rien n'est envoyé)");
      return;
    }
    await this.mailer.send(avis);
  }

  /**
   * Les e-mails mis de côté qui attendent l'admin, du plus récent au plus ancien. RÈGLE CHANGÉE (Greg, 24 décembre 2026) :
   * avant, l'objet et, avec un motif, le contenu → l'expéditeur, l'adresse visée et la date, rien d'autre ; jamais l'objet,
   * le contenu ni les pièces jointes. Avec l'artisan probable : l'adresse Mobiiz la plus proche de celle qui a été tapée.
   */
  async misDeCote() {
    const liste = await this.prisma.emailMisDeCote.findMany({ where: { rattacheLe: null }, orderBy: { recuLe: "desc" }, take: 200, select: { id: true, adresse: true, de: true, recuLe: true } });
    const adresses = liste.length ? await this.prisma.adresseMobiiz.findMany({ select: { adresse: true, company: { select: { name: true } } } }) : [];
    return liste.map((m) => ({ id: m.id, adresse: m.adresse, de: m.de, recuLe: m.recuLe.toISOString(), probable: artisanProbable(m.adresse, adresses) }));
  }

  /** L'admin rattache un e-mail mis de côté à l'entreprise d'une adresse Mobiiz : il rejoint ses reçus, l'artisan est prévenu. */
  async rattacherMisDeCote(id: string, adresseMobiiz: string, lecteur: LecteurEmailRecu) {
    const m = await this.prisma.emailMisDeCote.findUnique({ where: { id } });
    if (!m || m.rattacheLe) throw notFound("E-mail");
    const nom = adresseMobiiz.trim().toLowerCase().replace(/@.*$/, "");
    const companyId = await this.adresses.entrepriseDe(nom);
    if (!companyId) throw validationFailed("Unknown Mobiiz address", { reason: "adresse_inconnue", phrase: "Aucune entreprise n'a cette adresse Mobiiz." });
    const r = await this.ranger(companyId, { adresse: nom, etiquette: null }, { email_id: m.emailId ?? undefined, from: m.de, to: [m.adresse], subject: m.objet, created_at: m.recuLe.toISOString() }, lecteur, m.texte);
    await this.prisma.emailMisDeCote.update({ where: { id }, data: { rattacheLe: this.now(), companyId } });
    return r;
  }

  /** Range l'e-mail chez l'entreprise : sa demande (étiquette ou repère de l'objet), sinon « Reçus » ; prévient l'artisan. */
  private async ranger(companyId: string, cible: { adresse: string; etiquette: string | null }, evenement: Evenement, lecteur: LecteurEmailRecu, texteGarde: string | null = null) {
    const to = Array.isArray(evenement.to) ? evenement.to : evenement.to ? [evenement.to] : [];
    const from = evenement.from ?? "";
    // Pas de boucle : un e-mail parti d'une adresse d'envoi de l'application (contact@, réponse) n'est jamais repris ; une
    // autre adresse du domaine (un vrai négoce ne l'a jamais, mais la recette, si) passe.
    const expediteur = adresseNue(from);
    if (this.adressesInternes.includes(expediteur) || expediteur === `${cible.adresse}@${this.domaine}`) {
      // Rien n'est écarté en silence (saboteur, 22 novembre 2026) : la boucle est notée au journal des entrants.
      await this.journal?.noter({ adresse: `${cible.adresse}@${this.domaine}`, companyId, recu: { from, subject: evenement.subject ?? "", authentification: null }, verdict: { suspect: true, raisons: ["Expéditeur d'une adresse de Mobiiz (boucle)"], piecesBloquees: [], authentifie: false }, emailId: evenement.email_id ?? null }).catch(() => undefined);
      return { traite: false, raison: "boucle" };
    }
    // LA RECETTE INTERNE NE VA JAMAIS CHEZ UN ARTISAN EN PRODUCTION (Greg, 11 décembre 2026) : un e-mail parti d'une adresse du
    // domaine de Mobiiz (recette@…) est noté au journal, jamais rangé dans ses messages.
    if (this.enProduction && this.domaine && expediteur.endsWith(`@${this.domaine}`)) {
      await this.journal?.noter({ adresse: `${cible.adresse}@${this.domaine}`, companyId, recu: { from, subject: evenement.subject ?? "", authentification: null }, verdict: { suspect: true, raisons: ["Message interne de Mobiiz (recette), écarté en production"], piecesBloquees: [], authentifie: false }, emailId: evenement.email_id ?? null }).catch(() => undefined);
      return { traite: false, raison: "recette_interne" };
    }
    const lu = evenement.email_id ? await lecteur.lire(evenement.email_id).catch(() => null) : null;
    // Le corps relu sans expéditeur garde celui de l'enveloppe (jamais « adresse illisible » pour un message ordinaire).
    const recu: EmailRecu = lu ? { ...lu, from: lu.from || from } : {
      from,
      to,
      subject: evenement.subject ?? "",
      date: evenement.created_at ?? this.now().toISOString(),
      text: texteGarde,
      html: null,
      attachments: [],
      tropLourdes: [],
    };
    // LE FILTRE (Greg, 22 novembre 2026) : SPF, DKIM et DMARC du serveur de réception, pièces jointes, usurpation de
    // Mobiiz. Suspect : en Indésirables, jamais rattaché à une demande, aucune alerte ; noté pour l'admin.
    const verdict = verdictDuRecu(recu, this.domaine);
    const ligneJournal = await this.journal?.noter({ adresse: `${cible.adresse}@${this.domaine}`, companyId, recu, verdict, emailId: evenement.email_id ?? null }).catch((err: unknown) => {
      this.logger.warn({ err }, "adresse mobiiz: journal des entrants indisponible");
      return undefined;
    });
    // Une réponse de négoce ne passe pour telle que si elle se rattache à une vraie demande de CET artisan (étiquette) ET que
    // l'expéditeur est prouvé être ce négoce (saboteur, 22 novembre 2026 : l'étiquette peut fuiter, par un transfert ou
    // une copie) : même adresse, ou même domaine privé, et DMARC passé. Sinon l'e-mail attend dans « Réponses à classer ».
    const etiquette = cible.etiquette ?? etiquetteDansObjet(evenement.subject ?? "") ?? etiquetteDansObjet(recu.subject);
    // LE FIL AVEC UN CLIENT (Greg, 6 décembre 2026) : l'étiquette d'une demande reçue sur le site. La réponse n'y entre que si
    // elle vient de l'adresse e-mail que le client a laissée ET que son domaine est prouvé (comme pour un négoce).
    const clientVise = verdict.suspect || !etiquette ? null : await this.prisma.messageSite.findFirst({ where: { etiquette, companyId }, select: { id: true, nom: true, email: true } });
    const memeClient = !!clientVise?.email && adresseNue(recu.from || from).toLowerCase() === clientVise.email.trim().toLowerCase();
    const client = clientVise && memeClient && verdict.authentifie ? clientVise : null;
    const visee = verdict.suspect || clientVise ? null : await this.demandeVisee(companyId, etiquette);
    const memeNegoce = !!visee && memeExpediteur(adresseNue(recu.from || from), visee.supplier.email);
    const parReference = visee && memeNegoce && verdict.authentifie ? visee : null;
    // CLASSÉ TOUT SEUL SANS AUCUN DOUTE (Greg, 11 décembre 2026) : sans repère, un expéditeur prouvé qui est un négoce connu
    // (son adresse exacte, son domaine professionnel, ou une adresse apprise) et UNE SEULE demande possible pour lui. Une
    // étiquette (même inventée ou d'une autre entreprise), ou le moindre doute : rien, l'artisan choisit dans le message.
    const parAdresse = !parReference && !etiquette && !clientVise && !verdict.suspect && verdict.authentifie ? await this.demandeUnique(companyId, adresseNue(recu.from || from)) : null;
    const destinataire = parReference ?? parAdresse;
    const raisonsNonRattache = clientVise && !client
      ? [memeClient ? "Expéditeur non authentifié : vérifie avant de répondre" : `Expéditeur différent du client de la demande (${clientVise.nom})`]
      : visee && !destinataire
        ? [memeNegoce ? "Expéditeur non authentifié : vérifie avant de classer" : `Expéditeur différent du négoce de la demande (${visee.supplier.name})`]
        : [];
    const fichiers: { nom: string; type: string; contenu: Uint8Array }[] = [];
    const tropLourdes = [...recu.tropLourdes];
    let total = 0;
    for (const p of recu.attachments) {
      if (verdict.piecesBloquees.includes(p.filename)) continue;
      const contenu = new Uint8Array(Buffer.from(p.contentBase64, "base64"));
      if (total + contenu.length > RECU_MAX_OCTETS) {
        tropLourdes.push(p.filename);
        continue;
      }
      total += contenu.length;
      fichiers.push({ nom: p.filename, type: p.contentType, contenu });
    }
    const email = await this.prisma.emailRecuArtisan.create({
      data: {
        companyId,
        adresse: cible.adresse,
        recipientId: destinataire?.id ?? null,
        projectId: destinataire?.priceRequest.projectId ?? null,
        rangePar: parReference ? "reference" : parAdresse ? "adresse" : null,
        de: from,
        objet: recu.subject,
        texte: texteGarde200k(recu.text ?? texteDuHtml(recu.html)),
        recuLe: dateLisible(recu.date, this.now()),
        tropLourdes,
        indesirable: verdict.suspect,
        indesirablePar: verdict.suspect ? "mobiiz" : null,
        raisons: [...verdict.raisons, ...raisonsNonRattache],
        authentifie: verdict.authentifie,
        etiquetteVisee: visee && !destinataire ? visee.etiquette : null,
        messageSiteId: client?.id ?? null,
        piecesBloquees: verdict.piecesBloquees,
        fichiers: { create: fichiers.map((f) => ({ nom: f.nom, type: f.type, taille: f.contenu.length, contenu: new Uint8Array(f.contenu) })) },
      },
      include: { fichiers: { select: { id: true, nom: true, type: true } } },
    });
    if (verdict.suspect) {
      // Le lien journal → copie de l'artisan : l'admin débloque ou supprime sans ouvrir (Greg, 24 décembre 2026).
      if (ligneJournal) await this.journal?.relier(ligneJournal, email.id).catch(() => undefined);
      this.logger.warn({ adresse: cible.adresse, raisons: verdict.raisons.map(raisonPourAdmin) }, "adresse mobiiz: e-mail suspect mis en indésirables");
      return { traite: true, id: email.id, rattache: false, indesirable: true };
    }
    let rattache = false;
    if (destinataire) rattache = await this.devisDepuisPdf(companyId, destinataire.id, email.id);
    const extrait = extraitDuMessage(recu.text ?? texteDuHtml(recu.html));
    if (client) {
      const href = `/messages/site/${client.id}`;
      await ecrireAlerte(this.prisma, companyId, { categorie: "site", genre: "action", titre: "Nouvelle réponse d'un client", detail: client.nom.slice(0, 120), action: "Lire la réponse", href, cle: `client:${email.id}` }).catch(() => false);
      await this.notifications.prevenir(companyId, { titre: `${client.nom} t'a répondu`, corps: "Sa réponse est dans tes messages, dans Mobiiz.", url: href, etiquette: `recu-${email.id}` }, undefined, { sansEmail: true }).catch((err: unknown) => this.logger.warn({ err }, "adresse mobiiz: artisan non prévenu"));
      await this.messages?.signaler(companyId, `recu:${email.id}`, { sorte: "client_reponse", expediteur: client.nom, extrait, href }).catch((err: unknown) => this.logger.warn({ err }, "adresse mobiiz: notification non envoyée"));
      this.logger.info({ adresse: cible.adresse }, "adresse mobiiz: réponse d'un client reçue");
      return { traite: true, id: email.id, rattache: true };
    }
    const negoce = destinataire?.supplier.name ?? nomExpediteur(recu.from || from);
    // La notification mène toujours AU MESSAGE (Greg, 11 décembre 2026 ; avant : le chantier, ou l'écran de classement).
    const url = `/messages/negoce/${email.id}`;
    // LA CLOCHE (Greg, 10 novembre 2026) : une alerte courte, une seule par e-mail (un webhook rejoué n'en écrit pas deux).
    // Seule une réponse rattachée à une vraie demande se dit « réponse de négoce » ; le reste est un message reçu.
    if (destinataire) await ecrireAlerte(this.prisma, companyId, alertePropositionNegoce({ emailId: email.id, negoce, chantier: null })).catch(() => false);
    await this.notifications
      .prevenir(
        companyId,
        destinataire
          ? { titre: `${negoce} t'a répondu`, corps: "Sa réponse est sur ton chantier, dans Mobiiz.", url, etiquette: `recu-${email.id}` }
          : { titre: "Nouveau message reçu", corps: `Un message de ${adresseNue(recu.from || from)} est dans tes reçus, dans Mobiiz.`, url, etiquette: `recu-${email.id}` },
        undefined,
        { sansEmail: true },
      )
      .catch((err: unknown) => this.logger.warn({ err }, "adresse mobiiz: artisan non prévenu"));
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, le message du négoce était COPIÉ dans un e-mail « [Externe] … t'a répondu
    // par e-mail » ; maintenant, l'e-mail unique de notification (expéditeur, début du message aux liens non cliquables,
    // « Voir le message »). Le message entier se lit dans Mobiiz. Un expéditeur non prouvé est nommé par son adresse.
    await this.messages
      ?.signaler(companyId, `recu:${email.id}`, destinataire ? { sorte: "negoce", expediteur: negoce, extrait, href: `/messages/negoce/${email.id}` } : { sorte: "message", expediteur: verdict.authentifie && nomExpediteur(recu.from || from) !== adresseNue(recu.from || from) ? `${nomExpediteur(recu.from || from)} (${adresseNue(recu.from || from)})` : adresseNue(recu.from || from), extrait, href: `/messages/negoce/${email.id}` })
      .catch((err: unknown) => this.logger.warn({ err }, "adresse mobiiz: notification non envoyée"));
    this.logger.info({ adresse: cible.adresse, rattache }, "adresse mobiiz: e-mail reçu");
    return { traite: true, id: email.id, rattache };
  }

  /** La demande que l'étiquette nomme, si elle est bien de cette entreprise. */
  private async demandeVisee(companyId: string, etiquette: string | null) {
    if (!etiquette) return null;
    const r = await this.prisma.priceRequestRecipient.findUnique({ where: { etiquette }, include: { priceRequest: { select: { projectId: true, companyId: true } }, supplier: { select: { name: true, email: true } } } });
    return r && r.priceRequest.companyId === companyId ? r : null;
  }

  /**
   * Les négoces que cette adresse désigne : son adresse exacte dans le carnet, une adresse apprise, sinon son nom de domaine
   * quand il est professionnel ET ne désigne qu'un seul négoce. Jamais un domaine de messagerie grand public.
   */
  private async negocesDe(companyId: string, adresse: string): Promise<{ ids: string[]; comment: "adresse" | "apprise" | "domaine" | null }> {
    const a = adresse.trim().toLowerCase();
    if (!a.includes("@")) return { ids: [], comment: null };
    const carnet = await this.prisma.supplier.findMany({ where: { companyId, archivedAt: null }, select: { id: true, email: true, name: true } });
    const propres = carnet.filter((f) => !(this.enProduction && /\(démo\)/i.test(f.name)));
    const exacts = propres.filter((f) => f.email.trim().toLowerCase() === a).map((f) => f.id);
    if (exacts.length) return { ids: exacts, comment: "adresse" };
    const apprise = await this.prisma.adresseNegoceApprise.findUnique({ where: { companyId_email: { companyId, email: a } }, select: { supplierId: true } });
    if (apprise && propres.some((f) => f.id === apprise.supplierId)) return { ids: [apprise.supplierId], comment: "apprise" };
    const domaine = a.split("@")[1] ?? "";
    if (!domaine || MESSAGERIES_PUBLIQUES.has(domaine)) return { ids: [], comment: null };
    const memes = propres.filter((f) => f.email.trim().toLowerCase().endsWith(`@${domaine}`));
    return memes.length === 1 ? { ids: [memes[0]!.id], comment: "domaine" } : { ids: [], comment: null };
  }

  /**
   * La seule demande possible pour cet expéditeur : une seule en attente de réponse (récente), sinon une seule envoyée dans
   * les 30 derniers jours (la suite du même fil, même si une réponse est déjà arrivée). Plusieurs, ou aucune : null.
   */
  private async demandeUnique(companyId: string, adresse: string) {
    const { ids } = await this.negocesDe(companyId, adresse);
    if (!ids.length) return null;
    const depuis = new Date(this.now().getTime() - DEMANDES_RECENTES_JOURS * 86_400_000);
    const liste = await this.prisma.priceRequestRecipient.findMany({
      where: { supplierId: { in: ids }, sentAt: { gte: depuis }, priceRequest: { companyId } },
      include: { priceRequest: { select: { projectId: true, companyId: true } }, supplier: { select: { name: true, email: true } } },
    });
    const enAttente = liste.filter((r) => !r.documentId && !r.reponduLe);
    if (enAttente.length === 1) return enAttente[0]!;
    if (enAttente.length > 1) return null;
    const recentes = liste.filter((r) => r.sentAt && r.sentAt.getTime() >= this.now().getTime() - DEMANDE_UNIQUE_JOURS * 86_400_000);
    return recentes.length === 1 ? recentes[0]! : null;
  }

  /** Le premier PDF de l'e-mail devient le devis reçu de la demande (sauf si elle en a déjà un). */
  private async devisDepuisPdf(companyId: string, recipientId: string, emailId: string): Promise<boolean> {
    const pdf = await this.prisma.emailRecuFichier.findFirst({ where: { emailId, type: "application/pdf", documentId: null }, orderBy: { id: "asc" } });
    if (!pdf) return false;
    const tenant = await this.tenantDe(companyId);
    if (!tenant) return false;
    try {
      const vue = await this.priceRequests.attachQuote(tenant, recipientId, { fileName: pdf.nom, bytes: new Uint8Array(pdf.contenu) });
      const documentId = vue.recipients.find((r) => r.id === recipientId)?.document?.id ?? null;
      if (documentId) await this.prisma.emailRecuFichier.update({ where: { id: pdf.id }, data: { documentId } });
      return true;
    } catch (err) {
      // Déjà un devis sur cette demande, ou PDF illisible : l'e-mail reste rattaché, le fichier reste à ouvrir.
      this.logger.info({ err: err instanceof DomainError ? err.code : String(err) }, "adresse mobiiz: PDF non rattaché comme devis");
      return false;
    }
  }

  /**
   * LE DEVIS DÉPOSÉ SUR LA PAGE DE LA DEMANDE (Greg, 11 décembre 2026) : il arrive dans Messages exactement comme une
   * réponse reçue par e-mail (même fil, même chantier, même pièce jointe), rattaché d'office : le lien sécurisé de la
   * demande prouve le négoce. Un PDF devient le devis reçu de la demande ; une photo reste une pièce jointe. Mobiiz ne lit
   * pas le fichier (aucun prix tiré, aucune IA).
   */
  async devisDepose(d: { companyId: string; recipientId: string; projectId: string; chantier: string | null; negoce: { nom: string; email: string }; fichier: { nom: string; type: string; contenu: Uint8Array }; mot: string | null }): Promise<{ id: string }> {
    const adresse = await this.adresses.adresseDe(d.companyId);
    const email = await this.prisma.emailRecuArtisan.create({
      data: {
        companyId: d.companyId,
        adresse,
        recipientId: d.recipientId,
        projectId: d.projectId,
        de: `${d.negoce.nom} <${d.negoce.email}>`,
        objet: `Devis${d.chantier ? ` · ${d.chantier}` : ""}`,
        texte: d.mot?.trim() || "Devis déposé sur la page de la demande de prix.",
        recuLe: this.now(),
        authentifie: true,
        fichiers: { create: [{ nom: d.fichier.nom, type: d.fichier.type, taille: d.fichier.contenu.length, contenu: new Uint8Array(d.fichier.contenu) }] },
      },
      select: { id: true },
    });
    if (d.fichier.type === "application/pdf") await this.devisDepuisPdf(d.companyId, d.recipientId, email.id);
    await ecrireAlerte(this.prisma, d.companyId, alertePropositionNegoce({ emailId: email.id, negoce: d.negoce.nom, chantier: null })).catch(() => false);
    await this.notifications
      .prevenir(d.companyId, { titre: `${d.negoce.nom} t'a envoyé son devis`, corps: "Son devis est dans tes messages, dans Mobiiz.", url: `/messages/negoce/${email.id}`, etiquette: `recu-${email.id}` }, undefined, { sansEmail: true })
      .catch((err: unknown) => this.logger.warn({ err }, "devis déposé : artisan non prévenu"));
    await this.messages
      ?.signaler(d.companyId, `recu:${email.id}`, { sorte: "negoce", expediteur: d.negoce.nom, extrait: d.mot?.trim() ? extraitDuMessage(d.mot) : `A envoyé son devis${d.chantier ? ` (${d.chantier})` : ""}.`, href: `/messages/negoce/${email.id}` })
      .catch((err: unknown) => this.logger.warn({ err }, "devis déposé : notification non envoyée"));
    return { id: email.id };
  }

  /** Le propriétaire de l'entreprise agit pour elle (le webhook n'a pas de session). */
  private async tenantDe(companyId: string): Promise<TenantContext | null> {
    const m = await this.prisma.membership.findFirst({ where: { companyId, role: "owner" }, include: { company: { select: { trades: true } } } });
    return m ? { companyId, userId: m.userId, role: "owner", trades: m.company.trades } : null;
  }

  /**
   * CLASSER EN UN GESTE (Greg, 11 décembre 2026) : pour un e-mail que Mobiiz n'a pas su relier, 2 ou 3 demandes devinées
   * (même négoce, mots de l'objet proches du nom du chantier, demande encore sans réponse, la plus récente) et la liste des
   * demandes récentes, une ligne par demande. Un expéditeur non prouvé n'est jamais reconnu comme un négoce.
   */
  async propositions(tenant: TenantContext, emailId?: string): Promise<PropositionsDeClassement> {
    const depuis = new Date(this.now().getTime() - DEMANDES_RECENTES_JOURS * 86_400_000);
    const liste = (
      await this.prisma.priceRequestRecipient.findMany({
        where: { priceRequest: { companyId: tenant.companyId }, sentAt: { gte: depuis } },
        orderBy: { sentAt: "desc" },
        take: 200,
        include: { supplier: { select: { name: true, email: true } }, priceRequest: { select: { id: true, projectId: true, project: { select: { name: true, demo: true } } } } },
      })
    ).filter((r) => !(this.enProduction && (r.priceRequest.project.demo || /\(démo\)/i.test(r.supplier.name))));
    const e = emailId ? await this.charger(tenant, emailId) : null;
    const expediteur = e ? adresseNue(e.de) : "";
    const connus = e && e.authentifie ? await this.negocesDe(tenant.companyId, expediteur) : { ids: [] as string[], comment: null };
    // Une étiquette visée par un expéditeur non prouvé : la demande visée vient en tête, jamais rangée d'office.
    const visee = e && !e.authentifie && e.etiquetteVisee ? liste.find((r) => r.etiquette === e.etiquetteVisee && r.supplier.email.trim().toLowerCase() === expediteur) : undefined;
    const motsObjet = mots(e?.objet ?? "");
    const score = (r: (typeof liste)[number]) =>
      (connus.ids.includes(r.supplierId) ? 1000 : 0) + (visee?.id === r.id ? 900 : 0) + Math.min(3, [...mots(r.priceRequest.project.name)].filter((m) => motsObjet.has(m)).length) * 100 + (!r.documentId && !r.reponduLe ? 50 : 0);
    const tries = [...liste].sort((x, y) => score(y) - score(x) || (y.sentAt?.getTime() ?? 0) - (x.sentAt?.getTime() ?? 0));
    const vues: DemandeDevinee[] = tries.map((r) => ({ recipientId: r.id, projectId: r.priceRequest.projectId, chantier: r.priceRequest.project.name, negoce: r.supplier.name, envoyeeLe: r.sentAt?.toISOString() ?? null, recue: !!r.documentId || !!r.reponduLe }));
    const actuelle = e?.recipientId ?? null;
    const devinees = vues.filter((v) => v.recipientId !== actuelle).slice(0, 3);
    const parDemande = new Map<string, DemandeAChoisir>();
    for (const r of liste) {
      const d = parDemande.get(r.priceRequest.id) ?? { priceRequestId: r.priceRequest.id, projectId: r.priceRequest.projectId, chantier: r.priceRequest.project.name, envoyeeLe: r.sentAt?.toISOString() ?? null, negoces: [] };
      d.negoces.push({ recipientId: r.id, negoce: r.supplier.name, reconnu: connus.ids.includes(r.supplierId) });
      if (r.sentAt && (!d.envoyeeLe || r.sentAt.toISOString() > d.envoyeeLe)) d.envoyeeLe = r.sentAt.toISOString();
      parDemande.set(r.priceRequest.id, d);
    }
    const demandes = [...parDemande.values()].sort((x, y) => (y.envoyeeLe ?? "").localeCompare(x.envoyeeLe ?? ""));
    const premier = tries[0];
    const raison =
      premier && connus.ids.includes(premier.supplierId)
        ? connus.comment === "domaine"
          ? `L'e-mail vient de la même société que ${premier.supplier.name}.`
          : `L'e-mail vient de l'adresse de ${premier.supplier.name}.`
        : premier && visee?.id === premier.id
          ? `L'e-mail répond à ta demande à ${premier.supplier.name}, mais Mobiiz n'a pas pu vérifier l'expéditeur : vérifie avant de classer.`
          : null;
    return { devinees, demandes, suggestion: premier && raison && premier.id !== actuelle ? { recipientId: premier.id, raison } : null };
  }

  async lister(tenant: TenantContext, projectId?: string): Promise<EmailRecuVue[]> {
    const liste = await this.prisma.emailRecuArtisan.findMany({
      where: { companyId: tenant.companyId, indesirable: false, ...(projectId ? { projectId } : {}) },
      orderBy: [{ recuLe: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: { fichiers: { select: { id: true, nom: true, type: true, taille: true, documentId: true } }, recipient: { include: { supplier: { select: { name: true } }, priceRequest: { select: { projectId: true, project: { select: { name: true } } } } } } },
    });
    return liste.map((e) => this.vue(e));
  }

  async un(tenant: TenantContext, id: string): Promise<EmailRecuVue> {
    const e = await this.charger(tenant, id);
    if (!e.luLe) await this.prisma.emailRecuArtisan.update({ where: { id }, data: { luLe: this.now() } });
    return this.vue({ ...e, luLe: e.luLe ?? this.now() });
  }

  async fichier(tenant: TenantContext, id: string, fichierId: string): Promise<{ nom: string; type: string; contenu: Uint8Array }> {
    const e = await this.charger(tenant, id);
    // Une pièce d'un e-mail BLOQUÉ ne s'ouvre jamais directement (Greg, 24 décembre 2026) : d'abord « Débloquer ».
    if (bloqueParMobiiz(e)) throw validationFailed("Blocked", { reason: "bloque", phrase: "Cet e-mail est bloqué : débloque-le d'abord pour ouvrir ses pièces jointes." });
    const f = await this.prisma.emailRecuFichier.findFirst({ where: { id: fichierId, emailId: id } });
    if (!f) throw notFound("Fichier");
    return { nom: f.nom, type: f.type, contenu: new Uint8Array(f.contenu) };
  }

  /** « Rattacher à une demande » : l'e-mail rejoint le chantier du négoce et son PDF devient le devis reçu. */
  async rattacher(tenant: TenantContext, id: string, recipientId: string): Promise<EmailRecuVue> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    const e = await this.charger(tenant, id);
    if (e.indesirable) throw validationFailed("Spam", { reason: "indesirable", phrase: "Ce message est dans les indésirables : sors-le d'abord des indésirables." });
    const r = await this.prisma.priceRequestRecipient.findFirst({ where: { id: recipientId, priceRequest: { companyId: tenant.companyId } }, include: { priceRequest: { select: { projectId: true } } } });
    if (!r) throw notFound("Recipient");
    if (e.recipientId === r.id) return this.vue(e);
    // « Changer de demande » (Greg, 11 décembre 2026) : l'e-mail quitte d'abord sa demande (son devis aussi), puis rejoint la nouvelle.
    if (e.recipientId) await this.detacher(tenant, id);
    await this.prisma.emailRecuArtisan.update({ where: { id }, data: { recipientId: r.id, projectId: r.priceRequest.projectId, rangePar: null, simpleMessage: false } });
    // L'ADRESSE APPRISE : « cette adresse = ce négoce », pour ranger les suivants (avec une seule demande possible).
    const adresse = adresseNue(e.de).trim().toLowerCase();
    if (adresse.includes("@") && !(this.domaine && adresse.endsWith(`@${this.domaine}`))) {
      await this.prisma.adresseNegoceApprise.upsert({ where: { companyId_email: { companyId: tenant.companyId, email: adresse } }, create: { companyId: tenant.companyId, email: adresse, supplierId: r.supplierId, emailId: id }, update: { supplierId: r.supplierId, emailId: id } });
    }
    await this.devisDepuisPdf(tenant.companyId, r.id, id);
    return this.un(tenant, id);
  }

  /** « Aucune, c'est un simple message » (Greg, 11 décembre 2026) : l'e-mail reste dans Messages, sans pastille « ? ». */
  async simpleMessage(tenant: TenantContext, id: string, simple: boolean): Promise<EmailRecuVue> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    const e = await this.charger(tenant, id);
    if (e.recipientId && simple) throw validationFailed("Attached", { reason: "deja_rattache", phrase: "Ce message est relié à une demande : change plutôt de demande." });
    await this.prisma.emailRecuArtisan.updateMany({ where: { id, companyId: tenant.companyId }, data: { simpleMessage: simple } });
    return this.vue(await this.charger(tenant, id));
  }

  /**
   * « Ce n'est pas la bonne demande » : l'e-mail retourne dans « Réponses à classer ». Le devis qu'il avait apporté est
   * retiré de la demande (elle redevient « envoyée ») ; le document reste rangé dans le quantitatif, rien n'est supprimé.
   * Reclasser ensuite ne crée jamais un second devis : le même fichier est repris.
   */
  async detacher(tenant: TenantContext, id: string): Promise<EmailRecuVue> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    const e = await this.charger(tenant, id);
    if (!e.recipientId) {
      if (e.simpleMessage) await this.prisma.emailRecuArtisan.updateMany({ where: { id, companyId: tenant.companyId }, data: { simpleMessage: false } });
      return this.vue(await this.charger(tenant, id));
    }
    const documents = e.fichiers.map((f) => f.documentId).filter((d): d is string => !!d);
    await this.prisma.$transaction([
      ...(documents.length ? [this.prisma.priceRequestRecipient.updateMany({ where: { id: e.recipientId, documentId: { in: documents }, priceRequest: { companyId: tenant.companyId } }, data: { documentId: null, status: "sent" } })] : []),
      this.prisma.emailRecuFichier.updateMany({ where: { emailId: id }, data: { documentId: null } }),
      this.prisma.emailRecuArtisan.updateMany({ where: { id, companyId: tenant.companyId }, data: { recipientId: null, projectId: null, rangePar: null } }),
      // « Annuler » oublie l'adresse que ce classement avait apprise.
      this.prisma.adresseNegoceApprise.deleteMany({ where: { companyId: tenant.companyId, emailId: id } }),
    ]);
    return this.vue(await this.charger(tenant, id));
  }

  /**
   * « RÉPONDRE », COMME GMAIL (Greg, 22 novembre 2026) : sous un message de négoce, l'artisan écrit sa réponse dans Mobiiz.
   * Elle part de SON adresse Mobiiz, au négoce de la demande (jamais à l'adresse d'un expéditeur inconnu), avec l'étiquette
   * de la demande : la réponse du négoce revient rangée dans le bon chantier. Elle est notée dans « Envoyés ».
   */
  async repondre(tenant: TenantContext, id: string, texte: string, fichiers: PieceRecue[] = []): Promise<{ envoye: true }> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    const e = await this.charger(tenant, id);
    if (!e.recipientId) throw validationFailed("Not attached", { reason: "non_rattache", phrase: "Ce message n'est rattaché à aucune demande : Mobiiz ne sait pas à quel négoce répondre." });
    if (e.indesirable) throw validationFailed("Spam", { reason: "indesirable", phrase: "Ce message est dans les indésirables : on n'y répond pas." });
    const corps = texte.replace(/\r\n?/g, "\n").trim();
    const jointes = piecesJointes(fichiers);
    if (!corps && !jointes.length) throw validationFailed("Empty", { reason: "vide", phrase: "Écris ta réponse avant d'envoyer." });
    const r = await this.prisma.priceRequestRecipient.findFirst({
      where: { id: e.recipientId, priceRequest: { companyId: tenant.companyId } },
      select: { id: true, etiquette: true, sentAt: true, instantane: true, supplier: { select: { name: true, email: true, archivedAt: true } }, priceRequest: { select: { projectId: true } } },
    });
    if (!r) throw notFound("Recipient");
    // SÉCURITÉ (Greg, 27 novembre 2026) : « Répondre » n'existe que sur une demande DÉJÀ ENVOYÉE, et seulement au négoce de
    // cette demande, à l'adresse où elle est partie (l'instantané de l'envoi, jamais le carnet d'aujourd'hui). Le message doit
    // venir de ce négoce, authentifié : sinon « Répondre » servirait à écrire à n'importe qui depuis mobiiz.fr.
    if (!r.sentAt) throw validationFailed("Not sent", { reason: "demande_non_envoyee", phrase: "Cette demande n'est pas encore partie chez le négoce : on ne peut pas lui répondre." });
    if (r.supplier.archivedAt) throw validationFailed("Archived supplier", { reason: "negoce_retire", phrase: "Ce négoce est retiré de ton carnet : on ne lui écrit plus." });
    const figee = (r.instantane as { email?: unknown } | null)?.email;
    const adresseNegoce = typeof figee === "string" && figee.includes("@") ? figee : r.supplier.email;
    // Le destinataire est déjà figé (l'adresse de l'envoi) : un petit négoce sans DMARC peut recevoir une réponse. Mais un
    // message qui ne vient pas de son adresse (ou de son domaine privé) n'ouvre jamais « Répondre » (relecture du 27 novembre).
    if (!memeExpediteur(adresseNue(e.de), adresseNegoce)) {
      throw validationFailed("Not from supplier", { reason: "expediteur_pas_le_negoce", phrase: "Ce message ne vient pas du négoce de la demande : Mobiiz n'y répond pas." });
    }
    await this.plafondDesReponses(tenant.companyId);
    const via = await this.adresses.expediteur(tenant.companyId);
    if (!via || !this.mailer) throw validationFailed("No Mobiiz address", { reason: "adresse_absente", phrase: "Ton adresse Mobiiz n'est pas encore prête : réessaie dans un instant." });
    let etiquette = r.etiquette;
    if (!etiquette) {
      // Deux « Répondre » au même instant (contre-vérification du 27 novembre 2026) : le premier repère posé gagne, l'autre le relit.
      const neuve = await this.adresses.etiquetteNeuve();
      await this.prisma.priceRequestRecipient.updateMany({ where: { id: r.id, etiquette: null }, data: { etiquette: neuve } });
      etiquette = (await this.prisma.priceRequestRecipient.findUnique({ where: { id: r.id }, select: { etiquette: true } }))?.etiquette ?? neuve;
    }
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true } });
    // L'objet reçu, nettoyé : aucun retour à la ligne, aucun ancien repère (il rangerait la réponse dans un autre chantier).
    const recu = objetPropre(e.objet);
    const objet = /^re\s*:/i.test(recu) ? recu : `Re: ${recu || "votre réponse"}`;
    const cite = (e.texte ?? "").split("\n").slice(0, 60).map((l) => `> ${l}`).join("\n");
    const quand = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(e.recuLe);
    // Un message non authentifié n'est jamais cité sous le nom du négoce : seulement sous son adresse d'expédition.
    const auteur = e.authentifie ? r.supplier.name : adresseNue(e.de);
    const text = [corps, "", c?.name ?? "", ...(cite ? ["", `Le ${quand}, ${auteur} a écrit :`, cite] : [])].join("\n");
    await this.mailer.send({
      to: adresseNegoce,
      subject: objetAvecRepere(objet.slice(0, 200), etiquette),
      text,
      ...(jointes.length ? { attachments: jointes } : {}),
      from: via.from,
      replyTo: via.replyTo(etiquette),
      mustDeliver: true,
      envoi: { companyId: tenant.companyId, sorte: "reponse", projectId: r.priceRequest.projectId, recipientId: r.id, repondA: e.id, destinataire: r.supplier.name },
    });
    return { envoye: true };
  }

  /**
   * RÉPONDRE À UN CLIENT DEPUIS MOBIIZ (Greg, 6 décembre 2026) : la réponse part de l'adresse Mobiiz de l'artisan, à l'adresse
   * e-mail que le client a laissée sur le site (jamais une autre), avec l'étiquette de la demande : la réponse du client
   * revient dans le même fil. Notée dans « Envoyés ». Un compte « essai » confirme d'abord son entreprise (garde de la route) :
   * c'est ce qui crée son adresse Mobiiz. Même plafond que les réponses aux négoces.
   */
  async repondreAuClient(tenant: TenantContext, messageSiteId: string, texte: string, fichiers: PieceRecue[] = []): Promise<{ envoye: true; adresse: string }> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    if (!isUuid(messageSiteId)) throw notFound("Message");
    const m = await this.prisma.messageSite.findFirst({ where: { id: messageSiteId, companyId: tenant.companyId }, select: { id: true, nom: true, email: true, message: true, createdAt: true, etiquette: true } });
    if (!m) throw notFound("Message");
    const corps = texte.replace(/\r\n?/g, "\n").trim();
    const jointes = piecesJointes(fichiers);
    if (!corps && !jointes.length) throw validationFailed("Empty", { reason: "vide", phrase: "Écris ta réponse avant d'envoyer." });
    if (!m.email) throw validationFailed("No email", { reason: "client_sans_email", phrase: "Ce client n'a pas laissé d'e-mail : appelle-le." });
    await this.plafondDesReponses(tenant.companyId);
    const via = await this.adresses.expediteur(tenant.companyId);
    if (!via || !this.mailer) throw validationFailed("No Mobiiz address", { reason: "adresse_absente", phrase: "Ton adresse Mobiiz n'est pas encore prête : réessaie dans un instant." });
    let etiquette = m.etiquette;
    if (!etiquette) {
      // Deux « Envoyer » au même instant : le premier repère posé gagne, l'autre le relit.
      const neuve = await this.adresses.etiquetteNeuve();
      await this.prisma.messageSite.updateMany({ where: { id: m.id, etiquette: null }, data: { etiquette: neuve } });
      etiquette = (await this.prisma.messageSite.findUnique({ where: { id: m.id }, select: { etiquette: true } }))?.etiquette ?? neuve;
    }
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true, logoType: true, logoMobiiz: true, updatedAt: true } });
    // L'e-mail au client porte le logo de l'artisan quand son site le sert (en ligne, et jamais le logo de Mobiiz).
    const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId: tenant.companyId }, select: { adresse: true, visible: true, masqueeLe: true } });
    const logo = c?.logoType && c.logoMobiiz !== true && page?.visible && !page.masqueeLe ? `/v1/public/pages/${page.adresse}/logo?v=${c.updatedAt.getTime().toString(36)}` : null;
    const dejaRepondu = (await this.prisma.messageEnvoye.count({ where: { companyId: tenant.companyId, messageSiteId: m.id, sorte: "client" } })) > 0;
    const objet = `${dejaRepondu ? "Re: " : ""}Votre demande de devis${c?.name ? ` · ${c.name}` : ""}`.replace(/[\r\n]+/g, " ").slice(0, 200);
    const quand = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(m.createdAt);
    const cite = m.message.split("\n").slice(0, 40).map((l) => `> ${l}`).join("\n");
    const text = [corps, "", c?.name ?? "", "", `Le ${quand}, vous avez écrit :`, cite].join("\n");
    await this.mailer.send({
      to: m.email,
      subject: objetAvecRepere(objet, etiquette),
      text,
      ...(jointes.length ? { attachments: jointes } : {}),
      from: via.from,
      replyTo: via.replyTo(etiquette),
      mustDeliver: true,
      envoi: { companyId: tenant.companyId, sorte: "client", messageSiteId: m.id, destinataire: m.nom },
      client: { nom: c?.name?.trim() || via.adresse, logo },
    });
    return { envoye: true, adresse: via.adresse };
  }

  /**
   * « TRANSFÉRER », COMME APPLE MAIL ET OUTLOOK (Greg, 12 décembre 2026) : un e-mail reçu part, avec ses pièces jointes, à
   * l'adresse que l'artisan choisit, objet « TR : … », de son adresse Mobiiz (les réponses lui reviennent). Jamais un
   * indésirable, jamais une adresse qui a demandé à ne plus être contactée ; même plafond que les réponses ; noté dans
   * « Envoyés ».
   */
  async transferer(tenant: TenantContext, id: string, email: string, texte: string): Promise<{ envoye: true }> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    const e = await this.charger(tenant, id);
    if (e.indesirable) throw validationFailed("Spam", { reason: "indesirable", phrase: "Ce message est dans les indésirables : on ne le transfère pas." });
    const fichiers = await this.prisma.emailRecuFichier.findMany({ where: { emailId: e.id }, select: { nom: true, type: true, contenu: true } });
    const quand = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(e.recuLe);
    const auteur = e.authentifie && e.recipient?.supplier.name ? `${e.recipient.supplier.name} <${adresseNue(e.de)}>` : adresseNue(e.de);
    const entete = ["---------- Message transféré ----------", `De : ${auteur}`, `Date : ${quand}`, `Objet : ${objetPropre(e.objet) || "Sans objet"}`];
    await this.envoyerTransfert(tenant, email, texte, objetPropre(e.objet), [...entete, "", e.texte ?? ""].join("\n"), fichiers.map((f) => ({ nom: f.nom, type: f.type, contenu: Buffer.from(f.contenu) })), {
      projectId: e.recipient?.priceRequest.projectId ?? e.projectId ?? null,
      repondA: e.id,
    });
    return { envoye: true };
  }

  /** « Transférer » une demande reçue sur le site : son message, ses coordonnées et sa photo. */
  async transfererClient(tenant: TenantContext, messageSiteId: string, email: string, texte: string): Promise<{ envoye: true }> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    if (!isUuid(messageSiteId)) throw notFound("Message");
    const m = await this.prisma.messageSite.findFirst({ where: { id: messageSiteId, companyId: tenant.companyId }, select: { id: true, nom: true, email: true, telephone: true, commune: true, message: true, createdAt: true, photo: { select: { type: true, contenu: true } } } });
    if (!m) throw notFound("Message");
    const quand = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(m.createdAt);
    const entete = ["---------- Message transféré ----------", `De : ${m.nom}${m.email ? ` <${m.email}>` : ""}`, `Date : ${quand}`, ...(m.telephone ? [`Téléphone : ${m.telephone}`] : []), ...(m.commune ? [`Commune du chantier : ${m.commune}`] : [])];
    const photo = m.photo ? [{ nom: `photo.${m.photo.type.split("/")[1] ?? "jpg"}`, type: m.photo.type, contenu: Buffer.from(m.photo.contenu) }] : [];
    await this.envoyerTransfert(tenant, email, texte, `Demande de devis de ${m.nom}`, [...entete, "", m.message].join("\n"), photo, { messageSiteId: m.id });
    return { envoye: true };
  }

  private async envoyerTransfert(tenant: TenantContext, email: string, texte: string, objet: string, original: string, fichiers: { nom: string; type: string; contenu: Buffer }[], lien: { projectId?: string | null; repondA?: string | null; messageSiteId?: string | null }) {
    const to = email.trim().toLowerCase();
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(to)) throw validationFailed("Bad email", { reason: "email_invalide", phrase: "Cette adresse e-mail n'est pas valide." });
    if (await estExclu(this.prisma, { email: to })) throw validationFailed("Excluded", { reason: "adresse_exclue", phrase: "Cette adresse a demandé à ne plus recevoir d'e-mails de Mobiiz." });
    await this.plafondDesReponses(tenant.companyId);
    const via = await this.adresses.expediteur(tenant.companyId);
    if (!via || !this.mailer) throw validationFailed("No Mobiiz address", { reason: "adresse_absente", phrase: "Ton adresse Mobiiz n'est pas encore prête : réessaie dans un instant." });
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true } });
    const mot = texte.replace(/\r\n?/g, "\n").trim();
    const text = [...(mot ? [mot, "", c?.name ?? "", ""] : []), original.slice(0, 40_000)].join("\n");
    const sujet = objetPropre(objet).replace(/^(re|tr|fwd?)\s*:\s*/i, "");
    await this.mailer.send({
      to,
      subject: `TR : ${sujet || "message"}`.slice(0, 200),
      text,
      ...(fichiers.length ? { attachments: fichiers.slice(0, 10).map((f) => ({ filename: f.nom, contentType: f.type, contentBase64: f.contenu.toString("base64") })) } : {}),
      from: via.from,
      mustDeliver: true,
      vous: true,
      envoi: { companyId: tenant.companyId, sorte: "transfert", projectId: lien.projectId ?? null, repondA: lien.repondA ?? null, messageSiteId: lien.messageSiteId ?? null, destinataire: null },
    });
  }

  /** Au plus REPONSES_PAR_HEURE réponses par entreprise sur une heure glissante, quelle que soit l'adresse IP. */
  private async plafondDesReponses(companyId: string): Promise<void> {
    // Compteur ATOMIQUE (relecture du 27 novembre 2026) : la même table et la même requête que la limite de débit ; trente
    // réponses lancées au même instant ne voient jamais toutes « 0 ».
    const rows = await this.prisma.$queryRaw<{ hits: number }[]>`
      INSERT INTO "api_rate_limit" ("key", "hits", "expiresAt")
      VALUES (${`repondre:${companyId}`}, 1, now() + interval '1 hour')
      ON CONFLICT ("key") DO UPDATE SET
        "hits" = CASE WHEN "api_rate_limit"."expiresAt" <= now() THEN 1 ELSE "api_rate_limit"."hits" + 1 END,
        "expiresAt" = CASE WHEN "api_rate_limit"."expiresAt" <= now() THEN now() + interval '1 hour' ELSE "api_rate_limit"."expiresAt" END
      RETURNING "hits"`;
    if ((rows[0]?.hits ?? 0) > REPONSES_PAR_HEURE) throw new DomainError("too_many_requests", "Too many replies", { reason: "trop_de_reponses", phrase: "Tu as envoyé beaucoup de réponses en une heure : réessaie un peu plus tard." });
  }

  /**
   * INDÉSIRABLES, COMME GMAIL (Greg, 22 novembre 2026) : « Signaler comme indésirable » range un message reçu de côté (rien
   * n'est supprimé) ; « Ce n'est pas un indésirable » le remet dans les Reçus. Une pièce dangereuse reste retenue : elle n'a
   * jamais été gardée.
   */
  async indesirable(tenant: TenantContext, id: string, indesirable: boolean): Promise<EmailRecuVue> {
    if (tenant.role === "viewer") throw new DomainError("forbidden", "Read-only membership");
    await this.charger(tenant, id);
    await this.prisma.emailRecuArtisan.updateMany({ where: { id, companyId: tenant.companyId }, data: indesirable ? { indesirable: true, indesirablePar: "artisan" } : { indesirable: false, indesirablePar: null } });
    // Débloqué par l'artisan (Greg, 24 décembre 2026) : il quitte aussi la liste des bloqués de l'admin.
    if (!indesirable) await this.prisma.emailEntrant.updateMany({ where: { emailRecuId: id, suspect: true }, data: { suspect: false } });
    return this.vue(await this.charger(tenant, id));
  }

  /** Le dossier « Indésirables » : jamais supprimés en silence, avec la raison. */
  async indesirables(tenant: TenantContext) {
    const liste = await this.prisma.emailRecuArtisan.findMany({ where: { companyId: tenant.companyId, indesirable: true }, orderBy: { recuLe: "desc" }, take: 200, select: { id: true, de: true, objet: true, texte: true, recuLe: true, raisons: true, indesirablePar: true, piecesBloquees: true } });
    return liste.map((e) => ({ id: e.id, bloque: e.indesirablePar === "mobiiz", expediteur: nomExpediteur(e.de), objet: e.objet, extrait: (e.texte ?? "").replace(/\s+/g, " ").trim().slice(0, 140), le: e.recuLe.toISOString(), raison: e.indesirablePar === "artisan" ? "Signalé par toi" : (e.raisons[0] ?? "Mis de côté par Mobiiz"), piecesBloquees: e.piecesBloquees }));
  }

  private async charger(tenant: TenantContext, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Email");
    const e = await this.prisma.emailRecuArtisan.findFirst({
      where: { id, companyId: tenant.companyId },
      include: { fichiers: { select: { id: true, nom: true, type: true, taille: true, documentId: true } }, recipient: { include: { supplier: { select: { name: true } }, priceRequest: { select: { projectId: true, project: { select: { name: true } } } } } } },
    });
    if (!e) throw notFound("Email");
    return e;
  }

  private vue(e: {
    id: string;
    de: string;
    objet: string;
    texte: string | null;
    recuLe: Date;
    luLe: Date | null;
    tropLourdes: string[];
    indesirable: boolean;
    indesirablePar?: string | null;
    raisons?: string[];
    piecesBloquees?: string[];
    rangePar: string | null;
    simpleMessage: boolean;
    fichiers: { id: string; nom: string; type: string; taille: number; documentId: string | null }[];
    recipient: { id: string; supplier: { name: string }; priceRequest: { projectId: string; project: { name: string } } } | null;
  }): EmailRecuVue {
    return {
      id: e.id,
      de: e.de,
      expediteur: nomExpediteur(e.de),
      objet: e.objet,
      texte: e.texte,
      recuLe: e.recuLe.toISOString(),
      luLe: e.luLe?.toISOString() ?? null,
      demande: e.recipient ? { recipientId: e.recipient.id, projectId: e.recipient.priceRequest.projectId, negoce: e.recipient.supplier.name, chantier: e.recipient.priceRequest.project.name } : null,
      fichiers: e.fichiers.map((f) => ({ id: f.id, nom: f.nom, type: f.type, taille: f.taille, devisRecu: !!f.documentId })),
      tropLourdes: e.tropLourdes,
      indesirable: e.indesirable,
      ...(bloqueParMobiiz(e) ? { bloque: true, raison: e.raisons?.[0] ?? "Mis de côté par Mobiiz", piecesBloquees: e.piecesBloquees ?? [] } : {}),
      rangeParMobiiz: !!e.recipient && (e.rangePar === "reference" || e.rangePar === "adresse"),
      simpleMessage: e.simpleMessage,
    };
  }
}

/** Les mots d'un objet ou d'un nom de chantier (4 lettres au moins, sans accent), pour rapprocher les deux. */
function mots(texte: string): Set<string> {
  const vides = new Set(["liste", "chantier", "devis", "demande", "votre", "notre", "pour", "prix", "offre", "reponse", "suite"]);
  return new Set(texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length >= 4 && !vides.has(m)));
}

/**
 * Le texte d'un e-mail qui n'a que du HTML (Greg, 12 décembre 2026) : une ligne par bloc (Outlook écrit chaque ligne dans
 * une « div » : avant, tout se collait et la citation ne se repliait pas), liens et gras gardés, le bloc cité repéré.
 */
export function texteDuHtml(html: string | null): string | null {
  return texteDuHtmlDuDomaine(html);
}

/** Une date d'e-mail illisible ne fait jamais échouer la réception : l'heure d'arrivée la remplace (relecture du 30 octobre 2026). */
export function dateLisible(texte: string | null | undefined, maintenant: Date): Date {
  const d = texte ? new Date(texte) : null;
  return d && !Number.isNaN(d.getTime()) ? d : maintenant;
}

/**
 * L'objet d'un e-mail reçu, repris dans une réponse (saboteur, 27 novembre 2026) : une seule ligne (un retour à la ligne
 * ne devient jamais un en-tête), sans aucun repère « [réf. …] » déjà présent (seul celui de la demande est ajouté ensuite).
 */
export function objetPropre(objet: string): string {
  // Tout caractère de contrôle (C0, DEL, C1 dont U+0085) et tout séparateur de ligne Unicode devient une espace.
  let propre = [...objet].map((c) => { const n = c.charCodeAt(0); return n < 32 || (n >= 127 && n <= 159) || n === 0x2028 || n === 0x2029 ? " " : c; }).join("");
  // Les repères s'enlèvent jusqu'au dernier, même imbriqués (« [réf. [réf. aaaaaaaa]bcdefghj] »).
  for (let avant = ""; avant !== propre; ) {
    avant = propre;
    propre = propre.replace(/\[\s*r[ée]f\.?\s*[a-z2-9]{8}\s*\]/gi, " ");
  }
  return propre.replace(/\s+/g, " ").trim();
}

/** Plafond par entreprise des réponses (saboteur, 27 novembre 2026) : en plus de la limite par adresse IP. */
export const REPONSES_PAR_HEURE = 30;

/** Les pièces d'une réponse (Greg, 12 décembre 2026) : PDF ou photo, reconnus à leur contenu, 3 au plus, 3 Mo en tout. */
export const PIECES_MAX = 3;
export const PIECES_OCTETS_MAX = 3 * 1024 * 1024;
export interface PieceRecue {
  nom: string;
  contenu: Buffer;
}
export function piecesJointes(fichiers: PieceRecue[]): { filename: string; contentType: string; contentBase64: string }[] {
  if (fichiers.length > PIECES_MAX) throw validationFailed("Too many files", { reason: "trop_de_pieces", phrase: `${PIECES_MAX} pièces jointes au plus.` });
  if (fichiers.reduce((n, f) => n + f.contenu.length, 0) > PIECES_OCTETS_MAX) throw validationFailed("Too large", { reason: "pieces_trop_lourdes", phrase: "Pièces trop lourdes : 3 Mo en tout au plus." });
  return fichiers.map((f) => {
    const type = looksLikePdf(f.contenu) ? "application/pdf" : imageMimeType(f.contenu);
    if (!type || !f.contenu.length) throw validationFailed("Bad file", { reason: "format_piece", phrase: "Seuls les PDF et les photos (JPEG, PNG, WebP) peuvent partir." });
    // eslint-disable-next-line no-control-regex
    const nom = (f.nom.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) || (type === "application/pdf" ? "document.pdf" : "photo.jpg");
    return { filename: nom, contentType: type, contentBase64: f.contenu.toString("base64") };
  });
}

/** Même expéditeur que le négoce : même adresse, ou même domaine quand il n'est pas une messagerie grand public. */
export function memeExpediteur(expediteur: string, negoce: string): boolean {
  const a = expediteur.trim().toLowerCase();
  const b = negoce.trim().toLowerCase();
  if (a === b) return true;
  const da = a.split("@")[1] ?? "";
  return !!da && da === (b.split("@")[1] ?? "") && !MESSAGERIES_PUBLIQUES.has(da);
}

/** Un corps énorme n'est jamais gardé en entier (saboteur, 22 novembre 2026) : 200 000 caractères au plus, et il le dit. */
export const TEXTE_RECU_MAX = 200_000;
function texteGarde200k(texte: string | null): string | null {
  if (!texte || texte.length <= TEXTE_RECU_MAX) return texte;
  return `${texte.slice(0, TEXTE_RECU_MAX - 80)}\n\n[Message coupé : trop long pour être gardé en entier.]`;
}

/** Distance d'édition (lettres ajoutées, retirées ou changées) entre deux adresses courtes. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let avant = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, avant + (a[i - 1] === b[j - 1] ? 0 : 1));
      avant = tmp;
    }
  }
  return d[b.length]!;
}

/**
 * L'artisan probable d'un e-mail mis de côté (Greg, 24 décembre 2026) : l'adresse Mobiiz la plus proche de l'adresse
 * tapée, à deux lettres près au plus, et seulement si elle est la seule à cette distance (jamais un choix au hasard).
 */
export function artisanProbable(adresseTapee: string, adresses: { adresse: string; company: { name: string } }[]): { adresse: string; entreprise: string } | null {
  const nom = adresseTapee.trim().toLowerCase().replace(/@.*$/, "");
  if (!nom) return null;
  let meilleure: { adresse: string; entreprise: string } | null = null;
  let min = 3;
  let egales = 0;
  for (const a of adresses) {
    const d = distance(nom, a.adresse);
    if (d < min) {
      min = d;
      meilleure = { adresse: a.adresse, entreprise: a.company.name };
      egales = 1;
    } else if (d === min) egales += 1;
  }
  return meilleure && egales === 1 ? meilleure : null;
}
