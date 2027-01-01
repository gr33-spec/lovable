import type { CodesFondateursService } from "./codes-fondateurs.service.js";
import { randomBytes } from "node:crypto";
import {
  PRIX_LANCEMENT_PRO_HT,
  TARIFS,
  BANDEAU_MODE_TEST,
  EMETTEUR_FACTURES,
  MENTIONS_EDITEUR,
  NOM_APP,
  PAIEMENT_AUCUN,
  REGLAGES_ABONNEMENT_DEFAUT,
  actionPermise,
  bandeauEssai,
  bandeauGrace,
  emailRappelEssai,
  emailRenouvellementAnnuel,
  estFormule,
  etatAbonnement,
  eurosDeCentimes,
  finDePeriode,
  montantsFacture,
  numeroFacture,
  offresAbonnement,
  phraseEconomiePremierCycle,
  phrasePaywall,
  prixDeFormule,
  prixDeLAbonnement,
  prixAnnuelDeFormule,
  periodiciteDe,
  estPeriodicite,
  formuleDe as formuleEnregistree,
  prixDes,
  prorataVersProMax,
  rappelEssaiDu,
  rappelRenouvellementDu,
  reglagesAbonnementSchema,
  appliquerOffre,
  tarifEnCours,
  PHRASE_PRIX_GARANTI,
  type TarifPro,
  type ActionPayante,
  type DatesEssai,
  type EtatAbonnement,
  type EtatPaiement,
  type Formule,
  type Periodicite,
  type ReglagesAbonnement,
  type SerieFacture,
  type StatutPaiement,
  PHRASE_PREMIER_PAIEMENT_REFUSE,
  BOUTON_REESSAYER_PAIEMENT,
} from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { pdfDeTexte } from "../../../platform/pdf/pdf-texte.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { lienEmailsCoupes } from "../../privacy/index.js";
import type { StripeClient } from "./stripe.port.js";
import type { RegistreParrainage } from "../../../platform/reglages/registre-parrainage.js";

/** La transaction Prisma (le client de `$transaction`), sans dépendre du client généré. */
type Tx = Parameters<Extract<Parameters<PrismaService["$transaction"]>[0], (tx: never) => unknown>>[0];
/** Les champs de l'abonnement que change un événement. */
type MajAbonnement = { statut?: string; formule?: Formule; periodicite?: Periodicite; periodeDebut?: Date; periodeFin?: Date; echecLe?: Date | null; resiliationDemandeeLe?: Date | null; resilieLe?: Date | null; stripeCustomerId?: string; stripeSubscriptionId?: string; tarif?: string | null };

const CLE_REGLAGES = "abonnement:reglages";
const JOUR = 86_400_000;

/** Un événement de paiement, le même pour le paiement simulé et pour Stripe (Greg, point 4). */
export interface EvenementPaiement {
  type: "actif" | "renouvele" | "passage_promax" | "echec" | "resiliation_demandee" | "resilie";
  source: "simule" | "stripe" | "tache" | "artisan" | "admin";
  /** La formule payée par cet événement ; absente : celle de l'abonnement (Pro par défaut). */
  formule?: Formule;
  /** Au mois ou à l'année ; absente : celle de l'abonnement (mensuel par défaut). */
  periodicite?: Periodicite;
  /** Le tarif Pro payé (offre de lancement ou prix normal, 28 novembre 2026) ; absent : celui de l'abonnement. */
  tarif?: TarifPro;
  /** L'identifiant de l'événement (Stripe, session simulée) : un même événement n'est appliqué qu'une fois. */
  ref: string | null;
  periodeDebut?: Date;
  periodeFin?: Date;
  /** Le paiement encaissé (actif, renouvelé, passage à Pro) : la facture à émettre. Absent : aucune facture. */
  facture?: { ref: string; htCentimes?: number; tvaCentimes?: number; ttcCentimes?: number } | null;
  stripe?: { customerId?: string | null; subscriptionId?: string | null };
}

const dateFr = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

/**
 * L'ABONNEMENT ARTISAN (Greg, 24 octobre 2026). Tient l'état du paiement (table `abonnement`) à partir des événements, simulés
 * ou Stripe ; dit l'état de l'essai et du paywall (`etatAbonnement` du domaine) ; émet les factures (BATI INVEST, numéros
 * continus, série TEST en simulé) ; envoie les e-mails (échec, résiliation, rappels de fin d'essai avec l'économie réelle).
 * DEUX FORMULES (RÈGLE CHANGÉE, Greg, 15 novembre 2026) : Pro (29 € HT par mois) et Pro Max (49 € HT par mois), sans
 * engagement ; de Pro à Pro Max à tout moment, au prorata ; une résiliation prend effet à la fin du mois payé. Les anciens
 * « essentiel », « mensuel » et « annuel » comptent comme Pro (`formuleDe`) ; un ancien annuel garde son rappel. Avant
 * (30 octobre 2026) : Essentiel 19,90 € et Pro 39,90 €.
 */
/** Où ramène le paiement : l'écran de l'abonnement, ou « Mon site » (panneau « Publier »). */
export type RetourPaiement = "abonnement" | "mon-site";

export class AbonnementService {
  /** L'écart du premier cycle de l'entreprise (prix le plus cher reçu − prix choisi), branché par le regroupement. */
  private ecart: (companyId: string) => Promise<number | null> = async () => null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: Pick<AppConfig, "abonnement" | "webAppUrl" | "env" | "authSecret"> & { groupe?: Pick<AppConfig["groupe"], "facture"> },
    private readonly email: TransactionalEmailSender,
    private readonly stripe: StripeClient | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Les codes fondateurs à usage unique (10 décembre 2026) ; sans branchement, aucun code n'est accepté. */
  private codes: CodesFondateursService | null = null;
  brancherCodes(c: CodesFondateursService): void {
    this.codes = c;
  }

