import { createHash } from "node:crypto";
import { currentRequestContext } from "../../../platform/logging/request-context.js";
import { debutDuJourAParis, METIERS_OUVERTS_AU_LANCEMENT, quantitatifOuvertPour, tradesVisibles, PHRASE_IA_METIER_BIENTOT, droitsDe, formuleDuCompte, moisDAbonnement, payantOffertDansLaZone, phrasePlafondAtteint, phrasePreavis, verifierDroit, zoneDuCodePostal, PHRASE_ANALYSES_OFFERTES_UTILISEES, type Droits, type FormuleOffre, type FormulePayante } from "@baticlair/domain";
import { ReglagePlafondsIa } from "../../../platform/reglages/reglage-plafonds-ia.js";
import { CoutsIa } from "../../../platform/couts-ia/couts-ia.js";
import { signalerException } from "../../../platform/supervision/exceptions.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { DomainError } from "../../../platform/errors/domain-error.js";
import type { AbonnementService } from "../../abonnement/index.js";

/**
 * LES DROITS DE L'ARTISAN (Greg, 25 octobre 2026, recentrage) : gratuit ou payant, d'après l'abonnement (payé, en essai,
 * en grâce), la zone (le payant est offert tant qu'elle compte moins de `SEUIL_ZONE_ACTIVE` artisans actifs, puis 30 jours
 * de préavis) et les zones actives (les regroupements n'existent qu'à l'intérieur). Les règles sont dans le domaine
 * (`droitsDe`, `verifierDroit`) ; ici, la base : la zone de l'entreprise, ses artisans actifs, la date du seuil franchi.
 */
export interface ReglagesDroits {
  /** `null` : toutes les zones sont actives. */
  zonesActives: string[] | null;
  seuilZoneActive: number;
  /** Les analyses offertes en tout à un compte gratuit (devis, photo et liste confondus ; 3, Greg, 15 novembre 2026). */
  lecturesIaGratuitTotal: number;
  /** Le taux de conversion des coûts (les appels sont comptés en dollars, le plafond se règle en euros). */
  usdToEur?: number;
  /** Au-delà de ce coût en un jour (euros), le compte est signalé à l'admin comme consommant anormalement. */
  alerteCompteJourEur?: number;
  /** Pro Max proposé (`PRO_MAX=on`) : le message du plafond ne le propose que s'il l'est (Greg, 28 novembre 2026). */
  proMaxPropose?: boolean;
  /** Une analyse demande une adresse e-mail vérifiée (allumé quand un vrai fournisseur d'IA est branché : chaque appel coûte). */
  emailVerifieExige?: boolean;
  /**
   * COMPTES DE TEST SANS PLAFOND (Greg, 13 décembre 2026) : hors production, les comptes des admins (`GROUPE_ADMINS`)
   * n'ont ni plafond du mois ni analyses offertes comptées ; seul `BUDGET_IA_JOUR` reste le garde-fou. Vide en production.
   */
  sansPlafond?: string[];
}

export const PHRASE_EMAIL_A_VERIFIER = "Confirme ton adresse e-mail pour continuer : le lien est dans ta boîte de réception.";

/** Les analyses qu'un même réseau peut faire en 24 heures sans e-mail confirmé, tous comptes confondus : large (un bureau, un opérateur mobile). */
export const ANALYSES_PAR_RESEAU_ET_JOUR = 10;



/** Un artisan actif : une entreprise de la zone qui a ouvert un chantier (hors démonstration) dans les 30 derniers jours. */
const FENETRE_ACTIF_MS = 30 * 86_400_000;

