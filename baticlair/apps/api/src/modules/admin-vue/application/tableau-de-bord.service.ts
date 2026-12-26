import { eurosIa, LIBELLES_PAGES, LIBELLES_PROVENANCES, type PageMesuree, type ProvenanceVisite } from "@baticlair/domain";
import { CoutsIa } from "../../../platform/couts-ia/couts-ia.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

/**
 * LA VUE D'ENSEMBLE DE L'ADMIN (Greg, 9 décembre 2026 : « inspiré de RevenueCat, tout en français ») : des cartes, chacune
 * avec un gros chiffre, une petite courbe et l'évolution par rapport à la période d'avant ; 7 j, 28 j, 90 j ou 12 mois.
 * LECTURE SEULE. Les données viennent de la base de Mobiiz ; l'argent vient des factures que Stripe confirme par son
 * webhook (`invoice.paid` → `facture_abonnement`), en mode test sur le site de test : aucun appel à Stripe à l'affichage.
 * RGPD : des nombres, et dans le détail le nom de l'entreprise et une date ; jamais le contenu d'un chantier, ni un client.
 * Les comptes de visite (`@demo.mobiiz.fr`) et les chantiers de démonstration ne comptent jamais.
 */
export const PERIODES = ["7j", "28j", "90j", "12m"] as const;
export type Periode = (typeof PERIODES)[number];
export const CARTES = ["visiteurs", "abonnes", "mrr", "revenus", "inscrits", "resiliations", "quantitatifs", "demandes", "groupe", "sites", "cout_ia"] as const;
export type CleCarte = (typeof CARTES)[number];

export interface Point {
  /** Le début de la tranche (jour, semaine ou mois), en ISO. */
  le: string;
  valeur: number;
}
export interface CarteTableau {
  cle: CleCarte;
  valeur: number;
  /** La même mesure sur la période d'avant (ou au début de la période pour un stock) ; null : rien à comparer. */
  avant: number | null;
  /** « euros » : montant HT ; « nombre » : un compte. */
  unite: "euros" | "nombre";
  serie: Point[];
  /** Le découpage, en une ligne (« Devis 12 · Voix ou texte 3 »), ou la jauge du budget. */
  details?: { libelle: string; valeur: number }[];
  budget?: number;
}
export interface EtapeParcours {
  cle: string;
  nombre: number;
}
export interface LigneDetail {
  titre: string;
  sousTitre?: string;
  valeur?: string;
  lien?: string;
}

const JOUR = 86_400_000;
/** Abonné : actif, ou en attente d'un renouvellement refusé. Un premier paiement refusé n'est pas un abonné (26 décembre 2026). */
const PAYANT = [{ statut: "actif" }, { statut: "echec", periodeFin: { not: null } }];
const estPayant = (a: { statut: string; periodeFin: Date | null }) => a.statut === "actif" || (a.statut === "echec" && !!a.periodeFin);
const arrondi = (n: number) => Math.round(n * 100) / 100;

/** Les tranches de la période : 7 ou 28 jours, 13 semaines, 12 mois ; la dernière finit maintenant. */
export function tranches(periode: Periode, maintenant: Date): { debut: Date; fin: Date; bornes: Date[]; avant: Date } {
  const jour0 = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate()));
  let bornes: Date[];
  if (periode === "12m") {
    bornes = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - 11 + i, 1)));
  } else if (periode === "90j") {
    bornes = Array.from({ length: 13 }, (_, i) => new Date(jour0.getTime() - (12 - i) * 7 * JOUR - 6 * JOUR));
  } else {
    const n = periode === "7j" ? 7 : 28;
    bornes = Array.from({ length: n }, (_, i) => new Date(jour0.getTime() - (n - 1 - i) * JOUR));
  }
  const debut = bornes[0]!;
  const duree = maintenant.getTime() - debut.getTime();
  return { debut, fin: maintenant, bornes, avant: new Date(debut.getTime() - duree) };
}

/** Range des dates dans les tranches (compte, ou somme des poids). */
function ranger(bornes: Date[], dates: { le: Date; poids?: number }[]): Point[] {
  const sortie = bornes.map((b) => ({ le: b.toISOString(), valeur: 0 }));
  for (const d of dates) {
    const t = d.le.getTime();
    if (t < bornes[0]!.getTime()) continue;
    let i = bornes.length - 1;
    while (i > 0 && bornes[i]!.getTime() > t) i--;
    sortie[i]!.valeur += d.poids ?? 1;
  }
  return sortie.map((p) => ({ ...p, valeur: arrondi(p.valeur) }));
}

