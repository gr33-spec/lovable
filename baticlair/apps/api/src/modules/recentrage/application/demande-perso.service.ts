import { createHash, createHmac, randomBytes } from "node:crypto";
import { compterNouvelleAdresseDeNegoce } from "../../../platform/garde-fous/nouvelles-adresses-negoces.js";
import type { NotificationsMessagesService } from "../../../platform/notifications/notifications-messages.js";
import type { EspaceNegoceService } from "../../groupe/index.js";
import { estExclu } from "../../privacy/index.js";
import { filtreVisiteurs } from "../../../platform/demo-domaine.js";
import {
  ACCORD_IDENTITE,
  BUTS_DEMANDE,
  NOM_APP,
  PHRASE_COMPTE_APRES_REPONSE,
  QUESTION_ABONNEMENT_ZONE,
  CONSENTEMENT_ZONE,
  blocLienChiffrage,
  clotureDeLaDemande,
  comparerLesReponses,
  debutHistorique,
  finDeValidite,
  HEURES_OUVREES_RELANCE,
  mailRelanceDemande,
  phraseRelanceArtisan,
  plusHeuresOuvrees,
  relancesDues,
  mesPrix,
  cleDeMesPrix,
  offreValide,
  phraseDernierPrix,
  phrasePrixRepere,
  afficherPreviens,
  lienSms,
  PREVIENS_TITRE,
  previensSms,
  prixAVerifier,
  prixIncoherent,
  prixUnitairesAConfirmer,
  negoceARepondu,
  resultatsNegoce,
  validiteAcceptee,
  zoneDuCodePostal,
  VALIDITE_MIN_JOURS,
  type ButDemande,
  type LigneDemandee,
  type PrixRecu,
  type ReponseNegocePerso,
  CONDITIONS_NEGOCE_VERSION,
  conditionsNegoceAJour,
  PHRASE_OFFRE_NON_RETENUE,
} from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { signalerException } from "../../../platform/supervision/exceptions.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { mailEnHtml } from "../../../platform/email/mail-html.js";
import { packetDocument, type PriceRequestsService, type SupplierPacket } from "../../price-requests/index.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { isUuid } from "../../../platform/validation/ids.js";
import type { DroitsService } from "./droits.service.js";
import type { ObservatoireService } from "./observatoire.service.js";
import { bonDeCommandePdf } from "../../../platform/pdf/bon-de-commande.js";

/**
 * LA DEMANDE PERSO (Greg, 25 octobre 2026, recentrage : « le cœur, immédiat, sans cycle »), côté serveur. Elle s'appuie
 * sur la demande de devis existante (§43, §45 : le même mail, le même PDF, l'envoi fiable) et y ajoute :
 * - le BUT (« Chiffrer un chantier » ou « Commander ») et l'ACCORD de l'artisan pour transmettre son identité ;
 * - le choix des négoces : ses habituels (carnet), ceux de la zone (inscrits), ou un nouveau par e-mail ;
 * - un lien de CHIFFRAGE EN LIGNE SANS COMPTE par destinataire (haché en base) : prix par ligne, livraison, délai,
 *   validité fixée par le négoce (7 jours au moins), ou « Je ne chiffre pas » ; après la première réponse, l'invitation
 *   à créer son compte (le parcours d'inscription existant) ;
 * - la COMPARAISON livraison comprise, la RELANCE à 48 h ouvrées, la CLÔTURE à la date de besoin ;
 * - « COMMANDER » sur une réponse : bon de commande au négoce, suivi Reçue → Confirmée → Livrée ;
 * - « MES PRIX » : les prix reçus et payés par CET artisan, jamais ceux d'un autre.
 * Jusqu'à cinq négoces par demande, pour toutes les formules (`DroitsService`, Greg, 11 novembre 2026).
 */

/** Le devis déposé par le négoce : 10 Mo au plus, comme les autres dépôts. */
export const DEVIS_MAX_OCTETS = 10 * 1024 * 1024;
/**
 * LA CAUSE DU 12 DÉCEMBRE 2026 (iPhone de Greg, « Un problème est survenu de notre côté ») : chez Vercel, une requête de plus
 * de 4,5 Mo est refusée AVANT d'arriver à l'API (413 FUNCTION_PAYLOAD_TOO_LARGE). Un devis plus gros part donc en morceaux
 * de 3 Mo au plus, recollés ici.
 */
export const DEVIS_MORCEAU_OCTETS = 3 * 1024 * 1024;
const MORCEAUX_MAX = Math.ceil(DEVIS_MAX_OCTETS / DEVIS_MORCEAU_OCTETS);
/** Le type du fichier lu sur son contenu (jamais sur son nom) : PDF, JPEG ou PNG ; null sinon. */
export function typeDuDevis(o: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (o.length >= 5 && o[0] === 0x25 && o[1] === 0x50 && o[2] === 0x44 && o[3] === 0x46 && o[4] === 0x2d) return "application/pdf";
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return "image/jpeg";
  if (o.length >= 8 && o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47 && o[4] === 0x0d && o[5] === 0x0a && o[6] === 0x1a && o[7] === 0x0a) return "image/png";
  return null;
}
const hacher = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
const nombre = (q: unknown): number | null => {
  if (q === null || q === undefined) return null;
  const n = Number(String(q).replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const euros = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n).replace(/\u202f|\u00a0/g, " ");
/** Les repères d'un prix : les autres prix reçus pour la même ligne de la même demande, et le prix constaté s'il existe. */
const reperesDeLigne = (cle: string, negoceId: string, reponses: readonly { negoceId: string; prix: Record<string, number> }[], observe: number | null): number[] => [
  ...reponses.filter((r) => r.negoceId !== negoceId).map((r) => r.prix[cle]).filter((x): x is number => typeof x === "number"),
  ...(observe !== null ? [observe] : []),
];
/** Le rappel de suivi d'une demande directe (Greg, 16 novembre 2026) : la question, mot pour mot, et son délai. */
export const QUESTION_SUIVI = "Où en es-tu avec cette demande ?";
const JOURS_AVANT_SUIVI = 7;
/** Un jour de calendrier (une date sans heure, gardée en UTC) : « 3 décembre ». */
const jourFrUtc = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d).replace(/^1 /, "1er ");
/** Les négoces consultés, hors le retenu et ceux qui ont décliné. */
const autresConsultes = <T extends { commandeLe: Date | null; sentAt: Date | null; refuseLe: Date | null }>(rs: readonly T[]): T[] => rs.filter((r) => !r.commandeLe && r.sentAt && !r.refuseLe);
const aFaitUneOffre = (r: { reponduLe: Date | null; status: string }) => Boolean(r.reponduLe) || r.status === "received";
/** Ceux qui n'ont pas répondu : l'artisan choisit de leur dire que la demande est close. */
const sansReponse = <T extends { commandeLe: Date | null; sentAt: Date | null; refuseLe: Date | null; reponduLe: Date | null; status: string }>(rs: readonly T[]): T[] => autresConsultes(rs).filter((r) => !aFaitUneOffre(r));
const jourFr = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d).replace(/^1 /, "1er ");

export type NegoceChoisi = { supplierId: string } | { negoceId: string } | { nom: string; email: string };

export interface EnvoiDemandePerso {
  but: ButDemande;
  accord: boolean;
  negoces: NegoceChoisi[];
  dateBesoin: Date | null;
  message: string | null;
  articles?: string[];
}

interface LigneDeDemande {
  designation: string;
  quantity: string | null;
  unit: string | null;
}

