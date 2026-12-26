import { estExclu } from "../../privacy/index.js";
import { supprimerCompteNegoce } from "../../privacy/index.js";
import {
  CONDITIONS_NEGOCE_VERSION,
  RESUME_CONDITIONS_NEGOCE,
  conditionsNegoceAJour,
  lirePaliers,
  mailLienDeConnexion,
  PALIERS_DEFAUT,
  PHRASE_APRES_INSCRIPTION_NEGOCE,
  PHRASE_APRES_ABONNEMENT_ZONE,
  CONSENTEMENT_ZONE,
  zoneDuCodePostal,
  type PaliersLivraison, FAMILLES_GROUPE } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { isUuid } from "../../../platform/validation/ids.js";
import type { Geocodeur } from "./geocodeur.js";
import { lireJetonNegoce, signerJetonNegoce } from "./jetons-negoce.js";
import { siretBienForme, type SiretVerifier } from "./siret-verifier.js";

export interface InscriptionNegoce {
  jeton: string;
  email: string;
  siret?: string | null;
  enseigne: string;
  telephone?: string | null;
  depots: { adresse: string }[];
  livraison: unknown;
  departements?: string[] | null;
  conditions: boolean;
  offre?: OffreNegoce;
  familles?: readonly string[];
}

/** Multimétier (Greg, 25 octobre 2026) : ce que le négoce chiffre. */
export type OffreNegoce = "generaliste" | "specialiste";

export interface ModificationCompte {
  enseigne?: string;
  telephone?: string | null;
  depots?: { adresse: string }[];
  livraison?: unknown;
  departements?: string[];
  offre?: OffreNegoce;
  familles?: readonly string[];
}


/**
 * Le profil choisi par le négoce : généraliste (toute la liste), ou spécialiste de ses familles cochées (au moins une).
 * Sans choix (ancien formulaire), rien ne change : il garde les familles que les artisans lui ont données.
 */
function profilChoisi(offre: OffreNegoce | undefined, familles: readonly string[] | undefined): { generaliste: boolean; familles: string[] } | null {
  if (!offre) return null;
  if (offre === "generaliste") return { generaliste: true, familles: [] };
  const f = FAMILLES_GROUPE.filter((x) => (familles ?? []).includes(x));
  if (f.length === 0) throw validationFailed("At least one family", { reason: "familles_requises" });
  return { generaliste: false, familles: f };
}

/**
 * L'ESPACE NÉGOCE AUTONOME (Greg, 23 octobre 2026) : « que Greg n'intervienne jamais entre un artisan et un négoce ». Un
 * compte par négoce (SIRET, sinon e-mail), créé par le négoce depuis son lien d'invitation unique (un artisan l'a ajouté,
 * sans le nommer), sans mot de passe (lien magique, session de 30 jours). Ses dépôts (géocodés), ses paliers de livraison
 * communs, ses départements desservis : chacun est une ligne `negoce` (son abonnement), d'où la grille part à la clôture.
 */
