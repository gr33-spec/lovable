import { createHash } from "node:crypto";
import {
  adressesCandidates,
  extraitDuMessage,
  CERTIFICATIONS_SUGGEREES,
  LIMITES_PAGE,
  masquerCoordonnees,
  refusAdresse,
  TEINTES,
  COULEURS_BOUTONS,
  MODELES_SITE,
  MODELE_DES_NOUVELLES_PAGES,
  modeleDe,
  CHAMPS_PUBLIES,
  instantaneLu,
  memeInstantane,
  publicationPermise,
  etatDuSiteApresFin,
  type InstantanePublie,
  avantApresInstantane,
  cadrageLu,
  detailsRealisation,
  PHOTOS_DEFAUT,
  photoDefautDe,
  photoPubliqueDefaut,
  vignetteDefaut,
  siteWebPropre,
  lienGooglePropre,
  RESEAUX_SITE,
  reseauPropre,
  reseauxLus,
  engagementsPropres,
  ENGAGEMENTS,
  telephonePropre,
  THEMES_METIER,
  themeDuMetier,
  TRADES,
  type AvantApresPublic,
  type ContenuPage,
  type PhotoPublique,
  type Prestation,
  type RealisationPublique,
  phraseZone,
  RAYONS_ZONE_KM,
  zoneAEnregistrer,
  zoneEffective,
  type ZoneEnregistree,
  type ZoneIntervention,
} from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { DomainError, notFound } from "../../../platform/errors/domain-error.js";
import type { AppLogger } from "../../../platform/logging/logger.js";
import { isUuid } from "../../../platform/validation/ids.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import type { StockagePhotos } from "./stockage.port.js";
import { logoDeMobiiz } from "../../../platform/images/logo-mobiiz.js";
import { controlerPhoto, photoDeDemande, produireVariantes } from "./photos.js";
import type { NotificationsMessagesService } from "../../../platform/notifications/notifications-messages.js";

/**
 * MA PAGE MOBIIZ (Greg, 16 novembre 2026). Seule l'entreprise modifie SA page (toujours `tenant.companyId`, jamais un
 * identifiant reçu) ; un visiteur sans compte ne lit QUE la page visible et non masquée, et jamais un nom de personne, un
 * e-mail ni une adresse exacte sans le choix explicite de l'artisan. Les champs connus du profil (nom, métiers, téléphone,
 * zone, SIRET vérifié) sont LUS à chaque affichage : changer son téléphone dans le profil change la page.
 */
export const LIBELLES_METIERS: Record<string, string> = Object.fromEntries(TRADES.map((t) => [t.id, t.label]));

export const MOTIFS_SIGNALEMENT_PAGE = [
  { id: "contenu", libelle: "Contenu choquant ou trompeur" },
  { id: "usurpation", libelle: "Cette page usurpe une entreprise" },
  { id: "photos", libelle: "Photos qui ne lui appartiennent pas ou montrent des personnes" },
  { id: "arnaque", libelle: "Arnaque ou démarchage abusif" },
  { id: "autre", libelle: "Autre" },
] as const;
export type MotifSignalementPage = (typeof MOTIFS_SIGNALEMENT_PAGE)[number]["id"];

/** Limites anti-abus du formulaire de contact (en plus de Turnstile quand il est branché). */
export const LIMITES_CONTACT = { parIpParHeure: 5, parPageParJour: 30 } as const;

export interface ModificationPage {
  visible?: boolean;
  couleur?: string | null;
  couleurBoutons?: string | null;
  modele?: string | null;
  photoDefaut?: string | null;
  prestations?: Prestation[];
  accroche?: string | null;
  presentation?: string | null;
  telephone?: string | null;
  zoneIntervention?: ZoneIntervention;
  horaires?: string | null;
  siteWeb?: string | null;
  lienGoogle?: string | null;
  /** Les réseaux à changer (les autres restent) : un lien, « @nom », ou vide pour retirer. */
  reseaux?: Record<string, string | null>;
  engagements?: string[];
  creeeEn?: number | null;
  certifications?: string[];
  afficherAdresse?: boolean;
  masquerBadgeVerifie?: boolean;
  titrePersonnalise?: string | null;
}

export interface MessageContact {
  nom: string;
  telephone: string | null;
  email: string | null;
  commune: string | null;
  message: string;
}

type PageRow = NonNullable<Awaited<ReturnType<PrismaService["pageEntreprise"]["findUnique"]>>>;
type PhotoRow = NonNullable<Awaited<ReturnType<PrismaService["photoPage"]["findUnique"]>>>;

const refus = (reason: string, phrase: string, field?: string) => new DomainError("validation_failed", phrase, { reason, phrase, ...(field ? { field } : {}) });

/** La ville d'une adresse postale française (« 3 rue X, 22300 Lannion » → « Lannion »), sinon null. */
export function villeDeLAdresse(adresse: string | null | undefined): string | null {
  const m = /\b\d{5}\s+([^,\n]+)\s*$/.exec(adresse?.trim() ?? "");
  return m ? m[1]!.trim().replace(/\s+cedex.*$/i, "") : null;
}

