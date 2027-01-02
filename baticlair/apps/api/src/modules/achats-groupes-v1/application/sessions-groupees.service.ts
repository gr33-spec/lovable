import { createHash, createHmac, randomUUID } from "node:crypto";
import {
  ajouterJoursOuvres,
  analyserOffre,
  classerOffres,
  clotureDuJour,
  clotureEnCours,
  dansLaPause,
  jourParis,
  type PauseCalendrier,
  clotureSuivante,
  comparaisonsPossibles,
  dateCourte,
  departement as departementConnu,
  doublonsSiren,
  estUnArtisanDuGroupe,
  familleAtteintMinimum,
  minimumEffectif,
  nombreDArtisans,
  PHRASE_NEGOCE_EST_TOI,
  reponseDeMonNegoce,
  type ReponseDeMonNegoce,
  fautesDeReference,
  INFORMATIONS_NEGOCE,
  LIBELLES_SESSION,
  LIBELLES_ETAT_NEGOCE,
  type EtatNegoceSession,
  MINIMUM_ARTISANS_DEFAUT,
  negocesAConsulter,
  nomDeReference,
  offreNegoceSchema,
  codePostalDe,
  lieuxUnifies,
  offreAuDepot,
  offrePersonnelle,
  phraseReport,
  phraseReportSansNegoce,
  quantiteDemandeeEnClair,
  PHRASE_SANS_OFFRE,
  premiereCloture,
  produitV1,
  PRODUITS_V1,
  quantiteComparee,
  referencesAmbigues,
  referencesDuBesoin,
  referenceMobiiz,
  reglagesSessionsSchema,
  relanceAMiDelai,
  RYTHMES_SESSION,
  uniteComparaison,
  UNITES_COMPARAISON,
  type AnalyseOffre,
  type OffreNegoceSaisie,
  type OffrePerso,
  type ReglagesSessions,
  type StatutSession,
  type TypeAlerteGroupe,
  type VolumeReference,
  PHRASE_OFFRE_NON_RETENUE,
} from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { bonDeCommandePdf } from "../../../platform/pdf/bon-de-commande.js";
import { lireLesArtisans, lireLesArtisansReels, siretsDeTest } from "./artisans-distincts.js";
import type { AlertesGroupeService, SessionPourAlerte } from "./alertes-groupe.service.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";

type Tx = Parameters<Extract<Parameters<PrismaService["$transaction"]>[0], (...a: never[]) => unknown>>[0];
type Db = Tx | PrismaService;
type SessionRow = Awaited<ReturnType<PrismaService["agSession"]["findFirstOrThrow"]>>;
type FamilleRow = Awaited<ReturnType<PrismaService["agFamille"]["findFirstOrThrow"]>>;
type ReferenceRow = Awaited<ReturnType<PrismaService["agReference"]["findFirstOrThrow"]>>;
type OffreRow = Awaited<ReturnType<PrismaService["agOffre"]["findFirstOrThrow"]>>;

const CLE_REGLAGES = "ag_sessions_reglages";
const cleMiseEnAvant = (id: string) => `ag_famille_mise_en_avant:${id}`;
const BESOIN_ACTIF = ["indicatif", "confirme", "reconfirme"];
/**
 * Le devis PDF d'une offre : 10 Mo au plus (RÈGLE CHANGÉE le 25 décembre 2026 : avant 8 Mo, et aucun envoi en morceaux),
 * comme le devis d'une demande simple. Au-delà de 3 Mo il part en morceaux (Vercel refuse toute requête de plus de 4,5 Mo).
 */
export const OFFRE_PDF_MAX_OCTETS = 10 * 1024 * 1024;
export const OFFRE_MORCEAU_OCTETS = 3 * 1024 * 1024;
const PDF_MAX = OFFRE_PDF_MAX_OCTETS;
const MORCEAUX_MAX = Math.ceil(OFFRE_PDF_MAX_OCTETS / OFFRE_MORCEAU_OCTETS);
const PDF_TROP_LOURD = "Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger.";
const hacher = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
const conflit = (reason: string, message: string) => new DomainError("conflict", message, { reason, message });
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
const n = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));

/** Une référence figée dans la session à sa clôture. */
interface ReferenceFigee extends VolumeReference {
  type: string;
}

/** L'offre transmise à UN artisan, figée sur son besoin (historique). */
export interface OffreSessionFigee {
  session: number;
  departement: string;
  referenceMobiiz: string;
  transmiseLe: string;
  validiteJusquau: string;
  /** `ville` : la ville du dépôt dite par le négoce (offres depuis le 12 décembre 2026). */
  negoce: { nom: string; email: string; telephone: string | null; siret: string; ville?: string };
  livraison: { conditions: string; retraitPossible: boolean; francoAPartirDeHt: number | null };
  offre: OffrePerso;
  /**
   * « Je viens chercher au dépôt » (Greg, 12 décembre 2026) : choisi après la transmission de l'offre, jusqu'à la commande.
   * `offreLivree` garde l'offre livrée d'origine pour revenir en arrière ; `offre` est alors l'offre sans livraison.
   */
  retraitDepot?: { le: string; offreLivree: OffrePerso } | null;
  /** Les offres des négoces que CET artisan a invités, s'ils ont répondu (comparatives, sauf tarif applicable seul). */
  comparatives: (Pick<ReponseDeMonNegoce, "nom" | "applicableIndividuellement" | "validiteJusquau" | "offre"> & Partial<Pick<ReponseDeMonNegoce, "partielle" | "manques">>)[];
}

/**
 * ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026). Le catalogue (familles, références, rythme, minimum, départements)
 * se règle dans l'admin ; une session s'ouvre au premier besoin d'une famille active dans un département et se clôt à la
 * date du calendrier. À la clôture : minimum atteint (artisans différents par FAMILLE), les négoces sont consultés (un lien
 * sécurisé par négoce, une seule consultation par négoce même invité par dix artisans, 8 au plus, relance à mi-délai) ;
 * sinon la session est reportée à la suivante. Les offres sont comparées par le code ; Mobiiz valide (au lancement) puis
 * transmet à chaque artisan SON offre. Ensuite les artisans et les négoces traitent directement : aucune commande, aucun
 * paiement, aucune livraison dans Mobiiz.
 *
 * Un département sans famille active garde le parcours d'avant (dates choisies par l'artisan) : rien ne change tant que
 * Greg n'a pas activé le catalogue.
 */