export class EspaceNegoceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: TransactionalEmailSender | null,
    private readonly geocodeur: Geocodeur | null,
    private readonly siretVerifier: SiretVerifier | null,
    private readonly reglages: { authSecret: string; webAppUrl: string },
  ) {}

  // ---------------------------------------------------------------------------------------------------------------
  // L'invitation (point 1)
  // ---------------------------------------------------------------------------------------------------------------

  /** Le lien d'invitation d'un compte (90 jours à compter de maintenant) ; le même compte pour tous les artisans. */
  lienInvitation(compteId: string, maintenant = new Date()): string {
    return `${this.reglages.webAppUrl}/negoce/rejoindre/${signerJetonNegoce(this.reglages.authSecret, { sorte: "invitation", compteId }, maintenant)}`;
  }

  lienConditions(): string {
    return `${this.reglages.webAppUrl}/negoce/conditions`;
  }

  /** « Ne plus jamais être contacté » (RGPD, 24 octobre 2026) : dans chaque e-mail d'invitation et de clôture. */
  lienOpposition(compteId: string, maintenant = new Date()): string {
    return `${this.reglages.webAppUrl}/negoce/opposition/${signerJetonNegoce(this.reglages.authSecret, { sorte: "opposition", compteId }, maintenant)}`;
  }

  lienDesabonnement(compteId: string, departement: string | null, maintenant = new Date()): string {
    return `${this.reglages.webAppUrl}/negoce/desabonner/${signerJetonNegoce(this.reglages.authSecret, { sorte: "desabonnement", compteId, departement }, maintenant)}`;
  }

  /**
   * Un artisan vient d'ajouter ce négoce : son compte existe (SIRET, sinon e-mail), la ligne `negoce` lui est reliée, le
   * lien d'invitation est régénéré et envoyé (au plus une fois par semaine tant que l'accès n'est pas créé). Rend le lien.
   */
  async inviter(negoce: { id: string; email: string; siret: string | null; nom: string; compteId: string | null }, maintenant = new Date()): Promise<string> {
    // DROIT D'OPPOSITION (24 octobre 2026) : un négoce qui a demandé à ne plus jamais être contacté n'est jamais réinvité,
    // même quand un artisan le rajoute ; la ligne reste dans la liste de l'artisan, arrêtée.
    if (await estExclu(this.prisma, { email: negoce.email, siret: negoce.siret })) {
      await this.prisma.negoce.update({ where: { id: negoce.id }, data: { stopLe: maintenant } });
      return "";
    }
    const compte = negoce.compteId
      ? await this.prisma.compteNegoce.findUnique({ where: { id: negoce.compteId } })
      : ((negoce.siret ? await this.prisma.compteNegoce.findUnique({ where: { siret: negoce.siret } }) : null) ?? (await this.prisma.compteNegoce.findUnique({ where: { email: negoce.email } })));
    const c =
      compte ??
      (await this.prisma.compteNegoce.create({ data: { email: negoce.email, siret: negoce.siret, enseigne: negoce.nom } }).catch(async (e: unknown) => {
        // Deux artisans ajoutent le même négoce au même instant : le compte existe déjà.
        if ((e as { code?: string }).code !== "P2002") throw e;
        return this.prisma.compteNegoce.findUniqueOrThrow({ where: { email: negoce.email } });
      }));
    if (negoce.compteId !== c.id) await this.prisma.negoce.update({ where: { id: negoce.id }, data: { compteId: c.id } });
    const lien = this.lienInvitation(c.id, maintenant);
    if (c.inscritLe) return lien;
    // UN SEUL E-MAIL AU NÉGOCE (Greg, 15 puis 16 novembre 2026) : aucun e-mail « créez votre accès » à part, ni à l'ajout dans
    // « Mes négoces », ni ailleurs. Le lien part dans la première demande de prix (ou dans l'e-mail de clôture d'un groupe).
    await this.prisma.compteNegoce.update({ where: { id: c.id }, data: { invitationLe: maintenant } });
    return lien;
  }

  /** Ce que la page d'inscription montre : les champs préremplis, jamais le nom d'un artisan. */
  async invitation(jeton: string, maintenant = new Date()) {
    const j = lireJetonNegoce(this.reglages.authSecret, "invitation", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, include: { abonnements: { select: { departement: true } } } });
    if (!c) throw notFound("Lien");
    return {
      email: c.email,
      siret: c.siret,
      enseigne: c.enseigne,
      inscrit: !!c.inscritLe,
      departements: [...new Set(c.abonnements.map((a) => a.departement))].sort(),
      paliersDefaut: PALIERS_DEFAUT,
      conditionsVersion: CONDITIONS_NEGOCE_VERSION,
    };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // L'inscription (point 2)
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * Business model final (Greg, 25 octobre 2026) : la vérification du négoce (SIRET par l'API Recherche d'entreprises, NAF,
   * domaine de l'e-mail), branchée par le module recentrage. Elle refuse (exception) ou rend le statut à enregistrer.
   */
  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }
  private verification: ((i: { siret: string | null; email: string; enseigne: string }) => Promise<{ verification: "valide" | "a_verifier"; naf: string | null; raisonSociale: string | null }>) | null = null;
  brancherVerification(fn: NonNullable<EspaceNegoceService["verification"]>): void {
    this.verification = fn;
  }

  async inscrire(i: InscriptionNegoce, maintenant = new Date()): Promise<{ compteId: string; phrase: string; departements: string[] }> {
    const j = lireJetonNegoce(this.reglages.authSecret, "invitation", i.jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    const compte = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, include: { abonnements: true } });
    if (!compte) throw notFound("Lien");
    if (compte.inscritLe) throw new DomainError("conflict", "Already registered", { reason: "deja_inscrit" });
    if (!i.conditions) throw validationFailed("Conditions required", { reason: "conditions_requises" });
    const email = i.email.trim().toLowerCase();
    const enseigne = i.enseigne.trim();
    if (!enseigne) throw validationFailed("Name required", { reason: "enseigne_requise" });
    const siret = await this.siretVerifie(i.siret);
    const livraison = lirePaliers(i.livraison);
    if (!livraison) throw validationFailed("Delivery tiers", { reason: "paliers_invalides" });
    const depots = await this.depotsGeocodes(i.depots);
    if (depots.length === 0) throw validationFailed("Depot required", { reason: "depot_requis" });
    const departements = this.departementsChoisis(i.departements, depots, compte.abonnements.map((a) => a.departement));
    if (departements.length === 0) throw validationFailed("Department required", { reason: "departement_requis" });
    const profil = profilChoisi(i.offre, i.familles);
    const autre = await this.prisma.compteNegoce.findFirst({ where: { OR: [{ email }, ...(siret ? [{ siret }] : [])], NOT: { id: compte.id } }, select: { id: true } });
    if (autre) throw new DomainError("conflict", "Email or SIRET already used", { reason: "compte_existant" });
    // L'e-mail de l'invitation est confirmé (le lien y a été reçu) ; un autre e-mail laisse le compte « à vérifier ».
    const emailConfirme = email === compte.email.toLowerCase();
    const verif = this.verification ? await this.verification({ siret, email, enseigne }) : null;
    const verification = verif ? (emailConfirme ? verif.verification : "a_verifier") : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.compteNegoce.update({
        where: { id: compte.id },
        data: { email, siret, enseigne, telephone: i.telephone?.trim() || null, livraison: livraison as unknown as object, departements, ...(profil ?? {}), inscritLe: maintenant, conditionsAccepteesLe: maintenant, conditionsVersion: CONDITIONS_NEGOCE_VERSION, derniereConnexionLe: maintenant, desabonneLe: null,
          ...(verif ? { verification, naf: verif.naf, raisonSociale: verif.raisonSociale, emailConfirmeLe: emailConfirme ? maintenant : null } : {}) },
      });
      await tx.depotNegoce.deleteMany({ where: { compteId: compte.id } });
      await tx.depotNegoce.createMany({ data: depots.map((d) => ({ compteId: compte.id, ...d })) });
      await this.alignerAbonnements(tx, compte.id, { email, siret, enseigne }, departements, maintenant, profil);
    });
    // Greg, 14 novembre 2026 : un négoce inscrit qui attend sa vérification prévient l'admin.
    if (verification === "a_verifier") this.alerte("un négoce vient de s'inscrire et attend sa vérification. À valider dans l'espace admin, Négoces.");
    return { compteId: compte.id, phrase: PHRASE_APRES_INSCRIPTION_NEGOCE, departements };
  }

  private async siretVerifie(saisi: string | null | undefined): Promise<string | null> {
    const siret = saisi?.replace(/\s+/g, "") || null;
    if (!siret) return null;
    if (!siretBienForme(siret)) throw validationFailed("SIRET", { reason: "siret_invalide" });
    // Connu de la base Sirene importée : vérifié ; sinon l'INSEE quand le vérificateur est branché.
    if (await this.prisma.negoceSirene.findUnique({ where: { siret }, select: { siret: true } })) return siret;
    if (this.siretVerifier) {
      const r = await this.siretVerifier.verifier(siret).catch(() => null);
      if (r && (r.statut === "inconnu" || r.statut === "ferme")) throw validationFailed("SIRET", { reason: "siret_invalide" });
    }
    return siret;
  }

  private async depotsGeocodes(depots: readonly { adresse: string }[]) {
    const out: { adresse: string; codePostal: string | null; commune: string | null; departement: string | null; lat: number | null; lon: number | null }[] = [];
    for (const d of depots.slice(0, 10)) {
      const adresse = d.adresse.trim();
      if (adresse.length < 5) continue;
      const cp = /\b(\d{5})\b/.exec(adresse)?.[1] ?? null;
      const commune = cp ? (/\b\d{5}\s+([^,]+)/.exec(adresse)?.[1]?.trim() ?? null) : null;
      const point = this.geocodeur ? await this.geocodeur.point(adresse).catch(() => null) : null;
      out.push({ adresse, codePostal: cp, commune, departement: zoneDuCodePostal(adresse), lat: point?.lat ?? null, lon: point?.lon ?? null });
    }
    return out;
  }

  /** Cochés d'office : les départements des dépôts et ceux où un artisan l'a déjà ajouté ; le négoce les modifie. */
  private departementsChoisis(choisis: readonly string[] | null | undefined, depots: readonly { departement: string | null }[], abonnes: readonly string[]): string[] {
    const valides = (l: readonly string[]) => [...new Set(l.filter((d) => /^(\d{2}|2A|2B|97\d|98\d)$/.test(d)))].sort();
    if (choisis && choisis.length > 0) return valides(choisis);
    return valides([...depots.map((d) => d.departement).filter((d): d is string => !!d), ...abonnes]);
  }

  /** Une ligne `negoce` par département desservi, reliée au compte (familles : celles des lignes déjà connues, sinon couverture) ; les autres départements sont arrêtés. */
  private async alignerAbonnements(tx: Parameters<Parameters<PrismaService["$transaction"]>[0]>[0], compteId: string, c: { email: string; siret: string | null; enseigne: string }, departements: readonly string[], maintenant: Date, profil: { generaliste: boolean; familles: string[] } | null = null): Promise<void> {
    const existants = await tx.negoce.findMany({ where: { OR: [{ compteId }, { email: c.email }, ...(c.siret ? [{ siret: c.siret }] : [])] } });
    // Le choix du négoce (généraliste ou ses familles) vaut pour chacun de ses départements ; sans choix, ses familles connues.
    for (const n of existants) {
      const garde = departements.includes(n.departement);
      await tx.negoce.update({ where: { id: n.id }, data: { compteId, nom: c.enseigne, email: c.email, siret: c.siret ?? n.siret, familles: profil?.familles ?? n.familles, generaliste: profil?.generaliste ?? n.generaliste, stopLe: garde ? null : (n.stopLe ?? maintenant) } });
    }
    const familles = profil ? profil.familles : [...new Set(existants.flatMap((n) => n.familles))];
    const generaliste = profil?.generaliste ?? existants.some((n) => n.generaliste);
    for (const d of departements) {
      if (existants.some((n) => n.departement === d)) continue;
      await tx.negoce.create({ data: { nom: c.enseigne, email: c.email, siret: c.siret, departement: d, familles: familles.length || generaliste ? familles : ["couverture"], generaliste, compteId, createdAt: maintenant } });
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // La connexion (lien magique) et la session
  // ---------------------------------------------------------------------------------------------------------------

  /** Toujours « c'est envoyé » : on ne dit pas si l'adresse est connue. */
  async demanderConnexion(email: string, maintenant = new Date()): Promise<void> {
    const c = await this.prisma.compteNegoce.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!c || !c.inscritLe || !this.email) return;
    const lien = `${this.reglages.webAppUrl}/negoce/connexion/${signerJetonNegoce(this.reglages.authSecret, { sorte: "connexion", compteId: c.id }, maintenant)}`;
    const mail = mailLienDeConnexion({ lien });
    await this.email.send({ to: c.email, subject: mail.objet, text: mail.texte }).catch(() => undefined);
  }

  async connecter(jeton: string, maintenant = new Date()): Promise<{ compteId: string }> {
    const j = lireJetonNegoce(this.reglages.authSecret, "connexion", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, select: { id: true, inscritLe: true } });
    if (!c?.inscritLe) throw notFound("Lien");
    await this.prisma.compteNegoce.update({ where: { id: c.id }, data: { derniereConnexionLe: maintenant } });
    return { compteId: c.id };
  }

  jetonDeSession(compteId: string, maintenant = new Date()): string {
    return signerJetonNegoce(this.reglages.authSecret, { sorte: "session", compteId }, maintenant);
  }

  /** La session du cookie : un compte inscrit, ou rien. */
  async session(jeton: string | null, maintenant = new Date()): Promise<{ compteId: string } | null> {
    if (!jeton) return null;
    const j = lireJetonNegoce(this.reglages.authSecret, "session", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) return null;
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, select: { id: true, inscritLe: true } });
    return c?.inscritLe ? { compteId: c.id } : null;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Le compte (point 3) : ce que le négoce voit, et rien d'autre (point 4)
  // ---------------------------------------------------------------------------------------------------------------

  async compte(compteId: string) {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: compteId }, include: { depots: { orderBy: { createdAt: "asc" } }, abonnements: { where: { stopLe: null }, select: { id: true, departement: true } } } });
    if (!c) throw notFound("Compte");
    const departements = [...new Set(c.abonnements.map((a) => a.departement))].sort();
    return {
      email: c.email,
      siret: c.siret,
      enseigne: c.enseigne,
      telephone: c.telephone,
      depots: c.depots.map((d) => ({ id: d.id, adresse: d.adresse, geocode: d.lat !== null })),
      livraison: (c.livraison as unknown as PaliersLivraison | null) ?? PALIERS_DEFAUT,
      departements,
      offre: c.generaliste ? ("generaliste" as const) : c.familles.length ? ("specialiste" as const) : null,
      familles: c.familles,
      conditionsVersion: c.conditionsVersion,
      /**
       * « Nos conditions ont changé » (Greg, 19 décembre 2026) : un négoce inscrit qui a accepté une version plus ancienne
       * voit l'écran à sa prochaine connexion (la version du jour, le résumé en trois lignes, « J'accepte »).
       */
      conditionsAJour: conditionsNegoceAJour(c.conditionsVersion),
      conditionsVersionEnVigueur: CONDITIONS_NEGOCE_VERSION,
      conditionsResume: RESUME_CONDITIONS_NEGOCE,
    };
  }

  /** Le négoce accepte la version en vigueur des conditions : la version et la date sont gardées sur son compte. */
  async accepterConditions(compteId: string, maintenant = new Date()): Promise<void> {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: compteId }, select: { id: true } });
    if (!c) throw notFound("Compte");
    await this.prisma.compteNegoce.update({ where: { id: compteId }, data: { conditionsVersion: CONDITIONS_NEGOCE_VERSION, conditionsAccepteesLe: maintenant } });
  }

  async modifier(compteId: string, m: ModificationCompte, maintenant = new Date()): Promise<void> {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: compteId }, include: { abonnements: true } });
    if (!c?.inscritLe) throw notFound("Compte");
    const livraison = m.livraison === undefined ? null : lirePaliers(m.livraison);
    if (m.livraison !== undefined && !livraison) throw validationFailed("Delivery tiers", { reason: "paliers_invalides" });
    const depots = m.depots ? await this.depotsGeocodes(m.depots) : null;
    if (depots && depots.length === 0) throw validationFailed("Depot required", { reason: "depot_requis" });
    const enseigne = m.enseigne?.trim() || c.enseigne;
    const departements = m.departements ? this.departementsChoisis(m.departements, [], []) : null;
    if (departements && departements.length === 0) throw validationFailed("Department required", { reason: "departement_requis" });
    const profil = profilChoisi(m.offre, m.familles);
    await this.prisma.$transaction(async (tx) => {
      await tx.compteNegoce.update({ where: { id: compteId }, data: { enseigne, ...(m.telephone !== undefined ? { telephone: m.telephone?.trim() || null } : {}), ...(livraison ? { livraison: livraison as unknown as object } : {}), ...(departements ? { departements } : {}), ...(profil ?? {}) } });
      if (depots) {
        await tx.depotNegoce.deleteMany({ where: { compteId } });
        await tx.depotNegoce.createMany({ data: depots.map((d) => ({ compteId, ...d })) });
      }
      if (departements) await this.alignerAbonnements(tx, compteId, { email: c.email, siret: c.siret, enseigne }, departements, maintenant, profil);
      else {
        if (m.enseigne) await tx.negoce.updateMany({ where: { compteId }, data: { nom: enseigne } });
        if (profil) await tx.negoce.updateMany({ where: { compteId }, data: profil });
      }
    });
  }

  /**
   * Le lien « Ne plus recevoir ces e-mails » d'une adresse de négoce (Greg, 13 décembre 2026) : le désabonnement de tous
   * ses départements s'il est inscrit, sinon l'opposition (plus jamais contacté).
   * RÈGLE CHANGÉE (recette « négoce », 25 décembre 2026) : avant, une adresse sans compte négoce (invitée à un groupé par un
   * artisan, ou sans département connu) n'avait aucun lien, et le pied de l'e-mail menait aux réglages de l'ARTISAN
   * (`/compte`). Maintenant un compte nu (e-mail et enseigne, jamais inscrit, aucun e-mail envoyé) porte son lien
   * d'opposition. Une adresse déjà opposée n'a ni compte ni lien (elle n'est plus contactée).
   */
  async lienStopPourEmail(email: string, maintenant = new Date(), enseigne?: string | null): Promise<string | null> {
    const adresse = email.trim().toLowerCase();
    let c = await this.prisma.compteNegoce.findUnique({ where: { email: adresse }, select: { id: true, inscritLe: true } });
    if (!c) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse) || (await estExclu(this.prisma, { email: adresse, siret: null }))) return null;
      c = await this.prisma.compteNegoce
        .create({ data: { email: adresse, enseigne: enseigne?.trim().slice(0, 120) || adresse.split("@")[1]! }, select: { id: true, inscritLe: true } })
        // Deux e-mails au même instant : le compte existe déjà.
        .catch(() => this.prisma.compteNegoce.findUnique({ where: { email: adresse }, select: { id: true, inscritLe: true } }));
      if (!c) return null;
    }
    return c.inscritLe ? this.lienDesabonnement(c.id, null, maintenant) : this.lienOpposition(c.id, maintenant);
  }

  /**
   * L'ABONNEMENT EN UN GESTE (Greg, 13 décembre 2026) : depuis la page de chiffrage, après son devis. L'e-mail est celui
   * de la demande (confirmé : le lien y a été reçu), les conditions viennent d'être acceptées sur la page ; il choisit ses
   * départements et ses métiers et coche le consentement (texte et date gardés). Ni SIRET, ni dépôt, ni mot de passe : il
   * complète dans son espace, où il entre par lien magique. Un compte déjà inscrit n'est pas touché.
   */
  async abonnerZone(e: { email: string; enseigne: string; departements: readonly string[]; offre: OffreNegoce; familles?: readonly string[]; consentement: boolean }, maintenant = new Date()): Promise<{ phrase: string; departements: string[] }> {
    if (!e.consentement) throw validationFailed("Consent required", { reason: "consentement_requis" });
    const email = e.email.trim().toLowerCase();
    if (await estExclu(this.prisma, { email, siret: null })) throw new DomainError("conflict", "Opposed", { reason: "opposition" });
    const departements = this.departementsChoisis(e.departements, [], []);
    if (departements.length === 0) throw validationFailed("Department required", { reason: "departement_requis" });
    const profil = profilChoisi(e.offre, e.familles);
    const existant = await this.prisma.compteNegoce.findUnique({ where: { email } });
    if (existant?.inscritLe) throw new DomainError("conflict", "Already registered", { reason: "deja_inscrit" });
    const verif = this.verification ? await this.verification({ siret: existant?.siret ?? null, email, enseigne: e.enseigne }).catch(() => null) : null;
    await this.prisma.$transaction(async (tx) => {
      const data = {
        enseigne: existant?.enseigne || e.enseigne,
        departements,
        ...(profil ?? {}),
        inscritLe: maintenant,
        conditionsAccepteesLe: maintenant,
        conditionsVersion: CONDITIONS_NEGOCE_VERSION,
        desabonneLe: null,
        emailConfirmeLe: maintenant,
        consentementZoneLe: maintenant,
        consentementZoneTexte: CONSENTEMENT_ZONE,
        ...(verif ? { verification: verif.verification, naf: verif.naf, raisonSociale: verif.raisonSociale } : {}),
      };
      const c = existant ? await tx.compteNegoce.update({ where: { id: existant.id }, data }) : await tx.compteNegoce.create({ data: { email, ...data } });
      await this.alignerAbonnements(tx, c.id, { email, siret: c.siret, enseigne: c.enseigne }, departements, maintenant, profil);
    });
    if (verif?.verification === "a_verifier") this.alerte("un négoce vient de s'abonner à sa zone depuis la page de chiffrage et attend sa vérification. À valider dans l'espace admin, Négoces.");
    return { phrase: PHRASE_APRES_ABONNEMENT_ZONE, departements };
  }

  /** Se désabonner d'un département, ou de tout : plus aucune grille ; le compte reste (ses commandes passées aussi). */
  async desabonner(compteId: string, departement: string | null, maintenant = new Date()): Promise<{ departements: string[] }> {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: compteId } });
    if (!c) throw notFound("Compte");
    await this.prisma.negoce.updateMany({ where: { compteId, stopLe: null, ...(departement ? { departement } : {}) }, data: { stopLe: maintenant } });
    const restants = departement ? c.departements.filter((d) => d !== departement) : [];
    await this.prisma.compteNegoce.update({ where: { id: compteId }, data: { departements: restants, ...(restants.length === 0 ? { desabonneLe: maintenant } : {}) } });
    return { departements: restants };
  }

  async desabonnerParJeton(jeton: string, maintenant = new Date()): Promise<{ departements: string[]; departement: string | null }> {
    const j = lireJetonNegoce(this.reglages.authSecret, "desabonnement", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    return { ...(await this.desabonner(j.compteId, j.departement ?? null, maintenant)), departement: j.departement ?? null };
  }

  /**
   * Supprimer son compte (RGPD, 24 octobre 2026) : dépôts et paliers effacés, abonnements arrêtés, e-mail des lignes
   * effacé, le négoce mis sur la liste d'exclusion (plus jamais réinvité) ; la preuve d'acceptation des conditions est
   * gardée 5 ans (version, date, e-mail haché). Les grilles déposées et les commandes passées restent, sous l'enseigne.
   */
  async supprimer(compteId: string, maintenant = new Date(), source: "suppression_compte" | "opposition" = "suppression_compte"): Promise<void> {
    if (!(await supprimerCompteNegoce(this.prisma, compteId, maintenant, source))) throw notFound("Compte");
  }

  /**
   * « Ne plus jamais être contacté » (RGPD, 24 octobre 2026) : depuis le lien de chaque e-mail d'invitation ou de clôture.
   * Même effet qu'une suppression de compte, la source en plus : l'opposition.
   */
  async opposer(jeton: string, maintenant = new Date()): Promise<{ fait: true }> {
    const j = lireJetonNegoce(this.reglages.authSecret, "opposition", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, select: { id: true } });
    // Déjà fait (lien rouvert) : rien à refaire, la liste d'exclusion est là.
    if (c) await this.supprimer(c.id, maintenant, "opposition");
    return { fait: true };
  }

  /** Ce que la page d'opposition montre avant de confirmer : l'enseigne, jamais un nom d'artisan. */
  async pageOpposition(jeton: string, maintenant = new Date()): Promise<{ enseigne: string | null; deja: boolean }> {
    const j = lireJetonNegoce(this.reglages.authSecret, "opposition", jeton, maintenant);
    if (!j || !isUuid(j.compteId)) throw notFound("Lien");
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: j.compteId }, select: { enseigne: true } });
    return { enseigne: c?.enseigne ?? null, deja: !c };
  }

  /**
   * MES DONNÉES (RGPD, accès et portabilité, 24 octobre 2026) : tout ce que BatiClair garde du négoce, lisible. Ses propres
   * grilles et ses propres prix ; les commandes reçues (le nom de l'artisan qui lui a commandé) ; jamais une donnée d'un
   * autre négoce.
   */
  async export(compteId: string) {
    const c = await this.prisma.compteNegoce.findUnique({ where: { id: compteId }, include: { depots: true, abonnements: true } });
    if (!c) throw notFound("Compte");
    return {
      exporteLe: new Date().toISOString(),
      compte: { email: c.email, siret: c.siret, enseigne: c.enseigne, telephone: c.telephone, livraison: c.livraison, departements: c.departements, inscritLe: c.inscritLe, conditionsAccepteesLe: c.conditionsAccepteesLe, conditionsVersion: c.conditionsVersion, derniereConnexionLe: c.derniereConnexionLe, desabonneLe: c.desabonneLe, createdAt: c.createdAt },
      depots: c.depots.map((d) => ({ adresse: d.adresse, codePostal: d.codePostal, commune: d.commune, departement: d.departement })),
      abonnements: c.abonnements.map((a) => ({ departement: a.departement, familles: a.familles, stopLe: a.stopLe, createdAt: a.createdAt })),
    };
  }
}