  /** Greg, 14 novembre 2026 : un paiement refusé prévient l'admin (adresse d'alerte). Sans branchement : rien. */
  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }

  /** Un événement Stripe ignoré parce qu'il ne se rattache à rien (25 décembre 2026) : une alerte, regroupée par l'alerteur. */
  private alerteWebhook: (message: string) => void = () => undefined;
  brancherAlerteWebhook(f: (message: string) => void): void {
    this.alerteWebhook = f;
  }

  /**
   * LE REGISTRE DU PARRAINAGE (Greg, 29 novembre 2026) : chaque paiement Stripe confirmé (facture « F ») et chaque
   * remboursement d'un filleul y est noté, APRÈS la facture et à côté d'elle : une panne du registre ne touche jamais
   * l'abonnement ni la facture, elle est signalée (alerte « Registre du parrainage »). Rien n'y est calculé ni versé.
   */
  private parrainage: RegistreParrainage | null = null;
  private alerteParrainage: (message: string) => void = () => undefined;
  /**
   * PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026) : à chaque abonnement qui devient actif, « Mon site » publie le
   * brouillon d'un artisan qui a payé depuis le panneau « Publier » (branché par le module de la page). Une panne de la
   * publication ne touche jamais l'abonnement.
   */
  private activation: ((companyId: string) => Promise<void>) | null = null;
  brancherActivation(f: (companyId: string) => Promise<void>): void {
    this.activation = f;
  }

  brancherParrainage(r: RegistreParrainage, alerte: (message: string) => void): void {
    this.parrainage = r;
    this.alerteParrainage = alerte;
  }

  private async noterPaiementParrainage(companyId: string, refFacture: string): Promise<void> {
    if (!this.parrainage) return;
    try {
      const f = await this.prisma.factureAbonnement.findUnique({ where: { refExterne: refFacture }, select: { serie: true, formule: true, montantHtCentimes: true, ttcCentimes: true, emiseLe: true, companyId: true } });
      if (!f || f.serie !== "F" || f.companyId !== companyId) return;
      const tarif = (await this.prisma.abonnement.findUnique({ where: { companyId }, select: { tarif: true } }))?.tarif ?? null;
      await this.parrainage.noterPaiement({
        companyId,
        ref: refFacture,
        formule: f.formule.replace(/_annuel$/, ""),
        periodicite: f.formule.endsWith("_annuel") ? "annuel" : "mensuel",
        tarif,
        htCentimes: f.montantHtCentimes,
        ttcCentimes: f.ttcCentimes,
        le: f.emiseLe,
      });
    } catch {
      this.alerteParrainage("un paiement d'un filleul n'a pas pu être noté au registre du parrainage. L'abonnement et la facture, eux, sont bien enregistrés.");
    }
  }

  private async noterRemboursementParrainage(r: Parameters<RegistreParrainage["noterRemboursement"]>[0]): Promise<void> {
    if (!this.parrainage) return;
    try {
      await this.parrainage.noterRemboursement(r);
    } catch {
      this.alerteParrainage("un remboursement d'un filleul n'a pas pu être noté au registre du parrainage.");
    }
  }

  brancherEcart(f: (companyId: string) => Promise<number | null>): void {
    this.ecart = f;
  }

  /** Recentrage (25 octobre 2026) : le payant offert dans la zone de l'entreprise (moins de 10 artisans actifs, ou préavis). */
  private offert: (companyId: string) => Promise<boolean> = async () => false;
  /**
   * Achat groupé par métier (Greg, 27 octobre 2026, 2e message, point 26) : plus d'essai de 35 jours. En mode automatique,
   * le compte est GRATUIT sans limite de temps (ni pastille ni bandeau d'essai) ; l'abonnement sert aux achats groupés.
   * Le reste (essai, paywall) ne vaut plus que pour l'ancien mode « commande du mois ».
   */
  private sansEssai: () => Promise<boolean> = async () => false;
  brancherSansEssai(f: () => Promise<boolean>): void {
    this.sansEssai = f;
  }
  brancherOffert(f: (companyId: string) => Promise<boolean>): void {
    this.offert = f;
  }

  get actif(): boolean {
    return this.config.abonnement.actif;
  }

  get serie(): SerieFacture {
    return this.config.abonnement.paiement === "stripe" ? "F" : "TEST";
  }

  async reglages(): Promise<ReglagesAbonnement> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_REGLAGES } });
    const lu = reglagesAbonnementSchema.safeParse(p?.valeur ?? null);
    return lu.success ? lu.data : REGLAGES_ABONNEMENT_DEFAUT;
  }

  /** L'admin règle le prix et les durées (le prix d'un abonnement Stripe en cours se change aussi chez Stripe : STRIPE.md). */
  async majReglages(r: unknown): Promise<ReglagesAbonnement> {
    const lu = reglagesAbonnementSchema.safeParse(r);
    if (!lu.success) throw validationFailed("Invalid settings", { reason: "reglages_invalides" });
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_REGLAGES }, create: { cle: CLE_REGLAGES, valeur: lu.data }, update: { valeur: lu.data } });
    return lu.data;
  }

  /**
   * L'INTERRUPTEUR DE L'OFFRE DE LANCEMENT (Greg, 28 novembre 2026 : « Fin de l'offre : un interrupteur dans l'admin, sans
   * code »). Coupée, un nouvel abonné Pro paie le prix normal ; les abonnés existants gardent le leur (colonne `tarif`).
   * Appliqué au prochain paiement, sans redéploiement.
   */
  async etatOffreLancement(): Promise<{ actif: boolean; prixLancement: string; prixNormal: string; abonnesLancement: number }> {
    const r = await this.reglages();
    const abonnesLancement = await this.prisma.abonnement.count({ where: { tarif: "lancement", OR: [{ statut: "actif" }, { statut: "echec", periodeFin: { not: null } }] } });
    return { actif: r.offreLancement, prixLancement: eurosDeCentimes(appliquerOffre(r, "lancement").prixMensuelProHtCentimes), prixNormal: eurosDeCentimes(appliquerOffre(r, "normal").prixMensuelProHtCentimes), abonnesLancement };
  }

  async reglerOffreLancement(actif: boolean) {
    const r = await this.reglages();
    await this.majReglages({ ...r, offreLancement: actif });
    return this.etatOffreLancement();
  }

  /** Les dates de l'essai : l'inscription (l'ancien regroupement du mois, qui la prolongeait, est supprimé). */
  async datesEssai(companyId: string): Promise<DatesEssai> {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { createdAt: true } });
    const force = await this.prisma.parametreGroupe.findUnique({ where: { cle: `abonnement:essai-fini:${companyId}` } });
    // « Finir l'essai » du mode démo (admin) : l'essai se termine comme le calendrier l'aurait fait, à cet instant.
    if (force) {
      const le = new Date(String((force.valeur as { le?: string }).le));
      return { inscritLe: new Date(le.getTime() - 60 * JOUR), premierDepotLe: null, premiersResultatsLe: null };
    }
    return { inscritLe: c.createdAt, premierDepotLe: null, premiersResultatsLe: null };
  }

  private async paiement(companyId: string): Promise<EtatPaiement & { ligne: Awaited<ReturnType<PrismaService["abonnement"]["findUnique"]>> }> {
    const a = await this.prisma.abonnement.findUnique({ where: { companyId } });
    if (!a) return { ...PAIEMENT_AUCUN, ligne: null };
    return { statut: a.statut as StatutPaiement, periodeFin: a.periodeFin, echecLe: a.echecLe, resiliationDemandeeLe: a.resiliationDemandeeLe, formule: formuleEnregistree(a.formule), periodicite: periodiciteDe(a.periodicite), ligne: a };
  }

  /**
   * Les réglages d'un abonné : le prix de Pro est celui de SON tarif (offre de lancement garantie tant qu'il reste abonné,
   * Greg, 28 novembre 2026) ; sans tarif enregistré (abonnement d'avant, ou pas d'abonnement), celui de l'offre en cours.
   */
  private reglagesDuTarif(reglages: ReglagesAbonnement, tarif: string | null | undefined): ReglagesAbonnement {
    return appliquerOffre(reglages, tarif === "lancement" || tarif === "normal" ? tarif : tarifEnCours(reglages));
  }

  async etat(companyId: string, maintenant = this.now()): Promise<EtatAbonnement> {
    const [dates, paiement, reglages] = await Promise.all([this.datesEssai(companyId), this.paiement(companyId), this.reglages()]);
    return etatAbonnement(dates, paiement, maintenant, reglages);
  }

  /**
   * Avant une action payante (déposer, voir les résultats, commander, recommander) : 402 `abonnement_requis` quand l'essai
   * est fini sans abonnement. `deposeeLe` : la date du dépôt de la liste concernée (ses résultats restent visibles).
   */
  async exiger(companyId: string, action: ActionPayante, maintenant = this.now(), deposeeLe?: Date | null): Promise<void> {
    if (!(await this.permis(companyId, action, maintenant, deposeeLe))) throw new DomainError("abonnement_requis", "Subscription required", { action });
  }

  async permis(companyId: string, action: ActionPayante, maintenant = this.now(), deposeeLe?: Date | null): Promise<boolean> {
    if (!this.actif) return true;
    if (await this.sansEssai()) return true;
    if (await this.offert(companyId)) return true;
    return actionPermise(await this.etat(companyId, maintenant), action, deposeeLe);
  }

  /** Ce que l'écran « Mon abonnement », le bandeau et le paywall montrent. */
  async vue(tenant: TenantContext, maintenant = this.now()) {
    const [etat, reglages, p, offert] = await Promise.all([this.etat(tenant.companyId, maintenant), this.reglages(), this.paiement(tenant.companyId), this.codes?.offertPour(tenant.companyId, maintenant) ?? null]);
    const ecart = this.actif ? await this.ecart(tenant.companyId).catch(() => null) : null;
    const gratuit = this.actif && (etat.acces === "essai" || etat.acces === "bloque") && (await this.sansEssai());
    const formule: Formule = p.formule ?? "pro";
    const periodicite: Periodicite = p.periodicite ?? "mensuel";
    const premierRefuse = this.actif && (await this.premierPaiementRefuse(tenant.companyId, p, maintenant));
    const abonne = p.statut === "actif" || (p.statut === "echec" && !!p.periodeFin) || (p.statut === "resilie" && !!p.periodeFin && p.periodeFin > maintenant);
    // Le prix d'un abonné est celui de son tarif ; sinon celui d'un nouvel abonnement (l'offre en cours).
    const tarifAbonne = abonne ? (p.ligne?.tarif ?? null) : null;
    const reglagesAbonne = this.reglagesDuTarif(reglages, tarifAbonne);
    const prix = eurosDeCentimes(prixDeLAbonnement(formule, periodicite, reglagesAbonne));
    // Le passage à Pro Max au prorata ne vaut que pour un abonnement au mois (un annuel change de formule à son échéance).
    const bascule = this.config.abonnement.proMaxPropose && this.actif && abonne && formule === "pro" && periodicite === "mensuel" && p.statut === "actif" && !p.resiliationDemandeeLe && p.ligne?.periodeDebut && p.ligne.periodeFin ? prorataVersProMax({ debut: p.ligne.periodeDebut, fin: p.ligne.periodeFin }, maintenant, reglages, reglagesAbonne.prixMensuelProHtCentimes) : null;
    return {
      actif: this.actif,
      paiement: this.config.abonnement.paiement,
      modeTest: this.config.abonnement.paiement === "simule" ? BANDEAU_MODE_TEST : null,
      acces: !this.actif ? "abonne" : gratuit ? "gratuit" : etat.acces,
      /** La formule de l'abonnement (Pro tant qu'il n'y en a pas). */
      formule,
      /** Le prix HT de la formule, et sa période (« par mois », « par an »). */
      prixHt: prix,
      prixTtc: eurosDeCentimes(montantsFacture(prixDeLAbonnement(formule, periodicite, reglagesAbonne), reglages.tauxTva).ttc),
      /** Le tarif Pro gardé par l'abonné (« lancement », « normal ») ; null sans abonnement ou pour un abonnement d'avant. */
      tarif: tarifAbonne,
      /** Un abonné au prix de lancement lit que son prix est garanti tant qu'il reste abonné. */
      garantie: abonne && formule === "pro" && tarifAbonne === "lancement" ? PHRASE_PRIX_GARANTI : null,
      /** Un code fondateur (10 décembre 2026) : « Offert jusqu'au 10/03/2027, puis 19,90 € HT/mois ». */
      offert: offert ? { jusquau: offert.jusquau.toISOString(), phrase: `Offert jusqu'au ${dateFr(offert.jusquau)}, puis ${PRIX_LANCEMENT_PRO_HT.toFixed(2).replace(".", ",")} € HT/mois` } : null,
      /** L'offre de lancement est-elle en cours (pour un nouvel abonnement) ? */
      offreLancement: reglages.offreLancement,
      periode: periodicite === "annuel" ? "par an" : "par mois",
      /** Au mois ou à l'année (Greg, 12 novembre 2026). */
      periodicite,
      /** L'annuel peut-il être choisi ici ? Toujours en paiement simulé ; avec Stripe, seulement si ses deux prix annuels sont configurés. */
      annuelDisponible: this.config.abonnement.paiement !== "stripe" || this.stripe?.annuelDisponible() === true,
      /** Les deux formules, Pro d'abord (paywall, « Mon abonnement »). */
      offres: offresAbonnement(reglages, { proMax: this.config.abonnement.proMaxPropose }).map((o) => ({
        ...o,
        ttc: eurosDeCentimes(montantsFacture(prixDeFormule(o.formule, appliquerOffre(reglages)), reglages.tauxTva).ttc),
        annuel: { ...o.annuel, ttc: eurosDeCentimes(montantsFacture(prixAnnuelDeFormule(o.formule, appliquerOffre(reglages)), reglages.tauxTva).ttc) },
      })),
      prixDes: prixDes(reglages),
      /** Le passage à Pro Max, au prorata : ce qui est déduit du mois en cours et ce qui sera payé tout de suite. */
      bascule: bascule ? { credit: eurosDeCentimes(bascule.creditCentimes), aPayerHt: eurosDeCentimes(bascule.aPayerHtCentimes), aPayerTtc: eurosDeCentimes(montantsFacture(bascule.aPayerHtCentimes, reglages.tauxTva).ttc), jusquau: bascule.fin.toISOString() } : null,
      essaiFinLe: etat.essaiFinLe?.toISOString() ?? null,
      joursEssai: gratuit ? null : etat.joursEssai,
      graceFinLe: etat.graceFinLe?.toISOString() ?? null,
      periodeFin: etat.periodeFin?.toISOString() ?? null,
      resiliationProgrammee: etat.resiliationProgrammee,
      statut: p.statut,
      /** Le premier paiement n'est pas passé : Pro n'est pas ouvert, l'écran propose « Réessayer le paiement ». */
      premierPaiementRefuse: premierRefuse ? { phrase: PHRASE_PREMIER_PAIEMENT_REFUSE, bouton: BOUTON_REESSAYER_PAIEMENT } : null,
      tvaIntra: p.ligne?.tvaIntra ?? null,
      // Recette n° 2 du 14 novembre 2026 (G4) : une fois la résiliation demandée, plus de bandeau rouge « Paiement refusé ».
      bandeau: this.actif ? ((etat.resiliationProgrammee && etat.acces === "grace" ? null : bandeauGrace(etat)) ?? (gratuit ? null : bandeauEssai(etat))) : null,
      // Recette n° 2 du 14 novembre 2026 : rouge seulement pour un paiement réellement refusé, jamais pendant un renouvellement.
      bandeauRouge: this.actif && etat.acces === "grace" && etat.paiementRefuse && !etat.resiliationProgrammee,
      /** La période payée est finie et le renouvellement arrive (rien n'a été refusé) : l'accès continue, sans alerte. */
      renouvellementEnCours: this.actif && etat.acces === "grace" && !etat.paiementRefuse && !etat.resiliationProgrammee,
      paywall: { phrase: gratuit ? TARIFS.paywallAchatGroupe : phrasePaywall(reglages), economie: gratuit ? null : phraseEconomiePremierCycle(ecart) },
    };
  }

  /** Rien n'est payé en ce moment : jamais abonné, ou abonnement terminé. Un paiement refusé est alors un PREMIER paiement. */
  private sansAbonnement(a: { statut: string; periodeFin: Date | null; resiliationDemandeeLe: Date | null } | null, maintenant: Date): boolean {
    if (!a || a.statut === "aucun" || a.statut === "resilie") return true;
    if (a.statut === "echec") return !a.periodeFin;
    return !!a.resiliationDemandeeLe && !!a.periodeFin && a.periodeFin <= maintenant;
  }

  /** Le dernier événement est-il un premier paiement refusé ? */
  private async premierPaiementRefuse(companyId: string, p: EtatPaiement, maintenant: Date): Promise<boolean> {
    if (p.statut === "aucun" || !this.sansAbonnement(p, maintenant)) return false;
    if (p.statut === "echec") return true;
    const dernier = await this.prisma.evenementAbonnement.findFirst({ where: { companyId, type: { in: ["actif", "renouvele", "echec", "resilie", "resiliation_demandee"] } }, orderBy: { createdAt: "desc" }, select: { type: true } });
    return dernier?.type === "echec";
  }

  // ---------------------------------------------------------------- le paiement

  /** « Je continue » : la page de paiement (simulée, ou Stripe Checkout) de la formule choisie. */
  async commencerPaiement(tenant: TenantContext, formule: Formule = "pro", periodicite: Periodicite = "mensuel", code: string | null = null, retour: RetourPaiement = "abonnement"): Promise<{ url: string }> {
    assertCanWrite(tenant);
    if (!this.actif) throw notFound("Route");
    // CODE FONDATEUR (10 décembre 2026) : Pro au mois, au prix de lancement garanti, quel que soit l'interrupteur de l'offre.
    const fondateur = code ? await (this.codes ?? { pourPaiement: async () => { throw validationFailed("Unknown code", { reason: "code_inconnu" }); } }).pourPaiement(tenant.companyId, code) : null;
    if (fondateur) {
      formule = "pro";
      periodicite = "mensuel";
    }
    const web = this.config.webAppUrl.replace(/\/$/, "");
    await this.refuserSiDejaAbonne(tenant.companyId);
    // Depuis le panneau « Publier » de « Mon site » : le retour y ramène, et le site se publie dès que l'abonnement est actif.
    const succes = retour === "mon-site" ? `${web}/mon-site?paiement=ok` : `${web}/abonnement?paiement=ok`;
    const annulation = retour === "mon-site" ? `${web}/mon-site?paiement=annule` : `${web}/abonnement`;
    if (retour === "mon-site") await this.prisma.pageEntreprise.updateMany({ where: { companyId: tenant.companyId }, data: { publierApresPaiement: this.now() } });
    // Pro Max masqué au lancement (Greg, 28 novembre 2026) : il ne se vend pas tant qu'il n'est pas proposé.
    if (formule === "promax" && !this.config.abonnement.proMaxPropose) throw validationFailed("Pro Max not offered", { reason: "promax_non_propose", phrase: "Pro Max n'est pas proposé pour l'instant. Choisis Pro." });
    // Le tarif d'un NOUVEL abonnement Pro : celui de l'offre en cours, lu au moment du paiement (l'interrupteur de l'admin).
    const tarif: TarifPro | undefined = fondateur ? "lancement" : formule === "pro" ? tarifEnCours(await this.reglages()) : undefined;
    if (this.config.abonnement.paiement === "stripe") {
      // Les prix Pro et Pro Max ne sont pas encore créés chez Stripe (site de test) : rien n'est demandé, la phrase le dit.
      if (!this.stripe) throw validationFailed("Stripe prices not configured", { reason: "paiement_indisponible", phrase: "Le paiement n'est pas encore ouvert. Reviens un peu plus tard." });
      // Aucun prix annuel n'est créé ni deviné : sans ses identifiants de prix, l'annuel est refusé avec une phrase.
      if (periodicite === "annuel" && !this.stripe.annuelDisponible()) throw validationFailed("Annual plan not available", { reason: "annuel_indisponible", phrase: "L'abonnement annuel n'est pas encore ouvert au paiement. Choisis le mensuel pour l'instant." });
      // Pendant l'offre, jamais le prix normal facturé à la place : sans le prix de lancement chez Stripe, rien n'est demandé.
      if (tarif === "lancement" && this.stripe.lancementDisponible && !this.stripe.lancementDisponible(periodicite)) throw validationFailed("Launch price not configured", { reason: "paiement_indisponible", phrase: "Le paiement n'est pas encore ouvert. Reviens un peu plus tard." });
      const a = await this.prisma.abonnement.findUnique({ where: { companyId: tenant.companyId } });
      const s = await this.stripe.checkout({ companyId: tenant.companyId, customerId: a?.stripeCustomerId ?? null, email: await this.emailDe(tenant.companyId), formule, periodicite, ...(tarif ? { tarif } : {}), ...(fondateur?.stripePromoId ? { codeFondateur: { code: fondateur.code, stripePromoId: fondateur.stripePromoId } } : {}), succes, annulation });
      return { url: s.url };
    }
    const session = `sim_${randomBytes(12).toString("hex")}`;
    await this.prisma.evenementAbonnement.create({ data: { companyId: tenant.companyId, type: "session", source: "simule", refExterne: session, donnees: { formule, periodicite, retour, ...(tarif ? { tarif } : {}), ...(fondateur ? { codeFondateur: fondateur.code } : {}) } } });
    return { url: `${web}/paiement-simule?session=${session}` };
  }

  /** Un code fondateur saisi : vérifié et réservé à ce compte (10 décembre 2026). */
  async verifierCode(tenant: TenantContext, code: string): Promise<{ code: string; mois: number; phrase: string }> {
    assertCanWrite(tenant);
    if (!this.actif || !this.codes) throw notFound("Route");
    return this.codes.verifier(tenant.companyId, code);
  }

  /**
   * JAMAIS DEUX PAIEMENTS POUR LA MÊME PÉRIODE (recette du 13 novembre 2026, B4) : tant qu'un abonnement payé court (actif,
   * période non finie, résilié ou non), un nouveau paiement est refusé avec une phrase. Un paiement refusé (grâce) ou une
   * période finie laissent payer. Le passage de Pro à Pro Max garde son propre chemin, au prorata.
   */
  private async refuserSiDejaAbonne(companyId: string, maintenant = this.now()): Promise<void> {
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { statut: true, periodeFin: true, fournisseur: true, stripeSubscriptionId: true } });
    if (a?.statut === "actif" && a.periodeFin && a.periodeFin.getTime() > maintenant.getTime())
      throw validationFailed("Already subscribed", { reason: "deja_abonne", phrase: `Tu es déjà abonné jusqu'au ${dateFr(a.periodeFin)}. Rien n'a été prélevé.` });
    // Recette du 25 décembre 2026 (D5) : un abonnement Stripe encore vivant (paiement refusé, ou renouvellement en cours)
    // ne se double jamais d'un second : on régularise le premier (« Mettre à jour ma carte », le portail). Un premier
    // paiement refusé sans abonnement Stripe connu, et le paiement simulé, repassent par la page de paiement comme avant.
    if (a?.fournisseur === "stripe" && a.stripeSubscriptionId && this.config.abonnement.paiement === "stripe") {
      if (a.statut === "echec" && a.periodeFin) throw validationFailed("Payment to fix", { reason: "carte_a_mettre_a_jour", phrase: "Ton dernier paiement n'est pas passé. Mets à jour ta carte : ton abonnement reprend, sans en payer un second." });
      if (a.statut === "actif") throw validationFailed("Renewal pending", { reason: "renouvellement_en_cours", phrase: "Ton renouvellement est en cours. Rien n'est à payer ici : si ta carte a changé, mets-la à jour." });
    }
  }

  /**
   * Un seul paiement à la fois par entreprise : le verrou tient une connexion le temps de vérifier puis d'appliquer (les
   * écritures passent par d'autres connexions). Deux onglets, deux appareils ou deux appuis au même instant se suivent.
   */
  private sousVerrouPaiement<T>(companyId: string, f: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`abonnement-paiement:${companyId}`}))`;
        return f();
      },
      { maxWait: 20_000, timeout: 60_000 },
    );
  }

  /** La page « Paiement (simulation) » : « Payer » ou « Échec du paiement ». Les mêmes événements que Stripe. */
  async simuler(tenant: TenantContext, session: string, issue: "payer" | "echec", maintenant = this.now()) {
    assertCanWrite(tenant);
    if (!this.actif || this.config.abonnement.paiement !== "simule") throw notFound("Route");
    const s = await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: session } });
    if (!s || s.type !== "session" || s.companyId !== tenant.companyId) throw notFound("Session");
    const d = s.donnees as { formule?: unknown; periodicite?: unknown; tarif?: unknown; codeFondateur?: unknown } | null;
    const formule: Formule = formuleEnregistree(d?.formule);
    const codeFondateur = typeof d?.codeFondateur === "string" ? d.codeFondateur : null;
    const periodicite = periodiciteDe(d?.periodicite);
    const tarif: TarifPro | undefined = d?.tarif === "lancement" || d?.tarif === "normal" ? d.tarif : undefined;
    if (issue === "payer") {
      // Recette n° 2 du 14 novembre 2026 : « deux "Payer" au même instant passent tous les deux : 2 factures ». La
      // vérification et le paiement se font d'un seul tenant, sous un verrou propre à l'entreprise : le second paiement
      // attend la fin du premier, relit l'abonnement, et est refusé (« Tu es déjà abonné »). Rien n'est prélevé deux fois.
      await this.sousVerrouPaiement(tenant.companyId, async () => {
        // Un double appui sur « Payer » de la MÊME session reste sans effet (une seule facture) ; seul un AUTRE paiement est refusé.
        const dejaPayee = await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: `${session}:paye` }, select: { id: true } });
        if (!dejaPayee) await this.refuserSiDejaAbonne(tenant.companyId, maintenant);
        // Un code fondateur : les mois offerts, sans facture ; la tâche planifiée prélève ensuite le prix de lancement.
        const offertJusquau = codeFondateur && this.codes ? await this.codes.marquerUtilise(tenant.companyId, codeFondateur, maintenant) : null;
        if (offertJusquau) {
          await this.appliquer(tenant.companyId, { type: "actif", source: "simule", formule: "pro", periodicite: "mensuel", tarif: "lancement", ref: `${session}:paye`, periodeDebut: maintenant, periodeFin: offertJusquau }, maintenant);
          await this.prisma.abonnement.update({ where: { companyId: tenant.companyId }, data: { codePromo: codeFondateur } });
          return;
        }
        await this.appliquer(tenant.companyId, { type: "actif", source: "simule", formule, periodicite, ...(tarif ? { tarif } : {}), ref: `${session}:paye`, periodeDebut: maintenant, periodeFin: finDePeriode(maintenant, formule, periodicite), facture: { ref: `${session}:paye` } }, maintenant);
      });
    } else {
      // « J'ai choisi Pro, carte refusée : "Mettre à jour ma carte" vend Essentiel » : la formule et la périodicité
      // choisies sont gardées avec l'échec (avant, un premier paiement refusé ne retenait rien, donc Essentiel au mois).
      await this.appliquer(tenant.companyId, { type: "echec", source: "simule", formule, periodicite, ref: `${session}:echec` }, maintenant);
    }
    return this.vue(tenant, maintenant);
  }

  /** La formule d'une session de paiement simulée (la page « Paiement (simulation) » dit le bon prix). */
  async formuleDeSession(tenant: TenantContext, session: string): Promise<{ formule: Formule; periodicite: Periodicite; tarif: TarifPro | null; garantie: string | null; retour: RetourPaiement }> {
    const s = await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: session } });
    if (!s || s.type !== "session" || s.companyId !== tenant.companyId) throw notFound("Session");
    const d = s.donnees as { formule?: unknown; periodicite?: unknown; tarif?: unknown; retour?: unknown } | null;
    const tarif = d?.tarif === "lancement" || d?.tarif === "normal" ? d.tarif : null;
    return { formule: formuleEnregistree(d?.formule), periodicite: periodiciteDe(d?.periodicite), tarif, garantie: tarif === "lancement" ? PHRASE_PRIX_GARANTI : null, retour: d?.retour === "mon-site" ? "mon-site" : "abonnement" };
  }

  /**
   * PASSER À PRO MAX, À TOUT MOMENT, AU PRORATA (15 novembre 2026 ; avant : d'Essentiel à Pro) : le mois de Pro Max
   * commence aujourd'hui ; ce qui reste du mois de Pro payé est déduit de la première facture de Pro Max. Stripe fait
   * le même calcul (`proration_behavior`), et sa facture arrive par le webhook ; en simulé, le passage est payé tout de suite.
   */
  async passerProMax(tenant: TenantContext, maintenant = this.now()) {
    assertCanWrite(tenant);
    if (!this.actif) throw notFound("Route");
    const a = await this.prisma.abonnement.findUnique({ where: { companyId: tenant.companyId } });
    if (!a || a.statut !== "actif") throw validationFailed("No active subscription", { reason: "pas_d_abonnement" });
    if (formuleEnregistree(a.formule) === "promax") throw validationFailed("Already Pro Max", { reason: "deja_promax" });
    if (!this.config.abonnement.proMaxPropose) throw validationFailed("Pro Max not offered", { reason: "promax_non_propose", phrase: "Pro Max n'est pas proposé pour l'instant." });
    if (a.resiliationDemandeeLe) throw validationFailed("Cancellation pending", { reason: "resiliation_programmee" });
    if (periodiciteDe(a.periodicite) === "annuel") throw validationFailed("Annual plan", { reason: "abonnement_annuel", phrase: "Ton abonnement est annuel : le passage à Pro Max se fait à son échéance. Écris-nous si tu en as besoin avant." });
    if (a.fournisseur === "stripe") {
      if (!this.stripe || !a.stripeSubscriptionId) throw new DomainError("internal_error", "Stripe not configured");
      await this.stripe.passerProMax(a.stripeSubscriptionId);
      // L'accès et la facture suivent les webhooks (customer.subscription.updated, invoice.paid) ; la formule, tout de suite.
      // Le code « FONDATEUR » ne vaut que pour le Pro : Stripe a retiré la remise, on n'en garde pas la trace active.
      await this.prisma.abonnement.update({ where: { companyId: tenant.companyId }, data: { formule: "promax", codePromo: null } });
      await this.prisma.evenementAbonnement.create({ data: { companyId: tenant.companyId, type: "passage_promax_demande", source: "artisan" } });
      return this.vue(tenant, maintenant);
    }
    const reglages = await this.reglages();
    const dernier = await this.prisma.factureAbonnement.findFirst({ where: { companyId: tenant.companyId, periodeFin: a.periodeFin ?? undefined }, orderBy: { rang: "desc" } });
    const p = prorataVersProMax({ debut: a.periodeDebut ?? maintenant, fin: a.periodeFin ?? maintenant }, maintenant, reglages, dernier?.montantHtCentimes ?? this.reglagesDuTarif(reglages, a.tarif).prixMensuelProHtCentimes);
    const ref = `passage-promax:${tenant.companyId}:${maintenant.toISOString()}`;
    await this.appliquer(tenant.companyId, { type: "passage_promax", source: "simule", formule: "promax", ref, periodeDebut: p.debut, periodeFin: p.fin, facture: { ref, htCentimes: p.aPayerHtCentimes } }, maintenant);
    return this.vue(tenant, maintenant);
  }

  /**
   * LE COMPTE EST SUPPRIMÉ (passe avant lancement, 1er janvier 2027 ; CGU, article 15.6). RÈGLE CHANGÉE : avant, supprimer son compte
   * effaçait l'abonnement en base sans rien dire à Stripe, et la carte continuait d'être prélevée → l'abonnement Stripe est arrêté
   * tout de suite, AVANT l'effacement. Stripe ne répond pas : la suppression s'arrête là (rien n'est effacé), l'artisan réessaie.
   */
  async arreterAvantSuppression(companyId: string): Promise<void> {
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { fournisseur: true, stripeSubscriptionId: true, statut: true } });
    if (!a || a.fournisseur !== "stripe" || !a.stripeSubscriptionId || a.statut === "aucun") return;
    if (!this.stripe?.resilierToutDeSuite) throw new Error("abonnement Stripe actif, mais Stripe n'est pas branché : le compte n'est pas supprimé");
    try {
      await this.stripe.resilierToutDeSuite(a.stripeSubscriptionId);
    } catch (e) {
      // Déjà arrêté chez Stripe (abonnement introuvable) : rien à arrêter.
      if (!/\b404\b|No such subscription/i.test(e instanceof Error ? e.message : String(e))) throw e;
    }
  }

  /** Résilier (deux clics à l'écran) : effet en fin de période payée, confirmation par e-mail. */
  async resilier(tenant: TenantContext, maintenant = this.now()) {
    assertCanWrite(tenant);
    const a = await this.prisma.abonnement.findUnique({ where: { companyId: tenant.companyId } });
    if (!a || (a.statut !== "actif" && (a.statut !== "echec" || !a.periodeFin))) throw validationFailed("No active subscription", { reason: "pas_d_abonnement" });
    if (a.fournisseur === "stripe" && a.stripeSubscriptionId && this.stripe) await this.stripe.resilierEnFinDePeriode(a.stripeSubscriptionId);
    await this.appliquer(tenant.companyId, { type: "resiliation_demandee", source: "artisan", ref: null }, maintenant);
    return this.vue(tenant, maintenant);
  }

  /**
   * « ANNULER LA RÉSILIATION » (Greg, 7 décembre 2026 ; avant : « reviens ici après cette date », sans bouton) : tant que
   * l'accès court, un toucher et l'abonnement reprend comme avant (même formule, même prix, aucun paiement de plus ;
   * Stripe : cancel_at_period_end = false). Le site de l'artisan n'est plus programmé pour être retiré.
   */
  async annulerResiliation(tenant: TenantContext, maintenant = this.now()) {
    assertCanWrite(tenant);
    const a = await this.prisma.abonnement.findUnique({ where: { companyId: tenant.companyId } });
    const enCours = !!a && a.statut === "actif" && !!a.resiliationDemandeeLe && !!a.periodeFin && a.periodeFin > maintenant;
    if (!enCours) throw validationFailed("No cancellation to undo", { reason: "pas_de_resiliation" });
    if (a.fournisseur === "stripe" && a.stripeSubscriptionId && this.stripe) await this.stripe.reprendre(a.stripeSubscriptionId);
    await this.prisma.$transaction([
      this.prisma.abonnement.update({ where: { companyId: tenant.companyId }, data: { resiliationDemandeeLe: null } }),
      this.prisma.evenementAbonnement.create({ data: { companyId: tenant.companyId, type: "resiliation_annulee", source: "artisan", refExterne: null } }),
      this.prisma.pageEntreprise.updateMany({ where: { companyId: tenant.companyId }, data: { retraitPrevenuLe: null } }),
    ]);
    return this.vue(tenant, maintenant);
  }

  /** Le portail client Stripe (changer de carte, voir les paiements) ; en simulé, l'écran « Mon abonnement » suffit. */
  async portail(tenant: TenantContext): Promise<{ url: string }> {
    const web = this.config.webAppUrl.replace(/\/$/, "");
    const a = await this.prisma.abonnement.findUnique({ where: { companyId: tenant.companyId } });
    if (this.config.abonnement.paiement !== "stripe" || !this.stripe || !a?.stripeCustomerId) return { url: `${web}/abonnement` };
    return this.stripe.portail(a.stripeCustomerId, `${web}/abonnement`);
  }

  /** Le n° de TVA intracommunautaire de l'artisan (facultatif), écrit sur ses prochaines factures. */
  async majTva(tenant: TenantContext, tva: string | null) {
    assertCanWrite(tenant);
    const propre = tva ? tva.replace(/\s+/g, "").toUpperCase() : null;
    if (propre && !/^[A-Z]{2}[A-Z0-9]{8,12}$/.test(propre)) throw validationFailed("Invalid VAT number", { reason: "tva_invalide", phrase: "Ce n° de TVA n'est pas reconnu. Écris-le comme sur tes factures, par exemple FR12345678901." });
    await this.prisma.abonnement.upsert({
      where: { companyId: tenant.companyId },
      create: { companyId: tenant.companyId, fournisseur: this.config.abonnement.paiement, tvaIntra: propre },
      update: { tvaIntra: propre },
    });
    return this.vue(tenant);
  }

  /**
   * Applique un événement de paiement : une seule fois par `ref` ; met à jour l'abonnement, émet la facture d'un paiement
   * encaissé, prévient l'artisan (échec, résiliation). Le cœur commun du paiement simulé et de Stripe.
   */
  async appliquer(companyId: string, e: EvenementPaiement, maintenant = this.now()): Promise<boolean> {
    if (e.ref && (await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: e.ref } }))) return false;
    const fournisseur = e.source === "stripe" ? "stripe" : this.config.abonnement.paiement;
    const avant = await this.prisma.abonnement.findUnique({ where: { companyId } });
    const formule: Formule = e.formule ?? formuleEnregistree(avant?.formule);
    // Un passage à Pro repart au mois ; sinon la périodicité de l'événement, à défaut celle de l'abonnement.
    const periodicite: Periodicite = e.type === "passage_promax" ? "mensuel" : (e.periodicite ?? periodiciteDe(avant?.periodicite));
    let data: MajAbonnement = {};
    const premierRefus = e.type === "echec" && this.sansAbonnement(avant, maintenant);
    switch (e.type) {
      case "actif":
      case "renouvele":
      case "passage_promax":
        data = { statut: "actif", formule, periodicite, periodeDebut: e.periodeDebut ?? maintenant, periodeFin: e.periodeFin ?? finDePeriode(e.periodeDebut ?? maintenant, formule, periodicite), echecLe: null, ...(e.type === "actif" ? { resiliationDemandeeLe: null, resilieLe: null } : {}) };
        break;
      case "echec":
        // Un PREMIER paiement refusé retient la formule et la périodicité choisies (« Mettre à jour ma carte » repart de
        // là) ; un abonnement qui a déjà sa formule la garde : un échec ne change jamais de formule.
        // Un ancien abonné qui repaie : son abonnement terminé reste terminé, seul l'événement dit le refus.
        if (premierRefus && avant && avant.statut !== "aucun" && avant.statut !== "echec") break;
        data = { statut: "echec", echecLe: avant?.echecLe ?? maintenant, ...(avant?.periodeDebut == null && e.formule ? { formule: e.formule, periodicite } : {}) };
        break;
      case "resiliation_demandee":
        data = { resiliationDemandeeLe: avant?.resiliationDemandeeLe ?? maintenant };
        break;
      case "resilie":
        data = { statut: "resilie", resilieLe: maintenant };
        break;
    }
    // Le tarif Pro payé (28 novembre 2026) : posé quand l'abonnement commence ou se renouvelle ; un abonnement qui repart
    // après une résiliation reprend le tarif de son nouveau paiement (la garantie ne vaut que sans interruption).
    if (e.tarif && (e.type === "actif" || e.type === "renouvele")) data.tarif = formule === "pro" ? e.tarif : null;
    if (e.stripe?.customerId) data.stripeCustomerId = e.stripe.customerId;
    // L'abonnement Stripe enregistré ne change qu'avec un abonnement qui commence (« actif »), ou quand celui d'avant
    // est clos ou absent : un événement d'un autre abonnement ne l'écrase jamais (recette du 25 décembre 2026, D3).
    const vivant = avant?.statut === "actif" || avant?.statut === "echec";
    if (e.stripe?.subscriptionId && !premierRefus && (e.type === "actif" || !avant?.stripeSubscriptionId || !vivant)) data.stripeSubscriptionId = e.stripe.subscriptionId;
    await this.prisma.$transaction(async (tx) => {
      await tx.evenementAbonnement.create({ data: { companyId, type: e.type, source: e.source, refExterne: e.ref, donnees: { periodeFin: e.periodeFin?.toISOString() ?? null, formule, periodicite } } });
      await tx.abonnement.upsert({ where: { companyId }, create: { ...data, companyId, fournisseur }, update: { ...data, fournisseur } });
      if (e.facture && (e.type === "actif" || e.type === "renouvele" || e.type === "passage_promax")) await this.emettreFacture(tx, companyId, { ...e, formule, periodicite }, maintenant, fournisseur === "stripe" ? "F" : "TEST");
    });
    // Recette du 13 novembre 2026 (G5) : un échec ou une résiliation déjà connus ne renvoient pas le même e-mail.
    // Recette du 25 décembre 2026 (D7) : UN e-mail « Ton abonnement est actif » par abonnement. Stripe dit deux fois qu'il
    // commence (le Checkout, puis sa première facture), et un événement peut être doublé : déjà actif et en cours, on se tait.
    const dejaActif = e.type === "actif" && avant?.statut === "actif" && !!avant.periodeFin && avant.periodeFin.getTime() > maintenant.getTime() && !avant.resiliationDemandeeLe;
    const dejaDit = dejaActif || (e.type === "resiliation_demandee" && avant?.resiliationDemandeeLe != null) || (e.type === "echec" && avant?.statut === "echec");
    if (!dejaDit) await this.prevenir(companyId, e, maintenant, premierRefus).catch(() => undefined);
    // Un abonnement qui devient actif : le site payé depuis « Publier » se met en ligne tout seul.
    if ((e.type === "actif" || e.type === "renouvele") && this.activation) await this.activation(companyId).catch(() => undefined);
    // L'admin est prévenu d'un paiement refusé, une fois par échec (jamais un nom de client dans l'alerte).
    if (e.type === "echec" && !dejaDit) this.alerte("un paiement d'abonnement n'est pas passé. Détail dans l'espace admin, Artisans, filtre « Paiement refusé ».");
    return true;
  }

  /** La facture d'un paiement : numéro suivant de la série dans la même transaction (aucun trou), HT, TVA, TTC, client. */
  private async emettreFacture(tx: Tx, companyId: string, e: EvenementPaiement, maintenant: Date, serie: SerieFacture) {
    if (e.facture?.ref && (await tx.factureAbonnement.findUnique({ where: { refExterne: e.facture.ref } }))) return;
    const reglagesBruts = await this.reglages();
    const tarifConnu = e.tarif ?? (await tx.abonnement.findUnique({ where: { companyId }, select: { tarif: true } }))?.tarif ?? null;
    const reglages = this.reglagesDuTarif(reglagesBruts, tarifConnu);
    const formule: Formule = e.formule ?? "pro";
    const periodicite: Periodicite = e.periodicite ?? "mensuel";
    const calcul = montantsFacture(prixDeLAbonnement(formule, periodicite, reglages), reglages.tauxTva);
    const ht = e.facture?.htCentimes ?? calcul.ht;
    const tva = e.facture?.tvaCentimes ?? (e.facture?.htCentimes !== undefined ? Math.round((ht * reglages.tauxTva) / 100) : calcul.tva);
    const ttc = e.facture?.ttcCentimes ?? ht + tva;
    const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, siret: true, address: true, abonnement: { select: { tvaIntra: true } } } });
    const compteur = await tx.compteurFacture.upsert({ where: { serie }, create: { serie, dernier: 1 }, update: { dernier: { increment: 1 } } });
    const debut = e.periodeDebut ?? maintenant;
    await tx.factureAbonnement.create({
      data: {
        numero: numeroFacture(serie, compteur.dernier),
        serie,
        rang: compteur.dernier,
        companyId,
        raisonSociale: c.name,
        siret: c.siret,
        adresse: c.address,
        tvaIntra: c.abonnement?.tvaIntra ?? null,
        periodeDebut: debut,
        periodeFin: e.periodeFin ?? finDePeriode(debut, formule, periodicite),
        // « pro », « promax », « passage_promax », et pour une année payée en une fois « pro_annuel » ou « promax_annuel ».
        formule: e.type === "passage_promax" ? "passage_promax" : periodicite === "annuel" ? `${formule}_annuel` : formule,
        montantHtCentimes: ht,
        tvaCentimes: tva,
        ttcCentimes: ttc,
        tauxTva: reglages.tauxTva,
        emiseLe: maintenant,
        refExterne: e.facture?.ref ?? null,
      },
    });
  }

  // ---------------------------------------------------------------- les factures

  async factures(tenant: TenantContext) {
    const f = await this.prisma.factureAbonnement.findMany({ where: { companyId: tenant.companyId }, orderBy: { rang: "desc" } });
    return f.map((x) => ({ id: x.id, numero: x.numero, test: x.serie === "TEST", formule: x.formule, emiseLe: x.emiseLe.toISOString(), periode: `du ${dateFr(x.periodeDebut)} au ${dateFr(x.periodeFin)}`, ttc: eurosDeCentimes(x.ttcCentimes), ht: eurosDeCentimes(x.montantHtCentimes) }));
  }

  async facturePdf(tenant: TenantContext, id: string): Promise<{ nom: string; pdf: Uint8Array }> {
    const f = await this.prisma.factureAbonnement.findUnique({ where: { id } });
    if (!f || f.companyId !== tenant.companyId) throw notFound("Invoice");
    const em = this.config.groupe?.facture.emetteur ?? EMETTEUR_FACTURES;
    const test = f.serie === "TEST";
    const pdf = await pdfDeTexte(`${test ? "FACTURE DE TEST (aucun paiement réel) " : "Facture "}n° ${f.numero}`, [
      { titre: "Émise par", lignes: [`${em.nom}${"forme" in em && em.forme ? `, ${em.forme}` : ""}${em.siret === MENTIONS_EDITEUR.siret ? ` au capital de ${MENTIONS_EDITEUR.capital}, ${MENTIONS_EDITEUR.rcs}` : ""}`, em.adresse, `SIRET ${em.siret}`, `TVA intracommunautaire ${em.tvaIntracom}`, ...(em.siret === MENTIONS_EDITEUR.siret ? [`Contact : ${MENTIONS_EDITEUR.contact}`] : [])] },
      { titre: "Client", lignes: [f.raisonSociale, ...(f.siret ? [`SIRET ${f.siret}`] : []), ...(f.adresse ? [f.adresse] : []), ...(f.tvaIntra ? [`TVA intracommunautaire ${f.tvaIntra}`] : [])] },
      { titre: "Détail", lignes: [`Date d'émission : ${dateFr(f.emiseLe)}`, ["Désignation", "Montant HT"], [designationFacture(f), eurosDeCentimes(f.montantHtCentimes)]] },
      { titre: "Total", lignes: [["Total HT", eurosDeCentimes(f.montantHtCentimes)], [`TVA ${Number(f.tauxTva).toLocaleString("fr-FR")} %`, eurosDeCentimes(f.tvaCentimes)], ["Total TTC", eurosDeCentimes(f.ttcCentimes)]] },
      { lignes: [test ? "Facture de test émise en mode simulation : aucun paiement n'a eu lieu, elle n'a aucune valeur comptable." : "Facture acquittée : payée par carte à l'émission.", mentionFormule(f.formule)] },
    ]);
    return { nom: `${f.numero}.pdf`, pdf };
  }

  // ---------------------------------------------------------------- Stripe

  /** Un webhook Stripe déjà vérifié (signature) : traduit en événement commun. Inconnu ou sans entreprise : ignoré. */
  async webhookStripe(evt: { id: string; type: string; data: { object: Record<string, unknown> } }): Promise<{ traite: boolean }> {
    const o = evt.data.object;
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    const date = (v: unknown) => (typeof v === "number" ? new Date(v * 1000) : undefined);
    const meta = (x: unknown) => str((x as { metadata?: Record<string, unknown> } | null)?.metadata?.companyId);
    const parClient = async (customer: string | null) => (customer ? (await this.prisma.abonnement.findUnique({ where: { stripeCustomerId: customer }, select: { companyId: true } }))?.companyId ?? null : null);
    const stripe = { customerId: str(o.customer), subscriptionId: str(o.subscription) ?? str((o.parent as { subscription_details?: { subscription?: unknown } } | undefined)?.subscription_details?.subscription) ?? (evt.type.startsWith("customer.subscription") ? str(o.id) : null) };
    // La formule : le prix de la ligne (facture, abonnement), sinon la métadonnée posée au Checkout.
    const prixDe = (x: unknown) => {
      const l = x as { price?: { id?: unknown }; pricing?: { price_details?: { price?: unknown } } } | undefined;
      return str(l?.price?.id) ?? str(l?.pricing?.price_details?.price);
    };
    const formuleDe = (priceId: string | null): Formule | undefined => {
      const f = this.stripe?.formuleDuPrix(priceId) ?? (o.metadata as { formule?: unknown } | undefined)?.formule;
      return estFormule(f) ? f : undefined;
    };
    /**
     * L'ABONNEMENT DE L'ÉVÉNEMENT EST-IL CELUI DE L'ENTREPRISE ? (recette du 25 décembre 2026, D3). « autre » : l'entreprise a
     * un abonnement vivant et l'événement parle d'un autre (il ne le résilie ni ne le met en échec) ; « clos » : c'est le
     * même, déjà résilié (un événement arrivé en retard ne le rouvre pas : seul un nouveau paiement le fait).
     */
    const rapport = async (companyId: string): Promise<"ok" | "autre" | "clos"> => {
      const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { statut: true, stripeSubscriptionId: true } });
      if (!a?.stripeSubscriptionId || !stripe.subscriptionId) return "ok";
      if (a.stripeSubscriptionId !== stripe.subscriptionId) return a.statut === "actif" || a.statut === "echec" ? "autre" : "ok";
      return a.statut === "resilie" ? "clos" : "ok";
    };
    const ignorer = async (raison: string, alerter = false): Promise<{ traite: false }> => {
      // Journalisé sans entreprise (elle est inconnue, ou ce n'est pas son abonnement) ; répondu 200 : Stripe ne réessaie pas.
      await this.prisma.evenementAbonnement.create({ data: { companyId: null, type: "webhook_ignore", source: "stripe", donnees: { evenement: evt.id, sorte: evt.type, raison } } }).catch(() => undefined);
      if (alerter) this.alerteWebhook(`un événement de paiement Stripe (${evt.type}) a été ignoré : ${raison}. Rien n'a été changé. À vérifier dans Stripe.`);
      return { traite: false };
    };
    switch (evt.type) {
      case "checkout.session.completed": {
        const companyId = str(o.client_reference_id) ?? meta(o);
        if (!companyId) return { traite: false };
        // Recette du 25 décembre 2026 (D2) : une entreprise inconnue (ou supprimée), ou un client Stripe déjà rattaché à une
        // autre entreprise, donnait une erreur 500, que Stripe rejouait pendant des jours. Ignoré, journalisé, une alerte.
        const connue = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companyId) && !!(await this.prisma.company.findUnique({ where: { id: companyId }, select: { id: true } }));
        if (!connue) return ignorer("entreprise inconnue", true);
        const autre = await parClient(stripe.customerId);
        if (autre && autre !== companyId) return ignorer("client Stripe déjà rattaché à une autre entreprise", true);
        if (stripe.subscriptionId) {
          const pris = await this.prisma.abonnement.findUnique({ where: { stripeSubscriptionId: stripe.subscriptionId }, select: { companyId: true } });
          if (pris && pris.companyId !== companyId) return ignorer("abonnement Stripe déjà rattaché à une autre entreprise", true);
        }
        // Le paiement lui-même arrive par invoice.paid (la facture) ; ici le lien client / abonnement et l'accès.
        // Un paiement qui n'est pas encore encaissé (prélèvement en cours) n'ouvre rien : `invoice.paid` ouvrira (Greg,
        // 26 décembre 2026 : « le Pro ne s'ouvre qu'après un paiement réussi »).
        if (o.payment_status === "unpaid") {
          if (stripe.customerId) await this.prisma.abonnement.upsert({ where: { companyId }, create: { companyId, fournisseur: "stripe", stripeCustomerId: stripe.customerId }, update: { stripeCustomerId: stripe.customerId } });
          return { traite: true };
        }
        const md = o.metadata as { formule?: unknown; periodicite?: unknown; tarif?: unknown } | undefined;
        const f = md?.formule;
        const t = md?.tarif === "lancement" || md?.tarif === "normal" ? md.tarif : undefined;
        await this.appliquer(companyId, { type: "actif", source: "stripe", ref: evt.id, stripe, ...(estFormule(f) ? { formule: f } : {}), ...(estPeriodicite(md?.periodicite) ? { periodicite: md.periodicite } : {}), ...(t ? { tarif: t } : {}) });
        // Un code fondateur (10 décembre 2026) : il est utilisé, par ce compte, pour de bon ; Stripe tient les mois offerts.
        const codeFondateur = str((o.metadata as { codeFondateur?: unknown } | undefined)?.codeFondateur);
        if (codeFondateur && this.codes) await this.codes.marquerUtilise(companyId, codeFondateur, date(o.created) ?? this.now());
        return { traite: true };
      }
      case "invoice.paid": {
        const companyId = (await parClient(stripe.customerId)) ?? meta((o.parent as { subscription_details?: unknown } | undefined)?.subscription_details) ?? meta(o.subscription_details);
        if (!companyId) return { traite: false };
        const lignes = (o.lines as { data?: { period?: { start?: number; end?: number }; amount?: number }[] } | undefined)?.data ?? [];
        // Un passage à Pro Max : une ligne de crédit (négative) pour le mois de Pro non utilisé, puis le mois de Pro Max.
        const ligne = lignes.find((l) => (l.amount ?? 0) > 0) ?? lignes[0];
        const formule = formuleDe(prixDe(ligne));
        const periodicite = this.stripe?.periodiciteDuPrix(prixDe(ligne)) ?? undefined;
        const tarif = this.stripe?.tarifDuPrix?.(prixDe(ligne)) ?? undefined;
        const ht = typeof o.subtotal === "number" ? o.subtotal : undefined;
        const ttc = typeof o.total === "number" ? o.total : undefined;
        // Un mois offert par un code fondateur : Stripe envoie une facture à 0 €. L'accès suit la période ; rien n'est
        // encaissé, donc aucune facture Mobiiz ni ligne de parrainage (10 décembre 2026).
        const offert = ttc === 0 && (ht ?? 0) > 0;
        await this.appliquer(companyId, {
          type: o.billing_reason === "subscription_create" ? "actif" : o.billing_reason === "subscription_update" ? "passage_promax" : "renouvele",
          source: "stripe",
          ref: evt.id,
          ...(formule ? { formule } : {}),
          ...(periodicite ? { periodicite } : {}),
          ...(tarif ? { tarif } : {}),
          periodeDebut: date(ligne?.period?.start),
          periodeFin: date(ligne?.period?.end),
          facture: offert ? null : { ref: str(o.id) ?? evt.id, ...(ht !== undefined ? { htCentimes: ht } : {}), ...(ttc !== undefined ? { ttcCentimes: ttc, ...(ht !== undefined ? { tvaCentimes: ttc - ht } : {}) } : {}) },
          stripe,
        });
        if (!offert) await this.noterPaiementParrainage(companyId, str(o.id) ?? evt.id);
        return { traite: true };
      }
      case "invoice.payment_failed": {
        // Un premier paiement refusé : le client Stripe n'est pas encore connu, la facture porte l'entreprise.
        const deLaFacture = meta((o.parent as { subscription_details?: unknown } | undefined)?.subscription_details) ?? meta(o.subscription_details);
        const companyId = (await parClient(stripe.customerId)) ?? (deLaFacture && /^[0-9a-f-]{36}$/i.test(deLaFacture) && (await this.prisma.company.findUnique({ where: { id: deLaFacture }, select: { id: true } })) ? deLaFacture : null);
        if (!companyId) return { traite: false };
        // La facture d'un autre abonnement, ou d'un abonnement déjà résilié : ni échec ni grâce pour celui de l'entreprise.
        const lien = await rapport(companyId);
        if (lien !== "ok") return ignorer(lien === "autre" ? "paiement refusé d'un autre abonnement" : "paiement refusé d'un abonnement déjà résilié");
        await this.appliquer(companyId, { type: "echec", source: "stripe", ref: evt.id, stripe });
        return { traite: true };
      }
      case "customer.subscription.updated": {
        const companyId = (await parClient(stripe.customerId)) ?? meta(o);
        if (!companyId) return { traite: false };
        // Un autre abonnement du même client, ou une mise à jour arrivée après la résiliation : rien ne bouge.
        const lien = await rapport(companyId);
        if (lien !== "ok") return ignorer(lien === "autre" ? "mise à jour d'un autre abonnement" : "mise à jour arrivée après la résiliation");
        const item = ((o.items as { data?: { current_period_end?: number }[] } | undefined)?.data ?? [])[0];
        const fin = date(o.current_period_end) ?? date(item?.current_period_end);
        const formule = formuleDe(prixDe(item));
        const periodicite = this.stripe?.periodiciteDuPrix(prixDe(item)) ?? undefined;
        if (o.cancel_at_period_end === true) await this.appliquer(companyId, { type: "resiliation_demandee", source: "stripe", ref: evt.id, stripe });
        else if (o.status === "past_due" || o.status === "unpaid") await this.appliquer(companyId, { type: "echec", source: "stripe", ref: evt.id, stripe });
        else if (o.status === "active" && fin && !this.sansAbonnement(await this.prisma.abonnement.findUnique({ where: { companyId } }), this.now())) {
          // Réactivée (résiliation annulée dans le portail) ou période prolongée : l'accès suit Stripe, sans facture.
          await this.prisma.abonnement.update({ where: { companyId }, data: { statut: "actif", periodeFin: fin, resiliationDemandeeLe: null, echecLe: null, ...(formule ? { formule } : {}), ...(periodicite ? { periodicite } : {}) } }).catch(() => undefined);
          await this.prisma.evenementAbonnement.create({ data: { companyId, type: "mise_a_jour", source: "stripe", refExterne: evt.id } }).catch(() => undefined);
        }
        return { traite: true };
      }
      // Un paiement rendu (en tout ou en partie) : noté au registre du parrainage, rien d'autre ne change (Greg, 29 novembre
      // 2026). `amount_refunded` est le total rendu sur ce paiement : un second remboursement partiel met la ligne à jour.
      case "charge.refunded": {
        const companyId = await parClient(stripe.customerId);
        if (!companyId) return { traite: false };
        const rendu = typeof o.amount_refunded === "number" ? o.amount_refunded : 0;
        await this.noterRemboursementParrainage({ companyId, ref: str(o.id) ?? evt.id, refFacture: str(o.invoice), totalRenduCentimes: rendu, le: this.now() });
        return { traite: true };
      }
      case "customer.subscription.deleted": {
        const companyId = (await parClient(stripe.customerId)) ?? meta(o);
        if (!companyId) return { traite: false };
        // La fin d'un AUTRE abonnement du même client ne résilie jamais celui de l'entreprise.
        if ((await rapport(companyId)) === "autre") return ignorer("fin d'un autre abonnement");
        await this.appliquer(companyId, { type: "resilie", source: "stripe", ref: evt.id, stripe });
        return { traite: true };
      }
      default:
        return { traite: false };
    }
  }

  // ---------------------------------------------------------------- la tâche planifiée

  /**
   * Chaque heure : en paiement simulé, le renouvellement (d'un mois ou d'un an, le même événement que Stripe), et la fin
   * des abonnements résiliés ; partout, les rappels de fin d'essai (7 jours avant, la veille, le jour même) et le rappel
   * de renouvellement de l'annuel (30 jours avant), une fois chacun.
   */
  async tache(maintenant = this.now()): Promise<{ renouveles: number; resilies: number; rappels: number; rappelsAnnuels: number }> {
    if (!this.actif) return { renouveles: 0, resilies: 0, rappels: 0, rappelsAnnuels: 0 };
    let renouveles = 0;
    let resilies = 0;
    const echus = await this.prisma.abonnement.findMany({ where: { fournisseur: "simule", statut: "actif", periodeFin: { lte: maintenant } } });
    for (const a of echus) {
      if (a.resiliationDemandeeLe) {
        if (await this.appliquer(a.companyId, { type: "resilie", source: "tache", ref: `resilie:${a.companyId}:${a.periodeFin!.toISOString()}` }, maintenant)) resilies++;
        continue;
      }
      const echec = await this.prisma.parametreGroupe.findUnique({ where: { cle: `abonnement:prochain-echec:${a.companyId}` } });
      if (echec) {
        await this.prisma.parametreGroupe.delete({ where: { cle: echec.cle } });
        await this.appliquer(a.companyId, { type: "echec", source: "simule", ref: `echec:${a.companyId}:${a.periodeFin!.toISOString()}` }, maintenant);
        continue;
      }
      const debut = a.periodeFin!;
      const formule: Formule = formuleEnregistree(a.formule);
      const periodicite = periodiciteDe(a.periodicite);
      const ref = `renouvele:${a.companyId}:${debut.toISOString()}`;
      if (await this.appliquer(a.companyId, { type: "renouvele", source: "simule", formule, periodicite, ref, periodeDebut: debut, periodeFin: finDePeriode(debut, formule, periodicite), facture: { ref } }, maintenant)) renouveles++;
    }
    return { renouveles, resilies, rappels: await this.rappels(maintenant), rappelsAnnuels: await this.rappelsAnnuels(maintenant) };
  }

  /**
   * LE RAPPEL DE RENOUVELLEMENT DE L'ANNUEL (Greg, 24 octobre 2026) : 30 jours avant l'échéance, une fois par année,
   * simulé ou Stripe. Il touche au paiement : il part même quand les relances sont coupées.
   */
  async rappelsAnnuels(maintenant = this.now()): Promise<number> {
    const reglages = await this.reglages();
    const jusqua = new Date(maintenant.getTime() + reglages.joursRappelAnnuel * JOUR);
    const annuels = await this.prisma.abonnement.findMany({ where: { OR: [{ formule: "annuel" }, { periodicite: "annuel" }], statut: "actif", resiliationDemandeeLe: null, periodeFin: { gt: maintenant, lte: jusqua } } });
    let n = 0;
    for (const a of annuels) {
      if (!rappelRenouvellementDu({ formule: "annuel", statut: "actif", periodeFin: a.periodeFin, resiliationDemandeeLe: a.resiliationDemandeeLe }, maintenant, reglages)) continue;
      const ref = `rappel-annuel:${a.companyId}:${a.periodeFin!.toISOString().slice(0, 10)}`;
      if (await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: ref } })) continue;
      await this.prisma.evenementAbonnement.create({ data: { companyId: a.companyId, type: "rappel_renouvellement", source: "tache", refExterne: ref } });
      const to = await this.emailDe(a.companyId);
      if (!to) continue;
      const m = emailRenouvellementAnnuel({ echeance: a.periodeFin!, reglages, ...(a.formule === "annuel" ? {} : { htCentimes: prixAnnuelDeFormule(formuleEnregistree(a.formule), this.reglagesDuTarif(reglages, a.tarif)) }), lien: `${this.config.webAppUrl.replace(/\/$/, "")}/abonnement`, nomApp: NOM_APP });
      await this.email.send({ to, subject: m.objet, text: m.texte }).catch(() => undefined);
      n++;
    }
    return n;
  }

  /** Les rappels de fin d'essai des entreprises sans abonnement actif. */
  async rappels(maintenant = this.now()): Promise<number> {
    let n = 0;
    if (await this.sansEssai()) return 0;
    const depuis = new Date(maintenant.getTime() - 400 * JOUR);
    // Un rappel de fin d'essai est une relance : « Ne plus recevoir ces e-mails » l'arrête (RGPD, opposition en un clic).
    const entreprises = await this.prisma.company.findMany({ where: { createdAt: { gte: depuis }, emailsCoupesLe: null, OR: [{ abonnement: null }, { abonnement: { statut: { in: ["aucun", "resilie"] } } }] }, select: { id: true } });
    for (const { id } of entreprises) {
      const etat = await this.etat(id, maintenant);
      if (etat.acces !== "essai" && etat.acces !== "bloque") continue;
      const rappel = rappelEssaiDu(etat.essaiFinLe, maintenant);
      if (!rappel) continue;
      const ref = `rappel:${rappel}:${id}:${etat.essaiFinLe!.toISOString().slice(0, 10)}`;
      if (await this.prisma.evenementAbonnement.findUnique({ where: { refExterne: ref } })) continue;
      const to = await this.emailDe(id);
      await this.prisma.evenementAbonnement.create({ data: { companyId: id, type: `rappel_${rappel}`, source: "tache", refExterne: ref } });
      if (!to) continue;
      const m = emailRappelEssai(rappel, { ecart: await this.ecart(id).catch(() => null), lien: `${this.config.webAppUrl.replace(/\/$/, "")}/abonnement`, reglages: await this.reglages(), nomApp: NOM_APP });
      const stop = lienEmailsCoupes(this.config.webAppUrl.replace(/\/$/, ""), this.config.authSecret, id);
      await this.email.send({ to, subject: m.objet, text: `${m.texte}\n\nNe plus recevoir ces e-mails : ${stop}` }).catch(() => undefined);
      n++;
    }
    return n;
  }

  /** Mode démo (admin) : le prochain renouvellement simulé échoue ; ou, sans abonnement, l'échec tout de suite. */
  async simulerEchec(companyId: string, maintenant = this.now()) {
    const a = await this.prisma.abonnement.findUnique({ where: { companyId } });
    // Stripe de test (prévisualisation) : le renouvellement est chez Stripe ; la démo applique le refus tout de suite.
    if (a?.statut === "actif" && a.fournisseur === "stripe") {
      await this.appliquer(companyId, { type: "echec", source: "admin", ref: null }, maintenant);
      return;
    }
    if (a?.statut === "actif") {
      // Le calendrier : la période se termine maintenant et son renouvellement échoue (comme une carte refusée).
      await this.prisma.abonnement.update({ where: { companyId }, data: { periodeFin: maintenant } });
      await this.prisma.parametreGroupe.upsert({ where: { cle: `abonnement:prochain-echec:${companyId}` }, create: { cle: `abonnement:prochain-echec:${companyId}`, valeur: true }, update: { valeur: true } });
      await this.tache(maintenant);
    } else {
      await this.appliquer(companyId, { type: "echec", source: "admin", ref: null }, maintenant);
    }
  }

  /** Mode démo (admin) : l'essai de l'entreprise se termine à cet instant, comme le calendrier l'aurait fait. */
  async finirEssai(companyId: string, maintenant = this.now()) {
    const cle = `abonnement:essai-fini:${companyId}`;
    await this.prisma.parametreGroupe.upsert({ where: { cle }, create: { cle, valeur: { le: maintenant.toISOString() } }, update: { valeur: { le: maintenant.toISOString() } } });
  }

  // ---------------------------------------------------------------- e-mails

  private async emailDe(companyId: string): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { contactEmail: true, memberships: { where: { role: "owner" }, select: { user: { select: { email: true } } }, take: 1 } } });
    return c?.contactEmail ?? c?.memberships[0]?.user.email ?? null;
  }

  /** Les e-mails de l'abonnement : activé, échec (grâce), résiliation programmée. Toujours envoyés (ils touchent au paiement). */
  private async prevenir(companyId: string, e: EvenementPaiement, maintenant: Date, premierRefus = false) {
    const to = await this.emailDe(companyId);
    if (!to) return;
    const lien = `${this.config.webAppUrl.replace(/\/$/, "")}/abonnement`;
    const a = await this.prisma.abonnement.findUnique({ where: { companyId } });
    const reglages = this.reglagesDuTarif(await this.reglages(), a?.tarif);
    const test = a?.fournisseur !== "stripe" ? " (mode test : aucun paiement réel)" : "";
    // Recette du 13 novembre 2026 (B5) : l'e-mail lit la PÉRIODICITÉ. Avant, il ne reconnaissait que l'ancienne formule
    // « annuel » et annonçait le prix au mois à un abonné à l'année.
    const ancienAnnuel = a?.formule === "annuel";
    const formule = formuleEnregistree(a?.formule);
    const annuel = !ancienAnnuel && periodiciteDe(a?.periodicite) === "annuel";
    const nom = formule === "promax" ? "Pro Max" : "Pro";
    const offre = ancienAnnuel
      ? `${eurosDeCentimes(reglages.prixAnnuelHtCentimes)} HT par an, payé en une fois, renouvelé chaque année (rappel 30 jours avant)`
      : annuel
        ? `${nom}, ${eurosDeCentimes(prixDeLAbonnement(formule, "annuel", reglages))} HT par an, payé en une fois, renouvelé chaque année (rappel 30 jours avant)`
        : `${nom}, ${eurosDeCentimes(prixDeFormule(formule, reglages))} HT par mois, sans engagement`;
    if (e.type === "actif") {
      await this.email.send({ to, subject: `Ton abonnement ${NOM_APP} est actif`, text: ["Bonjour,", "", `Ton abonnement ${NOM_APP} est actif${test} : ${offre}.`, formule === "pro" && a?.tarif === "lancement" ? PHRASE_PRIX_GARANTI : "", a?.periodeFin ? `Prochain renouvellement le ${dateFr(a.periodeFin)}.` : "", "Ta facture est dans « Mes factures ».", "", lien].filter((l) => l !== "").join("\n") });
    } else if (e.type === "passage_promax") {
      await this.email.send({ to, subject: `Tu es passé à ${NOM_APP} Pro Max`, text: ["Bonjour,", "", `Tu es passé à l'abonnement Pro Max${test} : ${offre}.`, "Ce qui restait de ton mois de Pro est déduit de ta première facture Pro Max.", a?.periodeFin ? `Prochain renouvellement le ${dateFr(a.periodeFin)}.` : "", "Ta facture est dans « Mes factures ».", "", lien].filter((l) => l !== "").join("\n") });
    } else if (e.type === "echec" && premierRefus) {
      await this.email.send({ to, subject: `Ton paiement ${NOM_APP} n'est pas passé`, text: ["Bonjour,", "", `${PHRASE_PREMIER_PAIEMENT_REFUSE}${test}`, "Vérifie ta carte, puis réessaie depuis « Mon abonnement ».", "", lien].join("\n") });
    } else if (e.type === "echec") {
      const fin = new Date((a?.echecLe ?? maintenant).getTime() + reglages.joursGrace * JOUR);
      await this.email.send({ to, subject: `Ton paiement ${NOM_APP} n'est pas passé`, text: ["Bonjour,", "", `Ton paiement n'est pas passé${test}.`, `Tu gardes l'accès jusqu'au ${dateFr(fin)}. Mets à jour ta carte avant cette date pour continuer.`, "", lien].join("\n") });
    } else if (e.type === "resiliation_demandee") {
      await this.email.send({ to, subject: `Ta résiliation ${NOM_APP} est enregistrée`, text: ["Bonjour,", "", "Ta résiliation est enregistrée : rien ne sera plus prélevé.", a?.periodeFin ? `Tu gardes l'accès jusqu'au ${dateFr(a.periodeFin)}, ${annuel ? "l'échéance de ton année (une année commencée n'est pas remboursée au prorata)" : "la fin de la période payée"}.` : "", "Tes listes, tes bons et tes factures restent consultables.", "", lien].filter((l) => l !== "").join("\n") });
    }
  }

}