export class DemandePersoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly demandes: Pick<PriceRequestsService, "create" | "send" | "deliversEmail"> & Partial<Pick<PriceRequestsService, "pdf">>,
    private readonly droits: Pick<DroitsService, "exiger" | "droits">,
    private readonly inviter: (negoce: { id: string; email: string; siret: string | null; nom: string; compteId: string | null }, o?: { sansEmail?: boolean }) => Promise<string>,
    private readonly mailer: TransactionalEmailSender,
    /** `lienStop` : le lien « Ne plus recevoir ces e-mails » (RGPD, en bas de chaque e-mail ; absent en test unitaire). */
    /**
     * `secretSms` : le secret du lien direct du SMS « Préviens ton négoce » (HMAC, jamais gardé en clair) ; `stopNegoce` : le
     * lien « Ne plus recevoir ces e-mails » d'un négoce (désabonnement s'il est inscrit, opposition sinon).
     */
    private readonly cfg: { webAppUrl: string; lienStop?: (companyId: string) => string; messages?: NotificationsMessagesService; secretSms?: string; stopNegoce?: (email: string, nom?: string) => Promise<string | null>; abonnerZone?: EspaceNegoceService["abonnerZone"] },
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * UN NOUVEAU LIEN POUR CE DESTINATAIRE, SANS TUER L'ANCIEN (recette « négoce », 25 décembre 2026). RÈGLE CHANGÉE : avant,
   * chaque envoi, relance ou commande remplaçait l'empreinte du lien, et le lien du premier e-mail (souvent transféré au
   * collègue qui chiffre) répondait « Ce lien n'est plus valable ». Maintenant l'empreinte de l'ancien lien est gardée
   * (`anciensJetonsHash`) : il ouvre toujours la même demande, dans son état du jour. Rien n'est gardé en clair.
   */
  private async nouveauJeton<T extends object>(recipientId: string, data: T = {} as T): Promise<string> {
    const jeton = randomBytes(24).toString("base64url");
    const avant = await this.prisma.priceRequestRecipient.findUnique({ where: { id: recipientId }, select: { tokenHash: true } });
    await this.prisma.priceRequestRecipient.update({ where: { id: recipientId }, data: { ...data, tokenHash: hacher(jeton), ...(avant?.tokenHash ? { anciensJetonsHash: { push: avant.tokenHash } } : {}) } });
    return jeton;
  }

  /**
   * LE PIED D'UN E-MAIL À UN NÉGOCE (25 décembre 2026) : son vrai lien « Ne plus recevoir ces e-mails » (désabonnement s'il
   * est inscrit, opposition sinon), jamais la page des réglages de l'artisan. Une panne ici ne retient jamais l'e-mail.
   */
  private async piedNegoce(email: string, nom?: string): Promise<string[]> {
    const stop = this.cfg.stopNegoce ? await this.cfg.stopNegoce(email, nom).catch(() => null) : null;
    return stop ? ["", `Ne plus recevoir ces e-mails : ${stop}`] : [];
  }

  /* ------------------------------------------------------------------- branchements (business model final, 25 octobre 2026) */



  /** Le devis déposé sur la page de la demande (Greg, 11 décembre 2026) : rangé dans Messages par le module de l'adresse. */
  private devisDepose: ((d: { companyId: string; recipientId: string; projectId: string; chantier: string | null; negoce: { nom: string; email: string }; fichier: { nom: string; type: string; contenu: Uint8Array }; mot: string | null }) => Promise<{ id: string }>) | null = null;
  brancherDevisDepose(f: NonNullable<typeof this.devisDepose>): void {
    this.devisDepose = f;
  }

  /** L'alerte admin (Greg, 12 décembre 2026) : un négoce dont le dépôt échoue ne réessaiera pas. */
  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }

  /** Lot final, point 6 : l'expéditeur « Entreprise via Mobiiz » et l'adresse de réponse de la demande (étiquette). */
  private expediteurDe: (companyId: string) => Promise<{ from: string; replyTo: (etiquette: string) => string } | null> = async () => null;
  brancherExpediteur(f: (companyId: string) => Promise<{ from: string; replyTo: (etiquette: string) => string } | null>): void {
    this.expediteurDe = f;
  }
  /** Lot final, point 6 : prévenir l'artisan (notification sur le téléphone, et e-mail). */
  private prevenir: ((companyId: string, m: { titre: string; corps: string; url: string; etiquette: string }, courriel: { objet: string; texte: string }) => Promise<unknown>) | null = null;
  brancherPrevenir(f: (companyId: string, m: { titre: string; corps: string; url: string; etiquette: string }, courriel: { objet: string; texte: string }) => Promise<unknown>): void {
    this.prevenir = f;
  }

  /** Après l'envoi : les lignes groupables partent en veille (regroupement négocié, `NegocieService`). */
  private apresEnvoi: ((companyId: string, requestId: string) => Promise<unknown>) | null = null;
  brancherApresEnvoi(fn: (companyId: string, requestId: string) => Promise<unknown>): void {
    this.apresEnvoi = fn;
  }
  /** L'observatoire des prix : chaque réponse est notée sans identifiant ; la moyenne du secteur s'affiche en repère. */
  private obs: Pick<ObservatoireService, "enregistrer" | "observe" | "commande"> | null = null;
  brancherObservatoire(o: Pick<ObservatoireService, "enregistrer" | "observe" | "commande">): void {
    this.obs = o;
  }

  /* ------------------------------------------------------------------------------------------------- l'envoi (artisan) */

  /** Les négoces qu'on lui propose : ses habituels (carnet) et les négoces inscrits de la zone du chantier. */
  async negocesProposes(tenant: TenantContext, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { address: true, company: { select: { address: true } } } });
    if (!project) throw notFound("Project");
    const zone = zoneDuCodePostal(project.address) ?? zoneDuCodePostal(project.company.address);
    const [habituels, droits] = await Promise.all([
      this.prisma.supplier.findMany({ where: { companyId: tenant.companyId, archivedAt: null }, select: { id: true, name: true, email: true, negoceId: true, specialites: true }, orderBy: { name: "asc" } }),
      this.droits.droits(tenant.companyId),
    ]);
    const deja = new Set(habituels.map((h) => h.email.toLowerCase()));
    const zoneNegoces = zone
      ? (await this.prisma.negoce.findMany({ where: { departement: zone, stopLe: null, compteId: { not: null }, compte: { inscritLe: { not: null } } }, select: { id: true, nom: true, email: true, generaliste: true, familles: true }, orderBy: { nom: "asc" } })).filter((n) => !deja.has(n.email.toLowerCase()))
      : [];
    return {
      zone,
      max: droits.negocesParDemande,
      formule: droits.formule,
      accord: ACCORD_IDENTITE,
      // Greg, 1er novembre 2026 : les spécialités déclarées par l'artisan, pour « Qui reçoit quoi » avant l'envoi.
      habituels: habituels.map((h) => ({ supplierId: h.id, nom: h.name, email: h.email, specialites: h.specialites })),
      // Le négoce ne se catégorise que lui-même (généraliste, spécialiste de ses familles) ; on n'affiche jamais son e-mail.
      zoneNegoces: zoneNegoces.map((n) => ({ negoceId: n.id, nom: n.nom, generaliste: n.generaliste, familles: n.familles })),
    };
  }

  async envoyer(tenant: TenantContext, projectId: string, input: EnvoiDemandePerso) {
    assertCanWrite(tenant);
    if (!input.accord) throw validationFailed("Identity consent required", { reason: "accord_requis" });
    if (!BUTS_DEMANDE.includes(input.but)) throw validationFailed("Unknown goal", { reason: "but_inconnu" });
    if (input.negoces.length === 0) throw validationFailed("Choose at least one supplier", { reason: "aucun_negoce" });
    await this.droits.exiger(tenant.companyId, { type: "envoi", negoces: input.negoces.length });
    const supplierIds = [...new Set(await Promise.all(input.negoces.map((n) => this.fournisseurDe(tenant, n))))];
    const maintenant = this.now();
    const vue = await this.demandes.create(tenant, projectId, { supplierIds, message: input.message, dueDate: input.dateBesoin, ...(input.articles?.length ? { articles: input.articles } : {}) });
    await this.prisma.priceRequest.update({ where: { id: vue.id }, data: { but: input.but, accordIdentiteLe: maintenant, closLe: clotureDeLaDemande(maintenant, input.dateBesoin) } });
    if (this.demandes.deliversEmail) for (const r of vue.recipients) await this.demandes.send(tenant, r.id);
    await this.apresEnvoi?.(tenant.companyId, vue.id).catch(() => undefined);
    return this.vue(tenant, vue.id);
  }

  /** Un négoce choisi devient un fournisseur du carnet (une seule fois par e-mail). */
  private async fournisseurDe(tenant: TenantContext, n: NegoceChoisi): Promise<string> {
    if ("supplierId" in n) {
      const s = await this.prisma.supplier.findFirst({ where: { id: n.supplierId, companyId: tenant.companyId, archivedAt: null }, select: { id: true } });
      if (!s) throw notFound("Supplier");
      return s.id;
    }
    const cible = "negoceId" in n ? await this.prisma.negoce.findFirst({ where: { id: n.negoceId, stopLe: null }, select: { id: true, nom: true, email: true } }) : { id: null, nom: n.nom.trim(), email: n.email.trim().toLowerCase() };
    if (!cible) throw notFound("Negoce");
    const existant = await this.prisma.supplier.findFirst({ where: { companyId: tenant.companyId, archivedAt: null, email: { equals: cible.email, mode: "insensitive" } }, select: { id: true, negoceId: true } });
    if (existant) {
      if (cible.id && !existant.negoceId) await this.prisma.supplier.update({ where: { id: existant.id }, data: { negoceId: cible.id } });
      return existant.id;
    }
    // Une adresse tapée dans la demande est une nouvelle adresse : même plafond du jour que le carnet (recette de nuit,
    // 25 décembre 2026). Un négoce inscrit et vérifié de l'annuaire ne compte pas.
    if (!cible.id) await compterNouvelleAdresseDeNegoce(this.prisma, tenant.companyId, cible.email, this.now());
    const cree = await this.prisma.supplier.create({ data: { companyId: tenant.companyId, name: cible.nom, email: cible.email, ...(cible.id ? { negoceId: cible.id } : {}) }, select: { id: true } });
    return cree.id;
  }

  /**
   * Branché sur l'envoi du mail (§43) : le but et le lien de chiffrage propre au destinataire. Une liste envoyée par
   * « Demander les prix à mes négoces » (sans but) chiffre un chantier : le lien y est aussi, pour que la comparaison
   * automatique reste quand le négoce répond par le lien (Greg, 28 octobre 2026, points 7 et 8).
   */
  async complement(requestId: string, recipientId: string): Promise<({ bloc: string } | { lien: string; acces?: string | null }) & { stop?: string | null } | null> {
    const r = await this.prisma.priceRequest.findUnique({ where: { id: requestId }, select: { but: true, company: { select: { address: true } }, project: { select: { address: true } } } });
    if (!r) return null;
    const jeton = await this.nouveauJeton(recipientId);
    const dest = await this.prisma.priceRequestRecipient.findUniqueOrThrow({ where: { id: recipientId }, select: { supplier: { select: { negoceId: true, name: true, email: true } } } });
    if (dest.supplier.negoceId) await this.prisma.priceRequestRecipient.update({ where: { id: recipientId }, data: { negoceId: dest.supplier.negoceId } });
    const lien = `${this.cfg.webAppUrl}/chiffrer/${jeton}`;
    // Lot final, point 3 : la demande de la liste porte son lien dans le mail (« Répondre en ligne ») ; la demande perso
    // (avec un but) garde son bloc d'avant.
    // Le lien pour créer son accès voyage dans le MÊME e-mail (Greg, 15 novembre 2026) ; rien pour un négoce déjà inscrit,
    // exclu, ou sans département connu. Une panne ici ne retient jamais la demande. Il crée aussi le compte du négoce,
    // qui porte son lien de désinscription.
    const acces = await this.invitationCompte(dest.supplier, r.company.address, r.project.address).catch(() => null);
    // RGPD et délivrabilité (Greg, 13 décembre 2026) : chaque e-mail au négoce porte son vrai lien « Ne plus recevoir ces
    // e-mails » (avant : la page des réglages de l'ARTISAN).
    const stop = this.cfg.stopNegoce ? await this.cfg.stopNegoce(dest.supplier.email, dest.supplier.name).catch(() => null) : null;
    if (r.but) return { bloc: blocLienChiffrage({ but: r.but as ButDemande, lien, nomApp: NOM_APP }), stop };
    return { lien, acces: acces?.lien ?? null, stop };
  }


  /* --------------------------------------------------------------------------------------- la vue et la comparaison */

  private lignes(lines: unknown): LigneDemandee[] {
    return ((lines as LigneDeDemande[] | null) ?? []).map((l, i) => ({ cle: String(i), designation: l.designation, quantite: nombre(l.quantity) ?? 0, unite: l.unit ?? "" }));
  }

  private async demandeDe(tenant: TenantContext, requestId: string) {
    const d = await this.prisma.priceRequest.findFirst({
      where: { id: requestId, companyId: tenant.companyId },
      include: { recipients: { include: { supplier: { select: { id: true, name: true, email: true, phone: true, prevenuLe: true } } }, orderBy: { createdAt: "asc" } }, project: { select: { name: true, address: true } } },
    });
    if (!d) throw notFound("PriceRequest");
    return d;
  }

  /** La demande, ses réponses comparées livraison comprise, et le repère « Ton dernier prix » sur chaque ligne. */
  async vue(tenant: TenantContext, requestId: string) {
    const d = await this.demandeDe(tenant, requestId);
    const maintenant = this.now();
    const lignes = this.lignes(d.lines);
    const reponses: ReponseNegocePerso[] = d.recipients
      .filter((r) => r.reponduLe && r.prix)
      .map((r) => ({ negoceId: r.id, nom: r.supplier.name, prix: r.prix as Record<string, number>, livraisonHt: Number(r.livraisonHt ?? 0), delaiJours: r.delaiJours, validiteJours: r.validiteJours ?? VALIDITE_MIN_JOURS, deposeLe: r.reponduLe! }));
    const comparees = comparerLesReponses(lignes.filter((l) => l.quantite > 0), reponses, maintenant);
    const reperes = await this.reperesDeMesPrix(tenant.companyId);
    const commande = d.recipients.find((r) => r.commandeLe);
    const departement = zoneDuCodePostal(d.project.address);
    const observes = new Map<string, number | null>();
    if (this.obs) for (const l of lignes) observes.set(l.cle, await this.obs.observe(l.designation, l.unite, departement).catch(() => null));
    const repereDe = (l: LigneDemandee) => {
      const observe = phrasePrixRepere(null, observes.get(l.cle) ?? null, departement);
      const mien = reperes.get(cleDeMesPrix(l.designation, l.unite)) ?? null;
      return [mien, observe].filter(Boolean).join(" ") || null;
    };
    return {
      id: d.id,
      chantier: d.project.name,
      but: d.but,
      dateBesoin: d.dueDate,
      closLe: d.closLe,
      close: !!d.closLe && maintenant >= d.closLe,
      lignes: lignes.map((l) => ({ ...l, repere: repereDe(l) })),
      destinataires: d.recipients.map((r) => ({
        id: r.id,
        nom: r.supplier.name,
        statut: r.refuseLe ? "refuse" : r.reponduLe ? "repondu" : r.relanceLe ? "relance" : r.status === "sent" ? "envoye" : "a_envoyer",
        suivi: r.suivi,
        // Recette du 25 décembre 2026 : l'artisan voit que son négoce a été relancé (« Relancé le 12 déc. »).
        relanceLe: r.relanceLe?.toISOString() ?? null,
        // Le parcours du négoce (6 novembre 2026).
        refusMotif: r.refuseLe ? r.refusMotif : null,
        precision: r.precisionQuestion ? { question: r.precisionQuestion, reponse: r.precisionReponse } : null,
      })),
      // Recette n° 2 du 14 novembre 2026 : un prix très éloigné des autres prix reçus pour la même ligne se dit « à
      // vérifier » à l'artisan (jamais corrigé, jamais refusé, jamais montré à un autre négoce).
      offres: comparees.map((o) => ({
        ...o,
        recipientId: o.negoceId,
        valideJusquau: o.valideJusquau.toISOString(),
        prixAVerifier: lignes
          .filter((l) => {
            const pu = reponses.find((r) => r.negoceId === o.negoceId)?.prix[l.cle];
            return typeof pu === "number" && prixAVerifier(pu, reperesDeLigne(l.cle, o.negoceId, reponses, observes.get(l.cle) ?? null));
          })
          .map((l) => ({ designation: l.designation, unite: l.unite, prixHt: reponses.find((r) => r.negoceId === o.negoceId)!.prix[l.cle]! })),
      })),
      commande: commande
        ? {
            recipientId: commande.id,
            nom: commande.supplier.name,
            suivi: commande.suivi,
            commandeLe: commande.commandeLe,
            livraisonSouhaitee: commande.livraisonSouhaitee ? commande.livraisonSouhaitee.toISOString().slice(0, 10) : null,
            // « Prévenir les autres négoces consultés ? » : combien ils sont, et le choix une fois pris.
            autres: { nombre: sansReponse(d.recipients).length, choix: (d.autresNegocesChoix as "oui" | "non" | null) ?? null },
          }
        : null,
    };
  }

  /** Les demandes perso d'un chantier. */
  async duChantier(tenant: TenantContext, projectId: string) {
    const ids = await this.prisma.priceRequest.findMany({ where: { companyId: tenant.companyId, projectId, but: { not: null } }, select: { id: true }, orderBy: { createdAt: "desc" } });
    return Promise.all(ids.map((i) => this.vue(tenant, i.id)));
  }

  /* ----------------------------------------------------------------------------------- « Préviens ton négoce » */

  /**
   * Les négoces de cette demande qui n'ont jamais répondu sur Mobiiz et que l'artisan n'a pas déjà prévenus : l'écran
   * « Préviens ton négoce » (appeler, SMS prérempli, « Je l'ai déjà prévenu »). Il disparaît dès que le négoce a répondu.
   */
  /**
   * LES QUESTIONS DES NÉGOCES EN ATTENTE (parcours du négoce, 6 novembre 2026) : un négoce demande une précision, l'artisan
   * n'a pas encore répondu ; l'accueil et les notifications le disent, avec le lien vers le suivi du chantier.
   */
  async questionsEnAttente(tenant: TenantContext): Promise<{ items: { cle: string; texte: string; href: string }[] }> {
    const questions = await this.prisma.priceRequestRecipient.findMany({
      where: { precisionQuestion: { not: null }, precisionReponse: null, priceRequest: { companyId: tenant.companyId } },
      select: { id: true, supplier: { select: { name: true } }, priceRequest: { select: { projectId: true } } },
      take: 10,
    });
    return { items: questions.map((q) => ({ cle: `precision:${q.id}`, texte: `${q.supplier.name} a besoin d'une précision`, href: `/chantiers/${q.priceRequest.projectId}?onglet=suivi` })) };
  }

  async aPrevenir(tenant: TenantContext, requestId: string) {
    const d = await this.demandeDe(tenant, requestId);
    // Greg, 13 décembre 2026 : le SMS porte le lien direct de réponse, propre à chaque négoce.
    const sms = previensSms(null);
    const sortie = [];
    for (const r of d.recipients) {
      const email = r.supplier.email.toLowerCase();
      const dejaRepondu =
        !!(await this.prisma.priceRequestRecipient.findFirst({ where: { reponduLe: { not: null }, supplier: { email: { equals: email, mode: "insensitive" } } }, select: { id: true } })) ||
        !!(await this.prisma.compteNegoce.findFirst({ where: { email, inscritLe: { not: null } }, select: { id: true } }));
      if (!afficherPreviens({ aDejaReponduSurMobiiz: dejaRepondu, prevenuLe: r.supplier.prevenuLe })) continue;
      const lien = await this.lienSmsDe(r.id);
      const texte = previensSms(lien);
      sortie.push({ supplierId: r.supplier.id, nom: r.supplier.name, telephone: r.supplier.phone, sms: lienSms(r.supplier.phone, texte), texte });
    }
    return { titre: PREVIENS_TITRE, sms, negoces: sortie };
  }

  /**
   * Le lien direct du SMS (Greg, 13 décembre 2026) : un second lien de chiffrage, à part de celui de l'e-mail (qui change à
   * chaque relance), toujours le même pour un destinataire (HMAC du secret du serveur), jamais gardé en clair.
   */
  private async lienSmsDe(recipientId: string): Promise<string | null> {
    if (!this.cfg.secretSms) return null;
    const jeton = createHmac("sha256", this.cfg.secretSms).update(`sms-chiffrage.${recipientId}`).digest("base64url");
    await this.prisma.priceRequestRecipient.update({ where: { id: recipientId }, data: { jetonSmsHash: hacher(jeton) } });
    return `${this.cfg.webAppUrl}/chiffrer/${jeton}`;
  }

  /** « Je l'ai déjà prévenu » : l'écran ne revient plus pour ce négoce. */
  async marquerPrevenu(tenant: TenantContext, supplierId: string) {
    assertCanWrite(tenant);
    const s = await this.prisma.supplier.findFirst({ where: { id: supplierId, companyId: tenant.companyId }, select: { id: true } });
    if (!s) throw notFound("Supplier");
    await this.prisma.supplier.update({ where: { id: s.id }, data: { prevenuLe: this.now() } });
    return { fait: true };
  }

  /* ---------------------------------------------------------------------------------------------- la commande (artisan) */

  async commander(tenant: TenantContext, requestId: string, recipientId: string, options: { /** La date de livraison souhaitée (AAAA-MM-JJ), choisie par l'artisan (16 novembre 2026). */ livraisonSouhaitee?: string | null } = {}) {
    assertCanWrite(tenant);
    const d = await this.demandeDe(tenant, requestId);
    // Une date de livraison souhaitée ne peut pas être passée (jour de Paris).
    const souhaitee = options.livraisonSouhaitee ? new Date(`${options.livraisonSouhaitee}T00:00:00.000Z`) : null;
    if (souhaitee && options.livraisonSouhaitee! < new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(this.now()))
      throw validationFailed("Delivery date in the past", { reason: "date_passee", message: "La date de livraison souhaitée est déjà passée. Choisis une date à venir." });
    const livraisonLe = souhaitee ? jourFrUtc(souhaitee) : null;
    if (d.recipients.some((r) => r.commandeLe)) throw new DomainError("conflict", "Already ordered", { reason: "deja_commande" });
    const r = d.recipients.find((x) => x.id === recipientId);
    // Greg, 14 novembre 2026 (recette n° 2) : « Commander » est une vraie commande. Le négoce a chiffré par le lien (ses prix
    // sont sur le bon), ou il a répondu par un devis (le bon reprend les lignes et renvoie à son devis, sans prix inventé).
    const chiffre = Boolean(r?.reponduLe && r.prix);
    if (!r || (!chiffre && r.status !== "received")) throw validationFailed("No offer from this supplier", { reason: "sans_offre" });
    const maintenant = this.now();
    if (chiffre && !offreValide(r.reponduLe!, r.validiteJours ?? VALIDITE_MIN_JOURS, maintenant)) throw new DomainError("conflict", "Offer expired", { reason: "offre_expiree" });
    const prix = (chiffre ? r.prix : {}) as Record<string, number>;
    const toutes = this.lignes(d.lines).filter((l) => l.quantite > 0);
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026, « avertir sans imposer ») : avant, une ligne que le négoce n'avait pas chiffrée
    // sortait de la commande → elle y reste, marquée « prix à confirmer », hors du total.
    const lignes = toutes;
    const aConfirmer = chiffre ? toutes.filter((l) => prix[l.cle] === undefined).length : 0;
    const sansPrix = (l: { cle: string }) => chiffre && prix[l.cle] === undefined;
    // Le total est la somme des lignes arrondies au centime, comme à l'écran de comparaison.
    const centimes = (n: number) => Math.round(Number((n * 100).toPrecision(12))) / 100;
    const prixUnitaire = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).replace(/\u202f|\u00a0/g, " ")} €`;
    const totalLignes = centimes(lignes.reduce((s, l) => s + centimes((prix[l.cle] ?? 0) * l.quantite), 0));
    const livraison = Number(r.livraisonHt ?? 0);
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true, phone: true, address: true, contactEmail: true } });
    // Recette n° 2 (14 novembre 2026) : l'e-mail IMPRIMÉ sur le bon et dans le message n'est jamais l'e-mail de connexion
    // de l'artisan, seulement l'e-mail de contact de l'entreprise s'il l'a rempli. La réponse du négoce revient par
    // l'adresse Mobiiz de l'artisan quand elle existe (sinon, en secours, par l'en-tête de réponse).
    const company = c ? { name: c.name, phone: c.phone, address: c.address, email: c.contactEmail } : null;
    const via = await this.expediteurDe(tenant.companyId).catch(() => null);
    const secoursBon = via && r?.etiquette ? null : await this.emailDe(tenant.companyId);
    const repondreA: { from?: string; replyTo?: string } = via && r?.etiquette ? { from: via.from, replyTo: via.replyTo(r.etiquette) } : secoursBon ? { replyTo: secoursBon } : {};
    const project = await this.prisma.project.findUnique({ where: { id: d.projectId }, select: { address: true } });
    const numero = d.id.slice(0, 8).toUpperCase();
    const reference = chiffre ? `votre offre du ${jourFr(r.reponduLe!)}` : "votre devis";
    const total = chiffre ? `${euros(totalLignes + livraison)} HT livré` : null;
    // Le bon de commande en PDF : le seul document où des champs restent remplissables (compte client, date, contact).
    const pdf = await bonDeCommandePdf({
      numero,
      date: jourFr(maintenant),
      acheteur: { nom: company?.name ?? "", adresse: company?.address ?? null, telephone: company?.phone ?? null, email: company?.email ?? null },
      vendeur: { nom: r.supplier.name, email: r.supplier.email },
      livraison: project?.address ?? null,
      lignes: lignes.map((l) => ({
        designation: l.designation,
        quantite: String(l.quantite).replace(".", ","),
        unite: l.unite,
        prixHt: sansPrix(l) ? "prix à confirmer" : chiffre ? prixUnitaire(prix[l.cle]!) : "selon devis",
        totalHt: sansPrix(l) ? "" : chiffre ? euros(centimes(prix[l.cle]! * l.quantite)) : "",
      })),
      livraisonHt: chiffre ? (livraison > 0 ? euros(livraison) : "offerte") : "selon devis",
      totalHt: chiffre ? euros(totalLignes + livraison) : "selon devis",
      mentions: [...(aConfirmer ? [`${aConfirmer} ligne${aConfirmer > 1 ? "s" : ""} sans prix : prix à confirmer, hors total.`] : []), ...(livraisonLe ? [`Livraison souhaitée le ${livraisonLe}. On s'appelle pour caler les détails.`] : []), `Sur ${reference}. Facturation et paiement comme d'habitude, sur le compte du client chez vous.`],
    });
    // Le lien pour confirmer : écrit avant le mail (le mail le porte). La commande, elle, n'est notée qu'UNE FOIS LE MAIL
    // PARTI : jamais « commandé » sans bon de commande réellement envoyé au négoce.
    // RÈGLE CHANGÉE (25 décembre 2026) : avant, l'ancien lien de l'e-mail et celui du SMS s'arrêtaient avec la commande
    // (« Ce lien n'est plus valable » pour le négoce retenu) ; ils ouvrent maintenant la même page, qui montre sa commande.
    const jeton = await this.nouveauJeton(r.id);
    const piedBon = await this.piedNegoce(r.supplier.email, r.supplier.name);
    await this.mailer.send({
      attachments: [{ filename: `bon-de-commande-${numero}.pdf`, contentType: "application/pdf", contentBase64: Buffer.from(pdf).toString("base64") }],
      to: r.supplier.email,
      subject: `Bon de commande de ${company?.name ?? "votre client"}${total ? ` (${total})` : ""}`,
      text: [
        "Bonjour,",
        "",
        `${company?.name ?? "Votre client"} commande sur ${reference} :`,
        "",
        ...lignes.map((l) => `- ${l.designation} : ${String(l.quantite).replace(".", ",")} ${l.unite}${sansPrix(l) ? " (prix à confirmer)" : chiffre ? ` × ${prixUnitaire(prix[l.cle]!)} HT` : ""}`),
        chiffre ? `- Livraison : ${livraison > 0 ? `${euros(livraison)} HT` : "offerte"}` : "",
        "",
        total ? `Total : ${total}${aConfirmer ? `, hors ${aConfirmer > 1 ? `les ${aConfirmer} lignes` : "la ligne"} à confirmer` : ""}.` : "Prix et livraison : ceux de votre devis.",
        project?.address ? `Livraison : ${project.address}.` : "",
        // Greg, 16 novembre 2026, mot pour mot : le négoce retenu sait quand livrer, et que l'artisan l'appelle.
        livraisonLe ? `C'est OK pour moi, livraison souhaitée le ${livraisonLe}, on s'appelle pour caler les détails.` : "",
        company?.phone ? `Contact : ${company.phone}${company.email ? `, ${company.email}` : ""}.` : company?.email ? `Contact : ${company.email}.` : "",
        "",
        "Confirmez la commande d'un clic :",
        `${this.cfg.webAppUrl}/chiffrer/${jeton}`,
        "",
        `Facturation et paiement comme d'habitude, sur le compte du client chez vous. Envoyé avec ${NOM_APP}.`,
      ]
        .filter((l, i, t) => !(l === "" && (i === 0 || t[i - 1] === "")))
        .concat(piedBon)
        .join("\n"),
      negoce: true,
      ...repondreA,
      mustDeliver: true,
      envoi: { companyId: tenant.companyId, sorte: "commande", projectId: d.projectId, recipientId: r.id, destinataire: r.supplier.name },
    });
    // Le mail est parti : la commande est notée, et la demande passe « Commandé » chez ce négoce (suivi du chantier).
    await this.prisma.$transaction([
      this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { commandeLe: maintenant, suivi: "recue", livraisonSouhaitee: souhaitee } }),
      this.prisma.priceRequest.update({ where: { id: d.id }, data: { classifiedAt: maintenant, retainedSupplierIds: [r.supplier.id] } }),
    ]);
    // L'observatoire (Greg, 21 novembre 2026) : les prix de cette réponse deviennent des prix commandés. Jamais bloquant.
    await this.obs?.commande("perso", r.id).catch(() => undefined);
    // L'AVIS « NON RETENU » (Greg, 26 décembre 2026 ; avant : seulement si l'artisan répondait « Oui ») : chaque autre négoce
    // qui a fait une offre le reçoit tout seul, une fois ; une demande n'a qu'une commande.
    await this.ecrireAuxAutres(tenant, d, autresConsultes(d.recipients).filter((x) => x.id !== r.id && aFaitUneOffre(x)), PHRASE_OFFRE_NON_RETENUE);
    return this.vue(tenant, requestId);
  }

  /**
   * « PRÉVENIR LES NÉGOCES QUI N'ONT PAS RÉPONDU ? », juste après la commande. RÈGLE CHANGÉE (Greg, 26 décembre 2026) : avant
   * (16 novembre), la question valait pour tous les autres négoces ; ceux qui ont fait une offre reçoivent maintenant leur
   * avis tout seuls. « Oui » : les autres lisent que la demande est close. Le choix se note une seule fois.
   */
  async prevenirAutres(tenant: TenantContext, requestId: string, prevenir: boolean) {
    assertCanWrite(tenant);
    const d = await this.demandeDe(tenant, requestId);
    if (!d.recipients.some((r) => r.commandeLe)) throw new DomainError("conflict", "No order yet", { reason: "sans_commande", message: "Cette demande n'a pas encore de commande." });
    // Le choix se prend une fois (verrou en base : deux appuis ne font jamais deux envois).
    const pris = await this.prisma.priceRequest.updateMany({ where: { id: d.id, autresNegocesChoix: null }, data: { autresNegocesChoix: prevenir ? "oui" : "non", autresNegocesLe: this.now() } });
    if (pris.count === 0 || !prevenir) return this.vue(tenant, requestId);
    await this.ecrireAuxAutres(tenant, d, sansReponse(d.recipients), "Merci, ma demande de prix est close : ce n'est plus la peine de la chiffrer.");
    return this.vue(tenant, requestId);
  }

  /** Un mot court aux négoces non retenus : jamais le prix ni le nom du négoce retenu, ni les autres consultés. */
  private async ecrireAuxAutres(tenant: TenantContext, d: Awaited<ReturnType<DemandePersoService["demandeDe"]>>, destinataires: typeof d.recipients, phrase: string): Promise<void> {
    if (!destinataires.length) return;
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true } });
    const via = await this.expediteurDe(tenant.companyId).catch(() => null);
    const secours = await this.emailDe(tenant.companyId);
    for (const r of destinataires) {
      try {
        await this.mailer.send({
          to: r.supplier.email,
          subject: `${c?.name ?? "Votre client"} : suite à ma demande de prix`,
          text: ["Bonjour,", "", phrase, "", "Cordialement,", c?.name ?? "", "", `Envoyé avec ${NOM_APP}.`, ...(await this.piedNegoce(r.supplier.email, r.supplier.name))].join("\n"),
          negoce: true,
          // La réponse revient par l'adresse Mobiiz de l'artisan quand elle existe ; jamais son e-mail imprimé dans le texte.
          ...(via && r.etiquette ? { from: via.from, replyTo: via.replyTo(r.etiquette) } : secours ? { replyTo: secours } : {}),
          envoi: { companyId: tenant.companyId, sorte: "prevenir", projectId: d.projectId, recipientId: r.id, destinataire: r.supplier.name },
        });
      } catch {
        // La commande est déjà partie : un avis qui échoue ne la remet jamais en cause.
      }
    }
  }

  /** L'artisan dit « Livrée ». */
  async livree(tenant: TenantContext, requestId: string, recipientId: string) {
    assertCanWrite(tenant);
    const d = await this.demandeDe(tenant, requestId);
    const r = d.recipients.find((x) => x.id === recipientId && x.commandeLe);
    if (!r) throw notFound("Order");
    await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { suivi: "livree", livreLe: this.now() } });
    return this.vue(tenant, requestId);
  }

  /* --------------------------------------------------------------------------------- le chiffrage en ligne (négoce) */

  private async parJeton(jeton: string) {
    if (typeof jeton !== "string" || jeton.length < 20 || jeton.length > 100) throw notFound("Link");
    // Le lien de l'e-mail, ou celui du SMS « Préviens ton négoce » (Greg, 13 décembre 2026).
    const h = hacher(jeton);
    const r = await this.prisma.priceRequestRecipient.findFirst({
      // … ou un ancien lien de l'e-mail (25 décembre 2026) : il ouvre toujours la même demande.
      where: { OR: [{ tokenHash: h }, { jetonSmsHash: h }, { anciensJetonsHash: { has: h } }] },
      include: { supplier: { select: { name: true, email: true } }, priceRequest: { include: { company: { select: { id: true, name: true, address: true, phone: true } }, project: { select: { address: true, name: true } } } } },
    });
    if (!r) throw notFound("Link");
    return r;
  }

  /**
   * LE RÉSUMÉ DU CHANTIER EN HAUT DE LA PAGE (Greg, 11 décembre 2026) : ville de livraison, description courte (les deux
   * ou trois lignes du PDF, sans quantité), date de la demande, téléphone de l'artisan. Rien d'autre que le PDF envoyé.
   */
  private resumeDemande(d: { packet: unknown; createdAt: Date; company: { phone: string | null } }, sentAt: Date | null) {
    const p = (d.packet as SupplierPacket | null) ?? null;
    const bref = p ? (packetDocument(p).blocs.find((b) => b.numero === 0 && b.kind === "list")?.lignes as string[] | undefined) ?? [] : [];
    return {
      description: bref.slice(0, 3),
      date: (sentAt ?? d.createdAt).toISOString(),
      telephone: p?.expediteur?.telephone?.trim() || d.company.phone?.trim() || null,
      pdf: !!p,
    };
  }

  /** Le PDF de la demande, tel qu'il est parti (« Voir la demande (PDF) »), par le seul lien du négoce. */
  async pdfDemande(jeton: string): Promise<{ filename: string; bytes: Uint8Array }> {
    const r = await this.parJeton(jeton);
    const tenant = await this.tenantDe(r.priceRequest.company.id);
    if (!tenant || !this.demandes.pdf || !r.priceRequest.packet) throw notFound("Link");
    return this.demandes.pdf(tenant, r.priceRequestId, r.id);
  }

  /** Le propriétaire de l'entreprise agit pour elle (le négoce n'a pas de session). */
  private async tenantDe(companyId: string): Promise<TenantContext | null> {
    const m = await this.prisma.membership.findFirst({ where: { companyId, role: "owner" }, include: { company: { select: { trades: true } } } });
    return m ? { companyId, userId: m.userId, role: "owner", trades: m.company.trades } : null;
  }

  /**
   * « DÉPOSER MON DEVIS PDF » (Greg, 11 décembre 2026 : « presque tous font leur devis dans leur logiciel ») : un PDF ou une
   * photo, 10 Mo au plus, type vérifié sur le contenu (jamais sur le nom), un mot facultatif. Il arrive dans Messages
   * comme une réponse par e-mail ; Mobiiz ne le lit pas. Un double clic n'envoie qu'une fois (verrou sur la ligne). Le
   * négoce reçoit un e-mail de confirmation.
   */
  /** Un morceau d'un devis de plus de 3 Mo (rang 0, 1, 2…), gardé jusqu'au dépôt. */
  async recevoirMorceau(jeton: string, envoi: string, rang: number, octets: Buffer | null) {
    const r = await this.parJeton(jeton);
    const maintenant = this.now();
    await this.exigerOuverte(r);
    if (!octets || octets.length === 0) throw validationFailed("Chunk required", { reason: "fichier_requis", message: "Choisissez votre devis (PDF ou photo)." });
    if (rang < 0 || rang >= MORCEAUX_MAX || octets.length > DEVIS_MORCEAU_OCTETS) throw validationFailed("File too large", { reason: "fichier_trop_lourd", message: "Fichier trop lourd : 10 Mo maximum." });
    // Le ménage : les morceaux d'un envoi abandonné depuis plus de 24 heures.
    await this.prisma.depotDevisMorceau.deleteMany({ where: { createdAt: { lt: new Date(maintenant.getTime() - 86_400_000) } } });
    await this.prisma.depotDevisMorceau.upsert({ where: { recipientId_envoi_rang: { recipientId: r.id, envoi, rang } }, create: { recipientId: r.id, envoi, rang, contenu: new Uint8Array(octets) }, update: { contenu: new Uint8Array(octets) } });
    return { fait: true };
  }

  /** Les morceaux d'un envoi, recollés dans l'ordre (null s'il en manque un). */
  private async recoller(recipientId: string, envoi: string, morceaux: number): Promise<Buffer | null> {
    const lus = await this.prisma.depotDevisMorceau.findMany({ where: { recipientId, envoi }, orderBy: { rang: "asc" }, select: { rang: true, contenu: true } });
    if (lus.length !== morceaux || lus.some((m, i) => m.rang !== i)) return null;
    return Buffer.concat(lus.map((m) => Buffer.from(m.contenu)));
  }

  async deposerDevis(jeton: string, fichier: { nom: string; octets: Buffer } | null, mot: string | null, envoi: { id: string; morceaux: number; nom: string } | null = null) {
    try {
      return await this.deposer(jeton, fichier, mot, envoi);
    } catch (e) {
      // Un refus expliqué au négoce (fichier, demande close) n'est pas une panne ; le reste part en alerte à l'admin.
      if (!(e instanceof DomainError) || e.code === "internal_error") this.alerte(`Dépôt d'un devis négoce échoué : ${e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300)}. Fichier « ${(fichier?.nom ?? envoi?.nom ?? "?").slice(0, 80)} », ${fichier ? `${(fichier.octets.length / 1048576).toFixed(1)} Mo` : `${envoi?.morceaux ?? 0} morceaux`}.`);
      throw e;
    }
  }

  private async deposer(jeton: string, fichierDirect: { nom: string; octets: Buffer } | null, mot: string | null, envoi: { id: string; morceaux: number; nom: string } | null) {
    const r = await this.parJeton(jeton);
    let fichier = fichierDirect;
    if (!fichier && envoi) {
      const octets = await this.recoller(r.id, envoi.id, envoi.morceaux);
      if (!octets) throw validationFailed("Missing chunk", { reason: "envoi_incomplet", message: "L'envoi a été interrompu. Réessayez dans un instant." });
      fichier = { nom: envoi.nom, octets };
    }
    const d = r.priceRequest;
    const maintenant = this.now();
    await this.exigerOuverte(r);
    if (!fichier || fichier.octets.length === 0) throw validationFailed("File required", { reason: "fichier_requis", message: "Choisissez votre devis (PDF ou photo)." });
    if (fichier.octets.length > DEVIS_MAX_OCTETS) throw validationFailed("File too large", { reason: "fichier_trop_lourd", message: "Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger, ou répondez à l'e-mail avec le devis en pièce jointe." });
    const type = typeDuDevis(fichier.octets);
    if (!type) throw validationFailed("Unsupported file", { reason: "fichier_refuse", message: "Format non accepté : envoyez un PDF ou une photo (JPEG ou PNG)." });
    if (!this.devisDepose) throw new DomainError("conflict", "Deposit unavailable", { reason: "depot_indisponible" });
    // LE VERROU (RÈGLE CHANGÉE le 25 décembre 2026) : un second envoi DU MÊME FICHIER dans la minute (double clic, réseau
    // qui rejoue) ne range rien de plus. Avant : tout envoi dans la minute, même un autre fichier ; la « version
    // corrigée » envoyée tout de suite était jetée alors que l'écran disait « Devis envoyé ».
    const empreinte = createHash("sha256").update(fichier.octets).digest("hex");
    // Greg, 11 décembre 2026 : « En déposant votre devis, vous acceptez les conditions » (sans case) ; la version acceptée
    // est gardée comme pour la saisie des prix (empreinte de l'e-mail seulement), une fois par version majeure.
    if (!(await this.conditionsAJour(r.supplier.email)))
      await this.prisma.acceptationConditionsNegoce.create({ data: { emailHash: createHash("sha256").update(r.supplier.email.trim().toLowerCase()).digest("hex"), version: CONDITIONS_NEGOCE_VERSION, accepteLe: maintenant, source: "depot" } });
    const pris = await this.prisma.priceRequestRecipient.updateMany({
      where: { id: r.id, OR: [{ devisDeposeLe: null }, { devisDeposeLe: { lt: new Date(maintenant.getTime() - 60_000) } }, { devisEmpreinte: null }, { devisEmpreinte: { not: empreinte } }] },
      data: { devisDeposeLe: maintenant, devisEmpreinte: empreinte },
    });
    if (pris.count === 0) return { fait: true, deja: true };
    const extension = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : "jpg";
    const propre = (t: string) => [...t].filter((c) => c >= " " && c !== "/" && c !== "\\").join("").trim();
    // Une photo (Greg, 12 décembre 2026) : « IMG_0001.jpg » ne dit rien à l'artisan → « Devis Tuilerie de l'Ouest 12-12-2026.jpg ».
    // Un PDF garde le nom donné par le négoce (souvent le numéro de son devis).
    const jour = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" }).format(maintenant).replace(/\//g, "-");
    const base =
      type === "application/pdf"
        ? propre(fichier.nom).replace(/\.[a-z0-9]{1,5}$/i, "").trim().slice(0, 80) || "devis"
        : `Devis ${propre(r.supplier.name).slice(0, 60)} ${jour}`.replace(/\s+/g, " ");
    try {
      await this.devisDepose({ companyId: d.company.id, recipientId: r.id, projectId: d.projectId, chantier: d.project.name ?? null, negoce: { nom: r.supplier.name, email: r.supplier.email }, fichier: { nom: `${base}.${extension}`, type, contenu: new Uint8Array(fichier.octets) }, mot: mot?.trim().slice(0, 1000) || null });
    } catch (e) {
      // Rien de rangé : le verrou revient à son état d'avant (un premier devis déjà arrivé reste noté), le négoce peut
      // réessayer (les morceaux restent pour le nouvel essai).
      await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { devisDeposeLe: r.devisDeposeLe, devisEmpreinte: r.devisEmpreinte } });
      throw e;
    }
    if (envoi) await this.prisma.depotDevisMorceau.deleteMany({ where: { recipientId: r.id, envoi: envoi.id } });
    await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { refuseLe: null, ...(r.status === "sent" || r.status === "declined" ? { status: "received" as const } : {}) } }).catch(() => undefined);
    await this.mailer
      .send({
        to: r.supplier.email,
        subject: `Devis bien reçu · ${d.company.name}`,
        text: ["Bonjour,", "", `Votre devis est bien arrivé chez ${d.company.name}${d.project.name ? `, pour la demande « ${d.project.name} »` : ""}.`, `${d.company.name} vous recontacte directement.`, "", "Merci,", NOM_APP, ...(await this.piedNegoce(r.supplier.email, r.supplier.name))].join("\n"),
        negoce: true,
      })
      .catch(() => undefined);
    return { fait: true, deja: false, abonnement: await this.propositionAbonnement({ ...r, devisDeposeLe: maintenant }, r.priceRequest).catch(() => null) };
  }

  /**
   * LES CONDITIONS SUR LA PAGE DE CHIFFRAGE (Greg, 30 novembre 2026) : une case obligatoire « J'accepte les conditions »,
   * redemandée à chaque version majeure (`CONDITIONS_NEGOCE_MAJEURE`). Avant : vérifiées seulement au dépôt d'une grille
   * de l'ancien groupé (supprimé), donc plus nulle part. Une acceptation à jour, sur cette page ou dans l'espace négoce,
   * vaut pour toutes les demandes de cette adresse ; l'e-mail n'est gardé que par son empreinte.
   */
  private async conditionsAJour(email: string): Promise<boolean> {
    const e = email.trim().toLowerCase();
    const faites = await this.prisma.acceptationConditionsNegoce.findMany({ where: { emailHash: createHash("sha256").update(e).digest("hex") }, select: { version: true } });
    if (faites.some((a) => conditionsNegoceAJour(a.version))) return true;
    const compte = await this.prisma.compteNegoce.findFirst({ where: { email: { equals: e, mode: "insensitive" } }, select: { conditionsVersion: true } });
    return conditionsNegoceAJour(compte?.conditionsVersion);
  }

  /** Ce que voit le négoce : le nom de l'artisan (il a donné son accord), la liste, la ville de livraison ; jamais un prix d'un autre. */
  async page(jeton: string) {
    const r = await this.parJeton(jeton);
    const d = r.priceRequest;
    const maintenant = this.now();
    const ville = (d.project.address ?? "").replace(/^.*\b\d{5}\s*/, "").trim() || null;
    const abonnement = await this.propositionAbonnement(r, d).catch(() => null);
    // 25 décembre 2026 : la commande est partie chez un autre négoce. La page le dit simplement (« Cette demande est
    // close »), jamais chez qui ni à quel prix.
    // 1er janvier 2027 : « C'est réglé » (commandé ailleurs ou abandonné) ferme aussi la demande pour chaque négoce non retenu.
    const attribuee = (await this.attribueeAilleurs(r)) || (!!d.regleLe && !r.commandeLe);
    // Recette du 25 décembre 2026 (rejeu) : après le dépôt, le négoce relit le NOM du fichier qu'il a envoyé (le dernier).
    const dernierDevis = r.devisDeposeLe
      ? await this.prisma.emailRecuFichier.findFirst({ where: { email: { recipientId: r.id } }, orderBy: { email: { recuLe: "desc" } }, select: { nom: true } }).catch(() => null)
      : null;
    return {
      abonnement,
      attribuee,
      artisan: d.company.name,
      negoce: r.supplier.name,
      but: d.but ?? "chiffrer",
      dateBesoin: d.dueDate,
      ville,
      close: !!d.closLe && maintenant >= d.closLe,
      lignes: this.lignes(d.lines),
      validiteMin: VALIDITE_MIN_JOURS,
      etat: r.commandeLe ? "commande" : r.refuseLe ? "refuse" : r.reponduLe ? "repondu" : "a_chiffrer",
      reponse: r.reponduLe ? { prix: r.prix, livraisonHt: Number(r.livraisonHt ?? 0), delaiJours: r.delaiJours, validiteJours: r.validiteJours, valideJusquau: finDeValidite(r.reponduLe, r.validiteJours ?? VALIDITE_MIN_JOURS), ...this.conditions(r, this.lignes(r.priceRequest.lines).length) } : null,
      commande: r.commandeLe ? { le: r.commandeLe, suivi: r.suivi } : null,
      // Le parcours du négoce (6 novembre 2026, point 13).
      refusMotif: r.refuseLe ? r.refusMotif : null,
      precision: r.precisionQuestion ? { question: r.precisionQuestion, reponse: r.precisionReponse, repondueLe: r.precisionRepondueLe } : null,
      demande: this.resumeDemande(d, r.sentAt),
      // Le devis du négoce est arrivé (déposé sur cette page, ou joint à sa réponse par e-mail).
      devis: r.devisDeposeLe || r.documentId ? { le: (r.devisDeposeLe ?? r.updatedAt).toISOString(), depose: !!r.devisDeposeLe, nom: dernierDevis?.nom ?? null } : null,
      conditions: { version: CONDITIONS_NEGOCE_VERSION, aAccepter: !(await this.conditionsAJour(r.supplier.email)) },
    };
  }

  /** « J'ai besoin d'une précision » : la question part à l'artisan (e-mail), qui répond depuis son suivi. */
  async demanderPrecision(jeton: string, question: string) {
    const r = await this.parJeton(jeton);
    const d = r.priceRequest;
    // RÈGLE CHANGÉE (recette du 1er janvier 2027) : avant, une question passait encore après la commande chez un autre
    // négoce ou après « C'est réglé » (seule la date de réponse la refusait) ; elle est refusée comme les prix.
    await this.exigerOuverte(r);
    const texte = question.trim();
    if (texte.length < 3) throw validationFailed("Question required", { reason: "question_requise", message: "Écrivez votre question." });
    await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { precisionQuestion: texte, precisionDemandeeLe: this.now(), precisionReponse: null, precisionRepondueLe: null } });
    // Cette alerte porte « Ne plus recevoir ces e-mails » (25 décembre 2026) : elle respecte donc ce réglage (avant : elle
    // partait même coupée). La question reste dans « À faire » et dans le suivi de la demande.
    const coupes = await this.prisma.company.findUnique({ where: { id: d.company.id }, select: { emailsCoupesLe: true } });
    const emailArtisan = coupes?.emailsCoupesLe ? null : await this.emailDe(d.company.id);
    if (emailArtisan)
      await this.mailer
        .send({
          to: emailArtisan,
          subject: `${r.supplier.name} a besoin d'une précision`,
          text: ["Bonjour,", "", `${r.supplier.name} a besoin d'une précision pour chiffrer ta demande :`, "", `« ${texte} »`, "", "Réponds-lui depuis le suivi de ta demande :", `${this.cfg.webAppUrl}/chantiers/${d.projectId}?onglet=suivi`, "", NOM_APP, ...(this.cfg.lienStop ? ["", `Ne plus recevoir ces e-mails : ${this.cfg.lienStop(d.company.id)}`] : [])].join("\n"),
        })
        .catch(() => undefined);
    return { fait: true };
  }

  /** La réponse de l'artisan à une précision : enregistrée, envoyée au négoce (vouvoiement), visible sur sa page. */
  async repondrePrecision(tenant: TenantContext, recipientId: string, reponse: string) {
    assertCanWrite(tenant);
    if (!isUuid(recipientId)) throw notFound("Recipient");
    const r = await this.prisma.priceRequestRecipient.findFirst({
      where: { id: recipientId, priceRequest: { companyId: tenant.companyId } },
      include: { supplier: { select: { name: true, email: true } }, priceRequest: { select: { company: { select: { name: true } } } } },
    });
    if (!r) throw notFound("Recipient");
    if (!r.precisionQuestion) throw validationFailed("No question", { reason: "pas_de_question" });
    const texte = reponse.trim();
    if (texte.length < 1) throw validationFailed("Answer required", { reason: "reponse_requise", message: "Écris ta réponse." });
    await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { precisionReponse: texte, precisionRepondueLe: this.now() } });
    await this.mailer.send({
      to: r.supplier.email,
      subject: `Réponse à votre question : ${r.priceRequest.company.name}`,
      text: ["Bonjour,", "", `Vous demandiez : « ${r.precisionQuestion} »`, "", `Réponse de ${r.priceRequest.company.name} : « ${texte} »`, "", "Vous pouvez reprendre votre chiffrage avec le lien de la demande reçue.", "", NOM_APP, ...(await this.piedNegoce(r.supplier.email, r.supplier.name))].join("\n"),
      negoce: true,
    });
    return { fait: true };
  }

  /**
   * Le coût réellement livré (Greg, 7 novembre 2026) : la disponibilité se DÉDUIT des lignes chiffrées (jamais
   * redemandée), puis ce que le négoce a dit (livraison unique ou plusieurs, minimum de commande, déchargement).
   */
  private conditions(r: { prix: unknown; livraisons: string | null; minimumCommandeHt: unknown; dechargement: string | null }, nbLignes: number) {
    const chiffrees = r.prix && typeof r.prix === "object" ? Object.values(r.prix as Record<string, unknown>).filter((v) => typeof v === "number").length : 0;
    return {
      disponibilite: chiffrees === 0 ? null : chiffrees >= nbLignes ? ("complete" as const) : ("partielle" as const),
      lignesChiffrees: chiffrees,
      lignesDemandees: nbLignes,
      livraisons: r.livraisons === "plusieurs" ? ("plusieurs" as const) : r.livraisons === "unique" ? ("unique" as const) : null,
      minimumCommandeHt: r.minimumCommandeHt == null ? null : Number(r.minimumCommandeHt),
      dechargement: r.dechargement,
    };
  }

  private async superviserOffre(recipientId: string, priceRequestId: string, nom: string, companyId: string, lignes: { cle: string; designation: string }[], prix: Record<string, number>) {
    const chiffrees = lignes.filter((l) => prix[l.cle] !== undefined).length;
    if (chiffrees < lignes.length)
      await signalerException(this.prisma, { type: "offre_incomplete", cle: recipientId, titre: `${nom} a chiffré ${chiffrees} ligne${chiffrees > 1 ? "s" : ""} sur ${lignes.length}`, detail: `Lignes sans prix : ${lignes.filter((l) => prix[l.cle] === undefined).map((l) => l.designation).slice(0, 10).join(" ; ")}`, companyId });
    const autres = (await this.prisma.priceRequestRecipient.findMany({ where: { priceRequestId, id: { not: recipientId }, reponduLe: { not: null } }, select: { prix: true } })).filter((a) => a.prix && typeof a.prix === "object");
    const ecarts = lignes.filter((l) => {
      const v = prix[l.cle];
      if (v === undefined) return false;
      const ailleurs = autres.map((a) => (a.prix as Record<string, unknown>)[l.cle]).filter((x): x is number => typeof x === "number");
      return prixIncoherent(v, ailleurs);
    });
    if (ecarts.length)
      await signalerException(this.prisma, { type: "prix_incoherent", cle: recipientId, titre: `Prix très éloignés des autres offres chez ${nom}`, detail: ecarts.map((l) => `${l.designation} : ${prix[l.cle]} € HT`).slice(0, 10).join(" ; "), companyId });
  }

  async chiffrer(jeton: string, body: { prix: Record<string, number>; livraisonHt: number; delaiJours: number | null; validiteJours: number; livraisons?: "unique" | "plusieurs" | null; minimumCommandeHt?: number | null; dechargement?: string | null; conditionsAcceptees?: boolean; prixConfirmes?: boolean }) {
    const r = await this.parJeton(jeton);
    const d = r.priceRequest;
    const maintenant = this.now();
    await this.exigerOuverte(r);
    if (!validiteAcceptee(body.validiteJours)) throw validationFailed("Validity of at least 7 days", { reason: "validite_trop_courte", min: VALIDITE_MIN_JOURS });
    const cles = new Set(this.lignes(d.lines).map((l) => l.cle));
    const prix = Object.fromEntries(Object.entries(body.prix).filter(([k, v]) => cles.has(k) && Number.isFinite(v) && v >= 0));
    // Une grille partielle est acceptée ; une réponse vide, non.
    if (Object.keys(prix).length === 0) throw validationFailed("At least one price", { reason: "aucun_prix" });
    // « AVERTIR SANS IMPOSER » (recette du 1er janvier 2027 : 450 € l'ardoise, 1 125 350 € HT, parti sans un mot). Un prix
    // unitaire hors d'échelle (`prixUnitairesAConfirmer`) revient au négoce comme une question, une fois : rien n'est
    // enregistré tant qu'il n'a pas dit « c'est bien ça » (`prixConfirmes`). Jamais un refus, jamais un prix corrigé.
    if (!body.prixConfirmes) {
      const douteux = new Set(prixUnitairesAConfirmer(this.lignes(d.lines), prix));
      if (douteux.size > 0)
        return {
          fait: false as const,
          aConfirmer: this.lignes(d.lines)
            .filter((l) => douteux.has(l.cle))
            .map((l) => ({ cle: l.cle, designation: l.designation, quantite: l.quantite, unite: l.unite, prixHt: prix[l.cle]!, totalHt: Math.round(Number((prix[l.cle]! * l.quantite * 100).toPrecision(12))) / 100 })),
          abonnement: null,
        };
    }
    // La case des conditions : obligatoire tant que la version majeure n'est pas acceptée par cette adresse.
    if (!(await this.conditionsAJour(r.supplier.email))) {
      if (body.conditionsAcceptees !== true) throw validationFailed("Conditions must be accepted", { reason: "conditions_a_accepter", version: CONDITIONS_NEGOCE_VERSION });
      await this.prisma.acceptationConditionsNegoce.create({ data: { emailHash: createHash("sha256").update(r.supplier.email.trim().toLowerCase()).digest("hex"), version: CONDITIONS_NEGOCE_VERSION, accepteLe: maintenant, source: "chiffrage" } });
    }
    await this.prisma.priceRequestRecipient.update({
      where: { id: r.id },
      data: { prix, livraisonHt: body.livraisonHt, delaiJours: body.delaiJours, validiteJours: body.validiteJours, livraisons: body.livraisons ?? null, minimumCommandeHt: body.minimumCommandeHt ?? null, dechargement: body.dechargement ?? null, reponduLe: maintenant, refuseLe: null, status: "received" },
    });
    // Lot 6 : la file d'exceptions (offre incomplète, prix incohérent face aux autres négoces de la même demande).
    await this.superviserOffre(r.id, r.priceRequestId, r.supplier.name, d.company.id, this.lignes(d.lines), prix);
    const autresReponses = (await this.prisma.priceRequestRecipient.findMany({ where: { priceRequestId: r.priceRequestId, id: { not: r.id }, reponduLe: { not: null } }, select: { id: true, prix: true } })).map((a) => ({ negoceId: a.id, prix: (a.prix as Record<string, number> | null) ?? {} }));
    // L'observatoire : le prix de chaque ligne chiffrée, sans le négoce ni l'artisan.
    await this.obs
      ?.enregistrer({
        type: "perso",
        sourceId: r.id,
        departement: zoneDuCodePostal(d.project.address) ?? zoneDuCodePostal(d.company.address),
        // Un prix « à vérifier » face aux autres réponses de la demande n'alimente pas les prix constatés.
        lignes: this.lignes(d.lines)
          .filter((l) => prix[l.cle] !== undefined && !prixAVerifier(prix[l.cle]!, reperesDeLigne(l.cle, r.id, autresReponses, null)))
          .map((l) => ({ designation: l.designation, unite: l.unite, quantite: l.quantite || null, prixHt: prix[l.cle]! })),
      })
      .catch(() => undefined);
    // L'artisan est prévenu (tutoiement) ; un e-mail, jamais le prix d'un autre négoce. Greg, 18 novembre 2026 : aussi dans
    // la cloche (avant : l'e-mail seul), et l'e-mail suit ses réglages (« Prix et négoces », e-mails, opposition en un clic).
    await ecrireAlerte(this.prisma, d.company.id, { categorie: "prix", genre: "action", titre: "Un négoce a chiffré ta demande", detail: `${r.supplier.name}${d.project.name ? ` · ${d.project.name}` : ""}`.slice(0, 120), action: "Comparer les offres", href: `/chantiers/${d.projectId}`, cle: `chiffrage:${r.id}` }).catch(() => false);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, l'e-mail « X a chiffré ta demande » ; maintenant, l'e-mail unique de
    // notification de message (expéditeur, début du message, « Voir le message »), avec son récapitulatif de 15 minutes.
    await this.cfg.messages
      ?.signaler(d.company.id, `chiffrage:${r.id}`, { sorte: "negoce", expediteur: r.supplier.name, extrait: `A chiffré ta demande${d.project.name ? ` (${d.project.name})` : ""}. Compare les offres livraison comprise.`, href: `/chantiers/${d.projectId}` })
      .catch(() => undefined);
    return { fait: true as const, abonnement: await this.propositionAbonnement({ ...r, reponduLe: maintenant }, d).catch(() => null) };
  }

  /** Après la première réponse : le lien d'inscription de l'espace négoce (le parcours existant), sauf compte déjà inscrit. */
  /**
   * « RECEVOIR LES PROCHAINES DEMANDES DES ARTISANS DE VOTRE SECTEUR ? » (Greg, 13 décembre 2026) : proposé au négoce
   * qui vient de répondre (devis déposé ou prix saisis), pas encore inscrit, jamais à une adresse sur la liste
   * d'exclusion. Département du chantier coché d'office ; il choisit ses métiers ; consentement explicite.
   * RÈGLE CHANGÉE : avant, la carte « Créer mon compte négoce » menait à l'inscription complète (SIRET, dépôts, paliers).
   */
  private async propositionAbonnement(r: { supplier: { email: string }; reponduLe: Date | null; devisDeposeLe?: Date | null }, d: { company: { address: string | null }; project: { address: string | null } }) {
    if (!r.reponduLe && !r.devisDeposeLe) return null;
    if (!this.cfg.abonnerZone) return null;
    const email = r.supplier.email.trim().toLowerCase();
    if (await estExclu(this.prisma, { email, siret: null })) return null;
    if (await this.prisma.compteNegoce.findFirst({ where: { email, inscritLe: { not: null } }, select: { id: true } })) return null;
    const departement = zoneDuCodePostal(d.project.address) ?? zoneDuCodePostal(d.company.address);
    return { question: QUESTION_ABONNEMENT_ZONE, consentement: CONSENTEMENT_ZONE, email, departements: departement ? [departement] : [] };
  }

  /** Le négoce dit oui : son compte, ses départements, ses métiers, son consentement (texte et date gardés). */
  async abonnerZone(jeton: string, b: { departements: string[]; offre: "generaliste" | "specialiste"; familles?: string[]; consentement: boolean }) {
    const r = await this.parJeton(jeton);
    if (!r.reponduLe && !r.devisDeposeLe) throw new DomainError("conflict", "Answer first", { reason: "reponse_d_abord" });
    if (!this.cfg.abonnerZone) throw new DomainError("conflict", "Unavailable", { reason: "indisponible" });
    return this.cfg.abonnerZone({ email: r.supplier.email, enseigne: r.supplier.name, departements: b.departements, offre: b.offre, familles: b.familles, consentement: b.consentement }, this.now());
  }

  private async invitationCompte(s: { name: string; email: string }, adresseEntreprise: string | null, adresseChantier: string | null): Promise<{ phrase: string; lien: string } | null> {
    const departement = zoneDuCodePostal(adresseChantier) ?? zoneDuCodePostal(adresseEntreprise);
    if (!departement) return null;
    const email = s.email.toLowerCase();
    const inscrit = await this.prisma.compteNegoce.findFirst({ where: { email, inscritLe: { not: null } }, select: { id: true } });
    if (inscrit) return null;
    const negoce = (await this.prisma.negoce.findUnique({ where: { email_departement: { email, departement } } })) ?? (await this.prisma.negoce.create({ data: { nom: s.name, email, departement } }));
    // Recette du 13 novembre 2026 (B8) : l'invitation rend déjà le lien COMPLET ; le remettre derrière l'adresse du site
    // donnait « Page introuvable ». Un simple jeton (anciens branchements) reçoit toujours son adresse.
    // Greg, 15 novembre 2026 : « Un négoce reçoit un seul e-mail, avec la demande et le lien pour créer son accès. » Le lien
    // part dans la demande de prix et s'affiche après la réponse ; plus d'e-mail « créez votre accès » à part.
    const invitation = await this.inviter({ id: negoce.id, email: negoce.email, siret: negoce.siret, nom: negoce.nom, compteId: negoce.compteId }, { sansEmail: true });
    return { phrase: PHRASE_COMPTE_APRES_REPONSE, lien: /^https?:\/\//.test(invitation) ? invitation : `${this.cfg.webAppUrl}/negoce/rejoindre/${invitation}` };
  }

  /**
   * UNE DEMANDE CLOSE NE REÇOIT PLUS RIEN DU NÉGOCE (recette du 1er janvier 2027) : ni prix, ni devis, ni question, ni
   * refus. UNE seule règle pour les six gestes de sa page, et une phrase claire au vouvoiement. Close : la date de réponse
   * est passée, la commande est partie (chez lui ou chez un autre), ou l'artisan a dit « C'est réglé ». Jamais chez qui
   * ni à quel prix.
   */
  private async exigerOuverte(r: { id: string; priceRequestId: string; commandeLe: Date | null; priceRequest: { closLe: Date | null; regleLe: Date | null } }): Promise<void> {
    const d = r.priceRequest;
    if (d.closLe && this.now() >= d.closLe) throw new DomainError("conflict", "Request closed", { reason: "demande_close", message: "Cette demande est close : la date de réponse est passée." });
    if (r.commandeLe) throw new DomainError("conflict", "Already ordered", { reason: "deja_commande", message: "La commande est déjà passée : cette demande est close." });
    if (d.regleLe || (await this.attribueeAilleurs(r))) throw new DomainError("conflict", "Request closed", { reason: "demande_close", message: "Cette demande est close : votre client n'attend plus de réponse." });
  }

  /** La commande est partie chez un autre négoce : la demande est close pour celui-ci. */
  private async attribueeAilleurs(r: { id: string; priceRequestId: string; commandeLe: Date | null }): Promise<boolean> {
    return !r.commandeLe && (await this.prisma.priceRequestRecipient.count({ where: { priceRequestId: r.priceRequestId, commandeLe: { not: null }, id: { not: r.id } } })) > 0;
  }

  /** « Revenir sur mon refus » (Greg, 26 décembre 2026) : tant que la demande n'est pas close, le négoce peut de nouveau répondre. */
  async reprendre(jeton: string) {
    const r = await this.parJeton(jeton);
    await this.exigerOuverte(r);
    if (r.refuseLe) await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { refuseLe: null, refusMotif: null, status: r.reponduLe || r.devisDeposeLe || r.documentId ? "received" : "sent" } });
    return { fait: true };
  }

  /** « Je ne peux pas chiffrer » : le motif (facultatif) va à l'artisan ; plus de relance. */
  async refuser(jeton: string, motif?: string | null) {
    const r = await this.parJeton(jeton);
    // RÈGLE CHANGÉE (recette du 1er janvier 2027) : avant, un refus passait encore sur une demande close (l'artisan lisait
    // « Ne chiffre pas » après sa commande) ; il est refusé comme les prix.
    await this.exigerOuverte(r);
    const deja = !!r.refuseLe;
    const texte = motif?.trim() || null;
    await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { refuseLe: this.now(), status: "declined", refusMotif: texte } });
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, l'e-mail « X ne peut pas chiffrer ta demande » ; maintenant, l'e-mail
    // unique de notification de message.
    if (!deja)
      await this.cfg.messages
        ?.signaler(r.priceRequest.company.id, `refus:${r.id}`, { sorte: "negoce", expediteur: r.supplier.name, extrait: `Ne peut pas chiffrer ta demande${texte ? ` : « ${texte} »` : "."} Tu peux l'envoyer à un autre négoce.`, href: `/chantiers/${r.priceRequest.projectId}?onglet=suivi` })
        .catch(() => undefined);
    return { fait: true };
  }

  /** Le négoce confirme la commande reçue. */
  async confirmer(jeton: string) {
    const r = await this.parJeton(jeton);
    if (!r.commandeLe) throw validationFailed("No order", { reason: "pas_de_commande" });
    if (r.suivi === "recue") await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: { suivi: "confirmee", confirmeLe: this.now() } });
    return { fait: true };
  }

  /** L'e-mail de l'entreprise : celui du profil, sinon celui du propriétaire du compte (comme la demande de devis). */
  private async emailDe(companyId: string): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { contactEmail: true, memberships: { where: { role: "owner" }, select: { user: { select: { email: true } } }, take: 1 } } });
    return c?.contactEmail ?? c?.memberships[0]?.user.email ?? null;
  }

  /* ----------------------------------------------------------------------------------- la tâche (relances, clôtures) */

  /**
   * LES RELANCES (lot final, point 6) : à mi-délai, l'artisan est prévenu que son négoce n'a pas répondu (« Appelle ton
   * commercial ») et le négoce reçoit un rappel à son nom (au plus tard à 48 h ouvrées) ; la veille de la date limite,
   * l'artisan est prévenu encore. Jamais après une réponse, un refus ou la date limite ; deux messages au plus par négoce.
   */
  async tache(maintenant = this.now()): Promise<{ relances: number; rappels: number; suivis: number }> {
    const attente = await this.prisma.priceRequestRecipient.findMany({
      where: { reponduLe: null, refuseLe: null, status: "sent", OR: [{ relanceLe: null }, { rappelVeilleLe: null }], priceRequest: { OR: [{ closLe: null }, { closLe: { gt: maintenant } }], company: { memberships: { none: { user: filtreVisiteurs() } } } } },
      include: { supplier: { select: { name: true, email: true, contactName: true, phone: true } }, priceRequest: { select: { id: true, but: true, dueDate: true, closLe: true, projectId: true, companyId: true, company: { select: { name: true } } } } },
      take: 500,
    });
    let relances = 0;
    let rappels = 0;
    for (const r of attente) {
      const d = r.priceRequest;
      const envoyeLe = r.sentAt ?? r.createdAt;
      // La date limite : « réponse avant le X » (fin de journée), sinon la clôture de la demande perso, sinon 30 jours.
      const dateLimite = d.dueDate ? new Date(d.dueDate.getTime() + 86_400_000) : (d.closLe ?? clotureDeLaDemande(envoyeLe, null));
      const dues = relancesDues(
        { envoyeLe, dateLimite, reponduLe: null, refuseLe: null, rappelMiLe: r.rappelMiLe, rappelVeilleLe: r.rappelVeilleLe, relanceNegoceLe: r.relanceLe, relanceNegoceAuPlusTard: plusHeuresOuvrees(envoyeLe, HEURES_OUVREES_RELANCE) },
        maintenant,
      );
      if (dues.negoce) {
        // Un nouveau lien (l'ancien n'est connu que haché, on ne peut pas le réécrire) ; l'ancien reste valable.
        const jeton = await this.nouveauJeton(r.id, { relanceLe: maintenant });
        const pied = await this.piedNegoce(r.supplier.email, r.supplier.name);
        const via = await this.expediteurDe(d.companyId).catch(() => null);
        // Recette du 25 décembre 2026 : la relance joint le PDF de la demande, comme le premier e-mail (le négoce n'a
        // pas à retrouver le premier message). Un PDF qui ne se prépare pas ne bloque jamais la relance.
        const tenant = await this.tenantDe(d.companyId).catch(() => null);
        const joint = tenant && this.demandes.pdf ? await this.demandes.pdf(tenant, d.id, r.id).catch(() => null) : null;
        const m = mailRelanceDemande({ entreprise: d.company.name, dateLimite: d.dueDate ?? new Date(dateLimite.getTime() - 86_400_000), lien: `${this.cfg.webAppUrl}/chiffrer/${jeton}`, prenomCommercial: r.supplier.contactName, individuelle: true, sansDate: !d.dueDate });
        await this.mailer
          .send({ to: r.supplier.email, subject: m.objet, text: [m.texte, ...pied].join("\n"), negoce: true, html: mailEnHtml(m.texte, `${this.cfg.webAppUrl}/chiffrer/${jeton}`), ...(joint ? { attachments: [{ filename: joint.filename, contentType: "application/pdf", contentBase64: Buffer.from(joint.bytes).toString("base64") }] } : {}), ...(via ? { from: via.from, ...(r.etiquette ? { replyTo: via.replyTo(r.etiquette) } : {}) } : {}), envoi: { companyId: d.companyId, sorte: "relance", projectId: d.projectId, recipientId: r.id, destinataire: r.supplier.name } })
          .catch(() => undefined);
        relances++;
      }
      if (dues.artisan && this.prevenir) {
        await this.prisma.priceRequestRecipient.update({ where: { id: r.id }, data: dues.artisan === "mi" ? { rappelMiLe: maintenant } : { rappelMiLe: r.rappelMiLe ?? maintenant, rappelVeilleLe: maintenant } });
        const phrase = phraseRelanceArtisan(r.supplier.name);
        const url = d.projectId ? `/chantiers/${d.projectId}` : "/";
        const appeler = r.supplier.phone ? `Appeler ${r.supplier.contactName?.trim() || r.supplier.name} : ${r.supplier.phone}` : null;
        await this.prevenir(
          d.companyId,
          { titre: `${r.supplier.name} n'a pas encore répondu`, corps: phrase, url, etiquette: `relance-${r.id}` },
          { objet: `${r.supplier.name} n'a pas encore répondu`, texte: [phrase, ...(appeler ? ["", appeler] : []), "", `Renvoyer la demande : ${this.cfg.webAppUrl}${url}`, "", NOM_APP].join("\n") },
        ).catch(() => undefined);
        rappels++;
      }
    }
    return { relances, rappels, suivis: await this.rappelsDeSuivi(maintenant) };
  }

  /**
   * LE RAPPEL DE SUIVI (Greg, 16 novembre 2026) : « 7 jours après réception des réponses à une demande directe, si rien n'a
   * été commandé dans Mobiiz, rappel à l'artisan : "Où en es-tu avec cette demande ?" Un seul bouton "C'est réglé". Sans
   * clic, la demande reste en rappel. » Un seul message par demande (e-mail et notification) ; ensuite la demande reste
   * dans « À faire maintenant » jusqu'au clic. Jamais pour une demande commandée, retenue ou déjà réglée.
   */
  private async rappelsDeSuivi(maintenant: Date): Promise<number> {
    if (!this.prevenir) return 0;
    const demandes = await this.prisma.priceRequest.findMany({
      where: {
        suiviRappelLe: null,
        regleLe: null,
        classifiedAt: null,
        retainedSupplierIds: { isEmpty: true },
        recipients: { some: { OR: [{ reponduLe: { not: null } }, { status: "received" }] }, none: { commandeLe: { not: null } } },
        company: { memberships: { none: { user: filtreVisiteurs() } } },
        project: { status: { not: "archived" } },
      },
      select: { id: true, projectId: true, companyId: true, project: { select: { name: true } }, recipients: { select: { status: true, reponduLe: true, updatedAt: true } } },
      take: 500,
    });
    let suivis = 0;
    for (const d of demandes) {
      // La dernière réponse reçue (par le lien, ou un devis déposé ou reçu par e-mail).
      const dates = d.recipients.filter((r) => r.reponduLe || r.status === "received").map((r) => (r.reponduLe ?? r.updatedAt).getTime());
      if (dates.length === 0 || maintenant.getTime() - Math.max(...dates) < JOURS_AVANT_SUIVI * 86_400_000) continue;
      // Pris une seule fois, même si deux passages de la tâche se croisent.
      const pris = await this.prisma.priceRequest.updateMany({ where: { id: d.id, suiviRappelLe: null }, data: { suiviRappelLe: maintenant } });
      if (pris.count === 0) continue;
      const url = `/chantiers/${d.projectId}#fournisseurs`;
      const corps = `Tes négoces ont répondu pour « ${d.project.name} » il y a plus d'une semaine. Si c'est commandé ou abandonné, dis-le d'un clic : « C'est réglé ».`;
      await this.prevenir(
        d.companyId,
        { titre: QUESTION_SUIVI, corps, url, etiquette: `suivi-${d.id}` },
        { objet: `${QUESTION_SUIVI} (${d.project.name})`, texte: ["Bonjour,", "", corps, "", `Ouvrir la demande : ${this.cfg.webAppUrl}${url}`, "", NOM_APP].join("\n") },
      ).catch(() => undefined);
      suivis++;
    }
    return suivis;
  }

  /** « C'est réglé » : le seul bouton du rappel de suivi. La demande sort de « À faire » ; rien n'est envoyé à personne. */
  async regler(tenant: TenantContext, requestId: string) {
    assertCanWrite(tenant);
    const d = await this.demandeDe(tenant, requestId);
    if (!d.regleLe) await this.prisma.priceRequest.update({ where: { id: d.id }, data: { regleLe: this.now() } });
    return { regle: true };
  }

  /* ---------------------------------------------------------------------------------------------------- « Mes prix » */

  /** Les prix reçus (réponses) et payés (commandes) par CETTE entreprise. */
  private async prixDe(companyId: string): Promise<PrixRecu[]> {
    const recus = await this.prisma.priceRequestRecipient.findMany({
      where: { reponduLe: { not: null }, priceRequest: { companyId } },
      select: { id: true, priceRequestId: true, prix: true, reponduLe: true, commandeLe: true, supplier: { select: { name: true } }, priceRequest: { select: { lines: true } } },
    });
    const prix: PrixRecu[] = [];
    const tous = recus.map((r) => ({ negoceId: r.id, demande: r.priceRequestId, prix: (r.prix as Record<string, number> | null) ?? {} }));
    for (const r of recus) {
      const lignes = this.lignes(r.priceRequest.lines);
      const memeDemande = tous.filter((x) => x.demande === r.priceRequestId);
      for (const [cle, pu] of Object.entries((r.prix as Record<string, number> | null) ?? {})) {
        const l = lignes.find((x) => x.cle === cle);
        // Un prix « à vérifier » (620 € la pièce face à 1,10 €) n'entre pas dans « Mes prix », sauf s'il a été commandé.
        if (!r.commandeLe && prixAVerifier(pu, reperesDeLigne(cle, r.id, memeDemande, null))) continue;
        if (l) prix.push({ designation: l.designation, unite: l.unite, prixHt: pu, negoce: r.supplier.name, date: r.commandeLe ?? r.reponduLe!, source: r.commandeLe ? "paye" : "recu" });
      }
    }
    return prix;
  }

  async mesPrix(tenant: TenantContext) {
    const [prix, d] = await Promise.all([this.prixDe(tenant.companyId), this.droits.droits(tenant.companyId)]);
    const depuis = debutHistorique(d, this.now());
    return { formule: d.formule, depuis, articles: mesPrix(prix, depuis).map((a) => ({ ...a, repere: phraseDernierPrix(a) })) };
  }

  /** Le repère « Ton dernier prix pour cet article » par clé (tout l'historique : c'est son propre prix). */
  private async reperesDeMesPrix(companyId: string): Promise<Map<string, string>> {
    return new Map(mesPrix(await this.prixDe(companyId)).map((a) => [a.cle, phraseDernierPrix(a)]));
  }

  /** Le dernier prix unitaire HT payé ou reçu pour une clé de référence stricte (estimation des lignes groupables). */
  async dernierPrixPour(companyId: string): Promise<(cle: string, unite: string) => number | null> {
    const articles = mesPrix(await this.prixDe(companyId));
    return (cle, unite) => articles.find((a) => a.cle === `${cle}#${unite}`)?.dernier.prixHt ?? null;
  }

  /* ---------------------------------------------------------------------------------- « Vos résultats » (négoce) */

  async resultatsNegoce(compteId: string) {
    const compte = await this.prisma.compteNegoce.findUnique({ where: { id: compteId }, select: { email: true } });
    if (!compte) throw notFound("Account");
    const negoces = await this.prisma.negoce.findMany({ where: { compteId }, select: { id: true } });
    const ids = negoces.map((n) => n.id);
    const perso = await this.prisma.priceRequestRecipient.findMany({
      where: { OR: [{ negoceId: { in: ids } }, { supplier: { email: { equals: compte.email, mode: "insensitive" } } }], status: { not: "to_send" } },
      select: { reponduLe: true, status: true, commandeLe: true, prix: true, livraisonHt: true, priceRequest: { select: { lines: true } } },
    });
    let ca = 0;
    let gagnees = 0;
    for (const r of perso.filter((p) => p.commandeLe)) {
      gagnees++;
      const prix = (r.prix as Record<string, number> | null) ?? {};
      ca += this.lignes(r.priceRequest.lines).reduce((s, l) => s + (prix[l.cle] ?? 0) * l.quantite, 0) + Number(r.livraisonHt ?? 0);
    }
    return resultatsNegoce({ demandesRecues: perso.length, reponses: perso.filter((p) => negoceARepondu(p)).length, commandesGagnees: gagnees, caHt: ca });
  }
}