export class SessionsGroupeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: TransactionalEmailSender,
    /** `secret` : la clé qui signe les liens des négoces (le lien se refait à l'identique pour la relance, rien n'est gardé en clair). */
    private readonly options: { webAppUrl: string; secret: string; abonne?: (companyId: string) => Promise<boolean>; stopNegoce?: (email: string, nom?: string) => Promise<string | null>; /** Le lien « Ne plus recevoir ces e-mails » de l'ARTISAN (ses alertes par e-mail ; 25 décembre 2026). */ lienStop?: (companyId: string) => string },
    private readonly now: () => Date = () => new Date(),
  ) {}

  private alertes: AlertesGroupeService | null = null;
  /** Les alertes du groupé (Greg, 9 décembre 2026) : branchées par le module (et les tests). */
  brancherAlertes(a: AlertesGroupeService): void {
    this.alertes = a;
  }

  /** Le jeton du lien d'une consultation : signé, refait à l'identique pour la relance ; seule son empreinte est en base. */
  private jetonDe(consultationId: string): string {
    return createHmac("sha256", this.options.secret).update(`ag-consultation:${consultationId}`).digest("base64url");
  }

  /* ---------------------------------------------------------------------------------------- réglages */

  async reglages(): Promise<ReglagesSessions> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_REGLAGES } });
    const lu = reglagesSessionsSchema.safeParse(p?.valeur ?? {});
    return lu.success ? lu.data : reglagesSessionsSchema.parse({});
  }

  private async pause(): Promise<PauseCalendrier> {
    return (await this.reglages()).pauseFetes;
  }

  /**
   * LA PAUSE DES FÊTES et L'HEURE DE PARIS (Greg, 19 décembre 2026) : une session ouverte dont la clôture tombe dans la
   * pause, ou n'est pas à 18 h à Paris (ancienne heure fixe UTC, 19 h l'été), est recalée sur sa vraie date ; ses
   * groupements suivent. L'artisan voit toujours la vraie date. Au plus une fois par minute.
   */
  private recaleLe = 0;
  async recalerLesSessionsOuvertes(force = false): Promise<number> {
    const maintenant = this.now();
    if (!force && maintenant.getTime() - this.recaleLe < 60_000) return 0;
    this.recaleLe = maintenant.getTime();
    const pause = await this.pause();
    let recalees = 0;
    for (const s of await this.prisma.agSession.findMany({ where: { statut: "ouverte", clotureLe: { gt: maintenant } }, select: { id: true, familleId: true, departement: true, clotureLe: true } })) {
      const juste = clotureDuJour(jourParis(s.clotureLe), pause);
      if (juste.getTime() === s.clotureLe.getTime()) continue;
      const occupee = await this.prisma.agSession.findUnique({ where: { familleId_departement_clotureLe: { familleId: s.familleId, departement: s.departement, clotureLe: juste } }, select: { id: true } });
      if (occupee) continue;
      await this.prisma.$transaction([
        this.prisma.agSession.update({ where: { id: s.id }, data: { clotureLe: juste } }),
        this.prisma.achatGroupeV1.updateMany({ where: { sessionId: s.id }, data: { dateBesoin: juste, ouvertJusquau: juste } }),
      ]);
      recalees++;
    }
    return recalees;
  }

  async majReglages(r: unknown): Promise<ReglagesSessions> {
    // Un champ absent garde sa valeur (le seuil des quantités inhabituelles s'est ajouté le 18 décembre 2026).
    const lu = reglagesSessionsSchema.safeParse({ ...(await this.reglages()), ...(r as object) });
    if (!lu.success) throw validationFailed("Invalid settings", { reason: "reglages_invalides" });
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_REGLAGES }, create: { cle: CLE_REGLAGES, valeur: lu.data }, update: { valeur: lu.data } });
    return lu.data;
  }

  /* ---------------------------------------------------------------------------------- le catalogue */

  /** Les familles actives qui couvrent ce département, avec leurs références actives. */
  private async famillesActives(db: Db, departement: string) {
    return db.agFamille.findMany({ where: { actif: true, departements: { has: departement } }, include: { references: { where: { actif: true }, orderBy: { ordre: "asc" } } }, orderBy: { ordre: "asc" } });
  }

  /** Le catalogue ACTIF d'un département, à plat : les familles actives et leurs références actives (Greg, 29 novembre 2026 :
   * « ne proposer QUE les articles du catalogue groupé actif ; ce tri se fait d'après le catalogue de l'admin »). */
  async catalogueActif(departement: string): Promise<{ familles: string[]; references: { id: string; libelle: string; type: string; attributs: Record<string, string>; famille: string }[] }> {
    const familles = await this.famillesActives(this.prisma, departement);
    const misesEnAvant = await this.famillesMisesEnAvant(familles);
    familles.sort((a, b) => Number(misesEnAvant.has(cleMiseEnAvant(b.id))) - Number(misesEnAvant.has(cleMiseEnAvant(a.id))));
    return {
      familles: familles.filter((f) => f.references.length).map((f) => f.nom),
      references: familles.flatMap((f) => f.references.map((r) => ({ id: r.id, libelle: r.libelle, type: r.type, attributs: r.attributs as Record<string, string>, famille: f.nom }))),
    };
  }

  /** Parcours de test : une famille ACTIVE « Catalogue de test » dans ce département, une référence ouverte par produit. */
  async catalogueDeTest(departement: string) {
    const nom = `Catalogue de test ${departement}`;
    const deja = await this.prisma.agFamille.findFirst({ where: { nom } });
    if (deja) return { id: deja.id, cree: false };
    const f = await this.prisma.agFamille.create({ data: { metier: "roofing", nom, departements: [departement], actif: true } });
    await this.prisma.agReference.createMany({ data: PRODUITS_V1.filter((p) => comparaisonsPossibles(p.type).length).map((p, i) => ({ familleId: f.id, libelle: p.libelle, type: p.type, attributs: {}, uniteComparaison: comparaisonsPossibles(p.type)[0]!.code, ordre: i })) });
    return { id: f.id, cree: true };
  }

  /** Le mode « sessions » est-il allumé dans ce département (au moins une famille active) ? */
  async actif(departement: string): Promise<boolean> {
    return (await this.prisma.agFamille.count({ where: { actif: true, departements: { has: departement } } })) > 0;
  }

  /**
   * Où va un besoin dans ce département : sa famille, sa référence et la session en cours. `null` : le département n'a pas
   * de sessions (parcours d'avant). `{ reference: null }` : des sessions existent, mais ce produit n'est pas au catalogue.
   */
  async ouVaLeBesoin(db: Db, departement: string, besoin: { type: string; attributs: Record<string, string> }): Promise<null | { famille: FamilleRow; reference: ReferenceRow | null }> {
    const familles = await this.famillesActives(db, departement);
    if (!familles.length) return null;
    const toutes = familles.flatMap((f) => f.references.map((r) => ({ ...r, attributs: r.attributs as Record<string, string>, famille: f })));
    const correspondances = referencesDuBesoin(toutes, besoin);
    if (correspondances.length > 1) throw conflit("catalogue_ambigu", "Plusieurs articles du groupé correspondent à ce matériau. Ton besoin reste disponible pour une demande individuelle.");
    const ref = correspondances[0];
    return ref ? { famille: ref.famille, reference: ref } : { famille: familles[0]!, reference: null };
  }

  /** La session ouverte d'une famille dans un département, créée au premier besoin (une seule, garantie par la base). */
  async sessionOuverte(db: Db, famille: FamilleRow, departement: string): Promise<SessionRow> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-session:${famille.id}:${departement}`}))`;
    const maintenant = this.now();
    const deja = await db.agSession.findFirst({ where: { familleId: famille.id, departement, statut: "ouverte", clotureLe: { gt: maintenant } }, orderBy: { clotureLe: "asc" } });
    if (deja && !dansLaPause(jourParis(deja.clotureLe), await this.pause())) return deja;
    if (deja) {
      await this.recalerLesSessionsOuvertes().catch(() => 0);
      const recalee = await db.agSession.findUnique({ where: { id: deja.id } });
      if (recalee) return recalee;
    }
    const cloture = await this.prochaineClotureDisponible(db, famille, departement, maintenant);
    return db.agSession.upsert({
      where: { familleId_departement_clotureLe: { familleId: famille.id, departement, clotureLe: cloture } },
      create: { familleId: famille.id, departement, clotureLe: cloture, minimumArtisans: minimumEffectif(famille.minimumArtisans) },
      update: {},
    });
  }

  async prochaineClotureDisponible(db: Db, famille: FamilleRow, departement: string, maintenant: Date): Promise<Date> {
    const pause = await this.pause();
    const ancre = famille.ancre ?? premiereCloture(maintenant, famille.rythmeJours, pause);
    let cloture = clotureEnCours(ancre, famille.rythmeJours, maintenant, pause);
    for (let i = 0; i < 24; i++) {
      const prise = await db.agSession.findUnique({ where: { familleId_departement_clotureLe: { familleId: famille.id, departement, clotureLe: cloture } }, select: { statut: true } });
      if (!prise || prise.statut === "ouverte") return cloture;
      cloture = clotureSuivante(cloture, famille.rythmeJours, pause);
    }
    throw conflit("calendrier_indisponible", "Le calendrier de ce groupé est indisponible. Réessaie plus tard.");
  }

  /** Le groupement d'une référence dans une session (un seul : index unique partiel), créé au premier besoin. */
  async groupement(db: Db, session: SessionRow, reference: ReferenceRow) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-groupement:${session.id}:${reference.id}`}))`;
    const deja = await db.achatGroupeV1.findFirst({ where: { sessionId: session.id, referenceId: reference.id } });
    if (deja) return deja;
    const p = produitV1(reference.type)!;
    const attributs = reference.attributs as Record<string, string>;
    const cle = [reference.type, ...Object.keys(attributs).sort().map((k) => `${k}=${attributs[k]}`)].join("|");
    return db.achatGroupeV1.create({
      data: { type: reference.type, cle, nom: reference.libelle, lot: p.lot, departement: session.departement, reception: "session", dateBesoin: session.clotureLe, ouvertJusquau: session.clotureLe, sessionId: session.id, referenceId: reference.id },
    });
  }

  /** Ce que voit l'artisan des sessions de son département : familles, références, prochaine clôture (aperçu compris). */
  async catalogueArtisan(departement: string) {
    await this.recalerLesSessionsOuvertes().catch(() => 0);
    const familles = await this.famillesActives(this.prisma, departement);
    const maintenant = this.now();
    const misesEnAvant = await this.famillesMisesEnAvant(familles);
    // Le délai réel des négoces (réglage de l'admin), pour « Comment ça marche » (Greg, 15 décembre 2026).
    const { delaiNegocesJoursOuvres, pauseFetes } = await this.reglages();
    return familles.filter((f) => f.references.length > 0)
      .map((f) => ({ ...this.vueFamillePourArtisan(f, maintenant, pauseFetes), misEnAvant: misesEnAvant.has(cleMiseEnAvant(f.id)), delaiJoursOuvres: delaiNegocesJoursOuvres }))
      .sort((a, b) => Number(b.misEnAvant) - Number(a.misEnAvant));
  }

  private vueFamillePourArtisan(f: FamilleRow & { references: ReferenceRow[] }, maintenant: Date, pause: PauseCalendrier) {
    const ancre = f.ancre ?? premiereCloture(maintenant, f.rythmeJours, pause);
    return {
      id: f.id,
      nom: f.nom,
      prochaineCloture: clotureEnCours(ancre, f.rythmeJours, maintenant, pause).toISOString(),
      rythme: RYTHMES_SESSION.find((r) => r.jours === f.rythmeJours)?.libelle ?? `Tous les ${f.rythmeJours} jours`,
      minimum: minimumEffectif(f.minimumArtisans),
      references: f.references.map((r) => ({ id: r.id, libelle: r.libelle, type: r.type, lot: produitV1(r.type)?.lot ?? null, attributs: r.attributs as Record<string, string>, unite: uniteComparaison(r.uniteComparaison)?.libelle ?? r.uniteComparaison })),
    };
  }

  /* ------------------------------------------------------------------------- l'admin : le catalogue */

  private async famillesMisesEnAvant(familles: readonly Pick<FamilleRow, "id">[]) {
    const parametres = await this.prisma.parametreGroupe.findMany({
      where: { cle: { in: familles.map((f) => cleMiseEnAvant(f.id)) } },
      select: { cle: true, valeur: true },
    });
    return new Set(parametres.filter((p) => p.valeur === true).map((p) => p.cle));
  }

  async adminCatalogue() {
    const familles = await this.prisma.agFamille.findMany({ include: { references: { orderBy: { ordre: "asc" } } }, orderBy: [{ metier: "asc" }, { ordre: "asc" }] });
    const misesEnAvant = await this.famillesMisesEnAvant(familles);
    const maintenant = this.now();
    const pause = await this.pause();
    return {
      familles: familles.map((f) => ({
        id: f.id,
        metier: f.metier,
        nom: f.nom,
        departements: f.departements,
        rythmeJours: f.rythmeJours,
        minimumArtisans: minimumEffectif(f.minimumArtisans),
        actif: f.actif,
        misEnAvant: misesEnAvant.has(cleMiseEnAvant(f.id)),
        prochaineCloture: f.actif ? clotureEnCours(f.ancre ?? premiereCloture(maintenant, f.rythmeJours, pause), f.rythmeJours, maintenant, pause).toISOString() : null,
        references: f.references.map((r) => ({ id: r.id, libelle: r.libelle, type: r.type, attributs: r.attributs, uniteComparaison: r.uniteComparaison, actif: r.actif, ordre: r.ordre })),
        apercu: this.vueFamillePourArtisan({ ...f, references: f.references.filter((r) => r.actif) }, maintenant, pause),
      })),
      // Les références que Mobiiz connaît déjà : le vocabulaire des produits groupables et leurs choix.
      produits: PRODUITS_V1.map((p) => ({ type: p.type, libelle: p.libelle, unite: p.unite.pluriel, caracteristiques: p.caracteristiques.map((c) => ({ attribut: c.attribut, libelle: c.libelle, options: c.options.filter((o) => o.valeur !== "standard" && o.valeur !== "apreciser") })), comparaisons: comparaisonsPossibles(p.type).map((u) => ({ code: u.code, libelle: u.libelle })) })),
      unites: UNITES_COMPARAISON.map((u) => ({ code: u.code, libelle: u.libelle })),
      rythmes: RYTHMES_SESSION,
      reglages: await this.reglages(),
    };
  }

  private departementsDeFamille(valeurs: readonly string[]): string[] {
    const codes = [...new Set(valeurs.map((d) => d.trim().toUpperCase()).filter(Boolean))];
    if (!codes.length) throw validationFailed("At least one department", { reason: "departement_requis", message: "Choisis au moins un département." });
    const inconnus = codes.filter((d) => !departementConnu(d));
    if (inconnus.length) throw validationFailed("Unknown department", { reason: "departement_inconnu", message: `Vérifie les codes de département : ${inconnus.join(", ")}.` });
    return codes;
  }

  async creerFamille(f: { metier: string; nom: string; departements: string[]; rythmeJours: number; minimumArtisans: number }) {
    const departements = this.departementsDeFamille(f.departements);
    const ordre = (await this.prisma.agFamille.count({ where: { metier: f.metier } })) + 1;
    return this.prisma.agFamille.create({ data: { metier: f.metier, nom: f.nom.trim(), departements, rythmeJours: f.rythmeJours, minimumArtisans: minimumEffectif(f.minimumArtisans || MINIMUM_ARTISANS_DEFAUT), ordre } });
  }

  /**
   * Modifier une famille. Effet sur la PROCHAINE session seulement (Greg) : une session ouverte garde sa clôture et son
   * minimum ; mettre en pause n'arrête pas une session en cours (elle va jusqu'au bout), elle empêche la suivante de s'ouvrir.
   */
  private async verifierReferences(
    tx: Tx,
    famille: Pick<FamilleRow, "id" | "departements">,
    refs: readonly Pick<ReferenceRow, "type" | "attributs" | "libelle">[],
  ) {
    const types = [...new Set(refs.map((r) => r.type))];
    if (!types.length) return;
    const voisines = await tx.agReference.findMany({
      where: { actif: true, type: { in: types }, famille: { id: { not: famille.id }, actif: true, departements: { hasSome: famille.departements } } },
      include: { famille: { select: { nom: true, departements: true } } },
    });
    const criteres = (r: (typeof refs)[number]) => ({ type: r.type, attributs: r.attributs as Record<string, string> });
    for (const [i, ref] of refs.entries()) {
      if (refs.slice(0, i).some((autre) => referencesAmbigues(criteres(ref), criteres(autre))))
        throw conflit("reference_en_double", `« ${ref.libelle} » recoupe une autre référence de la famille.`);
      const voisine = voisines.find((autre) => referencesAmbigues(criteres(ref), criteres(autre)));
      if (voisine) {
        const zones = voisine.famille.departements.filter((d) => famille.departements.includes(d));
        throw conflit("catalogue_chevauchement", `« ${ref.libelle} » recoupe « ${voisine.libelle} » dans « ${voisine.famille.nom} » (départements ${zones.join(", ")}). Précise les références ou sépare les départements.`);
      }
    }
  }

  async modifierFamille(id: string, m: { nom?: string; departements?: string[]; rythmeJours?: number; minimumArtisans?: number; actif?: boolean; misEnAvant?: boolean }) {
    const f = await this.modifierFamilleSeule(id, m);
    // Une famille activée (ou un département ajouté) : « Groupé ouvert dans le 22 » aux artisans du métier.
    if (f.actif && (m.actif === true || m.departements !== undefined)) {
      await this.annoncerLesOuvertures().catch(() => 0);
      await this.alertes?.distribuer().catch(() => 0);
    }
    return f;
  }

  private async modifierFamilleSeule(id: string, m: { nom?: string; departements?: string[]; rythmeJours?: number; minimumArtisans?: number; actif?: boolean; misEnAvant?: boolean }) {
    if (!isUuid(id)) throw notFound("Famille");
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ag-catalogue'))`;
      const f = await tx.agFamille.findUnique({ where: { id } });
      if (!f) throw notFound("Famille");
      const maintenant = this.now();
      const data: Record<string, unknown> = {};
      if (m.nom !== undefined) data.nom = m.nom.trim();
      if (m.departements !== undefined) data.departements = this.departementsDeFamille(m.departements);
      if (m.minimumArtisans !== undefined) data.minimumArtisans = minimumEffectif(m.minimumArtisans);
      const rythme = m.rythmeJours ?? f.rythmeJours;
      if (m.rythmeJours !== undefined && m.rythmeJours !== f.rythmeJours) {
        data.rythmeJours = m.rythmeJours;
        // Le nouveau rythme part de la dernière session ouverte : jamais une clôture avancée sous les pieds des participants.
        const ouverte = await tx.agSession.findFirst({ where: { familleId: id, statut: "ouverte" }, orderBy: { clotureLe: "desc" } });
        data.ancre = ouverte?.clotureLe ?? (f.ancre ? clotureEnCours(f.ancre, f.rythmeJours, maintenant, await this.pause()) : null);
      }
      if (m.actif === true && !f.actif) {
        data.actif = true;
        if (!f.ancre) data.ancre = premiereCloture(maintenant, rythme, await this.pause());
        const refs = await tx.agReference.count({ where: { familleId: id, actif: true } });
        if (!refs) throw validationFailed("No reference", { reason: "references_requises", message: "Ajoute au moins une référence avant d'activer la famille." });
      }
      if (m.actif === false) data.actif = false;
      if (m.actif === true || (f.actif && m.actif !== false && m.departements !== undefined)) {
        const departements = (data.departements as string[] | undefined) ?? f.departements;
        const refs = await tx.agReference.findMany({ where: { familleId: id, actif: true } });
        await this.verifierReferences(tx, { ...f, departements }, refs);
      }
      if (m.misEnAvant !== undefined) {
        const cle = cleMiseEnAvant(id);
        await tx.parametreGroupe.upsert({ where: { cle }, create: { cle, valeur: m.misEnAvant }, update: { valeur: m.misEnAvant } });
      }
      return tx.agFamille.update({ where: { id }, data });
    });
  }

  async ajouterReference(familleId: string, r: { type: string; attributs: Record<string, string>; uniteComparaison: string; libelle?: string | null }) {
    if (!isUuid(familleId)) throw notFound("Famille");
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ag-catalogue'))`;
      const f = await tx.agFamille.findUnique({ where: { id: familleId } });
      if (!f) throw notFound("Famille");
      const attributs = Object.fromEntries(Object.entries(r.attributs).filter(([, v]) => v && v.trim()).map(([k, v]) => [k, v.trim()]));
      const libelle = r.libelle?.trim() || nomDeReference(r.type, attributs);
      const fautes = fautesDeReference({ type: r.type, attributs, uniteComparaison: r.uniteComparaison, libelle });
      if (fautes.length) throw validationFailed("Invalid reference", { reason: "reference_invalide", message: fautes.join(" ") });
      const memes = await tx.agReference.findMany({ where: { familleId, type: r.type, actif: true } });
      if (memes.some((x) => referencesAmbigues({ type: r.type, attributs }, { type: x.type, attributs: x.attributs as Record<string, string> })))
        throw conflit("reference_en_double", "Cette référence recoupe déjà une référence de la famille.");
      if (f.actif) await this.verifierReferences(tx, f, [{ type: r.type, attributs, libelle }]);
      const ordre = (await tx.agReference.count({ where: { familleId } })) + 1;
      return tx.agReference.create({ data: { familleId, libelle, type: r.type, attributs, uniteComparaison: r.uniteComparaison, ordre } });
    });
  }

  /** Renommer, mettre en pause ou réactiver une référence ; jamais supprimée (les sessions passées la gardent). */
  async modifierReference(id: string, m: { libelle?: string; actif?: boolean; ordre?: number }) {
    if (!isUuid(id)) throw notFound("Reference");
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ag-catalogue'))`;
      const r = await tx.agReference.findUnique({ where: { id } });
      if (!r) throw notFound("Reference");
      if (m.actif === true) {
        const famille = await tx.agFamille.findUniqueOrThrow({ where: { id: r.familleId } });
        const autres = await tx.agReference.findMany({ where: { familleId: r.familleId, type: r.type, actif: true, id: { not: id } } });
        if (autres.some((autre) => referencesAmbigues(
          { ...r, attributs: r.attributs as Record<string, string> },
          { ...autre, attributs: autre.attributs as Record<string, string> },
        ))) throw conflit("reference_en_double", "Cette référence recoupe déjà une référence de la famille.");
        if (famille.actif) await this.verifierReferences(tx, famille, [r]);
      }
      return tx.agReference.update({ where: { id }, data: { ...(m.libelle?.trim() ? { libelle: m.libelle.trim() } : {}), ...(m.actif !== undefined ? { actif: m.actif } : {}), ...(m.ordre !== undefined ? { ordre: m.ordre } : {}) } });
    });
  }

  /** Une ouverture initiée par le pilotage suit le même calendrier que le premier besoin et ne crée aucun participant. */
  async ouvrirRegroupement(referenceId: string, departement: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('ag-catalogue'))`;
      const ref = await tx.agReference.findUnique({ where: { id: referenceId } });
      if (!ref) throw notFound("Reference");
      const choix = await this.ouVaLeBesoin(tx, departement, { type: ref.type, attributs: ref.attributs as Record<string, string> });
      if (choix?.reference?.id !== ref.id) {
        throw conflit("reference_indisponible", "Cette référence n’est pas disponible pour ce département. Vérifie la publication de la famille et de la référence.");
      }
      const session = await this.sessionOuverte(tx, choix.famille, departement);
      const achat = await this.groupement(tx, session, choix.reference);
      return { id: achat.id, clotureLe: session.clotureLe, reference: ref.libelle };
    });
  }

  /* --------------------------------------------------------------------- l'artisan : sa session */

  /** Le bloc « session » de la fiche d'un besoin : calendrier, invitations, offre transmise, report, actions. */
  async vuePourBesoin(tenant: TenantContext, b: { id: string; statut: string; offreSession: unknown; offreDecision: string | null; offreDecideeLe: Date | null; achat: { sessionId: string | null } }) {
    if (!b.achat.sessionId) return null;
    await this.recalerLesSessionsOuvertes().catch(() => 0);
    const s = await this.prisma.agSession.findUnique({ where: { id: b.achat.sessionId }, include: { famille: true } });
    if (!s) return null;
    const invitations = await this.prisma.agInvitation.findMany({ where: { sessionId: s.id, companyId: tenant.companyId }, orderBy: { createdAt: "asc" } });
    const reglages = await this.reglages();
    const offre = (b.offreSession ?? null) as OffreSessionFigee | null;
    const statut = s.statut as StatutSession;
    // Greg, 5 décembre 2026 (lecture seule) : combien d'artisans dans la FAMILLE pour cette session (le minimum se compte
    // par famille), et le minimum. Un nombre, jamais un nom.
    const artisans = await this.nombreDArtisansDe(s.id);
    // LE SUIVI (Greg, 15 décembre 2026) : combien de négoces consultés et d'offres reçues (des nombres, jamais un nom ni un
    // prix d'un autre), l'état de chacun des négoces que CET artisan a invités, le délai réglé par l'admin, et le report
    // éventuel (« Pas assez d'artisans cette fois »).
    const consultations = s.consultationLe ? await this.prisma.agConsultation.findMany({ where: { sessionId: s.id }, select: { email: true, envoyeLe: true, refuseLe: true, offre: { select: { ecarteeLe: true } } } }) : [];
    const maintenant = this.now();
    const parEmail = new Map(consultations.map((c) => [c.email.toLowerCase(), c]));
    const finDelai = !!s.reponsesAvant && s.reponsesAvant <= maintenant;
    const miDelai = !!s.relanceFaiteLe || (!!s.relanceLe && s.relanceLe <= maintenant);
    const mesNegoces = invitations.map((i) => {
      const c = parEmail.get(i.email.toLowerCase());
      const etat: EtatNegoceSession = !s.consultationLe
        ? "a_venir"
        : !c
          ? "non_consulte"
          : c.offre && !c.offre.ecarteeLe
            ? "offre"
            : c.refuseLe
              ? "refus"
              : !c.envoyeLe && maintenant.getTime() - s.consultationLe.getTime() > 3_600_000
                ? "non_parti"
                : "attente";
      return { nom: i.nom, supplierId: i.supplierId, telephone: i.telephone, etat, libelle: LIBELLES_ETAT_NEGOCE[etat], horsDelai: etat === "attente" && finDelai, aRelancer: etat === "attente" && miDelai && !finDelai && s.statut === "consultation" };
    });
    const reporteDe = await this.prisma.agSession.findFirst({ where: { reporteeVersId: s.id }, orderBy: { clotureLe: "desc" }, select: { id: true, clotureLe: true, artisans: true, minimumArtisans: true } });
    return {
      consultationLe: s.consultationLe?.toISOString() ?? null,
      negocesConsultes: consultations.length,
      offresRecues: consultations.filter((c) => c.offre && !c.offre.ecarteeLe).length,
      delaiJoursOuvres: reglages.delaiNegocesJoursOuvres,
      mesNegoces,
      // Reportée avec assez d'artisans : c'est qu'il n'y avait aucun négoce à consulter (25 décembre 2026).
      reporteDe: reporteDe ? { id: reporteDe.id, clotureLe: reporteDe.clotureLe.toISOString(), motif: (reporteDe.artisans ?? 0) >= reporteDe.minimumArtisans ? ("sans_negoce" as const) : ("pas_assez" as const) } : null,
      id: s.id,
      numero: s.numero,
      famille: s.famille.nom,
      artisans,
      minimum: minimumEffectif(s.minimumArtisans),
      // Sans offre complète, l'artisan voit quand même ce que SES négoces ont répondu (Greg, 26 décembre 2026).
      reponsesNegoces: statut === "sans_offre" ? await this.reponsesDeMesNegoces(s, tenant.companyId) : [],
      clotureLe: s.clotureLe.toISOString(),
      statut,
      libelle: LIBELLES_SESSION[statut] ?? statut,
      reponsesAvant: s.reponsesAvant?.toISOString() ?? null,
      phrase: statut === "sans_offre" ? PHRASE_SANS_OFFRE : null,
      invitations: invitations.map((i) => ({ nom: i.nom, email: i.email, supplierId: i.supplierId })),
      peutInviter: statut === "ouverte" && BESOIN_ACTIF.includes(b.statut),
      offre,
      commandeDeclaree: b.offreDecision === "commandee" ? (b.offreDecideeLe?.toISOString() ?? null) : null,
      // Chez qui et pour quand (le même suivi que la commande d'un devis) ; nul pour une commande d'avant le 27 décembre 2026.
      commande: b.offreDecision === "commandee" ? await this.commandePassee(b.id) : null,
      retraitDepot: offre?.retraitDepot ? offre.retraitDepot.le : null,
      // Le choix du dépôt reste possible jusqu'à la commande (Greg, 12 décembre 2026).
      peutChoisirDepot: !!offre && b.offreDecision !== "commandee",
      peutPasserSuivante: statut === "sans_offre" && BESOIN_ACTIF.includes(b.statut),
    };
  }

  /** Les artisans DIFFÉRENTS d'une session : une même personne ou entreprise ne compte qu'une fois (Greg, 26 décembre 2026). */
  private async nombreDArtisansDe(sessionId: string): Promise<number> {
    return nombreDArtisans(await lireLesArtisansReels(this.prisma, await this.participantsDe(sessionId)));
  }

  /** Ce qu'une entreprise demande dans une session, dans l'unité de comparaison. */
  private async lignesDeLEntreprise(sessionId: string, companyId: string) {
    const bs = await this.prisma.besoinGroupeV1.findMany({ where: { companyId, achat: { sessionId }, statut: { in: BESOIN_ACTIF } }, include: { achat: { include: { reference: true } } } });
    return bs.filter((b) => b.achat.reference).map((b) => ({ referenceId: b.achat.referenceId!, libelle: b.achat.reference!.libelle, quantiteComparee: quantiteComparee(Number(b.quantite), b.achat.reference!.uniteComparaison), uniteComparaison: b.achat.reference!.uniteComparaison, reception: b.reception, lieu: b.lieu }));
  }

  /**
   * Les réponses des négoces que CETTE entreprise a invités, même partielles, d'après ses seules quantités. Jamais la réponse
   * d'un négoce invité par un autre, ni celle que Mobiiz a écartée.
   */
  private async reponsesDeMesNegoces(s: SessionRow, companyId: string): Promise<ReponseDeMonNegoce[]> {
    const invites = (await this.prisma.agInvitation.findMany({ where: { sessionId: s.id, companyId }, select: { email: true } })).map((i) => i.email.toLowerCase());
    if (!invites.length) return [];
    const consultations = await this.prisma.agConsultation.findMany({ where: { sessionId: s.id, email: { in: invites }, offre: { ecarteeLe: null } }, include: { offre: true }, orderBy: { createdAt: "asc" } });
    const lignes = await this.lignesDeLEntreprise(s.id, companyId);
    return consultations.filter((c) => c.offre).map((c) => this.reponseDe(c.nom, c.offre!, lignes));
  }

  private reponseDe(nom: string, o: OffreRow, lignes: Parameters<typeof reponseDeMonNegoce>[1]): ReponseDeMonNegoce {
    return reponseDeMonNegoce({ nom, applicableIndividuellement: o.applicableIndividuellement, validiteJusquau: jourIso(o.validiteJusquau), lignes: o.lignes as OffreNegoceSaisie["lignes"], livraison: o.livraison as OffreNegoceSaisie["livraison"] }, lignes);
  }

  private async besoinEnSession(tenant: TenantContext, besoinId: string) {
    if (!isUuid(besoinId)) throw notFound("Besoin");
    const b = await this.prisma.besoinGroupeV1.findFirst({ where: { id: besoinId, companyId: tenant.companyId }, include: { achat: true } });
    if (!b) throw notFound("Besoin");
    if (!b.achat.sessionId) throw conflit("hors_session", "Ce besoin n'est pas dans une session d'achats groupés.");
    return b as typeof b & { achat: { sessionId: string } };
  }

  /**
   * « Inviter mes négoces » : l'artisan choisit des négoces de SON carnet (jamais une adresse d'un autre artisan). Un négoce
   * invité par plusieurs artisans ne reçoit qu'une consultation ; le lien de chaque artisan est gardé. Ouvert tant que la
   * session n'est pas close.
   */
  async inviter(tenant: TenantContext, besoinId: string, supplierIds: string[]) {
    assertCanWrite(tenant);
    const b = await this.besoinEnSession(tenant, besoinId);
    const s = await this.prisma.agSession.findUniqueOrThrow({ where: { id: b.achat.sessionId } });
    if (s.statut !== "ouverte" || s.clotureLe <= this.now()) throw conflit("session_close", "La session est close : les négoces sont déjà consultés.");
    const ids = [...new Set(supplierIds.filter((x) => isUuid(x)))].slice(0, 10);
    const fournisseurs = ids.length ? await this.prisma.supplier.findMany({ where: { id: { in: ids }, companyId: tenant.companyId, archivedAt: null } }) : [];
    if (fournisseurs.length !== ids.length) throw notFound("Supplier");
    // Un négoce invité ne peut pas être un artisan du groupe (Greg, 26 décembre 2026). Ici, seulement sa propre entreprise :
    // dire qu'une adresse est celle d'un AUTRE participant révélerait qui participe ; celui-là est écarté à la clôture.
    const moi = await lireLesArtisans(this.prisma, [tenant.companyId]);
    if (fournisseurs.some((f) => estUnArtisanDuGroupe({ email: f.email }, moi, siretsDeTest()))) throw validationFailed("Supplier is the artisan", { reason: "negoce_est_artisan", phrase: PHRASE_NEGOCE_EST_TOI, message: PHRASE_NEGOCE_EST_TOI });
    await this.prisma.$transaction(async (tx) => {
      await tx.agInvitation.deleteMany({ where: { sessionId: s.id, companyId: tenant.companyId } });
      if (fournisseurs.length)
        await tx.agInvitation.createMany({ data: fournisseurs.map((f) => ({ sessionId: s.id, companyId: tenant.companyId, email: f.email.trim().toLowerCase(), nom: f.name, telephone: f.phone, supplierId: f.id })), skipDuplicates: true });
    });
    return { invitations: fournisseurs.map((f) => ({ nom: f.name, email: f.email.trim().toLowerCase(), supplierId: f.id })) };
  }

  /**
   * « ON S'OCCUPE DU RESTE » (Greg, 27 décembre 2026) : au PREMIER ajout d'un artisan dans un groupé, ses négoces habituels
   * (son carnet : ceux qui vendent la famille, cinq au plus, jamais une fiche de démonstration ni lui-même) sont invités
   * d'office, pour qu'il reçoive leurs réponses avec la meilleure offre du groupe. RÈGLE CHANGÉE : avant, aucun négoce
   * tant qu'il n'ouvrait pas « Inviter mes négoces ». Il les change quand il veut ; un choix déjà fait n'est jamais refait.
   */
  async inviterDOffice(companyId: string, besoinIds: readonly string[]): Promise<void> {
    const nouveaux = await this.prisma.besoinGroupeV1.findMany({ where: { id: { in: [...besoinIds] }, companyId }, select: { id: true, achat: { select: { sessionId: true } } } });
    const sessions = [...new Set(nouveaux.map((b) => b.achat.sessionId).filter((x): x is string => !!x))];
    for (const sessionId of sessions) {
      const s = await this.prisma.agSession.findUnique({ where: { id: sessionId }, include: { famille: true } });
      if (!s || s.statut !== "ouverte") continue;
      // Seulement la première fois : un autre besoin déjà là, ou une invitation déjà choisie, et on ne touche à rien.
      const avant = await this.prisma.besoinGroupeV1.count({ where: { companyId, achat: { sessionId }, id: { notIn: [...besoinIds] } } });
      if (avant || (await this.prisma.agInvitation.count({ where: { sessionId, companyId } }))) continue;
      const vend = /bois|charpente|liteau|volige/i.test(s.famille.nom) ? ["bois", "charpente", "couverture"] : ["couverture"];
      const carnet = await this.prisma.supplier.findMany({ where: { companyId, archivedAt: null }, orderBy: { createdAt: "asc" }, take: 50 });
      const moi = await lireLesArtisans(this.prisma, [companyId]);
      const choisis = carnet
        .filter((f) => f.email && !/\(démo\)\s*$/i.test(f.name))
        .filter((f) => !f.specialites?.length || f.specialites.includes("generaliste") || f.specialites.some((x) => vend.includes(x)))
        .filter((f) => !estUnArtisanDuGroupe({ email: f.email }, moi, siretsDeTest()))
        .slice(0, 5);
      if (choisis.length)
        await this.prisma.agInvitation.createMany({ data: choisis.map((f) => ({ sessionId, companyId, email: f.email.trim().toLowerCase(), nom: f.name, telephone: f.phone, supplierId: f.id })), skipDuplicates: true });
    }
  }

  private async commandePassee(besoinId: string): Promise<{ chez: string; livraisonSouhaitee: string } | null> {
    const b = await this.prisma.besoinGroupeV1.findUnique({ where: { id: besoinId }, select: { achatId: true, companyId: true } });
    if (!b) return null;
    const h = await this.prisma.historiqueBesoinGroupeV1.findFirst({ where: { companyId: b.companyId, type: "commande_declaree", besoin: { achatId: b.achatId } }, orderBy: { le: "desc" }, select: { detail: true } });
    const d = h?.detail as { chez?: unknown; livraisonSouhaitee?: unknown } | null | undefined;
    return typeof d?.chez === "string" && typeof d.livraisonSouhaitee === "string" ? { chez: d.chez, livraisonSouhaitee: d.livraisonSouhaitee } : null;
  }

  /**
   * « COMMANDER » DANS LE GROUPÉ (Greg, 27 décembre 2026) : le MÊME parcours que la commande d'un devis (une confirmation,
   * la date de livraison souhaitée, le bon de commande en PDF qui part par e-mail au négoce, avec le mot de Greg). RÈGLE
   * CHANGÉE : avant, « Commander » donnait le téléphone du négoce et « J'ai commandé » ne lui envoyait rien. La commande
   * n'est notée qu'UNE FOIS LE MAIL PARTI (jamais « commandé » sans bon de commande réellement envoyé). `chez` : « groupe »
   * (la meilleure offre du groupe) ou le nom d'un des négoces que CET artisan a invités, s'il a chiffré tous ses articles.
   */
  async commander(tenant: TenantContext, besoinId: string, choix: { chez: string; livraisonSouhaitee: string }) {
    assertCanWrite(tenant);
    const b = await this.besoinEnSession(tenant, besoinId);
    if (b.offreDecision === "commandee") throw conflit("deja_commande", "Tu as déjà commandé pour ce groupé.");
    const maintenant = this.now();
    if (choix.livraisonSouhaitee < new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant))
      throw validationFailed("Delivery date in the past", { reason: "date_passee", message: "La date de livraison souhaitée est déjà passée. Choisis une date à venir." });
    const figee = b.offreSession as unknown as OffreSessionFigee | null;
    const s = await this.prisma.agSession.findUnique({ where: { id: b.achat.sessionId } });
    if (!s) throw notFound("Session");
    let vendeur: { nom: string; email: string };
    let offre: OffrePerso;
    let validite: string;
    if (choix.chez === "groupe") {
      if (!figee?.negoce.email) throw conflit("sans_offre", "Il n'y a pas encore d'offre sur ce besoin.");
      vendeur = { nom: figee.negoce.nom, email: figee.negoce.email };
      offre = figee.offre;
      validite = figee.validiteJusquau;
    } else {
      // Un de SES négoces : son adresse vient de l'invitation de cet artisan, jamais d'un autre.
      const invitation = (await this.prisma.agInvitation.findMany({ where: { sessionId: s.id, companyId: tenant.companyId } })).find((i) => i.nom === choix.chez);
      const reponse = [...(figee?.comparatives ?? []), ...(await this.reponsesDeMesNegoces(s as SessionRow, tenant.companyId))].find((r) => r.nom === choix.chez);
      if (!invitation || !reponse?.offre) throw conflit("sans_offre", "Ce négoce n'a pas d'offre pour toi.");
      vendeur = { nom: invitation.nom, email: invitation.email };
      offre = reponse.offre;
      validite = reponse.validiteJusquau;
    }
    if (validite < maintenant.toISOString().slice(0, 10)) throw conflit("offre_expiree", "Cette offre n'est plus valable : vois avec le négoce.");
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { name: true, phone: true, address: true, contactEmail: true } });
    const rangees = await this.prisma.besoinGroupeV1.findMany({ where: { achatId: b.achatId, companyId: tenant.companyId, statut: { in: BESOIN_ACTIF } }, select: { lieu: true } });
    const lieux = [...new Set(rangees.map((r) => r.lieu).filter((l): l is string => !!l))].join(" ; ") || null;
    const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u202f|\u00a0/g, " ")} €`;
    const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 }).replace(/\u202f|\u00a0/g, " ");
    const livraisonLe = new Date(`${choix.livraisonSouhaitee}T12:00:00.000Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const depot = offre.reception !== "livraison";
    const reference = figee?.referenceMobiiz ?? `MZ-${String(s.numero).padStart(4, "0")}`;
    const numero = b.id.slice(0, 8).toUpperCase();
    const livraisonHt = depot ? "retrait au dépôt" : offre.livraisonHt === null ? "selon votre offre" : offre.livraisonHt > 0 ? euros(offre.livraisonHt) : "offerte";
    const mot = depot ? `C'est OK pour moi, retrait souhaité le ${livraisonLe}, on s'appelle pour caler les détails.` : `C'est OK pour moi, livraison souhaitée le ${livraisonLe}, on s'appelle pour caler les détails.`;
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026, « avertir sans imposer ») : avant, une réponse où il manquait des prix ne se
    // commandait pas → elle se commande ; les articles sans prix sont sur le bon, « prix à confirmer », hors du total.
    const miens = new Map<string, { libelle: string; quantite: number; unite: string }>();
    for (const l of await this.lignesDeLEntreprise(s.id, tenant.companyId)) {
      const deja = miens.get(l.referenceId);
      miens.set(l.referenceId, { libelle: l.libelle, quantite: (deja?.quantite ?? 0) + l.quantiteComparee, unite: l.uniteComparaison });
    }
    const aConfirmer = [...miens].filter(([id]) => !offre.lignes.some((l) => l.referenceId === id)).map(([, l]) => l);
    const hors = aConfirmer.length ? `, hors ${aConfirmer.length > 1 ? `les ${aConfirmer.length} lignes` : "la ligne"} à confirmer` : "";
    const pdf = await bonDeCommandePdf({
      numero,
      date: maintenant.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }),
      acheteur: { nom: c?.name ?? "", adresse: c?.address ?? null, telephone: c?.phone ?? null, email: c?.contactEmail ?? null },
      vendeur,
      livraison: depot ? null : lieux,
      lignes: offre.lignes.map((l) => ({ designation: l.libelle, quantite: nombre(l.quantite), unite: uniteComparaison(l.uniteComparaison)?.libelle ?? l.uniteComparaison, prixHt: euros(l.prixUnitaireHt), totalHt: euros(l.totalHt) })).concat(aConfirmer.map((l) => ({ designation: l.libelle, quantite: nombre(l.quantite), unite: uniteComparaison(l.unite)?.libelle ?? l.unite, prixHt: "prix à confirmer", totalHt: "" }))),
      livraisonHt,
      totalHt: euros(offre.totalHt),
      mentions: [...(aConfirmer.length ? [`${aConfirmer.length} ligne${aConfirmer.length > 1 ? "s" : ""} sans prix : prix à confirmer, hors total.`] : []), `${depot ? "Retrait" : "Livraison"} souhaité${depot ? "" : "e"} le ${livraisonLe}. On s'appelle pour caler les détails.`, `Sur votre offre ${reference}. Facturation et paiement directement entre vous et votre client.`],
    });
    const texte = [
      "Bonjour,",
      "",
      `${c?.name ?? "Votre client"} commande sur votre offre ${reference} :`,
      "",
      ...offre.lignes.map((l) => `- ${l.libelle} : ${nombre(l.quantite)} ${uniteComparaison(l.uniteComparaison)?.libelle ?? l.uniteComparaison} × ${euros(l.prixUnitaireHt)} HT`),
      ...aConfirmer.map((l) => `- ${l.libelle} : ${nombre(l.quantite)} ${uniteComparaison(l.unite)?.libelle ?? l.unite} (prix à confirmer)`),
      `- Livraison : ${livraisonHt}${offre.livraisonHt && !depot ? " HT" : ""}`,
      "",
      `Total : ${euros(offre.totalHt)} HT${hors}.`,
      !depot && lieux ? `Livraison : ${lieux}.` : "",
      mot,
      c?.phone ? `Son téléphone : ${c.phone}.` : "",
      "",
      "Le bon de commande est joint.",
      "",
      "Bien cordialement,",
      "Mobiiz",
    ].filter((l, i, t) => l !== "" || t[i - 1] !== "");
    // Le mail d'abord : s'il ne part pas, rien n'est noté et l'artisan le lit.
    await this.email.send({
      to: vendeur.email,
      subject: `Bon de commande de ${c?.name ?? "votre client"} (${euros(offre.totalHt)} HT)`,
      text: (await this.avecStop(vendeur.email, texte)).join("\n"),
      attachments: [{ filename: `bon-de-commande-${numero}.pdf`, contentType: "application/pdf", contentBase64: Buffer.from(pdf).toString("base64") }],
      // RÈGLE CHANGÉE (2 janvier 2027) : avant, le bon d'un groupé n'était pas dans « Envoyés » → il y est, son PDF se rouvre.
      envoi: { companyId: tenant.companyId, sorte: "commande", destinataire: vendeur.nom },
      // Comme le bon d'un devis : un envoi refusé par le prestataire lève une erreur. Avant, la commande était notée quand même.
      mustDeliver: true,
      negoce: true,
      ...(c?.contactEmail ? { replyTo: c.contactEmail } : {}),
    });
    const fait = await this.prisma.besoinGroupeV1.updateMany({ where: { achatId: b.achatId, companyId: tenant.companyId, offreDecision: null, statut: { in: BESOIN_ACTIF } }, data: { offreDecision: "commandee", offreDecideeLe: maintenant } });
    if (fait.count) await this.prisma.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId: tenant.companyId, type: "commande_declaree", detail: { chez: vendeur.nom, livraisonSouhaitee: choix.livraisonSouhaitee } } });
    return { message: `Commande envoyée à ${vendeur.nom}.`, chez: vendeur.nom };
  }

  /**
   * « JE VIENS CHERCHER AU DÉPÔT » (Greg, 12 décembre 2026) : après le choix du négoce, jusqu'à la commande. La livraison
   * sort de l'offre de l'artisan (tous les chantiers de la ligne), le négoce retenu est prévenu par e-mail de retirer la ligne
   * de livraison. `depot: false` remet la livraison (et le négoce est prévenu de nouveau).
   */
  async choisirDepot(tenant: TenantContext, besoinId: string, depot: boolean) {
    assertCanWrite(tenant);
    const b = await this.besoinEnSession(tenant, besoinId);
    const figee = b.offreSession as unknown as OffreSessionFigee | null;
    if (!figee) throw conflit("sans_offre", "Il n'y a pas encore d'offre sur ce besoin.");
    if (b.offreDecision === "commandee") throw conflit("deja_commandee", "Tu as déjà commandé : vois directement avec le négoce.");
    if (!!figee.retraitDepot === depot) return { depot };
    const rangees = await this.prisma.besoinGroupeV1.findMany({ where: { achatId: b.achatId, companyId: tenant.companyId, statut: { in: BESOIN_ACTIF } } });
    const maintenant = this.now();
    for (const r of rangees) {
      const f = r.offreSession as unknown as OffreSessionFigee | null;
      if (!f) continue;
      const suivante: OffreSessionFigee = depot
        ? { ...f, offre: offreAuDepot(f.retraitDepot?.offreLivree ?? f.offre), retraitDepot: { le: maintenant.toISOString(), offreLivree: f.retraitDepot?.offreLivree ?? f.offre } }
        : { ...f, offre: f.retraitDepot?.offreLivree ?? f.offre, retraitDepot: null };
      await this.prisma.besoinGroupeV1.update({ where: { id: r.id }, data: { offreSession: suivante as object, reception: depot ? "retrait" : "livraison" } });
    }
    await this.prisma.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId: tenant.companyId, type: depot ? "retrait_depot" : "livraison_reprise" } });
    const codes = [...new Set(rangees.map((r) => codePostalDe(r.lieu)).filter((x): x is string => !!x))].join(", ");
    const lignes = depot
      ? ["Bonjour,", "", `Pour la commande regroupée ${figee.referenceMobiiz}, l'artisan viendra chercher sa commande à votre dépôt.`, `Merci de retirer la ligne de livraison${codes ? ` (code postal ${codes})` : ""} de sa facture.`]
      : ["Bonjour,", "", `Pour la commande regroupée ${figee.referenceMobiiz}, l'artisan souhaite finalement être livré${codes ? ` (code postal ${codes})` : ""}.`, "La ligne de livraison de votre offre s'applique de nouveau."];
    if (figee.negoce.email)
      await this.email
        .send({ to: figee.negoce.email, subject: depot ? `Retrait au dépôt · ${figee.referenceMobiiz}` : `Livraison reprise · ${figee.referenceMobiiz}`, text: (await this.avecStop(figee.negoce.email, [...lignes, "", "Bien cordialement,", "Mobiiz"])).join("\n"), negoce: true })
        .catch(() => undefined);
    return { depot };
  }

  /** « Passer à la session suivante » après une session sans offre complète : jamais d'office, d'un toucher. */
  async passerALaSuivante(tenant: TenantContext, besoinId: string) {
    assertCanWrite(tenant);
    const b = await this.besoinEnSession(tenant, besoinId);
    if (!BESOIN_ACTIF.includes(b.statut)) throw conflit("besoin_retire", "Ce besoin est retiré.");
    const s = await this.prisma.agSession.findUniqueOrThrow({ where: { id: b.achat.sessionId }, include: { famille: true } });
    if (s.statut !== "sans_offre") throw conflit("session_en_cours", "Ce besoin est déjà dans une session en cours.");
    if (!s.famille.actif) throw conflit("famille_en_pause", "Cette famille est en pause : il n'y a pas de session suivante pour l'instant.");
    if (!b.achat.referenceId) throw conflit("hors_session", "Ce besoin n'est pas dans une session d'achats groupés.");
    const reference = await this.prisma.agReference.findUniqueOrThrow({ where: { id: b.achat.referenceId } });
    await this.prisma.$transaction(async (tx) => {
      const suivante = await this.sessionOuverte(tx, s.famille, s.departement);
      const g = await this.groupement(tx, suivante, reference);
      // Toute la ligne passe à la session suivante, chantier par chantier.
      for (const r of await tx.besoinGroupeV1.findMany({ where: { achatId: b.achatId, companyId: tenant.companyId, statut: { in: BESOIN_ACTIF } } })) {
        await tx.besoinGroupeV1.update({ where: { id: r.id }, data: { achatId: g.id, dateBesoin: suivante.clotureLe } });
        await tx.historiqueBesoinGroupeV1.create({ data: { besoinId: r.id, companyId: tenant.companyId, type: "session_suivante", detail: { session: suivante.numero } } });
      }
    });
    return { ok: true };
  }

  /* ------------------------------------------------------------------------------- la tâche */

  /** Clôtures dues, relances à mi-délai, fin du délai des négoces, consultations non parties. Idempotente. */
  async traiter(): Promise<{ closes: number; reportees: number; relances: number; analyses: number; envois: number }> {
    await this.recalerLesSessionsOuvertes(true).catch(() => 0);
    const maintenant = this.now();
    let closes = 0;
    let reportees = 0;
    let relances = 0;
    let analyses = 0;
    for (const s of await this.prisma.agSession.findMany({ where: { statut: "ouverte", clotureLe: { lte: maintenant } }, orderBy: { clotureLe: "asc" } })) {
      const r = await this.cloturer(s.id);
      if (r === "reportee") reportees++;
      else if (r === "consultation") closes++;
    }
    const envois = await this.envoyerLesConsultations();
    for (const s of await this.prisma.agSession.findMany({ where: { statut: "consultation", relanceLe: { lte: maintenant }, relanceFaiteLe: null, reponsesAvant: { gt: maintenant } } })) relances += await this.relancer(s.id);
    for (const s of await this.prisma.agSession.findMany({ where: { statut: "consultation", reponsesAvant: { lte: maintenant } } })) {
      const fait = await this.prisma.agSession.updateMany({ where: { id: s.id, statut: "consultation" }, data: { statut: "analyse", analyseLe: maintenant } });
      if (fait.count) {
        analyses++;
      }
    }
    await this.alertesDuJour().catch(() => null);
    return { closes, reportees, relances, analyses, envois };
  }

  /* ------------------------------------------------------------------------------- les alertes du groupé */

  private pourAlerte(s: { id: string; departement: string; clotureLe: Date; famille: { nom: string; metier: string } }): SessionPourAlerte {
    return { id: s.id, departement: s.departement, clotureLe: s.clotureLe, famille: { nom: s.famille.nom, metier: s.famille.metier } };
  }

  /** Le lien qui ouvre l'écran Groupés sur un article (la feuille « Combien ? »), ou l'écran Groupés tout court. */
  private lienArticle(r: { type: string; attributs: unknown } | null): string {
    if (!r) return "/achats-groupes";
    const attributs = Object.entries((r.attributs ?? {}) as Record<string, string>).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("");
    return `/achats-groupes?ajouter=1&type=${encodeURIComponent(r.type)}${attributs}`;
  }

  /** Les entreprises qui ont un besoin actif dans la session (tous articles de la famille). */
  private async participantsDe(sessionId: string): Promise<string[]> {
    const bs = await this.prisma.besoinGroupeV1.findMany({ where: { achat: { sessionId }, statut: { in: BESOIN_ACTIF } }, select: { companyId: true }, distinct: ["companyId"] });
    return bs.map((b) => b.companyId);
  }

  /**
   * A1 « Groupé ouvert dans le 22 » : chaque famille active a sa session ouverte dans chacun de ses départements (créée au
   * besoin : activation, nouvelle période) ; une session pas encore annoncée l'est une fois, aux artisans du métier du
   * département qui n'y sont pas encore.
   */
  async annoncerLesOuvertures(): Promise<number> {
    if (!this.alertes?.actif) return 0;
    const maintenant = this.now();
    for (const f of await this.prisma.agFamille.findMany({ where: { actif: true }, include: { references: { where: { actif: true }, select: { id: true } } } })) {
      if (!f.references.length) continue;
      for (const d of f.departements) await this.prisma.$transaction((tx) => this.sessionOuverte(tx, f, d)).catch(() => null);
    }
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : plus d'alerte « Groupé ouvert dans le 22 » ; le groupé se dit dans l'onglet.
    void maintenant;
    return 0;
  }

  /**
   * Après un ajout au groupé (`confirmer`) : A2 « Un couvreur du 22 vient de s'ajouter » aux artisans du métier qui ne sont
   * pas dans cet article (pas pour un second chantier de la même entreprise), puis A3 « Le groupé part » quand la famille
   * atteint son minimum d'artisans, puis l'annonce d'une session tout juste créée. Distribué tout de suite.
   */
  async apresAjout(): Promise<void> {
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : un ajout ne prévient plus les autres artisans (« Un couvreur du 22 vient de
    // s'ajouter », « Le groupé part ») ; trois moments seulement : ajouté (à l'écran et par e-mail), envoyé, prix reçus.
    if (!this.alertes?.actif) return;
    await this.annoncerLesOuvertures();
  }

  private lignesDispo: ((s: { departement: string; familleId: string }) => Promise<{ companyId: string; href: string; article: string }[]>) | null = null;
  /** Branché par le service des besoins : les lignes « Dispo en groupé » pas encore ajoutées, par entreprise. */
  brancherLignesDispo(f: (s: { departement: string; familleId: string }) => Promise<{ companyId: string; href: string; article: string }[]>): void {
    this.lignesDispo = f;
  }

  /**
   * LE RAPPEL DE LA VEILLE (RÈGLE CHANGÉE, Greg, 27 décembre 2026) : la veille de l'envoi, à l'artisan qui a dans une liste
   * récente une ligne « Dispo en groupé » pas encore ajoutée, une fois par envoi. Avant : « Clôture dans 48 h » à chaque
   * participant, pour vérifier sa quantité.
   */
  async rappelsDeCloture(): Promise<number> {
    if (!this.alertes?.actif || !this.lignesDispo) return 0;
    const maintenant = this.now();
    const sessions = await this.prisma.agSession.findMany({ where: { statut: "ouverte", clotureLe: { gt: new Date(maintenant.getTime() + 24 * 3_600_000), lte: new Date(maintenant.getTime() + 48 * 3_600_000) } }, include: { famille: true } });
    let posees = 0;
    for (const s of sessions) {
      const vus = new Set<string>();
      for (const l of await this.lignesDispo({ departement: s.departement, familleId: s.familleId }).catch(() => [])) {
        if (vus.has(l.companyId)) continue;
        vus.add(l.companyId);
        if (await this.alertes.poser(l.companyId, "rappel", this.pourAlerte(s), { cle: `rappel:${s.id}`, href: l.href, article: l.article })) posees++;
      }
    }
    return posees;
  }

  /**
   * Les alertes du jour (tâche du matin à 7 h 30, la tâche des sessions, ou le bouton de l'admin du site de test) : les
   * ouvertures, les rappels 48 h, la distribution de ce qui attend, puis l'e-mail « Ton groupé du jour ».
   */
  async alertesDuJour(force = false): Promise<{ ouvertures: number; rappels: number; parties: number; emails: number }> {
    if (!this.alertes) return { ouvertures: 0, rappels: 0, parties: 0, emails: 0 };
    const ouvertures = await this.annoncerLesOuvertures();
    const rappels = await this.rappelsDeCloture();
    const parties = await this.alertes.distribuer();
    const emails = await this.alertes.emailDuMatin(force);
    return { ouvertures, rappels, parties, emails };
  }

  /**
   * Parcours automatiques (route de test, jamais en ligne) : une vraie alerte, posée et distribuée tout de suite pour une
   * entreprise, quelle que soit l'heure, sur la session ouverte de la première famille active de son département.
   */
  async alerteDEssai(companyId: string, departement: string, type: TypeAlerteGroupe) {
    if (!this.alertes) return { alerte: null };
    const f = (await this.famillesActives(this.prisma, departement)).find((x) => x.references.length);
    if (!f) throw notFound("Famille");
    const s = await this.prisma.$transaction((tx) => this.sessionOuverte(tx, f, departement));
    const ref = f.references[0]!;
    await this.alertes.poser(companyId, type, this.pourAlerte({ ...s, famille: f }), { cle: `essai:${type}:${s.id}:${Date.now()}`, href: type === "ouverture" || type === "ajout" ? this.lienArticle(ref) : "/achats-groupes", article: ref.libelle, artisans: 3, essai: true });
    await this.alertes.distribuer([companyId], true);
    return { alerte: await this.alertes.vignette(companyId) };
  }

  /** La vignette de l'accueil et de l'onglet Groupés (une à la fois). */
  async vignette(tenant: TenantContext) {
    return { alerte: this.alertes ? await this.alertes.vignette(tenant.companyId) : null };
  }

  async fermerVignette(tenant: TenantContext, id: string) {
    if (!isUuid(id)) throw notFound("Alerte");
    return this.alertes ? this.alertes.fermerVignette(tenant.companyId, id) : { ok: true as const };
  }

  /** « Envoyer les alertes du groupé maintenant » (admin, site de test : les tâches planifiées n'y tournent pas). */
  async alertesMaintenant(production: boolean) {
    if (production) throw new DomainError("forbidden", "Not in production", { reason: "production" });
    return this.alertesDuJour(true);
  }

  /**
   * La clôture d'une session : minimum atteint par la famille (artisans différents), consultation des négoces ; sinon report à
   * la session suivante (ou, la famille en pause, fin de la session : les besoins sont libérés). Une seule fois (verrou).
   */
  async cloturer(sessionId: string): Promise<"consultation" | "reportee" | "annulee" | "deja"> {
    const maintenant = this.now();
    const reglages = await this.reglages();
    const resultat = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('ag-catalogue'))`;
      const identite = await tx.agSession.findUnique({ where: { id: sessionId }, select: { familleId: true, departement: true } });
      if (!identite) return { etat: "deja" as const, companies: [] as string[], session: null };
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ag-session:${identite.familleId}:${identite.departement}`}))`;
      const s = await tx.agSession.findUnique({ where: { id: sessionId }, include: { famille: true } });
      if (!s || s.statut !== "ouverte") return { etat: "deja" as const, companies: [] as string[], session: s };
      const achats = await tx.achatGroupeV1.findMany({ where: { sessionId }, include: { besoins: { where: { statut: { in: BESOIN_ACTIF } } }, reference: true } });
      const participations = achats.flatMap((a) => a.besoins.map((b) => ({ companyId: b.companyId })));
      const companies = [...new Set(participations.map((p) => p.companyId))];
      if (!participations.length) {
        await tx.agSession.update({ where: { id: sessionId }, data: { statut: "annulee", artisans: 0 } });
        await tx.achatGroupeV1.updateMany({ where: { sessionId }, data: { statut: "annule", annuleLe: maintenant } });
        return { etat: "annulee" as const, companies, session: s };
      }
      const identites = await lireLesArtisans(tx, companies);
      const reels = await lireLesArtisansReels(tx, companies);
      const min = familleAtteintMinimum([...reels.values()].map((companyId) => ({ companyId })), s.minimumArtisans);
      // Les négoces : invités par les participants d'abord (une consultation par négoce), puis l'annuaire du département.
      const invitations = await tx.agInvitation.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" } });
      const annuaireBrut = await tx.negoce.findMany({ where: { departement: s.departement, stopLe: null, OR: [{ generaliste: true }, { familles: { has: "couverture" } }] }, orderBy: { createdAt: "asc" }, take: 50 });
      // Jamais un artisan du groupe parmi les négoces (même e-mail, même domaine, même entreprise) : il verrait les quantités.
      const connus = new Map((await tx.negoce.findMany({ where: { email: { in: invitations.map((i) => i.email) }, siret: { not: null } }, select: { email: true, siret: true } })).map((x) => [x.email.toLowerCase(), x.siret]));
      const estArtisan = (x: { email: string; siret?: string | null }) => estUnArtisanDuGroupe(x, identites, siretsDeTest());
      const invitationsRetenues = invitations.filter((i) => !estArtisan({ email: i.email, siret: connus.get(i.email.toLowerCase()) ?? null }));
      const annuaire = annuaireBrut.filter((x) => !estArtisan(x));
      const liste = negocesAConsulter(invitationsRetenues.map((i) => ({ companyId: i.companyId, email: i.email, nom: i.nom, telephone: i.telephone })), annuaire.map((x) => ({ email: x.email, nom: x.nom, negoceId: x.id })), reglages.maxNegoces);
      // AUCUN NÉGOCE À CONSULTER (25 décembre 2026) : assez d'artisans, mais personne à qui envoyer. Avant : la session
      // partait « en consultation » chez 0 négoce et l'artisan attendait des devis pour rien → le besoin passe au groupé
      // suivant, comme quand il manque des artisans, et l'artisan lit pourquoi (« invite tes négoces »).
      const sansNegoce = min.atteint && liste.length === 0;
      if (!min.atteint || sansNegoce) {
        if (!s.famille.actif) {
          // La famille est en pause : pas de session suivante. Les besoins sont libérés, rien n'est effacé.
          await tx.agSession.update({ where: { id: sessionId }, data: { statut: "annulee", artisans: min.artisans } });
          for (const a of achats) {
            await tx.achatGroupeV1.update({ where: { id: a.id }, data: { statut: "annule", annuleLe: maintenant } });
            await tx.besoinGroupeV1.updateMany({ where: { achatId: a.id, statut: { in: BESOIN_ACTIF } }, data: { statut: "retire", retireLe: maintenant, motifRetrait: "session_annulee" } });
          }
          return { etat: "annulee" as const, companies, session: s };
        }
        const cloture = clotureSuivante(s.clotureLe, s.famille.rythmeJours, reglages.pauseFetes);
        const suivante = await tx.agSession.upsert({
          where: { familleId_departement_clotureLe: { familleId: s.familleId, departement: s.departement, clotureLe: cloture } },
          create: { familleId: s.familleId, departement: s.departement, clotureLe: cloture, minimumArtisans: minimumEffectif(s.famille.minimumArtisans) },
          update: {},
        });
        for (const a of achats) {
          const deja = a.referenceId ? await tx.achatGroupeV1.findFirst({ where: { sessionId: suivante.id, referenceId: a.referenceId } }) : null;
          if (deja) {
            await tx.besoinGroupeV1.updateMany({ where: { achatId: a.id }, data: { achatId: deja.id, dateBesoin: cloture } });
            await tx.achatGroupeV1.update({ where: { id: a.id }, data: { statut: "annule", annuleLe: maintenant } });
          } else {
            await tx.achatGroupeV1.update({ where: { id: a.id }, data: { sessionId: suivante.id, ouvertJusquau: cloture, dateBesoin: cloture } });
            await tx.besoinGroupeV1.updateMany({ where: { achatId: a.id }, data: { dateBesoin: cloture } });
          }
        }
        await tx.agSession.update({ where: { id: sessionId }, data: { statut: "reportee", artisans: min.artisans, reporteeVersId: suivante.id } });
        // Les invitations suivent les besoins (le lien artisan → négoce est gardé).
        const inv = await tx.agInvitation.findMany({ where: { sessionId } });
        if (inv.length) await tx.agInvitation.createMany({ data: inv.map((i) => ({ ...i, sessionId: suivante.id, createdAt: undefined })), skipDuplicates: true });
        return { etat: "reportee" as const, companies, session: s, suivante, sansNegoce };
      }
      // Minimum atteint : les références figées avec leurs totaux, les groupements partent en consultation.
      const refs: ReferenceFigee[] = achats
        .filter((a) => a.besoins.length && a.reference)
        .map((a) => ({
          referenceId: a.referenceId!,
          libelle: a.reference!.libelle,
          type: a.type,
          uniteComparaison: a.reference!.uniteComparaison,
          quantite: quantiteComparee(a.besoins.reduce((t, b) => t + Number(b.quantite), 0), a.reference!.uniteComparaison),
        }));
      for (const a of achats)
        if (a.besoins.length) await tx.achatGroupeV1.update({ where: { id: a.id }, data: { statut: "consultation", consultationLe: maintenant, volumeTransmis: a.besoins.reduce((t, b) => t + Number(b.quantite), 0) } });
        else await tx.achatGroupeV1.update({ where: { id: a.id }, data: { statut: "annule", annuleLe: maintenant } });
      const reponsesAvant = ajouterJoursOuvres(maintenant, reglages.delaiNegocesJoursOuvres);
      for (const x of liste) {
        const id = randomUUID();
        await tx.agConsultation.upsert({
          where: { sessionId_email: { sessionId, email: x.email.toLowerCase() } },
          create: { id, sessionId, email: x.email.toLowerCase(), nom: x.nom, telephone: x.telephone, negoceId: x.negoceId, invitePar: x.invitePar, tokenHash: hacher(this.jetonDe(id)) },
          update: {},
        });
      }
      await tx.agSession.update({ where: { id: sessionId }, data: { statut: "consultation", artisans: min.artisans, references: refs as object, consultationLe: maintenant, reponsesAvant, relanceLe: relanceAMiDelai(maintenant, reponsesAvant) } });
      return { etat: "consultation" as const, companies, session: s, negoces: liste.length, reponsesAvant, artisans: min.artisans };
    });
    if (resultat.etat === "deja" || !resultat.session) return "deja";
    const s = resultat.session;
    // Les participants, une fois chacun (jamais un nom ni une quantité d'un autre).
    for (const companyId of resultat.companies) {
      const besoin = await this.prisma.besoinGroupeV1.findFirst({ where: { companyId, achat: { sessionId: resultat.etat === "reportee" ? resultat.suivante!.id : s.id }, statut: { in: BESOIN_ACTIF } }, orderBy: { createdAt: "asc" }, select: { id: true } });
      const href = besoin ? `/achats-groupes/besoins/${besoin.id}` : "/achats-groupes";
      if (resultat.etat === "reportee") {
        const phrase = resultat.sansNegoce ? phraseReportSansNegoce(resultat.suivante!.clotureLe) : phraseReport(resultat.suivante!.clotureLe);
        await this.alerter(companyId, { titre: resultat.sansNegoce ? "Aucun négoce à consulter" : "Pas assez de couvreurs cette fois", detail: phrase, action: "Voir ma part", href, cle: `ags-report:${s.id}` });
        await this.envoyer(companyId, `Groupé : ta part passe à l'envoi du ${dateCourte(resultat.suivante!.clotureLe)}`, ["Bonjour,", "", phrase, "", `Voir mon besoin : ${this.options.webAppUrl}${href}`]);
      } else if (resultat.etat === "consultation") {
        // « Envoyé » (Greg, 27 décembre 2026) : le deuxième des trois moments ; avant, la cloche « Session close : les négoces chiffrent ».
        await this.alertes?.poser(companyId, "depart", this.pourAlerte(s), { cle: `depart:${s.id}`, href: "/achats-groupes", artisans: resultat.artisans }).catch(() => false);
      } else {
        await this.alerter(companyId, { titre: "Groupé annulé", detail: `${s.famille.nom} : pas de prochain envoi. Tu peux envoyer ta part seule à tes négoces.`, action: "Voir ma part", href, cle: `ags-annulee:${s.id}` });
      }
    }
    if (resultat.etat === "consultation") await this.alertes?.distribuer(resultat.companies).catch(() => 0);
    return resultat.etat;
  }

  /** Les e-mails de consultation pas encore partis (un échec repart à la tâche suivante ; un seul e-mail par négoce). */
  private async envoyerLesConsultations(): Promise<number> {
    const aEnvoyer = await this.prisma.agConsultation.findMany({ where: { envoyeLe: null, refuseLe: null, session: { statut: "consultation" } }, include: { session: { include: { famille: true } } } });
    let envois = 0;
    for (const c of aEnvoyer) {
      const jeton = this.jetonDe(c.id);
      // Pris d'abord (une seule fois, même si deux tâches tournent ensemble) ; remis à zéro si l'e-mail n'est pas parti.
      const pris = await this.prisma.agConsultation.updateMany({ where: { id: c.id, envoyeLe: null }, data: { envoyeLe: this.now() } });
      if (!pris.count) continue;
      try {
        await this.email.send({ to: c.email, subject: this.objetConsultation(c.session), text: (await this.avecStop(c.email, this.texteConsultation(c.session, jeton, false), c.nom)).join("\n"), negoce: true, mustDeliver: true });
        envois++;
      } catch {
        await this.prisma.agConsultation.update({ where: { id: c.id }, data: { envoyeLe: null } });
      }
    }
    return envois;
  }

  private objetConsultation(s: SessionRow & { famille: FamilleRow }) {
    const d = departementConnu(s.departement);
    return `Demande de prix groupée Mobiiz : ${s.famille.nom.toLowerCase()}, ${d ? `${d.nom} (${d.code})` : s.departement}`;
  }

  /** Le vrai lien « Ne plus recevoir ces e-mails » du négoce (Greg, 13 décembre 2026 ; avant : la page de l'artisan). */
  private async avecStop(email: string, lignes: string[], nom?: string): Promise<string[]> {
    const stop = this.options.stopNegoce ? await this.options.stopNegoce(email, nom).catch(() => null) : null;
    return stop ? [...lignes, "", `Ne plus recevoir ces e-mails : ${stop}`] : lignes;
  }

  private texteConsultation(s: SessionRow & { famille: FamilleRow }, jeton: string, relance: boolean): string[] {
    const refs = s.references as unknown as ReferenceFigee[];
    return [
      "Bonjour,",
      "",
      relance ? "Petit rappel : votre prix est attendu pour la demande groupée ci-dessous." : "Voici une demande de prix regroupée de plusieurs artisans du secteur. Merci de nous indiquer votre prix.",
      "",
      ...refs.map((r) => `- ${r.libelle} : ${quantiteDemandeeEnClair(r)} (prix demandé ${uniteComparaison(r.uniteComparaison)?.libelle ?? r.uniteComparaison})`),
      "",
      `Réponse attendue avant le ${s.reponsesAvant ? dateCourte(s.reponsesAvant) : "—"}, par ce lien (formulaire et devis PDF) :`,
      `${this.options.webAppUrl}/negoce/session/${jeton}`,
      "",
      ...INFORMATIONS_NEGOCE.map((x) => `• ${x}`),
      "",
      "Bien cordialement,",
      "Mobiiz",
    ];
  }

  /** La relance à mi-délai : une seule, aux négoces qui n'ont ni répondu ni refusé. */
  private async relancer(sessionId: string): Promise<number> {
    const fait = await this.prisma.agSession.updateMany({ where: { id: sessionId, relanceFaiteLe: null }, data: { relanceFaiteLe: this.now() } });
    if (!fait.count) return 0;
    const s = await this.prisma.agSession.findUniqueOrThrow({ where: { id: sessionId }, include: { famille: true } });
    const silencieux = await this.prisma.agConsultation.findMany({ where: { sessionId, refuseLe: null, envoyeLe: { not: null }, offre: null } });
    let n = 0;
    for (const c of silencieux) {
      const jeton = this.jetonDe(c.id);
      await this.prisma.agConsultation.update({ where: { id: c.id }, data: { relanceLe: this.now() } });
      try {
        await this.email.send({ to: c.email, subject: `Rappel : ${this.objetConsultation(s)}`, text: (await this.avecStop(c.email, this.texteConsultation(s, jeton, true), c.nom)).join("\n"), negoce: true });
        n++;
      } catch {
        /* La relance est complémentaire : le lien de l'e-mail d'origine reste valable jusqu'à l'échéance. */
      }
    }
    return n;
  }

  /* -------------------------------------------------------------------------- le négoce : son lien */

  private async consultationDuJeton(jeton: string) {
    if (!jeton || jeton.length < 20 || jeton.length > 80) throw notFound("Consultation");
    const c = await this.prisma.agConsultation.findUnique({ where: { tokenHash: hacher(jeton) }, include: { session: { include: { famille: true } }, offre: true } });
    if (!c) throw notFound("Consultation");
    return c;
  }

  /** La page du négoce : la demande (totaux par référence), les livraisons (communes, jamais un nom), son offre s'il en a déposé une. */
  async pageNegoce(jeton: string) {
    const c = await this.consultationDuJeton(jeton);
    const s = c.session;
    const maintenant = this.now();
    const refs = s.references as unknown as ReferenceFigee[];
    const lieux = await this.livraisons(s.id);
    const o = c.offre;
    return {
      negoce: c.nom,
      session: s.numero,
      famille: s.famille.nom,
      departement: { code: s.departement, nom: departementConnu(s.departement)?.nom ?? s.departement },
      ouverte: s.statut === "consultation" && !!s.reponsesAvant && s.reponsesAvant > maintenant && !c.refuseLe,
      reponsesAvant: s.reponsesAvant?.toISOString() ?? null,
      references: refs.map((r) => ({ referenceId: r.referenceId, libelle: r.libelle, quantite: r.quantite, enClair: quantiteDemandeeEnClair(r), unite: uniteComparaison(r.uniteComparaison)?.libelle ?? r.uniteComparaison })),
      livraisons: { nombre: lieux.livraisons, retraits: lieux.retraits, communes: lieux.communes, codesPostaux: lieux.codesPostaux },
      informations: INFORMATIONS_NEGOCE,
      refuse: !!c.refuseLe,
      repriseOuverte: s.statut === "consultation" && !!s.reponsesAvant && s.reponsesAvant > maintenant,
      offre: o ? { siret: o.siret, lignes: o.lignes, livraison: o.livraison, validiteJusquau: jourIso(o.validiteJusquau), totalHt: n(o.totalHt), applicableIndividuellement: o.applicableIndividuellement, pdfNom: o.pdfNom, deposeLe: o.deposeLe.toISOString() } : null,
    };
  }

  /**
   * Les livraisons à chiffrer (Greg, 12 décembre 2026 : toujours une livraison, par code postal) : une par chantier de chaque
   * artisan, son code postal et sa commune (jamais une adresse ni un nom). `retraits` ne compte que les besoins d'avant qui
   * portaient « retrait » (gardés lisibles).
   */
  private async livraisons(sessionId: string) {
    const besoins = await this.prisma.besoinGroupeV1.findMany({ where: { achat: { sessionId }, statut: { in: BESOIN_ACTIF } }, select: { companyId: true, reception: true, lieu: true } });
    const livres = new Map<string, string>();
    const retraits = new Set<string>();
    for (const b of besoins) {
      if (b.reception === "retrait") retraits.add(b.companyId);
      else {
        // « Quimper (29000) » et « 29000 » du même artisan : une seule livraison (25 décembre 2026).
        const lieu = lieuxUnifies(besoins.filter((x) => x.companyId === b.companyId && x.reception !== "retrait").map((x) => x.lieu))(b.lieu);
        livres.set(`${b.companyId}|${lieu.toLowerCase()}`, lieu);
      }
    }
    const commune = (lieu: string) =>
      // Ne jamais reprendre le texte libre du chantier dans le formulaire du négoce : seulement un nom de commune reconnu.
      (/^([\p{L}\p{M}’' -]+) \(\d{5}\)$/u.exec(lieu.trim())?.[1] ?? /(?:^|,\s*)\d{5}\s+([\p{L}\p{M}’' -]+)$/u.exec(lieu.trim())?.[1])?.trim() ?? null;
    const codes = [...livres.values()].map((lieu) => codePostalDe(lieu));
    const parCode = new Map<string, { codePostal: string; commune: string | null; chantiers: number }>();
    for (const lieu of livres.values()) {
      const cp = codePostalDe(lieu);
      if (!cp) continue;
      const x = parCode.get(cp) ?? { codePostal: cp, commune: commune(lieu), chantiers: 0 };
      x.chantiers += 1;
      parCode.set(cp, x);
    }
    const communes = [...new Set([...livres.values()].map(commune).filter((x): x is string => !!x))].sort();
    return { livraisons: livres.size, retraits: retraits.size, communes, codes, codesPostaux: [...parCode.values()].sort((a, b) => a.codePostal.localeCompare(b.codePostal)) };
  }

  /**
   * Le dépôt de l'offre : le formulaire complet (SIRET, prix HT par référence, conditionnements, disponibilités, livraison,
   * validité, total), le devis PDF officiel OBLIGATOIRE et la case « mes saisies correspondent au devis ». Redéposable
   * jusqu'à l'échéance (la dernière remplace la précédente).
   */
  /** Un morceau du devis PDF (rang 0, 1, 2…), gardé jusqu'au dépôt de l'offre (25 décembre 2026). */
  async recevoirMorceau(jeton: string, envoi: string, rang: number, octets: Buffer | null) {
    const c = await this.consultationDuJeton(jeton);
    const s = c.session;
    const maintenant = this.now();
    if (c.refuseLe) throw conflit("refuse", "Vous avez indiqué ne pas chiffrer cette demande.");
    if (s.statut !== "consultation" || !s.reponsesAvant || s.reponsesAvant <= maintenant) throw conflit("delai_passe", "Le délai de réponse est passé.");
    if (!octets || octets.length === 0) throw validationFailed("Chunk required", { reason: "pdf_requis", message: "Le devis PDF officiel est obligatoire." });
    if (rang < 0 || rang >= MORCEAUX_MAX || octets.length > OFFRE_MORCEAU_OCTETS) throw validationFailed("File too large", { reason: "pdf_trop_lourd", message: PDF_TROP_LOURD });
    // Le ménage : les morceaux d'un envoi abandonné depuis plus de 24 heures.
    await this.prisma.agOffreMorceau.deleteMany({ where: { createdAt: { lt: new Date(maintenant.getTime() - 86_400_000) } } });
    await this.prisma.agOffreMorceau.upsert({ where: { consultationId_envoi_rang: { consultationId: c.id, envoi, rang } }, create: { consultationId: c.id, envoi, rang, contenu: new Uint8Array(octets) }, update: { contenu: new Uint8Array(octets) } });
    return { fait: true };
  }

  /**
   * `envoi` : le devis PDF est arrivé en morceaux (`recevoirMorceau`), recollés ici à l'octet près puis effacés.
   * Un accusé de réception « Offre bien reçue » part au négoce à chaque dépôt (25 décembre 2026 ; avant : aucun e-mail).
   */
  async deposerOffre(jeton: string, brut: unknown, pdfDirect: { nom: string; type: string; contenu: Buffer } | null, envoi: { id: string; morceaux: number; nom: string } | null = null) {
    const c = await this.consultationDuJeton(jeton);
    const s = c.session;
    let pdf = pdfDirect;
    if (!pdf && envoi) {
      const lus = await this.prisma.agOffreMorceau.findMany({ where: { consultationId: c.id, envoi: envoi.id }, orderBy: { rang: "asc" }, select: { rang: true, contenu: true } });
      if (lus.length !== envoi.morceaux || lus.some((m, i) => m.rang !== i)) throw validationFailed("Missing chunk", { reason: "envoi_incomplet", message: "L'envoi a été interrompu. Réessayez dans un instant." });
      pdf = { nom: envoi.nom, type: "application/pdf", contenu: Buffer.concat(lus.map((m) => Buffer.from(m.contenu))) };
    }
    if (c.refuseLe) throw conflit("refuse", "Vous avez indiqué ne pas chiffrer cette demande.");
    if (s.statut !== "consultation" || !s.reponsesAvant || s.reponsesAvant <= this.now()) throw conflit("delai_passe", "Le délai de réponse est passé.");
    const lu = offreNegoceSchema.safeParse(brut);
    if (!lu.success) throw validationFailed("Invalid offer", { reason: "offre_invalide", message: "Vérifiez le formulaire : SIRET (14 chiffres), validité, et la case de confirmation.", details: lu.error.issues.map((i) => i.path.join(".")) });
    const offre: OffreNegoceSaisie = lu.data;
    const refs = s.references as unknown as ReferenceFigee[];
    const ids = new Set(refs.map((r) => r.referenceId));
    if (offre.lignes.some((l) => !ids.has(l.referenceId))) throw validationFailed("Unknown reference", { reason: "reference_inconnue" });
    if (!pdf && !c.offre) throw validationFailed("PDF required", { reason: "pdf_requis", message: "Le devis PDF officiel est obligatoire." });
    // La taille se dit à part du format (25 décembre 2026 ; avant : un seul message, « 8 Mo au plus », pour les deux).
    if (pdf && pdf.contenu.length > PDF_MAX) throw validationFailed("File too large", { reason: "pdf_trop_lourd", message: PDF_TROP_LOURD });
    if (pdf && !pdf.contenu.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw validationFailed("PDF only", { reason: "pdf_invalide", message: "Format non accepté : déposez votre devis en PDF." });
    const artisan = estUnArtisanDuGroupe({ siret: offre.siret }, await lireLesArtisans(this.prisma, await this.participantsDe(s.id)), siretsDeTest());
    const data = {
      siret: offre.siret,
      lignes: offre.lignes as object,
      livraison: offre.livraison as object,
      validiteJusquau: new Date(`${offre.validiteJusquau}T00:00:00Z`),
      totalHt: offre.totalHt,
      applicableIndividuellement: offre.applicableIndividuellement,
      deposeLe: this.now(),
      // Le SIRET du devis est celui d'un artisan du groupe : l'offre est enregistrée mais écartée, et l'admin lit pourquoi.
      ecarteeLe: artisan ? this.now() : null,
      ecarteeRaison: artisan ? "Même entreprise qu'un artisan du groupé" : null,
      ...(pdf ? { pdfNom: pdf.nom.slice(0, 120) || "devis.pdf", pdf: new Uint8Array(pdf.contenu) } : {}),
    };
    if (c.offre) await this.prisma.agOffre.update({ where: { id: c.offre.id }, data });
    else {
      await this.prisma.agOffre.create({ data: { ...data, consultationId: c.id, pdfNom: pdf!.nom.slice(0, 120) || "devis.pdf", pdf: new Uint8Array(pdf!.contenu) } });
    }
    if (envoi) await this.prisma.agOffreMorceau.deleteMany({ where: { consultationId: c.id, envoi: envoi.id } }).catch(() => undefined);
    // L'accusé de réception : jamais bloquant (l'offre est enregistrée), jamais un prix ni un autre négoce.
    await this.email
      .send({
        to: c.email,
        subject: `Offre bien reçue · ${this.objetConsultation(s)}`,
        text: (
          await this.avecStop(
            c.email,
            [
              "Bonjour,",
              "",
              `Votre offre${c.offre ? " mise à jour" : ""} pour la demande de prix groupée (${s.famille.nom.toLowerCase()}) est bien enregistrée, avec votre devis PDF.`,
              `Vous pouvez la relire et la corriger jusqu'au ${dateCourte(s.reponsesAvant)}, par le même lien :`,
              `${this.options.webAppUrl}/negoce/session/${jeton}`,
              "",
              "Bien cordialement,",
              "Mobiiz",
            ],
            c.nom,
          )
        ).join("\n"),
        negoce: true,
      })
      .catch(() => undefined);
    return this.pageNegoce(jeton);
  }

  async refuserConsultation(jeton: string) {
    const c = await this.consultationDuJeton(jeton);
    if (!c.offre) await this.prisma.agConsultation.update({ where: { id: c.id }, data: { refuseLe: this.now() } });
    return { ok: true };
  }

  /** « Revenir sur mon refus » (Greg, 26 décembre 2026 ; avant : un refus était définitif) : tant que le délai court. */
  async reprendreConsultation(jeton: string) {
    const c = await this.consultationDuJeton(jeton);
    if (c.session.statut !== "consultation" || !c.session.reponsesAvant || c.session.reponsesAvant <= this.now()) throw conflit("delai_passe", "Le délai de réponse est passé.");
    if (c.refuseLe) await this.prisma.agConsultation.update({ where: { id: c.id }, data: { refuseLe: null } });
    return this.pageNegoce(jeton);
  }

  /** L'avis aux négoces dont l'offre n'est pas retenue : jamais un prix, un autre négoce, un participant ni une raison. */
  private async avisNonRetenus(s: SessionRow & { famille: FamilleRow }, consultations: readonly { email: string; nom: string; offre: { id: string } | null }[], retenueId: string): Promise<void> {
    for (const c of consultations) {
      if (!c.offre || c.offre.id === retenueId) continue;
      const lignes = ["Bonjour,", "", PHRASE_OFFRE_NON_RETENUE, "", `Demande de prix groupée : ${s.famille.nom.toLowerCase()}, session n° ${s.numero}.`, "", "Merci pour votre réponse,", "Mobiiz"];
      try {
        await this.email.send({ to: c.email, subject: `Votre offre · ${this.objetConsultation(s)}`, text: (await this.avecStop(c.email, lignes, c.nom)).join("\n"), negoce: true });
      } catch {
        // Un avis qui ne part pas ne retient jamais la transmission aux artisans.
      }
    }
  }

  /* ------------------------------------------------------------------- l'admin : sessions et offres */

  async adminSessions() {
    // L'admin voit toujours le calendrier recalé (sans attendre la minute des autres écrans).
    await this.recalerLesSessionsOuvertes(true).catch(() => 0);
    const sessions = await this.prisma.agSession.findMany({ orderBy: [{ clotureLe: "desc" }], take: 100, include: { famille: true, _count: { select: { consultations: true } } } });
    const out = [];
    for (const s of sessions) {
      const besoins = await this.prisma.besoinGroupeV1.findMany({ where: { achat: { sessionId: s.id }, statut: { in: BESOIN_ACTIF } }, select: { companyId: true } });
      const artisans = nombreDArtisans(await lireLesArtisansReels(this.prisma, besoins.map((b) => b.companyId)));
      const offres = await this.prisma.agOffre.count({ where: { consultation: { sessionId: s.id } } });
      out.push({ id: s.id, numero: s.numero, famille: s.famille.nom, departement: s.departement, clotureLe: s.clotureLe.toISOString(), statut: s.statut, libelle: LIBELLES_SESSION[s.statut as StatutSession] ?? s.statut, artisans, minimum: minimumEffectif(s.minimumArtisans), negoces: s._count.consultations, offres, reponsesAvant: s.reponsesAvant?.toISOString() ?? null });
    }
    return { sessions: out };
  }

  private volumes(s: SessionRow): VolumeReference[] {
    return (s.references as unknown as ReferenceFigee[]).map((r) => ({ referenceId: r.referenceId, libelle: r.libelle, quantite: r.quantite, uniteComparaison: r.uniteComparaison }));
  }

  private analyse(o: OffreRow, s: SessionRow, livraisons: readonly (string | null)[]): AnalyseOffre {
    return analyserOffre({ lignes: o.lignes as OffreNegoceSaisie["lignes"], livraison: o.livraison as OffreNegoceSaisie["livraison"], validiteJusquau: jourIso(o.validiteJusquau), totalHt: n(o.totalHt), pdf: o.pdf.length > 0 }, this.volumes(s), livraisons, this.now());
  }

  /** Le détail d'une session pour l'admin : volumes, négoces consultés, offres analysées et classées, doublons de SIREN. */
  /**
   * « Retirer sa participation » (admin, Greg, 18 décembre 2026) : avant la clôture, le besoin sort du groupé et ne part
   * jamais chez les négoces ; le motif va au journal de l'admin et à l'historique du besoin.
   */
  async retirerParAdmin(besoinId: string, motif: string) {
    if (!isUuid(besoinId)) throw notFound("Besoin");
    const b = await this.prisma.besoinGroupeV1.findUnique({ where: { id: besoinId }, include: { achat: { include: { session: true } } } });
    if (!b) throw notFound("Besoin");
    if (!BESOIN_ACTIF.includes(b.statut as never)) throw conflit("deja_retire", "Cette participation est déjà retirée.");
    if (b.achat.session && b.achat.session.statut !== "ouverte") throw conflit("session_close", "La session est close : la demande est déjà partie chez les négoces.");
    await this.prisma.$transaction([
      this.prisma.besoinGroupeV1.update({ where: { id: b.id }, data: { statut: "retire", retireLe: this.now(), motifRetrait: "autre", precisionRetrait: `Retiré par Mobiiz : ${motif}` } }),
      this.prisma.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId: b.companyId, type: "retire", transmis: false, detail: { motif: "admin", precision: motif, quantite: Number(b.quantite) } } }),
    ]);
    return { retire: true };
  }

  /** « Bloquer le compte » : plus aucune connexion, et ses participations ouvertes sortent des groupés (rien n'est effacé). */
  async bloquerEntreprise(companyId: string, motif: string) {
    if (!isUuid(companyId)) throw notFound("Entreprise");
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { suspenduLe: true, memberships: { select: { userId: true } } } });
    if (!c) throw notFound("Entreprise");
    const ouverts = await this.prisma.besoinGroupeV1.findMany({ where: { companyId, statut: { in: [...BESOIN_ACTIF] }, achat: { session: { statut: "ouverte" } } }, select: { id: true } });
    await this.prisma.$transaction([
      this.prisma.company.update({ where: { id: companyId }, data: { suspenduLe: c.suspenduLe ?? this.now() } }),
      this.prisma.session.deleteMany({ where: { userId: { in: c.memberships.map((m) => m.userId) } } }),
    ]);
    for (const b of ouverts) await this.retirerParAdmin(b.id, `compte bloqué : ${motif}`);
    return { bloque: true, participationsRetirees: ouverts.length };
  }

  async adminSession(id: string) {
    if (!isUuid(id)) throw notFound("Session");
    const s = await this.prisma.agSession.findUnique({ where: { id }, include: { famille: true, consultations: { include: { offre: true }, orderBy: { createdAt: "asc" } } } });
    if (!s) throw notFound("Session");
    const lieux = await this.livraisons(s.id);
    const offres = s.consultations.filter((c) => c.offre).map((c) => ({ c, o: c.offre!, analyse: this.analyse(c.offre!, s, lieux.codes) }));
    const classement = classerOffres(offres.map((x) => ({ id: x.o.id, deposeLe: x.o.deposeLe, analyse: x.analyse, ecartee: !!x.o.ecarteeLe })));
    const groupements = await this.prisma.achatGroupeV1.findMany({ where: { sessionId: s.id }, include: { besoins: { where: { statut: { in: BESOIN_ACTIF } }, select: { id: true, companyId: true, quantite: true, quantiteInhabituelleLe: true, lieu: true, company: { select: { name: true, phone: true, siret: true, suspenduLe: true } } } }, reference: true } });
    return {
      id: s.id,
      // SURVEILLANCE (Greg, 18 décembre 2026) : chaque participation, avec « Retirer sa participation » et « Bloquer le compte ».
      participants: groupements.flatMap((g) => {
        const unite = produitV1(g.type)?.unite;
        return g.besoins.map((b) => ({ besoinId: b.id, companyId: b.companyId, entreprise: b.company.name || "Entreprise sans nom", telephone: b.company.phone, siret: b.company.siret, bloque: !!b.company.suspenduLe, article: g.reference?.libelle ?? g.nom, quantite: Number(b.quantite), unite: unite ? (Number(b.quantite) >= 2 ? unite.pluriel : unite.singulier) : "", lieu: b.lieu, inhabituelle: !!b.quantiteInhabituelleLe }));
      }),
      numero: s.numero,
      famille: s.famille.nom,
      departement: s.departement,
      statut: s.statut,
      libelle: LIBELLES_SESSION[s.statut as StatutSession] ?? s.statut,
      clotureLe: s.clotureLe.toISOString(),
      reponsesAvant: s.reponsesAvant?.toISOString() ?? null,
      relanceLe: s.relanceLe?.toISOString() ?? null,
      relanceFaiteLe: s.relanceFaiteLe?.toISOString() ?? null,
      minimum: minimumEffectif(s.minimumArtisans),
      // L'admin voit qui participe ; les artisans entre eux, jamais.
      groupements: groupements.map((g) => ({ id: g.id, reference: g.reference?.libelle ?? g.nom, artisans: new Set(g.besoins.map((b) => b.companyId)).size, quantite: g.reference ? quantiteComparee(g.besoins.reduce((t, b) => t + Number(b.quantite), 0), g.reference.uniteComparaison) : null, unite: g.reference ? (uniteComparaison(g.reference.uniteComparaison)?.libelle ?? g.reference.uniteComparaison) : null })),
      livraisons: lieux,
      consultations: s.consultations.map((c) => ({ id: c.id, nom: c.nom, email: c.email, invitePar: c.invitePar, envoyeLe: c.envoyeLe?.toISOString() ?? null, relanceLe: c.relanceLe?.toISOString() ?? null, refuseLe: c.refuseLe?.toISOString() ?? null, offreId: c.offre?.id ?? null })),
      offres: offres.map((x) => ({
        id: x.o.id,
        negoce: x.c.nom,
        email: x.c.email,
        siret: x.o.siret,
        deposeLe: x.o.deposeLe.toISOString(),
        validiteJusquau: jourIso(x.o.validiteJusquau),
        totalHt: n(x.o.totalHt),
        applicableIndividuellement: x.o.applicableIndividuellement,
        ecartee: x.o.ecarteeLe ? (x.o.ecarteeRaison ?? "Écartée") : null,
        analyse: x.analyse,
        rang: classement.classees.findIndex((k) => k.id === x.o.id) + 1 || null,
      })),
      proposee: classement.gagnante?.id ?? null,
      doublons: doublonsSiren(offres.filter((x) => !x.o.ecarteeLe).map((x) => ({ id: x.o.id, siret: x.o.siret }))).map((g) => g.map((x) => x.id)),
      valideLe: s.valideLe?.toISOString() ?? null,
      transmisLe: s.transmisLe?.toISOString() ?? null,
      gagnanteId: s.gagnanteId,
    };
  }

  async pdfOffre(offreId: string) {
    if (!isUuid(offreId)) throw notFound("Offre");
    const o = await this.prisma.agOffre.findUnique({ where: { id: offreId }, select: { pdf: true, pdfNom: true } });
    if (!o) throw notFound("Offre");
    return { contenu: Buffer.from(o.pdf), nom: o.pdfNom };
  }

  /** Deux réponses du même établissement : l'admin garde l'une, l'autre est écartée (jamais supprimée). */
  async ecarterOffre(offreId: string, raison: string, ecartee = true) {
    if (!isUuid(offreId)) throw notFound("Offre");
    await this.prisma.agOffre.update({ where: { id: offreId }, data: ecartee ? { ecarteeLe: this.now(), ecarteeRaison: raison.slice(0, 200) || "Écartée par Mobiiz" } : { ecarteeLe: null, ecarteeRaison: null } });
    return { ok: true };
  }

  /** « Clôturer maintenant » (admin, pour essayer sur le site de test) : la clôture normale, avant l'heure. */
  async cloturerMaintenant(id: string, production: boolean) {
    if (production) throw new DomainError("forbidden", "Not in production", { reason: "production" });
    if (!isUuid(id)) throw notFound("Session");
    const r = await this.cloturer(id);
    await this.envoyerLesConsultations();
    return { etat: r };
  }

  /**
   * « Relancer les négoces maintenant » (admin, site de test : les tâches planifiées ne tournent pas sur la prévisualisation).
   * La même relance que celle de mi-délai, une seule fois par session, aux seuls négoces qui n'ont ni répondu ni refusé.
   */
  async relancerMaintenant(id: string, production: boolean) {
    if (production) throw new DomainError("forbidden", "Not in production", { reason: "production" });
    if (!isUuid(id)) throw notFound("Session");
    const s = await this.prisma.agSession.findUnique({ where: { id }, select: { statut: true, relanceFaiteLe: true } });
    if (!s) throw notFound("Session");
    if (s.statut !== "consultation") throw conflit("pas_en_consultation", "La relance ne se fait que pendant la consultation des négoces.");
    if (s.relanceFaiteLe) throw conflit("deja_relance", "Les négoces de cette session ont déjà été relancés.");
    const relances = await this.relancer(id);
    return { relances, session: await this.adminSession(id) };
  }

  /** « Fin du délai maintenant » (admin, site de test) : la session passe à la comparaison sans attendre l'échéance. */
  async finDuDelaiMaintenant(id: string, production: boolean) {
    if (production) throw new DomainError("forbidden", "Not in production", { reason: "production" });
    if (!isUuid(id)) throw notFound("Session");
    await this.prisma.agSession.updateMany({ where: { id, statut: "consultation" }, data: { statut: "analyse", analyseLe: this.now(), reponsesAvant: this.now() } });
    return this.adminSession(id);
  }

  /**
   * La validation par Mobiiz, puis la transmission (Greg : « Au lancement, Mobiiz supervise et valide manuellement ») :
   * une offre complète retenue → chaque artisan reçoit SON offre, celle des négoces qu'il a invités (comparative), les
   * coordonnées du négoce retenu, la validité, sa référence Mobiiz ; aucune → « Aucune offre complète cette fois ». Une seule
   * fois (verrou) ; l'offre de chaque artisan est figée sur son besoin.
   */
  async valider(sessionId: string, offreId: string | null, admin: string) {
    if (!isUuid(sessionId)) throw notFound("Session");
    const maintenant = this.now();
    const vue = await this.adminSession(sessionId);
    if (!["consultation", "analyse"].includes(vue.statut)) throw conflit("deja_transmise", "Cette session est déjà traitée.");
    const s = await this.prisma.agSession.findUniqueOrThrow({ where: { id: sessionId }, include: { famille: true, consultations: { include: { offre: true } } } });
    const lieux = await this.livraisons(sessionId);
    let gagnante: { o: OffreRow; c: (typeof s.consultations)[number] } | null = null;
    if (offreId) {
      const c = s.consultations.find((x) => x.offre?.id === offreId);
      if (!c?.offre) throw notFound("Offre");
      if (c.offre.ecarteeLe) throw conflit("offre_ecartee", "Cette offre est écartée.");
      if (!this.analyse(c.offre, s, lieux.codes).complete) throw conflit("offre_incomplete", "Cette offre n'est pas complète : elle ne peut pas être retenue.");
      gagnante = { o: c.offre, c };
    }
    const fait = await this.prisma.agSession.updateMany({ where: { id: sessionId, statut: { in: ["consultation", "analyse"] } }, data: { statut: gagnante ? "transmise" : "sans_offre", gagnanteId: gagnante?.o.id ?? null, valideLe: maintenant, validePar: admin, transmisLe: maintenant } });
    if (!fait.count) throw conflit("deja_transmise", "Cette session est déjà traitée.");
    const besoins = await this.prisma.besoinGroupeV1.findMany({ where: { achat: { sessionId }, statut: { in: BESOIN_ACTIF } }, include: { achat: { include: { reference: true } } } });
    const parEntreprise = new Map<string, typeof besoins>();
    for (const b of besoins) parEntreprise.set(b.companyId, [...(parEntreprise.get(b.companyId) ?? []), b]);
    const lignesDe = (bs: typeof besoins) => bs.filter((b) => b.achat.reference).map((b) => ({ referenceId: b.achat.referenceId!, libelle: b.achat.reference!.libelle, quantiteComparee: quantiteComparee(Number(b.quantite), b.achat.reference!.uniteComparaison), uniteComparaison: b.achat.reference!.uniteComparaison, reception: b.reception, lieu: b.lieu }));
    const offreDe = (o: OffreRow) => ({ lignes: o.lignes as OffreNegoceSaisie["lignes"], livraison: o.livraison as OffreNegoceSaisie["livraison"] });
    let transmises = 0;
    for (const [companyId, bs] of parEntreprise) {
      const href = `/achats-groupes/besoins/${bs[0]!.id}`;
      if (!gagnante) {
        await this.prisma.achatGroupeV1.updateMany({ where: { sessionId, statut: "consultation" }, data: { statut: "annule", annuleLe: maintenant } });
        await this.alerter(companyId, { titre: "Aucune offre complète cette fois", detail: s.famille.nom, action: "Voir mon besoin", href, cle: `ags-sans-offre:${sessionId}` });
        await this.envoyer(companyId, `Groupé : pas d'offre complète cette fois (${s.famille.nom.toLowerCase()})`, ["Bonjour,", "", PHRASE_SANS_OFFRE, "", `Voir mon besoin : ${this.options.webAppUrl}${href}`]);
        continue;
      }
      const invites = new Set((await this.prisma.agInvitation.findMany({ where: { sessionId, companyId }, select: { email: true } })).map((i) => i.email));
      const comparatives = s.consultations
        .filter((c) => c.offre && !c.offre.ecarteeLe && c.offre.id !== gagnante!.o.id && invites.has(c.email))
        .map((c) => this.reponseDe(c.nom, c.offre!, lignesDe(bs)));
      const perso = offrePersonnelle(offreDe(gagnante.o), lignesDe(bs));
      if (!perso) continue;
      const liv = gagnante.o.livraison as OffreNegoceSaisie["livraison"];
      for (const b of bs) {
        const figee: OffreSessionFigee = {
          session: s.numero,
          departement: s.departement,
          referenceMobiiz: referenceMobiiz(s.departement, s.numero, bs[0]!.id),
          transmiseLe: maintenant.toISOString(),
          validiteJusquau: jourIso(gagnante.o.validiteJusquau),
          negoce: { nom: gagnante.c.nom, email: gagnante.c.email, telephone: gagnante.c.telephone, siret: gagnante.o.siret, ville: (liv as { villeDepot?: string }).villeDepot || undefined },
          livraison: { conditions: liv.conditions, retraitPossible: liv.retraitPossible, francoAPartirDeHt: liv.francoAPartirDeHt ?? null },
          offre: perso,
          comparatives,
        };
        await this.prisma.besoinGroupeV1.update({ where: { id: b.id }, data: { offreSession: figee as object } });
        await this.prisma.historiqueBesoinGroupeV1.create({ data: { besoinId: b.id, companyId, type: "offre_session_transmise", detail: { session: s.numero, negoce: gagnante.c.nom } } });
      }
      await this.prisma.achatGroupeV1.updateMany({ where: { sessionId, statut: "consultation" }, data: { statut: "offre_a_examiner", offreAvant: new Date(`${jourIso(gagnante.o.validiteJusquau)}T22:59:00Z`) } });
      // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : A5 « Ton offre est arrivée » (téléphone, appli, puis l'e-mail du matin),
      // une seule alerte pour l'offre. Avant : la cloche « Ton offre groupée est disponible » et un e-mail de message à part.
      await this.alertes?.poser(companyId, "offre", this.pourAlerte({ ...s, clotureLe: s.clotureLe }), { cle: `offre:${sessionId}`, href }).catch(() => false);
      transmises++;
    }
    await this.alertes?.distribuer([...parEntreprise.keys()]).catch(() => 0);
    if (gagnante) await this.avisNonRetenus(s, s.consultations, gagnante.o.id);
    return { transmises, statut: gagnante ? "transmise" : "sans_offre" };
  }

  /** Les chiffres de l'admin : sessions, offres, commandes déclarées (« J'ai commandé ✓ »). */
  async statistiques() {
    const [sessions, transmises, offres, avecOffre, commandes] = await Promise.all([
      this.prisma.agSession.count({ where: { statut: { not: "ouverte" } } }),
      this.prisma.agSession.count({ where: { statut: "transmise" } }),
      this.prisma.agOffre.count(),
      this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM besoin_groupe_v1 WHERE offre_session IS NOT NULL`,
      this.prisma.besoinGroupeV1.count({ where: { achat: { sessionId: { not: null } }, offreDecision: "commandee" } }),
    ]);
    return { sessions, transmises, offres, besoinsAvecOffre: Number(avecOffre[0]?.n ?? 0), commandesDeclarees: commandes };
  }

  /* ------------------------------------------------------------------------------- alertes, e-mails */

  private async alerter(companyId: string, a: { titre: string; detail: string; action: string; href: string; cle: string; genre?: "action" | "information" }) {
    await ecrireAlerte(this.prisma, companyId, { categorie: "groupe", genre: a.genre ?? "information", titre: a.titre, detail: a.detail.slice(0, 120), action: a.action, href: a.href, cle: a.cle }).catch(() => false);
  }

  private async envoyer(companyId: string, objet: string, lignes: string[]): Promise<boolean> {
    const reglage = await this.prisma.reglageAlertes.findUnique({ where: { companyId } }).catch(() => null);
    if (reglage && (!reglage.groupe || !reglage.email)) return true;
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { emailsCoupesLe: true, contactEmail: true, memberships: { take: 1, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } } } });
    if (!c || c.emailsCoupesLe) return false;
    const to = c.contactEmail ?? c.memberships[0]?.user.email;
    if (!to) return false;
    try {
      // Une alerte à l'artisan porte sa désinscription en un clic, comme les autres (25 décembre 2026 ; avant : « Gérer tes e-mails »).
      const stop = this.options.lienStop ? ["", `Ne plus recevoir ces e-mails : ${this.options.lienStop(companyId)}`] : [];
      await this.email.send({ to, subject: objet, text: [...lignes, "", "Mobiiz", ...stop].join("\n") });
      return true;
    } catch {
      return false;
    }
  }
}