/** La fin d'une tranche : la borne suivante, ou maintenant pour la dernière. */
const finDe = (bornes: Date[], i: number, maintenant: Date) => (i + 1 < bornes.length ? bornes[i + 1]! : maintenant);

interface Abo {
  companyId: string;
  statut: string;
  createdAt: Date;
  periodeDebut: Date | null;
  periodeFin: Date | null;
  resiliationDemandeeLe: Date | null;
  resilieLe: Date | null;
}
/** Un abonnement payant à une date : commencé, pas encore fini. */
function actifLe(a: Abo, t: Date): boolean {
  const debut = a.periodeDebut && a.periodeDebut < a.createdAt ? a.periodeDebut : a.createdAt;
  if (debut > t) return false;
  if (a.resilieLe) return a.resilieLe > t;
  return estPayant(a);
}

interface Facture {
  companyId: string | null;
  raisonSociale: string;
  montantHtCentimes: number;
  periodeDebut: Date;
  periodeFin: Date;
  emiseLe: Date;
}
/** Le revenu mensuel récurrent à une date : chaque facture qui couvre cette date, ramenée à un mois (l'annuel ÷ 12). */
function mrrLe(factures: Facture[], t: Date): number {
  const parEntreprise = new Map<string, number>();
  for (const f of factures) {
    if (f.periodeDebut > t || f.periodeFin <= t) continue;
    const mois = Math.max(1, Math.round((f.periodeFin.getTime() - f.periodeDebut.getTime()) / (30.44 * JOUR)));
    const cle = f.companyId ?? f.raisonSociale;
    parEntreprise.set(cle, (parEntreprise.get(cle) ?? 0) + f.montantHtCentimes / 100 / mois);
  }
  return arrondi([...parEntreprise.values()].reduce((a, b) => a + b, 0));
}