export class DroitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abonnement: Pick<AbonnementService, "etat" | "actif">,
    private readonly reglages: ReglagesDroits,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Abonné payant (ou tout ouvert sans abonnement artisan) : ni l'essai ni la zone offerte. */
  async abonnePayant(companyId: string, maintenant = this.now()): Promise<boolean> {
    if (!this.abonnement.actif) return true;
    const etat = await this.abonnement.etat(companyId, maintenant);
    return etat.acces === "abonne" || etat.acces === "grace";
  }

  /** Le département de l'entreprise (son adresse), ou null. */
  async zoneDe(companyId: string): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { address: true } });
    return zoneDuCodePostal(c?.address ?? null);
  }

  zoneActive(zone: string | null): boolean {
    return !!zone && (this.reglages.zonesActives === null || this.reglages.zonesActives.includes(zone));
  }

  /** Les artisans actifs d'une zone (chantiers des 30 derniers jours, sans les comptes de démonstration). */
  async artisansActifs(zone: string, maintenant = this.now()): Promise<number> {
    const depuis = new Date(maintenant.getTime() - FENETRE_ACTIF_MS);
    const projets = await this.prisma.project.findMany({ where: { demo: false, createdAt: { gte: depuis } }, select: { companyId: true, company: { select: { address: true } } } });
    return new Set(projets.filter((p) => zoneDuCodePostal(p.company.address) === zone).map((p) => p.companyId)).size;
  }

  /** Le payant offert dans une zone ; la première fois que le seuil est atteint, la date est gardée (préavis de 30 jours). */
  async offreDeZone(zone: string | null, maintenant = this.now()): Promise<{ offert: boolean; preavisJusquau: Date | null }> {
    if (!zone) return { offert: false, preavisJusquau: null };
    const cle = `zone:${zone}:seuil_franchi`;
    const garde = await this.prisma.parametreGroupe.findUnique({ where: { cle } });
    let franchiLe = garde ? new Date(String(garde.valeur)) : null;
    if (!franchiLe) {
      const actifs = await this.artisansActifs(zone, maintenant);
      if (actifs >= this.reglages.seuilZoneActive) {
        franchiLe = maintenant;
        await this.prisma.parametreGroupe.upsert({ where: { cle }, create: { cle, valeur: maintenant.toISOString() }, update: {} });
      } else return payantOffertDansLaZone({ artisansActifs: actifs, seuilFranchiLe: null }, maintenant, this.reglages.seuilZoneActive);
    }
    return payantOffertDansLaZone({ artisansActifs: this.reglages.seuilZoneActive, seuilFranchiLe: franchiLe }, maintenant, this.reglages.seuilZoneActive);
  }

  /** Parcours e2e seulement (route de test) : l'essai du compte de cet e-mail s'arrête maintenant (comme « Finir l'essai » de la démo). */
  async finirEssaiDe(email: string, maintenant = this.now()): Promise<boolean> {
    const m = await this.prisma.membership.findFirst({ where: { role: "owner", user: { email: email.toLowerCase() } }, select: { companyId: true } });
    if (!m) return false;
    const cle = `abonnement:essai-fini:${m.companyId}`;
    await this.prisma.parametreGroupe.upsert({ where: { cle }, create: { cle, valeur: { le: maintenant.toISOString() } }, update: { valeur: { le: maintenant.toISOString() } } });
    return true;
  }

  /** Parcours e2e seulement (route de test) : la date à laquelle la zone a franchi le seuil, ou rien. */
  async fixerSeuilFranchi(zone: string, le: Date | null): Promise<void> {
    const cle = `zone:${zone}:seuil_franchi`;
    if (le === null) await this.prisma.parametreGroupe.deleteMany({ where: { cle } });
    else await this.prisma.parametreGroupe.upsert({ where: { cle }, create: { cle, valeur: le.toISOString() }, update: { valeur: le.toISOString() } });
  }

  /** Les droits de l'entreprise, avec ce qu'il faut pour l'écran (zone, préavis, lectures du mois). */
  async droits(companyId: string, maintenant = this.now(), zoneDuGeste?: string | null): Promise<Droits & { zone: string | null; zoneActive: boolean; preavis: string | null; analysesFaites: number }> {
    // `zoneDuGeste` : le département de la livraison d'un besoin, qui l'emporte sur celui de l'entreprise.
    const zone = zoneDuGeste ?? (await this.zoneDe(companyId));
    const [etat, offre, lectures] = await Promise.all([
      this.abonnement.actif ? this.abonnement.etat(companyId, maintenant) : Promise.resolve(null),
      this.offreDeZone(zone, maintenant),
      this.analysesFaites(companyId),
    ]);
    // Sans abonnement artisan (`ABONNEMENT=off`), tout est ouvert : payant pour tous.
    const abonne = etat === null || etat.acces === "abonne" || etat.acces === "grace";
    // Achat groupé par métier (Greg, 27 octobre 2026, 2e message) : plus d'essai ni de zone offerte ; gratuit sans limite
    // de temps, 3 analyses en tout. (L'ancien mode des regroupements, qui les gardait, est supprimé le 30 novembre 2026.)
    void offre;
    const d = droitsDe({ abonne, essai: false, zoneOfferte: false, zoneActive: this.zoneActive(zone) }, { analysesOffertes: this.reglages.lecturesIaGratuitTotal });
    return { ...d, zone, zoneActive: this.zoneActive(zone), preavis: zone ? phrasePreavis(zone, offre.preavisJusquau) : null, analysesFaites: lectures };
  }

  /** Au-delà de 5 négoces par demande : une limite pour tous (400), jamais un paywall (Greg, 11 novembre 2026). */
  async exiger(companyId: string, geste: { type: "envoi"; negoces: number }, maintenant = this.now()): Promise<void> {
    const v = verifierDroit(await this.droits(companyId, maintenant), geste);
    if (v.ok === false) throw new DomainError("validation_failed", v.phrase, { reason: v.refus, refus: v.refus, phrase: v.phrase });
  }

  /**
   * LA FORMULE DU COMPTE (Greg, 15 novembre 2026) : Gratuit sans abonnement payé ; Pro ou Pro Max selon l'abonnement en
   * cours (en grâce compris). Null quand l'abonnement artisan est éteint (rien n'est limité).
   */
  async formule(companyId: string, maintenant = this.now()): Promise<FormuleOffre | null> {
    if (!this.abonnement.actif) return null;
    if (!(await this.abonnePayant(companyId, maintenant))) return "gratuit";
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { formule: true } });
    return formuleDuCompte({ actif: true, formule: a?.formule ?? null });
  }

  /**
   * Les scans de liste réussis (journal des appels IA), depuis toujours : ils comptent dans les analyses offertes. « Mobiiz
   * m'aide à l'écrire » (Ma page, Greg, 16 novembre 2026 : « compte comme une analyse IA ») aussi, quand l'IA a écrit.
   */
  private scansFaits(companyId: string): Promise<number> {
    return this.prisma.aiExecution.count({ where: { companyId, task: { in: ["lecture_liste", "aide_ecriture_page"] }, status: "success" } });
  }

  /** Les plafonds des abonnés (euros par mois d'abonnement) : UNE source, le réglage de l'admin (`ReglagePlafondsIa`). */
  plafonds(): Promise<Record<FormulePayante, number>> {
    return new ReglagePlafondsIa(this.prisma).plafonds();
  }

  /** L'alerte par e-mail à l'admin (branchée par le module) ; sans branchement, seule la file d'exceptions est écrite. */
  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }

  /** Un cas remonte à l'admin UNE fois : la file d'exceptions, et un e-mail d'alerte la première fois seulement. Jamais bloquant. */
  private async signaler(cle: string, titre: string, detail: string, companyId: string): Promise<void> {
    try {
      const deja = await this.prisma.exceptionSupervision.findUnique({ where: { cle: `autre:${cle}` }, select: { cle: true } });
      await signalerException(this.prisma, { type: "autre", cle, titre, detail, companyId, lien: `/admin/artisans/${companyId}` });
      // Jamais le nom d'une personne ni d'une entreprise dans l'e-mail : la fiche se retrouve dans l'admin.
      if (!deja) this.alerte(`${titre}. ${detail} Fiche : admin › Artisans.`);
    } catch {
      // La supervision ne bloque jamais le parcours.
    }
  }

  /** Ce que les appels IA du compte ont coûté depuis `depuis`, en euros. */
  private async coutEur(companyId: string, depuis: Date): Promise<number> {
    // La source unique du coût IA (`CoutsIa`), la même que l'admin : un seul taux, aucun repli inventé.
    return new CoutsIa(this.prisma, this.reglages.usdToEur ?? 1).total(depuis, undefined, companyId);
  }

  /**
   * LE PLAFOND CACHÉ D'UN ABONNÉ (Greg, 15 novembre 2026) : en euros, par mois d'abonnement. Rien n'est dit avant ;
   * atteint, l'analyse est refusée AVANT tout appel (rien n'est dépensé) avec le seul message prévu, et l'admin est
   * prévenu une fois par mois et par compte. Rend null quand rien n'est plafonné (compte gratuit, abonnement éteint).
   */
  async etatPlafond(companyId: string, maintenant = this.now()): Promise<{ atteint: boolean; proche: boolean; coutEur: number; plafondEur: number; phrase: string; renouvellement: Date } | null> {
    const f = await this.formule(companyId, maintenant);
    if (!f || f === "gratuit") return null;
    if (await this.sansPlafond(companyId)) return null;
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { periodeDebut: true } });
    const mois = moisDAbonnement(a?.periodeDebut ?? null, maintenant);
    const [cout, plafonds] = await Promise.all([this.coutEur(companyId, mois.debut), this.plafonds()]);
    const plafond = plafonds[f];
    return { atteint: cout >= plafond, proche: cout >= plafond * 0.8, coutEur: cout, plafondEur: plafond, phrase: phrasePlafondAtteint(f, mois.fin, this.reglages.proMaxPropose ?? false), renouvellement: mois.fin };
  }

  /** Un compte d'admin hors production (`sansPlafond`) : aucune limite de compte, seul le budget IA du jour s'applique. */
  async sansPlafond(companyId: string): Promise<boolean> {
    const emails = this.reglages.sansPlafond ?? [];
    if (!emails.length) return false;
    const n = await this.prisma.membership.count({ where: { companyId, user: { email: { in: emails, mode: "insensitive" } } } }).catch(() => 0);
    return n > 0;
  }

  /**
   * LE PLAFOND VISIBLE (Greg, 13 décembre 2026 ; RÈGLE CHANGÉE, avant : plafond caché, dit seulement atteint) : la part du
   * plafond du mois déjà utilisée, en pourcentage entier, et la date du renouvellement. Null sans plafond (compte gratuit,
   * compte d'admin hors production, abonnement éteint).
   */
  async analysesDuMois(companyId: string, maintenant = this.now()): Promise<{ pourcent: number; renouvellement: string; atteint: boolean } | null> {
    const e = await this.etatPlafond(companyId, maintenant);
    if (!e) return null;
    const pourcent = e.plafondEur <= 0 ? 100 : Math.min(e.atteint ? 100 : 99, Math.round((e.coutEur / e.plafondEur) * 100));
    return { pourcent, renouvellement: e.renouvellement.toISOString(), atteint: e.atteint };
  }
  /** Refuse l'analyse d'un abonné dont le plafond du mois est atteint ; signale aussi un compte qui consomme anormalement. */
  async verifierPlafond(companyId: string, maintenant = this.now()): Promise<void> {
    await this.surveiller(companyId, maintenant);
    const e = await this.etatPlafond(companyId, maintenant);
    if (!e?.atteint) return;
    await this.signaler(`plafond-ia:${companyId}:${e.renouvellement.toISOString().slice(0, 10)}`, "Un abonné a atteint son plafond d'analyses du mois", `Ses analyses sont refusées jusqu'au ${e.renouvellement.toISOString().slice(0, 10)} ; rien n'est dépensé au-delà. Le plafond se règle dans Réglages.`, companyId);
    throw new DomainError("abonnement_requis", "Monthly AI cap reached", { action: "lecture", refus: "plafond", phrase: e.phrase });
  }

  /** Un compte qui dépense en un jour plus que le seuil (1 € par défaut) remonte à l'admin, une fois par jour. Ne bloque jamais. */
  private async surveiller(companyId: string, maintenant: Date): Promise<void> {
    const seuil = this.reglages.alerteCompteJourEur ?? 1;
    const jour = maintenant.toISOString().slice(0, 10);
    const cout = await this.coutEur(companyId, new Date(`${jour}T00:00:00Z`)).catch(() => 0);
    if (cout < seuil) return;
    await this.signaler(`conso-ia:${companyId}:${jour}`, "Un compte consomme anormalement des analyses", `${cout.toFixed(2).replace(".", ",")} € d'analyses le ${jour} (seuil : ${String(seuil).replace(".", ",")} € par jour et par compte).`, companyId);
  }

  /**
   * L'IA SANS E-MAIL CONFIRMÉ (Greg, 27 décembre 2026). RÈGLE CHANGÉE : avant, aucune analyse tant que l'e-mail n'était pas confirmé →
   * les 3 analyses offertes sont ouvertes tout de suite (devis, photo, chantier raconté à la voix ou par écrit), avec trois garde-fous
   * contre les comptes créés à la chaîne : 3 analyses par APPAREIL, tous comptes sans e-mail confirmé confondus ; 10 par réseau et par
   * jour ; et un plafond du jour pour l'ensemble de ces comptes, réglé dans l'admin. Confirmer son e-mail lève les trois. L'envoi aux
   * négoces, lui, demande toujours l'e-mail confirmé (`EmailConfirmeGuard`).
   */
  async verifierEmail(userId: string | null, companyId: string, nouveau = true): Promise<void> {
    const refus = await this.refusSansEmail(userId, companyId, nouveau);
    if (refus === "analyses") throw new DomainError("abonnement_requis", "Free analyses used", { action: "lecture", refus: "lectures", phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES });
    if (refus) throw new DomainError("validation_failed", "Email not verified", { reason: "email_non_verifie", phrase: PHRASE_EMAIL_A_VERIFIER });
  }

  /** Pourquoi ce compte sans e-mail confirmé est arrêté ; `null` : il passe (ou son e-mail est confirmé). */
  async refusSansEmail(userId: string | null, companyId: string, nouveau = true): Promise<"analyses" | "appareil" | "reseau" | "jour" | null> {
    if (!this.reglages.emailVerifieExige || !userId) return null;
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true } });
    if (!u || u.emailVerified || (await this.sansPlafond(companyId))) return null;
    const reglage = await new ReglagePlafondsIa(this.prisma).sansEmailJour();
    if ((await this.depenseSansEmail()) >= reglage) return "jour";
    const ctx = currentRequestContext();
    const empreinte = (x: string) => createHash("sha256").update(`appareil|${process.env.AUTH_SECRET ?? ""}|${x}`).digest("hex");
    const appareil = ctx?.appareil ? empreinte(ctx.appareil) : null;
    const reseau = ctx?.ip ? empreinte(`${ctx.ip}|${ctx.navigateur ?? ""}`) : null;
    if (appareil || reseau) await this.prisma.appareilEssai.upsert({ where: { appareil_companyId: { appareil: appareil ?? `sans:${companyId}`, companyId } }, create: { appareil: appareil ?? `sans:${companyId}`, companyId, reseau }, update: { reseau } });
    // Un chantier déjà commencé se finit toujours : seul un nouveau compte pour une analyse de plus.
    if (!nouveau) return null;
    if ((await this.analysesSansEmail([companyId])) >= this.reglages.lecturesIaGratuitTotal) return "analyses";
    if (appareil) {
      const c = await this.prisma.appareilEssai.findMany({ where: { appareil }, select: { companyId: true } });
      if ((await this.analysesSansEmail(c.map((x) => x.companyId))) >= this.reglages.lecturesIaGratuitTotal) return "appareil";
    }
    if (reseau) {
      const c = await this.prisma.appareilEssai.findMany({ where: { reseau, createdAt: { gte: new Date(this.now().getTime() - 86_400_000) } }, select: { companyId: true } });
      if ((await this.analysesSansEmail(c.map((x) => x.companyId))) >= ANALYSES_PAR_RESEAU_ET_JOUR) return "reseau";
    }
    return null;
  }

  /** Les analyses de ces comptes : documents, listes en photo, et chantiers racontés à Mobiiz (un chantier compte une fois). */
  private async analysesSansEmail(companyIds: string[]): Promise<number> {
    const ids = [...new Set(companyIds)];
    const [docs, scans, racontes] = await Promise.all([
      Promise.all(ids.map((id) => this.analysesFaites(id))),
      Promise.all(ids.map((id) => this.scansFaits(id))),
      ids.length ? this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(DISTINCT t.takeoff_id) AS n FROM tour_cerveau t JOIN quantitatif q ON q."takeoffId" = t.takeoff_id WHERE t.ia AND q.source = 'lignes' AND t.company_id = ANY(${ids}::uuid[])` : Promise.resolve([{ n: 0n }]),
    ]);
    return [...docs, ...scans].reduce((a, b) => a + b, 0) + Number(racontes[0]?.n ?? 0);
  }

  /** Ce que tous les comptes sans e-mail confirmé ont coûté aujourd'hui (Paris), en euros ; relu au plus toutes les 15 secondes. */
  private sansEmail: { le: number; eur: number } | null = null;
  async depenseSansEmail(): Promise<number> {
    const t = this.now().getTime();
    if (this.sansEmail && t - this.sansEmail.le < 15_000) return this.sansEmail.eur;
    const r = await this.prisma.$queryRaw<{ n: bigint | null }[]>`SELECT sum(a."costMicroUsd")::bigint AS n FROM ai_execution a JOIN "user" u ON u.id = a."userId" WHERE NOT u."emailVerified" AND a."createdAt" >= ${debutDuJourAParis(this.now())}`;
    const eur = new CoutsIa(this.prisma, this.reglages.usdToEur ?? 1).eur(r[0]?.n ?? 0n);
    this.sansEmail = { le: t, eur };
    return eur;
  }

  /** Les métiers que cette entreprise voit (`MetiersDuCompte`, branché par le module). Sans branchement : la couverture seule. */
  metiersVisibles: (companyId: string) => Promise<readonly string[]> = async () => tradesVisibles(METIERS_OUVERTS_AU_LANCEMENT);
  brancherMetiersVisibles(f: (companyId: string) => Promise<readonly string[]>): void {
    this.metiersVisibles = f;
  }

  /**
   * Métier pas encore ouvert (Greg, 11 décembre 2026) : le quantitatif avec l'IA (devis, photo, voix) est réservé aux
   * couvreurs au lancement (et aux métiers que l'admin a ouverts dans le département). Refusé AVANT tout appel : rien n'est
   * dépensé. La liste à la main, les négoces et Mon site ne passent jamais par ici.
   */
  async verifierMetier(companyId: string): Promise<void> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { trades: true } });
    if (!c) return;
    if (!quantitatifOuvertPour(c.trades, await this.metiersVisibles(companyId))) {
      throw new DomainError("forbidden", "Trade not open yet for AI reading", { reason: "metier_bientot", phrase: PHRASE_IA_METIER_BIENTOT, message: PHRASE_IA_METIER_BIENTOT });
    }
  }

  /** L'assistant connecté appelle-t-il le modèle pour ce compte ? Sinon le code seul répond (rien n'est refusé à l'écran). */
  async assistantPermis(companyId: string, userId: string | null, nouveau = false, maintenant = this.now()): Promise<boolean> {
    try {
      await this.verifierEmail(userId, companyId, nouveau);
      await this.verifierMetier(companyId);
    } catch {
      return false;
    }
    const f = await this.formule(companyId, maintenant);
    if (!f || (await this.sansPlafond(companyId))) return true;
    if (f !== "gratuit") {
      const e = await this.etatPlafond(companyId, maintenant);
        return !e?.atteint;
    }
    const l = await this.limiteGratuite(companyId);
    return !l || (await this.analysesFaites(companyId)) < l.limite;
  }

  /** Le scan d'une liste est-il permis ? Compte gratuit : il compte dans les analyses offertes ; abonné : le plafond caché. */
  async verifierScan(companyId: string, maintenant = this.now()): Promise<void> {
    await this.verifierMetier(companyId);
    const f = await this.formule(companyId, maintenant);
    if (!f || (await this.sansPlafond(companyId))) return;
    if (f !== "gratuit") return this.verifierPlafond(companyId, maintenant);
    const l = await this.limiteGratuite(companyId);
    if (l && (await this.analysesFaites(companyId)) >= l.limite) throw new DomainError("abonnement_requis", "Free analyses used", { action: "scan", refus: "scans", phrase: PHRASE_ANALYSES_OFFERTES_UTILISEES });
  }

  /** Branché par le compteur : les analyses de documents déjà décomptées, depuis toujours. */
  private analysesFaites: (companyId: string) => Promise<number> = async () => 0;
  brancherAnalysesFaites(f: (companyId: string) => Promise<number>): void {
    this.analysesFaites = f;
  }

  /**
   * Pour le compteur des analyses : un compte gratuit a `lecturesIaGratuitTotal` analyses EN TOUT, scans de liste compris
   * (la limite rendue est ce qui reste aux analyses de documents) ; un abonné n'a pas de nombre (plafond caché) : null.
   */
  async limiteGratuite(companyId: string): Promise<{ limite: number; phrase: (n: number) => string; total?: boolean } | null> {
    const f = await this.formule(companyId);
    if (f !== "gratuit" || (await this.sansPlafond(companyId))) return null;
    return { limite: Math.max(0, this.reglages.lecturesIaGratuitTotal - (await this.scansFaits(companyId))), total: true, phrase: () => PHRASE_ANALYSES_OFFERTES_UTILISEES };
  }

  /** Pour l'abonnement : le payant offert dans la zone de l'entreprise. */
  async offertPour(companyId: string): Promise<boolean> {
    return (await this.offreDeZone(await this.zoneDe(companyId))).offert;
  }
}