function nettoyer(v: string | null | undefined, max: number): string | null {
  const t = v?.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Un label propre à un autre métier ne se propose qu'à lui. */
const CERTIFICATION_DU_METIER: Readonly<Record<string, readonly string[]>> = { Qualifelec: ["electrical"], QualiPV: ["solar"], QualiPAC: ["hvac", "plumbing"], Qualigaz: ["plumbing", "hvac"] };

export type RolePhoto = "galerie" | "couverture" | "equipe" | "avant" | "apres";
/** Les deux photos d'un avant / après (Greg, 10 décembre 2026) : une de chaque par chantier. */
const ROLES_AVANT_APRES = ["avant", "apres"] as const;

/** Les prestations gardées en base (JSON) : seulement des objets bien formés. */
export function prestationsDe(v: unknown): Prestation[] {
  return Array.isArray(v) ? v.filter((x): x is Prestation => !!x && typeof x === "object" && typeof (x as Prestation).titre === "string").map((x) => ({ titre: x.titre, texte: typeof x.texte === "string" ? x.texte : "" })) : [];
}

/** Les détails d'un chantier tels que l'éditeur les envoie (absent = inchangé, null ou vide = retiré). */
type DetailsSaisis = { commune?: string | null; annee?: number | null; typeTravaux?: string | null; descriptif?: string | null };

/** Une adresse que la page publique sert (une adresse refusée ne l'est jamais, sauf l'adresse technique « entreprise-<id> »). */
const adresseServable = (a: string): boolean => !refusAdresse(a) || /^entreprise-[0-9a-f]{8}$/.test(a);
/** Un site vraiment en ligne : visible, pas masqué par l'admin, à une adresse servie. Une seule règle pour l'accueil, Mon site et le visiteur. */
const enLigne = (p: { visible: boolean; masqueeLe: Date | null; adresse: string }): boolean => p.visible && !p.masqueeLe && adresseServable(p.adresse);

export class PageEntrepriseService {
  /** Les traitements de photos en cours (arrière-plan) : les tests les attendent. */
  private readonly enCours = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly stockage: StockagePhotos,
    private readonly emails: TransactionalEmailSender,
    private readonly config: AppConfig,
    private readonly logger: AppLogger,
    /** Garde un travail en vie après la réponse (Vercel : waitUntil). */
    private readonly garderEnVie: (travail: Promise<unknown>) => void = () => undefined,
    /** Missions ouvertes ? L'interrupteur de l'admin (`ReglageMissions`), sinon `MISSIONS_V1`. */
    private readonly missionsActives: () => Promise<boolean> = async () => this.config.missionsV1,
    private readonly now: () => Date = () => new Date(),
    /** L'e-mail unique de notification de message (Greg, 6 décembre 2026). */
    private readonly messages: NotificationsMessagesService | null = null,
  ) {}

  /** Les métiers que cette entreprise voit (`MetiersDuCompte`, branché par le module) ; sans branchement, la couverture. */
  private metiersVisibles: (companyId: string) => Promise<readonly string[]> = async () => ["roofing"];
  brancherMetiersVisibles(f: (companyId: string) => Promise<readonly string[]>): void {
    this.metiersVisibles = f;
  }

  async traitementsTermines(): Promise<void> {
    while (this.enCours.size) await Promise.allSettled([...this.enCours]);
  }

  /* --------------------------------------------------------------------------------------------- Lecture commune */

  private async entreprise(companyId: string) {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, trades: true, phone: true, address: true, siret: true, siretVerifieLe: true, contactEmail: true, logoType: true, logoMobiiz: true, updatedAt: true, profilPublic: { select: { ville: true } } },
    });
    if (!c) throw notFound("Entreprise");
    // Le logo de Mobiiz n'est jamais celui de l'artisan (Greg, 6 décembre 2026) : son site affiche alors le nom seul.
    if (c.logoType && (await logoDeMobiiz(this.prisma, c.id, c.logoMobiiz))) return { ...c, logoType: null, logoDeMobiiz: true };
    return { ...c, logoDeMobiiz: false };
  }

  /** La page de l'entreprise, créée privée à la première ouverture, à une adresse libre tirée de son nom. */
  private async pageDe(companyId: string): Promise<PageRow> {
    const deja = await this.prisma.pageEntreprise.findUnique({ where: { companyId } });
    if (deja) return this.adresseDuNom(deja);
    const e = await this.entreprise(companyId);
    for (const adresse of adressesCandidates(e.name, villeDeLAdresse(e.address) ?? e.profilPublic?.ville ?? null)) {
      if (await this.adressePrise(adresse)) continue;
      try {
        // La page se fabrique toute seule : les prestations du métier sont proposées (l'artisan les garde, corrige ou
        // retire ; la page reste privée tant qu'il ne l'a pas rendue visible).
        return await this.prisma.pageEntreprise.create({ data: { companyId, adresse, modele: MODELE_DES_NOUVELLES_PAGES, prestations: themeDuMetier(e.trades[0]).prestations.map((x) => ({ ...x })) } });
      } catch (err) {
        // Deux ouvertures simultanées : la page existe déjà, ou l'adresse vient d'être prise par une autre.
        const p = await this.prisma.pageEntreprise.findUnique({ where: { companyId } });
        if (p) return p;
        this.logger.warn({ err: String(err) }, "page_entreprise_adresse_course");
      }
    }
    return this.prisma.pageEntreprise.create({ data: { companyId, adresse: `entreprise-${companyId.slice(0, 8)}`, modele: MODELE_DES_NOUVELLES_PAGES } });
  }

  /**
   * Plus aucun site « entreprise-2 » (Greg, 8 décembre 2026) : une page créée avant que le nom soit connu reçoit l'adresse
   * tirée du nom dès qu'il l'est, tant qu'elle n'a jamais été publiée (rien n'a pu être partagé). Une page publiée garde son
   * adresse (son changement reste le geste unique de l'artisan).
   */
  private async adresseDuNom(page: PageRow): Promise<PageRow> {
    // Une adresse devenue réservée après coup (« bati-invest », 11 décembre 2026) : la page publique la refuse ; elle reçoit
    // l'adresse qu'aurait une page neuve, sinon le site se dirait « en ligne » sans l'être.
    if (!adresseServable(page.adresse)) return this.reparerAdresse(page);
    // Les adresses données faute de nom : « entreprise », « entreprise-2 »… (tirées d'un nom vide) ou « entreprise-<id> ».
    if (!/^entreprise(-\d{1,3}|-[0-9a-f]{8})?$/.test(page.adresse) || page.publie || page.adresseChangeeLe) return page;
    const e = await this.entreprise(page.companyId);
    if (!e.name.trim()) return page;
    for (const adresse of adressesCandidates(e.name, villeDeLAdresse(e.address) ?? e.profilPublic?.ville ?? null)) {
      if (adresse === page.adresse) return page;
      if (await this.adressePrise(adresse)) continue;
      try {
        return await this.prisma.pageEntreprise.update({ where: { companyId: page.companyId }, data: { adresse } });
      } catch {
        // L'adresse vient d'être prise ailleurs : on essaie la suivante.
      }
    }
    return page;
  }

  /** La nouvelle adresse d'une page dont l'adresse est devenue réservée : la première libre tirée du nom, sinon son identifiant. */
  private async reparerAdresse(page: PageRow): Promise<PageRow> {
    const e = await this.entreprise(page.companyId);
    const candidates = [...adressesCandidates(e.name, villeDeLAdresse(e.address) ?? e.profilPublic?.ville ?? null), `entreprise-${page.companyId.slice(0, 8)}`];
    for (const adresse of candidates) {
      if (!adresseServable(adresse) || (await this.adressePrise(adresse))) continue;
      try {
        const p = await this.prisma.pageEntreprise.update({ where: { companyId: page.companyId }, data: { adresse } });
        this.logger.info({ ancienne: page.adresse, adresse }, "page_entreprise_adresse_reservee_remplacee");
        return p;
      } catch {
        // Prise entre-temps : la suivante.
      }
    }
    return page;
  }

  /** Un site sans nom d'entreprise ne se publie pas (Greg, 8 décembre 2026 : plus aucun site « Couvreur »). */
  private async exigerLeNom(companyId: string): Promise<void> {
    const e = await this.entreprise(companyId);
    if (!e.name.trim()) throw new DomainError("validation_failed", "Company name required", { reason: "nom_entreprise_requis", phrase: "Écris d'abord le nom de ton entreprise : il s'affiche en haut de ton site.", field: "name" });
  }

  private async adressePrise(adresse: string): Promise<boolean> {
    // Une adresse d'une entreprise supprimée reste réservée pour toujours (Greg, 19 novembre 2026).
    const [p, a, r] = await Promise.all([this.prisma.pageEntreprise.count({ where: { adresse } }), this.prisma.ancienneAdressePage.count({ where: { adresse } }), this.prisma.adressePageReservee.count({ where: { adresse } })]);
    return p + a + r > 0;
  }

  private vuePhoto(p: PhotoRow): PhotoPublique {
    return { id: p.id, legende: p.legende, largeur: p.largeur, hauteur: p.hauteur, variantes: (p.variantes as PhotoPublique["variantes"]) ?? [], partage: p.partage };
  }

  /**
   * Le contenu tel que la page l'affiche (tout ce qui vient du profil y est relu). Avec un instantané publié : les champs,
   * les photos et les chantiers de l'instantané (le visiteur ne voit jamais le brouillon) ; sans : la page telle quelle
   * (l'éditeur, et les pages en ligne d'avant le 27 novembre 2026 qui n'ont pas encore changé).
   */
  private async contenu(brouillon: PageRow, publie: InstantanePublie | null = null): Promise<ContenuPage> {
    const page = publie ? ({ ...brouillon, ...publie.champs } as PageRow) : brouillon;
    const e = await this.entreprise(page.companyId);
    const permises = publie ? { id: { in: publie.photos } } : {};
    const [photos, realisationsBrutes, couverture, equipe, comparees] = await Promise.all([
      this.prisma.photoPage.findMany({ where: { companyId: page.companyId, role: "galerie", statut: "prete", ...permises }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }] }),
      this.prisma.realisationPage.findMany({ where: { companyId: page.companyId }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }] }),
      page.couvertureId ? this.prisma.photoPage.findFirst({ where: { id: page.couvertureId, companyId: page.companyId, statut: "prete" } }) : null,
      this.prisma.photoPage.findFirst({ where: { companyId: page.companyId, role: "equipe", statut: "prete", ...permises }, orderBy: { createdAt: "desc" } }),
      this.prisma.photoPage.findMany({ where: { companyId: page.companyId, role: { in: [...ROLES_AVANT_APRES] }, statut: "prete", ...permises }, orderBy: { createdAt: "desc" } }),
    ]);
    // Publié : les chantiers de l'instantané, dans son ordre et sous leur titre publié (ceux supprimés depuis ne sont plus là).
    // Avec leurs détails publiés (commune, année, type de travaux, descriptif ; absents d'un instantané plus ancien).
    const realisations = publie
      ? publie.realisations.flatMap((r) => (realisationsBrutes.some((x) => x.id === r.id) ? [{ id: r.id, titre: r.titre, ...detailsRealisation(r), ...avantApresInstantane(r) }] : []))
      : realisationsBrutes.map((r) => ({ id: r.id, titre: r.titre, ...detailsRealisation(r), ...avantApresInstantane({ avantApres: r.avantApres, cadrageAvant: comparees.find((p) => p.realisationId === r.id && p.role === "avant")?.cadrage, cadrageApres: comparees.find((p) => p.realisationId === r.id && p.role === "apres")?.cadrage }) }));
    // L'AVANT / APRÈS (Greg, 10 décembre 2026) : allumé et ses deux photos prêtes, sinon rien (le chantier reste une galerie).
    const avantApresDe = (r: (typeof realisations)[number]): AvantApresPublic | null => {
      if (!r.avantApres) return null;
      const avant = comparees.find((p) => p.realisationId === r.id && p.role === "avant");
      const apres = comparees.find((p) => p.realisationId === r.id && p.role === "apres");
      return avant && apres ? { avant: this.vuePhoto(avant), apres: this.vuePhoto(apres), cadrageAvant: cadrageLu(r.cadrageAvant), cadrageApres: cadrageLu(r.cadrageApres) } : null;
    };
    const metiers = e.trades.filter((t) => LIBELLES_METIERS[t]);
    const defaut = photoDefautDe(page.photoDefaut, metiers);
    // La zone (7 décembre 2026) : un instantané d'avant la zone en choix simples garde son ancien texte.
    const villeProfil = e.profilPublic?.ville ?? villeDeLAdresse(e.address);
    const zi = zoneEffective(publie && !("zoneMode" in publie.champs) ? ZONE_VIDE : zoneDe(page), page.zone, villeProfil);
    // Les chantiers dans leur ordre, chacun avec ses photos prêtes ; une photo sans chantier est un chantier à elle seule.
    const chantiers: RealisationPublique[] = realisations
      .map((r) => ({ id: r.id, titre: r.titre, commune: r.commune, annee: r.annee, typeTravaux: r.typeTravaux, descriptif: r.descriptif, photos: photos.filter((ph) => ph.realisationId === r.id).map((ph) => this.vuePhoto(ph)), avantApres: avantApresDe(r) }))
      .filter((r) => r.photos.length > 0 || r.avantApres);
    for (const ph of photos.filter((x) => !x.realisationId || !realisations.some((r) => r.id === x.realisationId))) chantiers.push({ id: ph.id, titre: ph.legende ?? "Réalisation", photos: [this.vuePhoto(ph)] });
    return {
      adresse: page.adresse,
      nom: e.name,
      metierPrincipal: metiers[0] ?? "other",
      metiers,
      titrePersonnalise: publie ? typeof publie.champs.titrePersonnalise === "string" ? publie.champs.titrePersonnalise : null : page.titrePersonnalise,
      accroche: page.accroche,
      presentation: page.presentation,
      zone: zi?.mode === "ville" ? zi.ville : (page.zone ?? villeProfil),
      zoneIntervention: phraseZone(zi),
      horaires: page.horaires,
      telephone: telephonePropre(page.telephone ?? e.phone),
      siteWeb: page.siteWeb,
      lienGoogle: page.lienGoogle,
      // Un instantané d'avant les réseaux n'en a aucun : rien du brouillon ne passe en ligne sans « Publier ».
      reseaux: reseauxLus(publie ? publie.champs.reseaux : page.reseaux),
      engagements: engagementsPropres(page.engagements),
      adressePostale: page.afficherAdresse ? (e.address?.trim() || null) : null,
      creeeEn: page.creeeEn,
      certifications: page.certifications,
      verifiee: !!e.siretVerifieLe && !(publie ? publie.champs.masquerBadgeVerifie === true : page.masquerBadgeVerifie),
      siret: e.siret?.replace(/\s/g, "") || null,
      couleur: page.couleur,
      couleurBoutons: page.couleurBoutons,
      modele: modeleDe(page.modele).id,
      photoDefaut: defaut ? photoPubliqueDefaut(defaut) : null,
      // Le crédit seulement quand la photo par défaut est à l'écran (pas de couverture à lui) et que la licence le demande.
      creditPhoto: !couverture && defaut ? defaut.credit : null,
      logo: e.logoType ? `/v1/public/pages/${page.adresse}/logo?v=${e.updatedAt.getTime().toString(36)}` : null,
      couverture: couverture ? this.vuePhoto(couverture) : null,
      prestations: prestationsDe(page.prestations),
      realisations: chantiers,
      photoEquipe: equipe ? this.vuePhoto(equipe) : null,
      majLe: new Date(Math.max(page.updatedAt.getTime(), e.updatedAt.getTime())).toISOString(),
    };
  }

  /* --------------------------------------------------------------------------------------------- L'artisan */

  /**
   * LA CARTE « MON SITE » DE L'ACCUEIL (Greg, 29 novembre 2026) : où en est le site, sans rien créer. « rien » : jamais ouvert,
   * ou ouvert sans rien changer ; « brouillon » : commencé, pas en ligne ; « publie » : en ligne (et non masqué par l'admin).
   */
  async etatDuSite(t: TenantContext): Promise<{ etat: "rien" | "brouillon" | "publie"; adresse: string | null }> {
    const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId: t.companyId } });
    if (!page) return { etat: "rien", adresse: null };
    // « En ligne » seulement si la page publique la sert vraiment (même règle que `pagePublique`) ; une adresse devenue
    // réservée est d'abord remplacée (Greg, 11 décembre 2026 : « Voir » menait à « Page introuvable »).
    const sure = await this.adresseDuNom(page);
    if (enLigne(sure)) return { etat: "publie", adresse: sure.adresse };
    const [photos, chantiers] = await Promise.all([this.prisma.photoPage.count({ where: { companyId: t.companyId } }), this.prisma.realisationPage.count({ where: { companyId: t.companyId } })]);
    // Commencé : un réglage écrit par l'artisan, une photo, un chantier, une publication passée, ou une page changée après
    // sa création (prestations, modèle) ; ouvrir l'éditeur seul ne compte pas.
    const ecrit = [page.accroche, page.presentation, page.telephone, page.zone, page.zoneMode, page.horaires, page.siteWeb, page.couleur, page.couleurBoutons, page.photoDefaut].some((v) => v !== null);
    const touchee = ecrit || !!page.publieLe || photos > 0 || chantiers > 0 || page.updatedAt.getTime() - page.createdAt.getTime() > 2000;
    return { etat: touchee ? "brouillon" : "rien", adresse: sure.adresse };
  }

  /** L'éditeur : réglages, valeurs du profil (pour « prérempli, synchronisé »), aperçu et photos (en cours compris). */
  async maPage(t: TenantContext) {
    const visibles = await this.metiersVisibles(t.companyId);
    const page = await this.pageDe(t.companyId);
    const [e, contenu, photos] = await Promise.all([
      this.entreprise(t.companyId),
      this.contenu(page),
      this.prisma.photoPage.findMany({ where: { companyId: t.companyId }, orderBy: [{ role: "asc" }, { ordre: "asc" }, { createdAt: "asc" }] }),
    ]);
    const realisations = await this.prisma.realisationPage.findMany({ where: { companyId: t.companyId }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: { id: true, titre: true, commune: true, annee: true, typeTravaux: true, descriptif: true, avantApres: true } });
    return {
      reglages: {
        visible: page.visible,
        masquee: !!page.masqueeLe,
        adresse: page.adresse,
        adresseModifiable: !page.adresseChangeeLe,
        couleur: page.couleur,
        couleurBoutons: page.couleurBoutons,
        modele: modeleDe(page.modele).id,
        photoDefaut: page.photoDefaut,
        prestations: prestationsDe(page.prestations),
        titrePersonnalise: page.titrePersonnalise,
        accroche: page.accroche,
        presentation: page.presentation,
        telephone: page.telephone,
        // La zone en choix simples : celle choisie, sinon l'ancien texte repris (jamais réécrit sans l'artisan).
        zoneIntervention: zoneEffective(zoneDe(page), page.zone, e.profilPublic?.ville ?? villeDeLAdresse(e.address)),
        zoneChoisie: !!page.zoneMode,
        horaires: page.horaires,
        siteWeb: page.siteWeb,
        lienGoogle: page.lienGoogle,
        reseaux: reseauxLus(page.reseaux),
        engagements: engagementsPropres(page.engagements),
        creeeEn: page.creeeEn,
        certifications: page.certifications,
        afficherAdresse: page.afficherAdresse,
        masquerBadgeVerifie: page.masquerBadgeVerifie === true,
        photosAccord: !!page.photosAccordLe,
        couvertureId: page.couvertureId,
        modelePrecedent: page.modelePrecedent,
      },
      // Brouillon et publié : la date de la dernière publication et s'il reste des changements à mettre en ligne.
      publication: await this.etatPublication(page),
      profil: { nom: e.name, metiers: contenu.metiers, telephone: telephonePropre(e.phone), zone: e.profilPublic?.ville ?? villeDeLAdresse(e.address), adressePostale: e.address, siret: e.siret, verifiee: !!e.siretVerifieLe, logo: !!e.logoType, ...(e.logoDeMobiiz ? { logoMobiiz: true } : {}) },
      contenu,
      photos: photos.map((p) => ({ ...this.vuePhoto(p), role: p.role, statut: p.statut, realisationId: p.realisationId, ...(p.role === "avant" || p.role === "apres" ? { cadrage: cadrageLu(p.cadrage) } : {}) })),
      realisations,
      choix: {
        teintes: TEINTES,
        couleursBoutons: COULEURS_BOUTONS,
        modeles: MODELES_SITE,
        // Les photos des métiers que ce compte voit, du sien, et celle déjà choisie (Greg, 25 décembre 2026 ; avant : tous).
        photosDefaut: PHOTOS_DEFAUT.filter((p) => p.metier === null || p.id === page.photoDefaut || e.trades.includes(p.metier) || visibles.includes(p.metier)).map((p) => ({ id: p.id, nom: p.nom, metier: p.metier, vignette: vignetteDefaut(p) })),
        certifications: CERTIFICATIONS_SUGGEREES.filter((c) => !CERTIFICATION_DU_METIER[c] || CERTIFICATION_DU_METIER[c]!.some((m) => e.trades.includes(m) || visibles.includes(m))),
        engagements: ENGAGEMENTS,
        theme: themeDuMetier(contenu.metierPrincipal),
        limites: LIMITES_PAGE,
        stockagePhotos: this.stockage.actif,
        missions: await this.missionsActives().catch(() => false),
      },
    };
  }

  /* ------------------------------------------------------------------------------------- Brouillon et publication */

  private async etatPublication(page: PageRow): Promise<{ publieLe: string | null; changementsAPublier: boolean; autorisee: boolean; retraitLe: string | null; enAttentePaiement: boolean }> {
    const publie = instantaneLu(page.publie);
    // Une page en ligne sans instantané (d'avant le brouillon) : ce qui est en ligne EST le brouillon.
    const changementsAPublier = page.visible ? (publie ? !memeInstantane(publie, await this.instantane(page)) : false) : false;
    const retrait = page.visible ? await this.retraitPrevu(page, this.now()) : null;
    return {
      publieLe: (page.publieLe ?? (page.visible && !publie ? page.updatedAt : null))?.toISOString() ?? null,
      changementsAPublier,
      autorisee: await this.publicationAutorisee(page.companyId),
      // Le paiement lancé depuis « Publier » n'est pas encore confirmé : l'écran attend, puis dit « Ton site est en ligne ».
      enAttentePaiement: !!page.publierApresPaiement && this.now().getTime() - page.publierApresPaiement.getTime() <= 24 * 3600_000,
      // Le site en ligne d'un abonnement fini : la date où il sera retiré (« Mon site » le dit, avec le lien de l'abonnement).
      retraitLe: retrait?.toISOString() ?? null,
    };
  }

  /**
   * La date de retrait d'un site en ligne dont l'abonnement est fini (publication réservée allumée), sinon rien. Le même
   * calcul que le ménage de nuit (`sitesApresFinAbonnement`), pour que l'écran et l'e-mail disent la même date.
   */
  private async retraitPrevu(page: { companyId: string; publieLe: Date | null; createdAt: Date }, maintenant: Date): Promise<Date | null> {
    const allume = process.env.SITE_PUBLICATION_PAYANTE === "on";
    if (!allume) return null;
    const depuis = process.env.SITE_PUBLICATION_PAYANTE_DEPUIS ? new Date(process.env.SITE_PUBLICATION_PAYANTE_DEPUIS) : null;
    const a = await this.prisma.abonnement.findUnique({ where: { companyId: page.companyId }, select: { statut: true, periodeFin: true } });
    const abonne = publicationPermise(true, a, maintenant);
    const finAcces = a?.periodeFin ?? (depuis && !Number.isNaN(depuis.getTime()) ? depuis : null) ?? page.publieLe ?? page.createdAt;
    return etatDuSiteApresFin({ allume, abonne, finAcces }, maintenant).retraitLe;
  }

  /** L'état du brouillon, tel qu'il serait publié : les champs de la page, ses photos prêtes, ses chantiers. */
  private async instantane(page: PageRow): Promise<InstantanePublie> {
    const [photos, realisations] = await Promise.all([
      // Toutes les photos du brouillon, prêtes ou encore en préparation : une photo publiée juste après son envoi s'affiche
      // dès qu'elle est prête (le site ne montre jamais qu'une photo prête).
      this.prisma.photoPage.findMany({ where: { companyId: page.companyId, statut: { not: "erreur" } }, orderBy: [{ role: "asc" }, { ordre: "asc" }, { createdAt: "asc" }], select: { id: true } }),
      this.prisma.realisationPage.findMany({ where: { companyId: page.companyId }, orderBy: [{ ordre: "asc" }, { createdAt: "asc" }], select: { id: true, titre: true, commune: true, annee: true, typeTravaux: true, descriptif: true, avantApres: true } }),
    ]);
    const cadrages = await this.prisma.photoPage.findMany({ where: { companyId: page.companyId, role: { in: [...ROLES_AVANT_APRES] } }, orderBy: { createdAt: "desc" }, select: { realisationId: true, role: true, cadrage: true } });
    const cadrageDe = (id: string, role: string) => cadrages.find((c) => c.realisationId === id && c.role === role)?.cadrage;
    const champs: InstantanePublie["champs"] = {};
    for (const k of CHAMPS_PUBLIES) champs[k] = (page as Record<string, unknown>)[k] ?? null;
    // Aucun département : comme un instantané d'avant (aucun « changement à publier » pour rien).
    if (Array.isArray(champs.zoneDepartements) && !champs.zoneDepartements.length) champs.zoneDepartements = null;
    return { version: 1, champs, photos: photos.map((p) => p.id), realisations: realisations.map((r) => ({ id: r.id, titre: r.titre, ...detailsRealisation(r), ...avantApresInstantane({ avantApres: r.avantApres, cadrageAvant: cadrageDe(r.id, "avant"), cadrageApres: cadrageDe(r.id, "apres") }) })) };
  }

  /**
   * Une page en ligne d'avant le brouillon (sans instantané) : juste avant son premier changement, ce qui est en ligne est
   * figé, pour que rien ne bouge chez le visiteur sans « Publier ».
   */
  private async figerAvantChangement(companyId: string): Promise<void> {
    const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId } });
    if (!page || !page.visible || page.publie) return;
    const instantane = await this.instantane(page);
    const data: Record<string, unknown> = { publie: instantane, publieLe: page.updatedAt };
    await this.prisma.pageEntreprise.update({ where: { companyId }, data });
  }

  /** Le droit de publier (coupé tant que Greg ne l'a pas décidé : `SITE_PUBLICATION_PAYANTE`). */
  private async publicationAutorisee(companyId: string): Promise<boolean> {
    const allume = process.env.SITE_PUBLICATION_PAYANTE === "on";
    if (!allume) return true;
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { statut: true, periodeFin: true } });
    return publicationPermise(allume, a, this.now());
  }

  /** « Publier » : le brouillon devient le site en ligne (et la page devient visible). */
  async publier(t: TenantContext) {
    assertCanWrite(t);
    await this.exigerLeNom(t.companyId);
    const page = await this.pageDe(t.companyId);
    if (!(await this.publicationAutorisee(t.companyId))) throw new DomainError("forbidden", "Publishing requires a subscription", { reason: "publication_reservee", phrase: "Mettre ton site en ligne fait partie de l'abonnement Pro." });
    const instantane = await this.instantane(page);
    const data: Record<string, unknown> = { visible: true, publie: instantane, publieLe: this.now(), retraitPrevenuLe: null };
    await this.prisma.pageEntreprise.update({ where: { companyId: t.companyId }, data });
    await this.prevenirEnLigne(t.companyId);
    return this.maPage(t);
  }

  /**
   * PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026) : l'abonnement vient de devenir actif. Si l'artisan a lancé ce
   * paiement depuis « Publier » (dans les 24 heures), son brouillon est publié tel quel, sans rien refaire ; la marque est
   * effacée dans tous les cas (un paiement fait ailleurs, plus tard, ne publie jamais en douce).
   */
  async publierApresPaiement(companyId: string): Promise<boolean> {
    const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId } });
    if (!page?.publierApresPaiement) return false;
    const recente = this.now().getTime() - page.publierApresPaiement.getTime() <= 24 * 3600_000;
    const sansNom = !(await this.entreprise(companyId)).name.trim();
    if (!recente || page.masqueeLe || sansNom || !(await this.publicationAutorisee(companyId))) {
      await this.prisma.pageEntreprise.update({ where: { companyId }, data: { publierApresPaiement: null } });
      return false;
    }
    const instantane = await this.instantane(page);
    const data: Record<string, unknown> = { visible: true, publie: instantane, publieLe: this.now(), retraitPrevenuLe: null, publierApresPaiement: null };
    await this.prisma.pageEntreprise.update({ where: { companyId }, data });
    await this.prevenirEnLigne(companyId);
    return true;
  }

  /**
   * « TON SITE EST EN LIGNE » (Greg, 9 décembre 2026) : juste après la PREMIÈRE publication, un e-mail court (bravo, le
   * lien, « Voir mon site », l'astuce SMS ou WhatsApp et « Copier le lien », qui ouvre Mon site sur le panneau où le lien se
   * copie d'un toucher : un e-mail ne peut pas copier lui-même). UNE SEULE FOIS : la marque `enLignePrevenuLe` est posée
   * avant l'envoi (deux publications au même instant n'en envoient qu'un) ; un envoi raté l'efface, la publication
   * suivante réessaie. Jamais bloquant pour la publication.
   */
  private async prevenirEnLigne(companyId: string): Promise<void> {
    const pris = await this.prisma.pageEntreprise.updateMany({ where: { companyId, enLignePrevenuLe: null }, data: { enLignePrevenuLe: this.now() } });
    if (pris.count !== 1) return;
    try {
      const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId }, select: { adresse: true } });
      const dest = await this.destinataire(companyId);
      if (!page || !dest) return;
      const nom = (await this.entreprise(companyId)).name.trim();
      await this.emails.send(emailSiteEnLigne(this.config.webAppUrl, page.adresse, nom, dest));
    } catch (err) {
      await this.prisma.pageEntreprise.update({ where: { companyId }, data: { enLignePrevenuLe: null } }).catch(() => undefined);
      this.logger.warn({ err: String(err) }, "site_en_ligne_email");
    }
  }

  /** Paiement abandonné ou refusé : la marque est effacée, le brouillon ne bouge pas. */
  async oublierPublicationApresPaiement(t: TenantContext) {
    assertCanWrite(t);
    await this.pageDe(t.companyId);
    await this.prisma.pageEntreprise.update({ where: { companyId: t.companyId }, data: { publierApresPaiement: null } });
    return this.maPage(t);
  }

  /** « Retirer de la ligne » : la page n'est plus visible ; ce qui avait été publié est gardé (rien n'est effacé). */
  async depublier(t: TenantContext) {
    assertCanWrite(t);
    await this.pageDe(t.companyId);
    await this.prisma.pageEntreprise.update({ where: { companyId: t.companyId }, data: { visible: false } });
    return this.maPage(t);
  }

  /** Tout changement s'applique tout de suite ; un champ absent ne change pas, un champ vide (null) revient au profil. */
  async modifier(t: TenantContext, m: ModificationPage) {
    assertCanWrite(t);
    await this.pageDe(t.companyId);
    await this.figerAvantChangement(t.companyId);
    const page = await this.pageDe(t.companyId);
    const d: Record<string, unknown> = {};
    // « Page visible » (Greg, 27 novembre 2026) : la rendre visible PUBLIE le brouillon ; la cacher la retire de la ligne.
    if (m.visible === false) d.visible = false;
    if (m.couleur !== undefined) {
      const teinte = m.couleur === null ? null : TEINTES.find((x) => x.hex.toLowerCase() === m.couleur!.toLowerCase() || x.id === m.couleur);
      if (m.couleur !== null && !teinte) throw refus("couleur", "Choisis une des teintes proposées.", "couleur");
      d.couleur = teinte?.hex ?? null;
    }
    if (m.photoDefaut !== undefined) {
      if (m.photoDefaut !== null && !PHOTOS_DEFAUT.some((p) => p.id === m.photoDefaut)) throw refus("photoDefaut", "Choisis une des photos de la galerie.", "photoDefaut");
      d.photoDefaut = m.photoDefaut;
    }
    if (m.couleurBoutons !== undefined) {
      const choix = m.couleurBoutons === null ? null : COULEURS_BOUTONS.find((x) => x.hex.toLowerCase() === m.couleurBoutons!.toLowerCase() || x.id === m.couleurBoutons);
      if (m.couleurBoutons !== null && !choix) throw refus("couleurBoutons", "Choisis une des couleurs proposées.", "couleurBoutons");
      d.couleurBoutons = choix?.hex ?? null;
    }
    // Le modèle de site (Greg, 27 novembre 2026) : un habillage seulement, aucune autre donnée ne change.
    if (m.modele !== undefined) {
      if (m.modele !== null && !MODELES_SITE.some((x) => x.id === m.modele)) throw refus("modele", "Choisis un des modèles proposés.", "modele");
      // Le modèle d'avant reste connu : « Revenir au modèle précédent » d'un toucher.
      if (modeleDe(m.modele).id !== modeleDe(page.modele).id) d.modelePrecedent = modeleDe(page.modele).id;
      d.modele = m.modele;
    }
    if (m.prestations !== undefined) {
      d.prestations = m.prestations
        .map((x) => ({ titre: nettoyer(x.titre?.replace(/\n/g, " "), LIMITES_PAGE.prestationTitre), texte: nettoyer(x.texte?.replace(/\n/g, " "), LIMITES_PAGE.prestationTexte) ?? "" }))
        .filter((x): x is Prestation => !!x.titre)
        .slice(0, LIMITES_PAGE.prestations);
    }
    if (m.titrePersonnalise !== undefined) d.titrePersonnalise = nettoyer(m.titrePersonnalise?.replace(/\n/g, " "), 90);
    if (m.accroche !== undefined) d.accroche = nettoyer(m.accroche?.replace(/\n/g, " "), LIMITES_PAGE.accroche);
    if (m.presentation !== undefined) d.presentation = nettoyer(m.presentation, LIMITES_PAGE.presentation);
    if (m.telephone !== undefined) {
      if (m.telephone && !telephonePropre(m.telephone)) throw refus("telephone", "Ce numéro n'est pas valable.", "telephone");
      d.telephone = telephonePropre(m.telephone);
    }
    if (m.zoneIntervention !== undefined) {
      const z = m.zoneIntervention;
      if (z.mode === "ville" && !(RAYONS_ZONE_KM as readonly number[]).includes(z.rayonKm)) throw refus("zoneIntervention", "Choisis un des rayons proposés.", "zoneIntervention");
      const enregistree = zoneAEnregistrer(z.mode === "ville" ? { ...z, ville: nettoyer(z.ville, 80) ?? "" } : z);
      if (enregistree.zoneMode === "ville" && !enregistree.zoneVille) throw refus("zoneIntervention", "Écris ta commune.", "zoneIntervention");
      if (enregistree.zoneMode === "departements" && !enregistree.zoneDepartements.length) throw refus("zoneIntervention", "Coche au moins un département.", "zoneIntervention");
      Object.assign(d, enregistree);
    }
    if (m.horaires !== undefined) d.horaires = nettoyer(m.horaires, LIMITES_PAGE.horaires);
    if (m.siteWeb !== undefined) {
      if (m.siteWeb && !siteWebPropre(m.siteWeb)) throw refus("site_web", "Cette adresse de site n'est pas valable.", "siteWeb");
      d.siteWeb = siteWebPropre(m.siteWeb);
    }
    if (m.lienGoogle !== undefined) {
      if (m.lienGoogle && !lienGooglePropre(m.lienGoogle)) throw refus("lien_google", "Colle le lien de ta fiche Google (il commence par google.com, g.page ou maps.app.goo.gl).", "lienGoogle");
      d.lienGoogle = lienGooglePropre(m.lienGoogle);
    }
    if (m.reseaux !== undefined) {
      // Greg, 11 décembre 2026 : chaque réseau se vérifie ; un lien qui ne mène pas au bon réseau dit quoi corriger.
      const actuels: Record<string, string> = { ...reseauxLus(page.reseaux) };
      for (const r of RESEAUX_SITE) {
        if (!(r.id in m.reseaux)) continue;
        const propre = reseauPropre(r.id, m.reseaux[r.id]);
        if ("erreur" in propre) throw refus(`reseau_${r.id}`, propre.erreur, `reseaux.${r.id}`);
        if (propre.lien) actuels[r.id] = propre.lien;
        else delete actuels[r.id];
      }
      d.reseaux = actuels;
    }
    if (m.engagements !== undefined) d.engagements = engagementsPropres(m.engagements);
    if (m.creeeEn !== undefined) {
      const annee = this.now().getFullYear();
      if (m.creeeEn !== null && (!Number.isInteger(m.creeeEn) || m.creeeEn < LIMITES_PAGE.creeeEn.min || m.creeeEn > annee)) throw refus("creee_en", `Année entre ${LIMITES_PAGE.creeeEn.min} et ${annee}.`, "creeeEn");
      d.creeeEn = m.creeeEn;
    }
    if (m.certifications !== undefined) {
      const vues = new Set<string>();
      d.certifications = m.certifications
        .map((c) => nettoyer(c, LIMITES_PAGE.certification))
        .filter((c): c is string => !!c && !vues.has(c.toLowerCase()) && !!vues.add(c.toLowerCase()))
        .slice(0, LIMITES_PAGE.certifications);
    }
    if (m.afficherAdresse !== undefined) d.afficherAdresse = m.afficherAdresse;
    if (m.masquerBadgeVerifie !== undefined) d.masquerBadgeVerifie = m.masquerBadgeVerifie ? true : null;
    if (Object.keys(d).length) await this.prisma.pageEntreprise.update({ where: { companyId: page.companyId }, data: d });
    if (m.visible === true) return this.publier(t);
    return this.maPage(t);
  }

  /** L'adresse se change UNE fois ; l'ancienne n'est jamais réattribuée et redirige vers la nouvelle. */
  async changerAdresse(t: TenantContext, voulue: string) {
    assertCanWrite(t);
    const page = await this.pageDe(t.companyId);
    const adresse = voulue.trim().toLowerCase();
    if (adresse === page.adresse) return this.maPage(t);
    if (page.adresseChangeeLe) throw new DomainError("conflict", "Address already changed", { reason: "adresse_deja_changee", phrase: "Tu as déjà changé l'adresse de ta page une fois." });
    const faute = refusAdresse(adresse);
    if (faute) throw refus("adresse_invalide", faute, "adresse");
    const ancienne = await this.prisma.ancienneAdressePage.findUnique({ where: { adresse } });
    if ((ancienne && ancienne.companyId !== t.companyId) || (await this.prisma.pageEntreprise.count({ where: { adresse } })) || (await this.prisma.adressePageReservee.count({ where: { adresse } }))) throw new DomainError("conflict", "Address taken", { reason: "adresse_prise", phrase: "Cette adresse est déjà prise." });
    await this.prisma.$transaction(async (tx) => {
      // Revenir à une de SES anciennes adresses la libère de la liste des redirections.
      if (ancienne) await tx.ancienneAdressePage.delete({ where: { adresse } });
      await tx.ancienneAdressePage.create({ data: { adresse: page.adresse, companyId: t.companyId } });
      await tx.pageEntreprise.update({ where: { companyId: t.companyId }, data: { adresse, adresseChangeeLe: this.now() } });
    });
    return this.maPage(t);
  }

  /** Les adresses dont le cache est à régénérer après un changement (la courante et les anciennes). */
  async adressesARafraichir(companyId: string): Promise<string[]> {
    const [p, anciennes] = await Promise.all([
      this.prisma.pageEntreprise.findUnique({ where: { companyId }, select: { adresse: true } }),
      this.prisma.ancienneAdressePage.findMany({ where: { companyId }, select: { adresse: true } }),
    ]);
    return [...(p ? [p.adresse] : []), ...anciennes.map((a) => a.adresse)];
  }

  /* --------------------------------------------------------------------------------------------- Photos */

  /**
   * Relecture du juriste (16 novembre 2026) : avant la première photo, l'artisan déclare avoir le droit de les publier
   * (accord des clients et des personnes reconnaissables, retrait sur demande). La date est gardée comme preuve.
   */
  async accorderPhotos(t: TenantContext) {
    assertCanWrite(t);
    const page = await this.pageDe(t.companyId);
    if (!page.photosAccordLe) await this.prisma.pageEntreprise.update({ where: { companyId: t.companyId }, data: { photosAccordLe: this.now() } });
    return this.maPage(t);
  }

  async ajouterPhoto(t: TenantContext, octets: Buffer, role: RolePhoto, legende: string | null, realisationId: string | null = null) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    if (!this.stockage.actif) throw new DomainError("forbidden", "Photo storage off", { reason: "stockage_coupe", phrase: "L'envoi de photos n'est pas encore ouvert." });
    const page = await this.pageDe(t.companyId);
    if (!page.photosAccordLe) throw new DomainError("forbidden", "Photo rights not confirmed", { reason: "accord_photos", phrase: "Coche d'abord que tu as le droit de publier ces photos." });
    // Le chantier : seulement un des siens (jamais celui d'une autre entreprise).
    const comparee = role === "avant" || role === "apres";
    if (comparee && !realisationId) throw notFound("Réalisation");
    if (realisationId && ((role !== "galerie" && !comparee) || !isUuid(realisationId) || !(await this.prisma.realisationPage.count({ where: { id: realisationId, companyId: t.companyId } })))) throw notFound("Réalisation");
    const { largeur, hauteur } = await controlerPhoto(octets);
    // DÉVELOPPEUR SENIOR (19 novembre 2026) : 25 photos envoyées au même instant passaient toutes la limite de 20 (compter
    // puis créer, sans verrou). Un verrou par entreprise, le temps de compter et de créer : la limite tient.
    const photo = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`photos-page:${t.companyId}`}))`;
      if (role === "galerie") {
        const n = await tx.photoPage.count({ where: { companyId: t.companyId, role: "galerie", statut: { not: "erreur" } } });
        if (n >= LIMITES_PAGE.photos) throw refus("photos_max", `${LIMITES_PAGE.photos} photos au plus. Retire une photo pour en ajouter une.`);
      }
      const dernier = await tx.photoPage.aggregate({ where: { companyId: t.companyId, role }, _max: { ordre: true } });
      return tx.photoPage.create({
        data: { companyId: t.companyId, role, realisationId: realisationId ?? null, legende: nettoyer(legende, LIMITES_PAGE.legende), ordre: (dernier._max.ordre ?? -1) + 1, largeur, hauteur, octets: octets.length },
      });
    });
    const travail = this.traiter(photo.id, t.companyId, role, octets).finally(() => this.enCours.delete(travail));
    this.enCours.add(travail);
    this.garderEnVie(travail);
    return { ...this.vuePhoto(photo), role, statut: photo.statut };
  }

  /** En arrière-plan : les tailles, le dépôt, puis la photo passe « prête » (ou « erreur », sans rien laisser derrière). */
  private async traiter(photoId: string, companyId: string, role: RolePhoto, octets: Buffer): Promise<void> {
    const deposees: string[] = [];
    try {
      const { fichiers, largeur, hauteur } = await produireVariantes(octets, role === "avant" || role === "apres" ? "galerie" : role);
      const urls = await Promise.all(
        fichiers.map(async (f) => {
          const d = await this.stockage.deposer(`pages/${companyId}/${photoId}/${f.nom}`, f.octets, f.type);
          deposees.push(d.cle);
          return { f, url: d.adresse };
        }),
      );
      const variantes = [...new Set(urls.filter((u) => u.f.nom !== "partage.jpg").map((u) => u.f.largeur))].map((l) => ({
        largeur: l,
        avif: urls.find((u) => u.f.largeur === l && u.f.type === "image/avif")!.url,
        webp: urls.find((u) => u.f.largeur === l && u.f.type === "image/webp")!.url,
      }));
      const partage = urls.find((u) => u.f.nom === "partage.jpg")?.url ?? null;
      // La photo a pu être retirée pendant le traitement : ses fichiers ne restent pas.
      const maj = await this.prisma.photoPage.updateMany({ where: { id: photoId, companyId }, data: { statut: "prete", variantes, partage, cles: deposees, largeur, hauteur } });
      if (maj.count === 0) {
        await this.stockage.supprimer(deposees);
        return;
      }
      if (role === "couverture") await this.remplacerCouverture(companyId, photoId);
      if (role === "equipe") for (const a of await this.prisma.photoPage.findMany({ where: { companyId, role: "equipe", id: { not: photoId } } })) await this.effacer(a);
      // Une seule photo « avant » (et une « après ») par chantier : la nouvelle, une fois prête, remplace l'ancienne.
      if (role === "avant" || role === "apres") {
        const nouvelle = await this.prisma.photoPage.findUnique({ where: { id: photoId }, select: { realisationId: true } });
        for (const a of await this.prisma.photoPage.findMany({ where: { companyId, role, realisationId: nouvelle?.realisationId ?? "", id: { not: photoId } } })) await this.effacer(a);
      }
    } catch (err) {
      this.logger.warn({ err: String(err), photoId }, "photo_page_traitement_echoue");
      await this.stockage.supprimer(deposees).catch(() => undefined);
      await this.prisma.photoPage.updateMany({ where: { id: photoId }, data: { statut: "erreur", cles: [] } });
    }
  }

  private async remplacerCouverture(companyId: string, photoId: string): Promise<void> {
    const anciennes = await this.prisma.photoPage.findMany({ where: { companyId, role: "couverture", id: { not: photoId } } });
    await this.prisma.pageEntreprise.update({ where: { companyId }, data: { couvertureId: photoId } });
    for (const a of anciennes) await this.effacer(a);
  }

  /** Suppression propre : les fichiers du stockage d'abord, puis la ligne. */
  private async effacer(p: PhotoRow): Promise<void> {
    // Stockage coupé : ses fichiers ne pourraient pas partir ; la photo reste plutôt que de laisser des fichiers orphelins.
    if (!this.stockage.actif && p.cles.length) throw new DomainError("forbidden", "Photo storage off", { reason: "stockage_coupe", phrase: "Les photos ne peuvent pas être retirées pour l'instant. Réessaie plus tard." });
    await this.stockage.supprimer(p.cles);
    await this.prisma.photoPage.deleteMany({ where: { id: p.id, companyId: p.companyId } });
    await this.prisma.pageEntreprise.updateMany({ where: { companyId: p.companyId, couvertureId: p.id }, data: { couvertureId: null } });
  }

  private async maPhoto(t: TenantContext, id: string): Promise<PhotoRow> {
    const p = isUuid(id) ? await this.prisma.photoPage.findFirst({ where: { id, companyId: t.companyId } }) : null;
    if (!p) throw notFound("Photo");
    return p;
  }

  async modifierPhoto(t: TenantContext, id: string, legende: string | null) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    await this.maPhoto(t, id);
    await this.prisma.photoPage.update({ where: { id }, data: { legende: nettoyer(legende, LIMITES_PAGE.legende) } });
    return this.maPage(t);
  }

  /** Le cadrage au doigt d'une photo d'avant / après (le même cadre pour les deux ; chacune son point et son zoom). */
  async cadrerPhoto(t: TenantContext, id: string, cadrage: unknown) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    const p = await this.maPhoto(t, id);
    if (p.role !== "avant" && p.role !== "apres") throw notFound("Photo");
    await this.prisma.photoPage.update({ where: { id }, data: { cadrage: cadrageLu(cadrage) as object } });
    return this.maPage(t);
  }

  async supprimerPhoto(t: TenantContext, id: string) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    await this.effacer(await this.maPhoto(t, id));
    return this.maPage(t);
  }

  /** Glisser pour réordonner : l'ordre complet des photos de la galerie, uniquement les siennes. */
  async ordonner(t: TenantContext, ids: string[]) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    const siennes = await this.prisma.photoPage.findMany({ where: { companyId: t.companyId, role: "galerie" }, select: { id: true } });
    const connues = new Set(siennes.map((p) => p.id));
    if (ids.some((id) => !connues.has(id)) || new Set(ids).size !== ids.length) throw notFound("Photo");
    await this.prisma.$transaction(ids.map((id, ordre) => this.prisma.photoPage.update({ where: { id }, data: { ordre } })));
    return this.maPage(t);
  }

  /** Retirer la couverture choisie : la page reprend le visuel du métier. */
  async retirerCouverture(t: TenantContext) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    const page = await this.pageDe(t.companyId);
    const cov = page.couvertureId ? await this.prisma.photoPage.findFirst({ where: { id: page.couvertureId, companyId: t.companyId } }) : null;
    if (cov) await this.effacer(cov);
    return this.maPage(t);
  }

  /** Retirer la photo « À propos » (artisan ou équipe). */
  async retirerPhotoEquipe(t: TenantContext) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    for (const a of await this.prisma.photoPage.findMany({ where: { companyId: t.companyId, role: "equipe" } })) await this.effacer(a);
    return this.maPage(t);
  }

  /* --------------------------------------------------------------------------------------------- Réalisations */

  /** Un chantier réalisé (« Toiture ardoise · Paimpol ») : ses photos s'y ajoutent ensuite. */
  async creerRealisation(t: TenantContext, titre: string, details: DetailsSaisis = {}) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    await this.pageDe(t.companyId);
    const propre = nettoyer(titre.replace(/\n/g, " "), LIMITES_PAGE.realisationTitre);
    if (!propre) throw refus("titre", "Donne un titre au chantier (par exemple « Toiture ardoise · Paimpol »).", "titre");
    const dernier = await this.prisma.realisationPage.aggregate({ where: { companyId: t.companyId }, _max: { ordre: true } });
    const r = await this.prisma.realisationPage.create({ data: { companyId: t.companyId, titre: propre, ordre: (dernier._max.ordre ?? -1) + 1, ...this.detailsValides(details) }, select: { id: true, titre: true } });
    return { realisation: r, page: await this.maPage(t) };
  }

  private async maRealisation(t: TenantContext, id: string) {
    const r = isUuid(id) ? await this.prisma.realisationPage.findFirst({ where: { id, companyId: t.companyId } }) : null;
    if (!r) throw notFound("Réalisation");
    return r;
  }

  /**
   * Les détails d'un chantier (Greg, 5 décembre 2026) : commune, année, type de travaux, court descriptif, tous facultatifs
   * (vide = retiré). Une année hors de 1900…l'an prochain est refusée, avec sa raison.
   */
  private detailsValides(d: DetailsSaisis): Record<string, string | number | null> {
    const sortie: Record<string, string | number | null> = {};
    const propres = detailsRealisation(d, this.now().getFullYear());
    if (d.annee !== undefined && d.annee !== null && propres.annee === null)
      throw refus("annee", `L'année du chantier va de 1900 à ${this.now().getFullYear() + 1}.`, "annee");
    for (const k of ["commune", "annee", "typeTravaux", "descriptif"] as const) if (d[k] !== undefined) sortie[k] = propres[k];
    return sortie;
  }

  /** Le titre et les détails d'un chantier ; seuls les champs envoyés changent. */
  async modifierRealisation(t: TenantContext, id: string, m: { titre?: string; avantApres?: boolean } & DetailsSaisis) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    await this.maRealisation(t, id);
    const data: Record<string, string | number | boolean | null> = this.detailsValides(m);
    // L'interrupteur « Montrer un avant / après » : éteint, les deux photos restent gardées.
    if (typeof m.avantApres === "boolean") data.avantApres = m.avantApres;
    if (m.titre !== undefined) {
      const propre = nettoyer(m.titre.replace(/\n/g, " "), LIMITES_PAGE.realisationTitre);
      if (!propre) throw refus("titre", "Donne un titre au chantier.", "titre");
      data.titre = propre;
    }
    if (Object.keys(data).length) await this.prisma.realisationPage.update({ where: { id }, data });
    return this.maPage(t);
  }

  /** Retirer un chantier retire ses photos (fichiers d'abord). */
  async supprimerRealisation(t: TenantContext, id: string) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    await this.maRealisation(t, id);
    for (const ph of await this.prisma.photoPage.findMany({ where: { companyId: t.companyId, realisationId: id } })) await this.effacer(ph);
    await this.prisma.realisationPage.deleteMany({ where: { id, companyId: t.companyId } });
    return this.maPage(t);
  }

  async ordonnerRealisations(t: TenantContext, ids: string[]) {
    assertCanWrite(t);
    await this.figerAvantChangement(t.companyId);
    const siennes = new Set((await this.prisma.realisationPage.findMany({ where: { companyId: t.companyId }, select: { id: true } })).map((r) => r.id));
    if (ids.some((id) => !siennes.has(id)) || new Set(ids).size !== ids.length) throw notFound("Réalisation");
    await this.prisma.$transaction(ids.map((id, ordre) => this.prisma.realisationPage.update({ where: { id }, data: { ordre } })));
    return this.maPage(t);
  }

  /* --------------------------------------------------------------------------------------------- Visiteurs */

  private async pagePublique(adresse: string): Promise<PageRow | { redirection: string }> {
    const a = adresse.toLowerCase();
    if (!adresseServable(a)) throw notFound("Page");
    const page = await this.prisma.pageEntreprise.findUnique({ where: { adresse: a } });
    if (page) {
      if (!enLigne(page)) throw notFound("Page");
      return page;
    }
    const ancienne = await this.prisma.ancienneAdressePage.findUnique({ where: { adresse: a } });
    if (ancienne) {
      const courante = await this.prisma.pageEntreprise.findUnique({ where: { companyId: ancienne.companyId } });
      if (courante && enLigne(courante)) return { redirection: courante.adresse };
    }
    throw notFound("Page");
  }

  async publique(adresse: string): Promise<{ redirection: string } | { contenu: ContenuPage }> {
    const p = await this.pagePublique(adresse);
    if ("redirection" in p) return p;
    return { contenu: await this.contenu(p, instantaneLu(p.publie)) };
  }

  /* --------------------------------------------------------------------------------------------- Entre pros */

  /**
   * « ENTRE PROS » (Greg, 16 novembre 2026) : une seule page, deux niveaux. Le site public ne dit rien de Mission ; une
   * entreprise CONNECTÉE (missions ouvertes) y lit en plus la disponibilité publiée et les compétences, et « Proposer une
   * mission » passe par la disponibilité (jamais de contact libre). Ni CV, ni diplôme, ni attestation : ils ne partent
   * que dans une discussion de Mission, envoyés par l'artisan lui-même. Un blocage posé ou subi : rien.
   */
  async entrePros(t: TenantContext, adresse: string) {
    if (!(await this.missionsActives().catch(() => false))) throw notFound("Page");
    const p = await this.pagePublique(adresse);
    if ("redirection" in p) throw notFound("Page");
    const mienne = p.companyId === t.companyId;
    if (!mienne && (await this.bloquee(t.companyId, p.companyId))) throw notFound("Page");
    // Saboteur (19 novembre 2026) : un compte connecté mais NON vérifié lisait le bloc. Comme pour contacter en Mission,
    // seule une entreprise au SIRET vérifié le lit (un négoce inscrit comme artisan ne lit pas les disponibilités).
    if (!mienne && !(await this.prisma.company.findUnique({ where: { id: t.companyId }, select: { siretVerifieLe: true } }))?.siretVerifieLe) throw notFound("Page");
    const [e, profil, dispo] = await Promise.all([
      this.entreprise(p.companyId),
      this.prisma.profilPublic.findUnique({ where: { companyId: p.companyId }, select: { visible: true, metiers: true, services: true } }),
      this.prisma.annonceMission.findFirst({ where: { companyId: p.companyId, type: "disponibilite", statut: "publiee" }, orderBy: { createdAt: "desc" }, select: { id: true, debut: true, fin: true } }),
    ]);
    // Les champs libres d'un profil sont masqués pour une autre entreprise (règle Mission du 14 novembre 2026).
    const libre = (x: string) => (mienne ? x : masquerCoordonnees(x));
    const declarees = profil?.visible ? profil.metiers.map((m) => libre(m).trim()).filter(Boolean) : [];
    const competences = declarees.length ? declarees : e.trades.map((x) => LIBELLES_METIERS[x]).filter((x): x is string => !!x);
    return {
      mienne,
      entrepriseId: p.companyId,
      competences,
      services: profil?.visible && profil.services?.trim() ? libre(profil.services.trim()) : null,
      /** Des compétences écrites par l'artisan lui-même (pas seulement l'intitulé de son métier). */
      declarees: declarees.length > 0,
      disponibilite: dispo ? { annonceId: dispo.id, du: dispo.debut.toISOString().slice(0, 10), au: dispo.fin?.toISOString().slice(0, 10) ?? null } : null,
    };
  }

  /** Dans Mission, le profil d'une entreprise ouvre son site : son adresse s'il est en ligne, sinon rien. */
  async siteDeLEntreprise(t: TenantContext, companyId: string): Promise<{ adresse: string | null }> {
    if (!(await this.missionsActives().catch(() => false))) throw notFound("Entreprise");
    if (!isUuid(companyId)) throw notFound("Entreprise");
    if (companyId !== t.companyId && (await this.bloquee(t.companyId, companyId))) return { adresse: null };
    const page = await this.prisma.pageEntreprise.findUnique({ where: { companyId }, select: { adresse: true, visible: true, masqueeLe: true } });
    return { adresse: page?.visible && !page.masqueeLe ? page.adresse : null };
  }

  private async bloquee(a: string, b: string): Promise<boolean> {
    return (await this.prisma.blocageEntreprise.count({ where: { OR: [{ companyId: a, cibleId: b }, { companyId: b, cibleId: a }] } })) > 0;
  }

  async logoPublic(adresse: string): Promise<{ type: string; octets: Uint8Array }> {
    const p = await this.pagePublique(adresse);
    if ("redirection" in p) throw notFound("Logo");
    const c = await this.prisma.company.findUnique({ where: { id: p.companyId }, select: { logo: true, logoType: true, logoMobiiz: true } });
    if (!c?.logo || !c.logoType || (await logoDeMobiiz(this.prisma, p.companyId, c.logoMobiiz))) throw notFound("Logo");
    return { type: c.logoType, octets: new Uint8Array(c.logo) };
  }

  private empreinteIp(ip: string | undefined): string | null {
    return ip ? createHash("sha256").update(`${this.config.authSecret}:page:${ip}`).digest("hex").slice(0, 32) : null;
  }

  /**
   * Le formulaire de contact : l'e-mail de l'entreprise n'est JAMAIS montré. La demande arrive dans la messagerie de
   * l'artisan (pastille « Client »), dans la cloche, et l'e-mail unique de notification part (Greg, 6 décembre 2026). La
   * photo facultative est contrôlée et réduite AVANT de compter le message dans la limite.
   */
  async contacter(adresse: string, m: MessageContact, ip: string | undefined, photo: Buffer | null = null) {
    const p = await this.pagePublique(adresse);
    if ("redirection" in p) throw notFound("Page");
    if (!m.telephone && !m.email) throw refus("coordonnees", "Laissez un téléphone ou un e-mail pour qu'on vous réponde.", "telephone");
    // Un nom ou une commune sur plusieurs lignes n'entre jamais tel quel dans l'objet d'un e-mail (développeur senior).
    const uneLigne = (x: string | null) => (x === null ? null : x.replace(/\s+/g, " ").trim());
    m = { ...m, nom: uneLigne(m.nom) ?? "", commune: uneLigne(m.commune) };
    const image = photo && photo.length > 0 ? await photoDeDemande(photo) : null;
    const ipHash = this.empreinteIp(ip);
    const heure = new Date(this.now().getTime() - 3_600_000);
    const jour = new Date(this.now().getTime() - 86_400_000);
    // DÉVELOPPEUR SENIOR (19 novembre 2026) : dix messages envoyés au même instant passaient tous la limite (compter, puis
    // noter la trace à la fin). Maintenant : un verrou par visiteur et par page, on compte, et la trace est notée AUSSITÔT,
    // dans la même transaction ; le message suivant la voit.
    const permis = await this.prisma.$transaction(async (tx) => {
      if (ipHash) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contact-ip:${ipHash}`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contact-page:${p.companyId}`}))`;
      const [parIp, parPage] = await Promise.all([
        ipHash ? tx.contactPage.count({ where: { ipHash, createdAt: { gte: heure } } }) : 0,
        tx.contactPage.count({ where: { companyId: p.companyId, createdAt: { gte: jour } } }),
      ]);
      if (parIp >= LIMITES_CONTACT.parIpParHeure || parPage >= LIMITES_CONTACT.parPageParJour) return false;
      await tx.contactPage.create({ data: { companyId: p.companyId, ipHash } });
      return true;
    });
    if (!permis) throw new DomainError("too_many_requests", "Too many messages", { reason: "trop_de_messages", phrase: "Trop de messages envoyés. Réessayez plus tard ou appelez directement." });
    // La demande est gardée dans l'app d'abord (avec sa photo) : un e-mail en panne ne la perd jamais.
    const copie = await this.prisma.messageSite.create({
      data: { companyId: p.companyId, nom: m.nom, telephone: m.telephone, email: m.email, commune: m.commune, message: m.message, ...(image ? { photo: { create: { type: "image/jpeg", taille: image.octets.length, largeur: image.largeur, hauteur: image.hauteur, contenu: new Uint8Array(image.octets) } } } : {}) },
    });
    await ecrireAlerte(this.prisma, p.companyId, { categorie: "site", genre: "action", titre: "Nouvelle demande d'un client", detail: [m.nom, m.commune].filter(Boolean).join(" · ").slice(0, 120), action: "Lire la demande", href: `/messages/site/${copie.id}`, cle: `site:${copie.id}` }).catch(() => false);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, l'e-mail « Nouveau message depuis votre page Mobiiz » avec le message
    // entier et « Répondre » vers le visiteur ; maintenant, l'e-mail unique de notification (expéditeur, début du message,
    // « Voir le message ») : l'artisan répond depuis Mobiiz, de son adresse Mobiiz.
    await this.messages
      ?.signaler(p.companyId, `site:${copie.id}`, { sorte: "client", expediteur: m.commune ? `${m.nom} (${m.commune})` : m.nom, extrait: extraitDuMessage(m.message), href: `/messages/site/${copie.id}` })
      .catch((err: unknown) => console.error(JSON.stringify({ evenement: "contact_site_notification_echec", companyId: p.companyId, erreur: (err as Error).message?.slice(0, 200) })));
    return { envoye: true };
  }

  /** Qui reçoit les autres e-mails de la page (retrait, signalement) : l'e-mail de contact de l'entreprise, sinon celui de son propriétaire. */
  private async destinataire(companyId: string): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { contactEmail: true } });
    if (c?.contactEmail) return c.contactEmail;
    const m = await this.prisma.membership.findFirst({ where: { companyId, role: "owner" }, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } });
    return m?.user.email ?? null;
  }

  async signaler(adresse: string, motif: MotifSignalementPage, precision: string | null, ip: string | undefined) {
    const p = await this.pagePublique(adresse);
    if ("redirection" in p) throw notFound("Page");
    const ipHash = this.empreinteIp(ip);
    const deja = ipHash ? await this.prisma.signalementPage.count({ where: { companyId: p.companyId, ipHash, createdAt: { gte: new Date(this.now().getTime() - 86_400_000) } } }) : 0;
    if (!deja) await this.prisma.signalementPage.create({ data: { companyId: p.companyId, motif, precision: nettoyer(precision, 1000), ipHash } });
    return { signale: true };
  }

  /* --------------------------------------------------------------------------------------------- Admin */

  async listeAdmin() {
    const [pages, signalements] = await Promise.all([
      this.prisma.pageEntreprise.findMany({ where: { OR: [{ visible: true }, { masqueeLe: { not: null } }] }, orderBy: { updatedAt: "desc" }, take: 500, include: { company: { select: { name: true, trades: true, siretVerifieLe: true } } } }),
      this.prisma.signalementPage.findMany({ where: { traiteLe: null }, orderBy: { createdAt: "desc" }, take: 200, include: { company: { select: { name: true, pageEntreprise: { select: { adresse: true } } } } } }),
    ]);
    const parPage = new Map<string, number>();
    for (const s of signalements) parPage.set(s.companyId, (parPage.get(s.companyId) ?? 0) + 1);
    return {
      pages: pages.map((p) => ({ adresse: p.adresse, nom: p.company.name, metier: themeDuMetier(p.company.trades[0]).nom, verifiee: !!p.company.siretVerifieLe, visible: p.visible, masquee: !!p.masqueeLe, motif: p.masqueeMotif, signalements: parPage.get(p.companyId) ?? 0, majLe: p.updatedAt.toISOString() })),
      signalements: signalements.map((s) => ({ id: s.id, adresse: s.company.pageEntreprise?.adresse ?? null, nom: s.company.name, motif: MOTIFS_SIGNALEMENT_PAGE.find((m) => m.id === s.motif)?.libelle ?? s.motif, precision: s.precision, le: s.createdAt.toISOString() })),
    };
  }

  async masquer(adresse: string, masquer: boolean, motif: string | null): Promise<{ companyId: string; adresses: string[] }> {
    const p = await this.prisma.pageEntreprise.findUnique({ where: { adresse } });
    if (!p) throw notFound("Page");
    await this.prisma.pageEntreprise.update({ where: { adresse }, data: masquer ? { masqueeLe: this.now(), masqueeMotif: nettoyer(motif, 300) } : { masqueeLe: null, masqueeMotif: null } });
    // DSA, art. 17 (relecture du juriste) : l'artisan est prévenu, avec le motif et le moyen de contester. Jamais bloquant.
    if (masquer && !p.masqueeLe) {
      const dest = await this.destinataire(p.companyId);
      if (dest) {
        await this.emails
          .send({
            to: dest,
            // Tutoiement, comme tous les e-mails à l'artisan (8 décembre 2026 ; avant : « Votre page … »).
            subject: "Ton site Mobiiz a été masqué",
            text: [
              "Bonjour,",
              "",
              `Ton site ${this.config.webAppUrl}/e/${p.adresse} a été masqué par l'équipe Mobiiz : il n'est plus visible du public.`,
              `Motif : ${nettoyer(motif, 300) ?? "non respect des conditions d'utilisation"}.`,
              "",
              "Si tu penses que c'est une erreur, réponds à cet e-mail ou écris à contact@mobiiz.fr : nous réexaminerons la décision.",
              "",
              "L'équipe Mobiiz",
            ].join("\n"),
          })
          .catch((err) => this.logger.warn({ err: String(err) }, "page_masquee_email"));
      }
    }
    return { companyId: p.companyId, adresses: await this.adressesARafraichir(p.companyId) };
  }

  /**
   * LE MÉNAGE DE LA NUIT (relecture du juriste, 16 novembre 2026) : traces du formulaire de contact après 30 jours,
   * empreintes d'IP des signalements après 30 jours, signalements après 12 mois ; et les fichiers du stockage dont la photo
   * n'existe plus (compte supprimé : ses lignes partent avec l'entreprise, ses fichiers ici, la nuit suivante).
   */
  /**
   * LE SITE APRÈS UNE RÉSILIATION (Greg, 28 novembre 2026, option 2), seulement quand la publication est réservée à
   * l'abonnement (`SITE_PUBLICATION_PAYANTE`, coupé jusqu'au lancement) : 30 jours en ligne après la fin de la période
   * payée, un e-mail et une alerte 7 jours avant, puis retiré de la ligne. Rien n'est effacé ; réabonné, l'artisan
   * republie en un toucher. Sans abonnement, la fin compte depuis `SITE_PUBLICATION_PAYANTE_DEPUIS` (date du lancement).
   */
  async sitesApresFinAbonnement(maintenant = this.now()): Promise<{ prevenus: number; retires: number }> {
    const allume = process.env.SITE_PUBLICATION_PAYANTE === "on";
    if (!allume) return { prevenus: 0, retires: 0 };
    const depuis = process.env.SITE_PUBLICATION_PAYANTE_DEPUIS ? new Date(process.env.SITE_PUBLICATION_PAYANTE_DEPUIS) : null;
    const pages = await this.prisma.pageEntreprise.findMany({ where: { visible: true, masqueeLe: null } });
    let prevenus = 0;
    let retires = 0;
    for (const page of pages) {
      const a = await this.prisma.abonnement.findUnique({ where: { companyId: page.companyId }, select: { statut: true, periodeFin: true } });
      const abonne = publicationPermise(true, a, maintenant);
      const finAcces = a?.periodeFin ?? (depuis && !Number.isNaN(depuis.getTime()) ? depuis : null) ?? page.publieLe ?? page.createdAt;
      const { etat, retraitLe } = etatDuSiteApresFin({ allume, abonne, finAcces }, maintenant);
      if (etat === "retirer") {
        await this.prisma.pageEntreprise.update({ where: { companyId: page.companyId }, data: { visible: false } });
        await ecrireAlerte(this.prisma, page.companyId, { categorie: "site", genre: "information", titre: "Ton site n'est plus en ligne", detail: "Tes textes et tes photos sont gardés. Réabonne-toi pour le republier.", action: "Voir Mon site", href: "/mon-site", cle: `site-retire:${page.companyId}:${retraitLe!.toISOString().slice(0, 10)}` }).catch(() => false);
        retires++;
      } else if (etat === "prevenir" && !page.retraitPrevenuLe) {
        const date = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(retraitLe!);
        const dest = await this.destinataire(page.companyId);
        if (dest) {
          await this.emails
            .send({
              to: dest,
              subject: `Ton site Mobiiz sera retiré le ${date}`,
              text: [
                "Bonjour,",
                "",
                `Ton abonnement Mobiiz est terminé. Ton site (${this.config.webAppUrl}/e/${page.adresse}) reste en ligne jusqu'au ${date}, puis il sera retiré.`,
                "",
                "Tes textes, tes photos et ton adresse sont gardés : en te réabonnant, tu le republies d'un toucher depuis « Mon site ».",
                "",
                `Ouvrir Mon site : ${this.config.webAppUrl}/mon-site`,
              ].join("\n"),
            })
            .catch(() => undefined);
        }
        await ecrireAlerte(this.prisma, page.companyId, { categorie: "site", genre: "action", titre: `Ton site sera retiré le ${date}`, detail: "Réabonne-toi pour le garder en ligne. Rien n'est effacé.", action: "Voir Mon site", href: "/mon-site", cle: `site-retrait:${page.companyId}:${retraitLe!.toISOString().slice(0, 10)}` }).catch(() => false);
        await this.prisma.pageEntreprise.update({ where: { companyId: page.companyId }, data: { retraitPrevenuLe: maintenant } });
        prevenus++;
      }
    }
    return { prevenus, retires };
  }

  async menage(maintenant = this.now()): Promise<{ contacts: number; signalements: number; empreintes: number; fichiers: number; sitesPrevenus: number; sitesRetires: number }> {
    const { prevenus: sitesPrevenus, retires: sitesRetires } = await this.sitesApresFinAbonnement(maintenant);
    const jours = (n: number) => new Date(maintenant.getTime() - n * 86_400_000);
    const contacts = await this.prisma.contactPage.deleteMany({ where: { createdAt: { lt: jours(30) } } });
    // La file des e-mails de notification de message (Greg, 6 décembre 2026) : 30 jours, puis supprimée (registre, ligne 30).
    await this.prisma.notificationMessage.deleteMany({ where: { creeLe: { lt: jours(30) } } });
    // Les demandes des clients (Greg, 17 novembre puis 6 décembre 2026) : 12 mois après le dernier échange, supprimées avec
    // leur photo, les réponses de l'artisan et celles du client (registre RGPD).
    const anciennes = await this.prisma.messageSite.findMany({
      where: { createdAt: { lt: jours(365) }, recus: { none: { recuLe: { gte: jours(365) } } } },
      select: { id: true },
      take: 2000,
    });
    const idsAnciennes = anciennes.map((m) => m.id);
    const encoreActifs = idsAnciennes.length ? new Set((await this.prisma.messageEnvoye.findMany({ where: { messageSiteId: { in: idsAnciennes }, envoyeLe: { gte: jours(365) } }, select: { messageSiteId: true } })).map((e) => e.messageSiteId)) : new Set<string | null>();
    const aEffacer = idsAnciennes.filter((id) => !encoreActifs.has(id));
    if (aEffacer.length) {
      await this.prisma.emailRecuArtisan.deleteMany({ where: { messageSiteId: { in: aEffacer } } });
      await this.prisma.messageEnvoye.deleteMany({ where: { messageSiteId: { in: aEffacer } } });
      await this.prisma.messageSite.deleteMany({ where: { id: { in: aEffacer } } });
    }
    const empreintes = await this.prisma.signalementPage.updateMany({ where: { createdAt: { lt: jours(30) }, ipHash: { not: null } }, data: { ipHash: null } });
    const signalements = await this.prisma.signalementPage.deleteMany({ where: { createdAt: { lt: jours(365) } } });
    // Une photo restée « en traitement » plus de 10 minutes (la fonction a été coupée en route) passe « erreur » : elle ne
    // compte plus dans les 20, et ses fichiers éventuels partent avec les orphelins ci-dessous.
    await this.prisma.photoPage.updateMany({ where: { statut: "traitement", createdAt: { lt: new Date(maintenant.getTime() - 10 * 60_000) } }, data: { statut: "erreur", cles: [] } });
    const fichiers = await this.stockage.lister("pages/");
    const ids = [...new Set(fichiers.map((f) => f.cle.split("/")[2]).filter((x): x is string => !!x && isUuid(x)))];
    const vivantes = new Set((await this.prisma.photoPage.findMany({ where: { id: { in: ids }, statut: { not: "erreur" } }, select: { id: true } })).map((p) => p.id));
    // Une photo à peine créée peut être en cours de dépôt : on ne touche qu'aux dossiers sans ligne.
    const orphelins = fichiers.filter((f) => !vivantes.has(f.cle.split("/")[2] ?? ""));
    for (let i = 0; i < orphelins.length; i += 500) await this.stockage.supprimer(orphelins.slice(i, i + 500).map((f) => f.url));
    return { contacts: contacts.count, signalements: signalements.count, empreintes: empreintes.count, fichiers: orphelins.length, sitesPrevenus, sitesRetires };
  }

  async traiterSignalement(id: string) {
    if (!isUuid(id)) throw notFound("Signalement");
    const r = await this.prisma.signalementPage.updateMany({ where: { id, traiteLe: null }, data: { traiteLe: this.now() } });
    if (!r.count && !(await this.prisma.signalementPage.count({ where: { id } }))) throw notFound("Signalement");
    return { traite: true };
  }
}