/** La ligne de la facture : la formule et sa période. */
function designationFacture(f: { formule: string; periodeDebut: Date; periodeFin: Date }): string {
  const periode = `du ${dateFr(f.periodeDebut)} au ${dateFr(f.periodeFin)}`;
  if (f.formule === "passage_promax") return `Passage à l'abonnement ${NOM_APP} Pro Max, ${periode}, moins la part non utilisée du mois de Pro`;
  // Les factures d'avant le 15 novembre 2026 gardent leur libellé (Essentiel, ancien Pro) : une facture émise ne change jamais.
  if (f.formule === "passage_pro") return `Passage à l'abonnement ${NOM_APP} Pro, ${periode}, moins la part non utilisée du mois d'Essentiel`;
  // Les factures d'avant le 30 octobre 2026 gardent leur libellé (mensuel, annuel, passage à l'annuel).
  if (f.formule === "bascule") return `Passage à l'abonnement annuel ${NOM_APP}, ${periode}, moins la part non utilisée du mois en cours`;
  if (f.formule === "annuel" || f.formule === "mensuel") return `Abonnement ${f.formule} ${NOM_APP}, ${periode}`;
  // Greg, 12 novembre 2026 : l'année payée en une fois le dit (dix mois facturés pour douze mois de service).
  const nom = (x: string) => (x === "promax" ? "Pro Max" : x === "essentiel" ? "Essentiel" : "Pro");
  if (f.formule.endsWith("_annuel")) return `Abonnement annuel ${NOM_APP} ${nom(f.formule.replace(/_annuel$/, ""))}, ${periode} (douze mois de service, dix mois facturés)`;
  return `Abonnement ${NOM_APP} ${nom(f.formule)}, ${periode}`;
}

/** La mention de bas de facture, selon la formule (CGU, partie Abonnement). */
function mentionFormule(formule: string): string {
  return formule === "annuel" || formule === "bascule" || formule.endsWith("_annuel")
    ? "Abonnement annuel payé d'avance, renouvelé automatiquement chaque année (rappel 30 jours avant l'échéance) ; résiliable à tout moment avec effet à l'échéance, sans remboursement au prorata."
    : "Abonnement mensuel sans engagement, résiliable à tout moment avec effet en fin de période payée.";
}