export class TableauDeBordService {
  constructor(
    private readonly prisma: PrismaService,
    /** Le budget IA du jour, lu au réglage de l'admin (une seule source : `ReglagePlafondsIa.budgetJour`). */
    private readonly budgetIaEur: () => Promise<number>,
    private readonly usdToEur: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Le coût de l'IA : la source unique de l'admin (`CoutsIa`), mêmes périodes que Pilotage. */
  private get couts(): CoutsIa {
    return new CoutsIa(this.prisma, this.usdToEur);
  }

  private readonly vraies = { NOT: { memberships: { some: { user: { email: { endsWith: "@demo.mobiiz.fr" } } } } } };

  async cartes(periode: Periode): Promise<{ periode: Periode; depuis: string; cartes: CarteTableau[] }> {
    const maintenant = this.now();
    const { debut, bornes, avant } = tranches(periode, maintenant);
    const p = this.prisma;
    const [abos, factures, inscrits, quantitatifs, envois, reponses, sites, ia, iaJour, groupe] = await Promise.all([
      p.abonnement.findMany({ where: { statut: { not: "aucun" }, company: this.vraies }, select: { companyId: true, statut: true, createdAt: true, periodeDebut: true, periodeFin: true, resiliationDemandeeLe: true, resilieLe: true } }),
      p.factureAbonnement.findMany({ where: { OR: [{ emiseLe: { gte: avant } }, { periodeFin: { gt: avant } }] }, select: { companyId: true, raisonSociale: true, montantHtCentimes: true, periodeDebut: true, periodeFin: true, emiseLe: true } }),
      p.company.findMany({ where: { ...this.vraies, createdAt: { gte: avant } }, select: { createdAt: true } }),
      p.quantitatif.findMany({ where: { createdAt: { gte: avant }, project: { demo: false }, company: this.vraies }, select: { createdAt: true, source: true, apiKeyId: true } }),
      p.priceRequestRecipient.findMany({ where: { sentAt: { gte: avant }, priceRequest: { company: this.vraies } }, select: { sentAt: true } }),
      p.priceRequestRecipient.findMany({ where: { reponduLe: { gte: avant }, priceRequest: { company: this.vraies } }, select: { reponduLe: true } }),
      p.pageEntreprise.findMany({ where: { publieLe: { not: null }, visible: true, masqueeLe: null }, select: { publieLe: true, enLignePrevenuLe: true } }),
      p.aiExecution.findMany({ where: { createdAt: { gte: avant } }, select: { createdAt: true, costMicroUsd: true } }),
      this.couts.jourEtMois(maintenant),
      this.groupeEnCours(),
    ]);
    const dans = (d: Date | null | undefined, a: Date, b: Date) => !!d && d >= a && d < b;
    const fenetre = (d: Date | null | undefined) => dans(d, debut, new Date(maintenant.getTime() + 1));
    const fenetreAvant = (d: Date | null | undefined) => dans(d, avant, debut);
    const eur = (micro: bigint | number) => this.couts.eur(micro);

    // Les stocks (abonnés, revenu récurrent, sites) : la valeur à la fin de chaque tranche ; « avant » = au début de la période.
    const stock = (f: (t: Date) => number) => bornes.map((b, i) => ({ le: b.toISOString(), valeur: f(finDe(bornes, i, maintenant)) }));
    const abonnesLe = (t: Date) => abos.filter((a) => actifLe(a, t)).length;
    const resiliationDe = (a: Abo) => a.resiliationDemandeeLe ?? a.resilieLe;
    const publieDe = (s: { publieLe: Date | null; enLignePrevenuLe: Date | null }) => (s.enLignePrevenuLe && s.publieLe && s.enLignePrevenuLe < s.publieLe ? s.enLignePrevenuLe : s.publieLe)!;
    const typeDe = (q: { source: string; apiKeyId: string | null }) => (q.source === "pdf" ? "devis" : q.apiKeyId ? "logiciel" : "voix_texte");
    const qPeriode = quantitatifs.filter((q) => fenetre(q.createdAt));
    const compteType = (t: string) => qPeriode.filter((q) => typeDe(q) === t).length;
    const revenus = factures.filter((f) => fenetre(f.emiseLe));

    const cartes: CarteTableau[] = [
      { cle: "abonnes", unite: "nombre", valeur: abonnesLe(maintenant), avant: abonnesLe(debut), serie: stock(abonnesLe) },
      { cle: "mrr", unite: "euros", valeur: mrrLe(factures, maintenant), avant: mrrLe(factures, debut), serie: stock((t) => mrrLe(factures, t)) },
      {
        cle: "revenus",
        unite: "euros",
        valeur: arrondi(revenus.reduce((s, f) => s + f.montantHtCentimes / 100, 0)),
        avant: arrondi(factures.filter((f) => fenetreAvant(f.emiseLe)).reduce((s, f) => s + f.montantHtCentimes / 100, 0)),
        serie: ranger(bornes, revenus.map((f) => ({ le: f.emiseLe, poids: f.montantHtCentimes / 100 }))),
      },
      { cle: "inscrits", unite: "nombre", valeur: inscrits.filter((c) => fenetre(c.createdAt)).length, avant: inscrits.filter((c) => fenetreAvant(c.createdAt)).length, serie: ranger(bornes, inscrits.map((c) => ({ le: c.createdAt }))) },
      {
        cle: "resiliations",
        unite: "nombre",
        valeur: abos.filter((a) => fenetre(resiliationDe(a))).length,
        avant: abos.filter((a) => fenetreAvant(resiliationDe(a))).length,
        serie: ranger(bornes, abos.filter((a) => resiliationDe(a)).map((a) => ({ le: resiliationDe(a)! }))),
      },
      {
        cle: "quantitatifs",
        unite: "nombre",
        valeur: qPeriode.length,
        avant: quantitatifs.filter((q) => fenetreAvant(q.createdAt)).length,
        serie: ranger(bornes, quantitatifs.map((q) => ({ le: q.createdAt }))),
        details: [
          { libelle: "Devis", valeur: compteType("devis") },
          { libelle: "Voix ou texte", valeur: compteType("voix_texte") },
          ...(compteType("logiciel") > 0 ? [{ libelle: "Logiciel partenaire", valeur: compteType("logiciel") }] : []),
        ],
      },
      {
        cle: "demandes",
        unite: "nombre",
        valeur: envois.filter((e) => fenetre(e.sentAt)).length,
        avant: envois.filter((e) => fenetreAvant(e.sentAt)).length,
        serie: ranger(bornes, envois.map((e) => ({ le: e.sentAt! }))),
        details: [{ libelle: "Réponses reçues", valeur: reponses.filter((r) => fenetre(r.reponduLe)).length }],
      },
      {
        cle: "groupe",
        unite: "nombre",
        valeur: groupe.artisans.size,
        avant: groupe.artisansAvant(debut),
        serie: ranger(bornes, groupe.premieres),
        details: groupe.volumes.slice(0, 3).map((v) => ({ libelle: v.libelle, valeur: v.quantite })),
      },
      {
        cle: "sites",
        unite: "nombre",
        valeur: sites.length,
        avant: sites.filter((s) => publieDe(s) < debut).length,
        serie: stock((t) => sites.filter((s) => publieDe(s) <= t).length),
      },
      {
        cle: "cout_ia",
        unite: "euros",
        valeur: arrondi(iaJour.jour.eur),
        avant: null,
        budget: await this.budgetIaEur(),
        serie: ranger(bornes, ia.map((x) => ({ le: x.createdAt, poids: eur(x.costMicroUsd) }))),
        // Les mêmes chiffres que Pilotage, avec leur période dite en clair.
        details: [
          { libelle: iaJour.jour.libelle, valeur: arrondi(iaJour.jour.eur) },
          { libelle: iaJour.mois.libelle, valeur: arrondi(iaJour.mois.eur) },
          { libelle: "Sur la période choisie", valeur: arrondi(ia.filter((x) => fenetre(x.createdAt)).reduce((s, x) => s + eur(x.costMicroUsd), 0)) },
        ],
      },
    ];
    cartes.unshift(await this.carteVisiteurs(bornes, debut, avant));
    return { periode, depuis: debut.toISOString(), cartes };
  }

  /**
   * VISITEURS (mesure d'audience maison, Greg, 18 décembre 2026) : les visiteurs uniques du jour des pages de Mobiiz,
   * additionnés sur la période (approché : une même personne revenue deux jours compte deux fois). Les sites des
   * artisans sont comptés à part. Des nombres seulement, jamais une personne.
   */
  private async carteVisiteurs(bornes: Date[], debut: Date, avant: Date): Promise<CarteTableau> {
    const jourDe = (d: Date) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`);
    const lignes = await this.prisma.visiteJour.findMany({ where: { jour: { gte: jourDe(avant) } }, select: { jour: true, cle: true, appareil: true, visiteurs: true } });
    const mobiiz = lignes.filter((l) => !l.cle.startsWith("site:"));
    const dans = (l: { jour: Date }) => l.jour >= jourDe(debut);
    const somme = (ls: { visiteurs: number }[]) => ls.reduce((a, l) => a + l.visiteurs, 0);
    return {
      cle: "visiteurs",
      unite: "nombre",
      valeur: somme(mobiiz.filter(dans)),
      avant: somme(mobiiz.filter((l) => !dans(l))),
      serie: ranger(bornes, mobiiz.map((l) => ({ le: l.jour, poids: l.visiteurs }))),
      details: [
        { libelle: "Téléphone", valeur: somme(mobiiz.filter((l) => dans(l) && l.appareil === "telephone")) },
        { libelle: "Ordinateur", valeur: somme(mobiiz.filter((l) => dans(l) && l.appareil === "ordinateur")) },
        { libelle: "Sites des artisans", valeur: somme(lignes.filter((l) => dans(l) && l.cle.startsWith("site:"))) },
      ],
    };
  }

  /**
   * OÙ ILS DÉCROCHENT (centre de pilotage, Greg, 18 décembre 2026) : les entreprises inscrites sur la période, suivies
   * étape par étape avec de vraies données (jamais une estimation) : premier quantitatif, première demande partie chez un
   * négoce, passage en Pro. À côté : le site (commencé, publié) et le groupé (au moins un besoin). Des nombres seulement.
   */
  async parcours(periode: Periode): Promise<{ periode: Periode; etapes: EtapeParcours[]; autres: EtapeParcours[] }> {
    const { debut } = tranches(periode, this.now());
    const p = this.prisma;
    const inscrits = await p.company.findMany({ where: { ...this.vraies, createdAt: { gte: debut } }, select: { id: true } });
    // Les visiteurs des pages de Mobiiz en tête (mesure d'audience maison, 18 décembre 2026) : approchés, jour par jour.
    const visiteurs = await p.visiteJour.aggregate({ where: { pageEntrepriseId: null, jour: { gte: new Date(`${debut.toISOString().slice(0, 10)}T00:00:00Z`) } }, _sum: { visiteurs: true } });
    const ids = inscrits.map((c) => c.id);
    const dans = { in: ids };
    const distincts = (lignes: { companyId: string }[]) => new Set(lignes.map((l) => l.companyId)).size;
    const [quantitatif, envoi, pro, siteCommence, sitePublie, groupe] = await Promise.all([
      p.quantitatif.findMany({ where: { companyId: dans, project: { demo: false } }, distinct: ["companyId"], select: { companyId: true } }).then(distincts),
      p.priceRequest.findMany({ where: { companyId: dans, recipients: { some: { sentAt: { not: null } } } }, distinct: ["companyId"], select: { companyId: true } }).then(distincts),
      p.abonnement.findMany({ where: { companyId: dans, OR: [...PAYANT, { resilieLe: { not: null } }] }, distinct: ["companyId"], select: { companyId: true } }).then(distincts),
      p.pageEntreprise.count({ where: { companyId: dans } }),
      p.pageEntreprise.count({ where: { companyId: dans, publieLe: { not: null } } }),
      p.besoinGroupeV1.findMany({ where: { companyId: dans }, distinct: ["companyId"], select: { companyId: true } }).then(distincts),
    ]);
    return {
      periode,
      etapes: [
        { cle: "visiteurs", nombre: visiteurs._sum.visiteurs ?? 0 },
        { cle: "inscrits", nombre: ids.length },
        { cle: "quantitatif", nombre: quantitatif },
        { cle: "envoi", nombre: envoi },
        { cle: "pro", nombre: pro },
      ],
      autres: [
        { cle: "site_commence", nombre: siteCommence },
        { cle: "site_publie", nombre: sitePublie },
        { cle: "groupe", nombre: groupe },
      ],
    };
  }

  /** Les sessions d'achat groupé en cours : les artisans participants, leurs volumes par référence, leur arrivée. */
  private async groupeEnCours() {
    const besoins = await this.prisma.besoinGroupeV1.findMany({
      where: { statut: { notIn: ["retire", "annule"] }, achat: { session: { statut: "ouverte" } }, company: this.vraies },
      select: { companyId: true, quantite: true, createdAt: true, achat: { select: { nom: true, reference: { select: { libelle: true, uniteComparaison: true } } } } },
    });
    const premiere = new Map<string, Date>();
    const parReference = new Map<string, number>();
    for (const b of besoins) {
      const d = premiere.get(b.companyId);
      if (!d || b.createdAt < d) premiere.set(b.companyId, b.createdAt);
      const libelle = b.achat.reference ? `${b.achat.reference.libelle} (${b.achat.reference.uniteComparaison})` : b.achat.nom;
      parReference.set(libelle, (parReference.get(libelle) ?? 0) + Number(b.quantite));
    }
    return {
      artisans: new Set(premiere.keys()),
      artisansAvant: (t: Date) => [...premiere.values()].filter((d) => d < t).length,
      premieres: [...premiere.values()].map((le) => ({ le })),
      volumes: [...parReference.entries()].map(([libelle, quantite]) => ({ libelle, quantite: arrondi(quantite) })).sort((a, b) => b.quantite - a.quantite),
    };
  }

  /** Le détail d'une carte : la courbe en grand (celle des cartes) et la liste, 100 lignes au plus. */
  async detail(cle: CleCarte, periode: Periode): Promise<{ carte: CarteTableau; liste: LigneDetail[] }> {
    const { cartes } = await this.cartes(periode);
    const carte = cartes.find((c) => c.cle === cle)!;
    const maintenant = this.now();
    const { debut } = tranches(periode, maintenant);
    const p = this.prisma;
    const date = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
    const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT`;
    const fiche = (id: string | null) => (id ? `/admin/artisans/${id}` : undefined);
    let liste: LigneDetail[] = [];
    if (cle === "abonnes" || cle === "mrr") {
      const abos = await p.abonnement.findMany({ where: { OR: PAYANT, company: this.vraies }, select: { companyId: true, statut: true, periodicite: true, createdAt: true, company: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
      const factures = await p.factureAbonnement.findMany({ where: { companyId: { in: abos.map((a) => a.companyId) }, periodeFin: { gt: maintenant } }, select: { companyId: true, raisonSociale: true, montantHtCentimes: true, periodeDebut: true, periodeFin: true, emiseLe: true } });
      liste = abos.map((a) => ({
        titre: a.company.name,
        sousTitre: `${a.periodicite === "annuel" ? "À l'année" : "Au mois"} · abonné depuis le ${date(a.createdAt)}${a.statut === "echec" ? " · paiement refusé" : ""}`,
        valeur: `${euros(mrrLe(factures.filter((f) => f.companyId === a.companyId), maintenant))} / mois`,
        lien: fiche(a.companyId),
      }));
    } else if (cle === "revenus") {
      const f = await p.factureAbonnement.findMany({ where: { emiseLe: { gte: debut } }, select: { companyId: true, raisonSociale: true, montantHtCentimes: true, emiseLe: true, formule: true }, orderBy: { emiseLe: "desc" }, take: 100 });
      liste = f.map((x) => ({ titre: x.raisonSociale, sousTitre: `${date(x.emiseLe)} · ${x.formule === "annuel" ? "à l'année" : x.formule === "bascule" ? "passage à l'année" : "au mois"}`, valeur: euros(x.montantHtCentimes / 100), lien: fiche(x.companyId) }));
    } else if (cle === "inscrits") {
      const c = await p.company.findMany({ where: { ...this.vraies, createdAt: { gte: debut } }, select: { id: true, name: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 });
      liste = c.map((x) => ({ titre: x.name, sousTitre: `Inscrit le ${date(x.createdAt)}`, lien: fiche(x.id) }));
    } else if (cle === "resiliations") {
      const a = await p.abonnement.findMany({ where: { company: this.vraies, OR: [{ resiliationDemandeeLe: { gte: debut } }, { resiliationDemandeeLe: null, resilieLe: { gte: debut } }] }, select: { companyId: true, resiliationDemandeeLe: true, resilieLe: true, company: { select: { name: true } } }, take: 100 });
      liste = a.map((x) => ({ titre: x.company.name, sousTitre: `Résiliation le ${date((x.resiliationDemandeeLe ?? x.resilieLe)!)}${x.resilieLe && x.resilieLe > maintenant ? ` · fin le ${date(x.resilieLe)}` : ""}`, lien: fiche(x.companyId) }));
    } else if (cle === "quantitatifs") {
      const q = await p.quantitatif.findMany({ where: { createdAt: { gte: debut }, project: { demo: false }, company: this.vraies }, select: { companyId: true, source: true, apiKeyId: true, createdAt: true, company: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
      liste = q.map((x) => ({ titre: x.company.name, sousTitre: date(x.createdAt), valeur: x.source === "pdf" ? "Devis" : x.apiKeyId ? "Logiciel partenaire" : "Voix ou texte", lien: fiche(x.companyId) }));
    } else if (cle === "demandes") {
      const r = await p.priceRequestRecipient.findMany({ where: { sentAt: { gte: debut }, priceRequest: { company: this.vraies } }, select: { sentAt: true, reponduLe: true, priceRequest: { select: { companyId: true, company: { select: { name: true } } } }, supplier: { select: { name: true } } }, orderBy: { sentAt: "desc" }, take: 100 });
      liste = r.map((x) => ({ titre: `${x.priceRequest.company.name} → ${x.supplier.name}`, sousTitre: `Envoyée le ${date(x.sentAt!)}`, valeur: x.reponduLe ? "Répondu" : "En attente", lien: fiche(x.priceRequest.companyId) }));
    } else if (cle === "groupe") {
      const g = await this.groupeEnCours();
      liste = g.volumes.map((v) => ({ titre: v.libelle, valeur: v.quantite.toLocaleString("fr-FR") }));
    } else if (cle === "sites") {
      // Tous les sites, avec leur état (Greg, 18 décembre 2026 : « les entreprises, les dates, les adresses et les statuts »).
      const s = await p.pageEntreprise.findMany({ where: { company: this.vraies }, select: { adresse: true, visible: true, masqueeLe: true, publieLe: true, createdAt: true, companyId: true, company: { select: { name: true } } }, orderBy: [{ publieLe: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], take: 100 });
      const etat = (x: (typeof s)[number]) => (x.masqueeLe ? "Masqué par l'admin" : !x.publieLe ? "Brouillon" : x.visible ? "En ligne" : "Retiré par l'artisan");
      liste = s.map((x) => ({
        titre: x.company.name,
        sousTitre: `mobiiz.fr/e/${x.adresse} · ${x.publieLe ? `publié le ${date(x.publieLe)}` : `commencé le ${date(x.createdAt)}`}`,
        valeur: etat(x),
        lien: fiche(x.companyId),
      }));
    } else if (cle === "visiteurs") {
      const v = await p.visiteJour.findMany({ where: { jour: { gte: new Date(`${debut.toISOString().slice(0, 10)}T00:00:00Z`) } }, select: { cle: true, provenance: true, visiteurs: true, vues: true, pageEntrepriseId: true } });
      const par = <K extends string>(ls: typeof v, cleDe: (l: (typeof v)[number]) => K) => {
        const m = new Map<K, { visiteurs: number; vues: number }>();
        for (const l of ls) {
          const k = cleDe(l);
          const x = m.get(k) ?? { visiteurs: 0, vues: 0 };
          m.set(k, { visiteurs: x.visiteurs + l.visiteurs, vues: x.vues + l.vues });
        }
        return [...m.entries()].sort((a, b) => b[1].visiteurs - a[1].visiteurs);
      };
      const mobiiz = v.filter((l) => !l.pageEntrepriseId);
      const nb = (x: { visiteurs: number; vues: number }) => `${x.visiteurs.toLocaleString("fr-FR")} visiteur${x.visiteurs > 1 ? "s" : ""}`;
      const pages = par(mobiiz, (l) => l.cle).map(([k, x]) => ({ titre: LIBELLES_PAGES[k as PageMesuree] ?? k, sousTitre: `Page · ${x.vues.toLocaleString("fr-FR")} vue${x.vues > 1 ? "s" : ""}`, valeur: nb(x) }));
      const provenances = par(mobiiz, (l) => l.provenance).map(([k, x]) => ({ titre: LIBELLES_PROVENANCES[k as ProvenanceVisite] ?? k, sousTitre: "Provenance", valeur: nb(x) }));
      const sites = par(v.filter((l) => l.pageEntrepriseId), (l) => l.pageEntrepriseId!).slice(0, 20);
      const noms = new Map((await p.pageEntreprise.findMany({ where: { companyId: { in: sites.map(([k]) => k) } }, select: { companyId: true, adresse: true, company: { select: { name: true } } } })).map((x) => [x.companyId, x]));
      liste = [
        ...pages,
        ...provenances,
        ...sites.map(([k, x]) => ({ titre: noms.get(k)?.company.name ?? "Site d'artisan", sousTitre: `Site d'artisan · mobiiz.fr/e/${noms.get(k)?.adresse ?? "?"}`, valeur: nb(x), lien: fiche(k) })),
      ];
    } else if (cle === "cout_ia") {
      const t = await p.aiExecution.groupBy({ by: ["task"], where: { createdAt: { gte: debut } }, _sum: { costMicroUsd: true }, _count: true });
      liste = t
        .map((x) => ({ tache: x.task, eur: this.couts.eur(x._sum.costMicroUsd), appels: x._count }))
        .sort((a, b) => b.eur - a.eur)
        .map((x) => ({ titre: TACHES_IA[x.tache] ?? "Autre usage de l'IA", sousTitre: `${x.appels} appel${x.appels > 1 ? "s" : ""}`, valeur: eurosIa(x.eur) }));
    }
    return { carte, liste };
  }
}

/** Les usages de l'IA, en mots simples (jamais le nom technique de la tâche). */
const TACHES_IA: Record<string, string> = {
  takeoff_extraction: "Lecture des devis",
  lecture_devis: "Lecture des devis",
  lecture_liste: "Lecture des photos et listes",
  reperage_metiers: "Repérage des métiers d'un devis",
  fiche_relecture: "Relecture d'une réponse « Autre »",
  assistant_description: "Assistant Mobiiz",
  cerveau: "Assistant du quantitatif",
  interpretation_reponses: "Compréhension des réponses",
  admin_question: "« Pose ta question » de l'admin",
  comprehension_fiche: "Compréhension d'une phrase de l'artisan",
  dictee_au_propre: "Dictée remise au propre",
  offer_extraction: "Lecture des offres d'achat groupé",
  voix: "Voix de Mobiiz (phrases lues)",
  voix_conversation: "Conversation à voix haute",
  // Une ligne à 0 € par conversation ouverte (elle autorise les déclarations d'usage, recette de nuit du 25 décembre 2026).
  voix_ouverture: "Conversation à voix haute : ouvertures",
};