export { THEMES_METIER };

const ZONE_VIDE: ZoneEnregistree = { zoneMode: null, zoneVille: null, zoneCodePostal: null, zoneRayonKm: null, zoneDepartements: null };
/** Les colonnes de la zone d'une page (ou d'une page fusionnée avec son instantané publié). */
function zoneDe(p: { zoneMode?: string | null; zoneVille?: string | null; zoneCodePostal?: string | null; zoneRayonKm?: number | null; zoneDepartements?: readonly string[] | null }): ZoneEnregistree {
  return { zoneMode: p.zoneMode ?? null, zoneVille: p.zoneVille ?? null, zoneCodePostal: p.zoneCodePostal ?? null, zoneRayonKm: p.zoneRayonKm ?? null, zoneDepartements: p.zoneDepartements ?? null };
}

const echapperHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** L'e-mail « Ton site est en ligne » : le texte fait foi, le HTML reprend les boutons de tous les e-mails (clair et sombre). */
export function emailSiteEnLigne(webAppUrl: string, adresse: string, nom: string, to: string) {
  const site = `${webAppUrl}/e/${adresse}`;
  const copier = `${webAppUrl}/mon-site?partager=1`;
  const bravo = nom ? `Bravo, le site de ${nom} est en ligne. Tes clients peuvent le voir dès maintenant :` : "Bravo, ton site est en ligne. Tes clients peuvent le voir dès maintenant :";
  const astuce = "Astuce : partage-le à tes clients par SMS ou WhatsApp. Copie le lien et colle-le dans ton message.";
  const text = ["Bonjour,", "", bravo, site, "", `Voir mon site : ${site}`, "", astuce, `Copier le lien : ${copier}`].join("\n");
  const bouton = (href: string, libelle: string, classe: "m-bouton" | "m-contour") =>
    classe === "m-bouton"
      ? `<a href="${href}" class="m-bouton" style="display:inline-block;margin:4px 0 6px;padding:12px 22px;border-radius:999px;background:#FED206;color:#130901;font-weight:700;text-decoration:none">${libelle}</a>`
      : `<a href="${href}" class="m-contour" style="display:inline-block;margin:4px 0 6px;padding:10px 20px;border-radius:999px;border:2px solid #130901;color:#130901;font-weight:700;text-decoration:none">${libelle}</a>`;
  const html = [
    `<p style="margin:0 0 14px;font-size:22px;line-height:1.25;font-weight:800">Ton site est en ligne</p>`,
    `<p style="margin:0 0 6px">Bonjour,</p>`,
    `<p style="margin:0 0 10px">${echapperHtml(bravo)}</p>`,
    `<p style="margin:0 0 14px;font-weight:700;word-break:break-all"><a href="${site}" class="m-lien" style="color:#0E0E0E">${echapperHtml(site.replace(/^https?:\/\//, ""))}</a></p>`,
    `<p style="margin:0 0 18px">${bouton(site, "Voir mon site", "m-bouton")}</p>`,
    `<p class="m-citation" style="margin:0 0 10px;padding:12px 14px;border-radius:12px;background:#F4F4F2">${echapperHtml(astuce)}</p>`,
    `<p style="margin:0">${bouton(copier, "Copier le lien", "m-contour")}</p>`,
  ].join("");
  return { to, subject: "Ton site est en ligne", text, html };
}
