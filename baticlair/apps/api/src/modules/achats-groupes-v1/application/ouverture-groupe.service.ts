import {
  DEPARTEMENTS_GROUPE_DE_DEPART,
  METIER_OUVERTURE_GROUPE,
  SEUIL_OUVERTURE_DEFAUT,
  SEUIL_OUVERTURE_MAX,
  SEUIL_OUVERTURE_MIN,
  alerteSeuilAtteint,
  departement as departementConnu,
  departementDeLArtisan,
  departementGroupeOuvert,
  messageOuverture,
  nomDuDepartement,
  phraseGroupeBientot,
} from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { validationFailed } from "../../../platform/errors/domain-error.js";
import { ecrireAlerte } from "../../../platform/notifications/alertes.js";

const CLE_SEUIL = "groupe_seuil_ouverture";

export interface OptionsOuverture {
  /** Les vrais e-mails (production, ou un faux expéditeur en test automatique) ; sinon « simulé » au journal. */
  emailsReels: boolean;
  /** L'alerte à Greg (adresse des alertes de l'admin). */
  alerter: (message: string, cle: string) => void;
  journal?: (message: string) => void;
  webAppUrl: string;
  lienStop?: (companyId: string) => string;
}

export interface LigneDepartement {
  code: string;
  nom: string;
  couvreurs: number;
  attente: number;
  ouvert: boolean;
  seuilAtteint: boolean;
  alerteSeuilLe: string | null;
  changeLe: string | null;
}

/**
 * LE GROUPÉ S'OUVRE DÉPARTEMENT PAR DÉPARTEMENT (Greg, 26 décembre 2026). La décision est à l'admin, à la main ; le seuil
 * (10 couvreurs par défaut) ne fait que prévenir Greg, une fois par département. Rien ne s'ouvre tout seul.
 */
export class OuvertureGroupeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: TransactionalEmailSender,
    private readonly options: OptionsOuverture,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Les départements ouverts : la liste de départ, corrigée par les décisions de l'admin. */
  async departementsOuverts(): Promise<string[]> {
    const decisions = await this.prisma.ouvertureGroupeDepartement.findMany();
    const ouverts = new Set(DEPARTEMENTS_GROUPE_DE_DEPART);
    for (const d of decisions) {
      if (d.ouvert) ouverts.add(d.code);
      else ouverts.delete(d.code);
    }
    return [...ouverts].sort();
  }

  async estOuvert(code: string | null | undefined): Promise<boolean> {
    if (!code) return false;
    const d = await this.prisma.ouvertureGroupeDepartement.findUnique({ where: { code } });
    return departementGroupeOuvert(code, d);
  }

  async departementDe(companyId: string): Promise<string | null> {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { address: true, departement: true } });
    return c ? departementDeLArtisan(c) : null;
  }

  /** Ce que l'onglet Groupés, l'accueil et le quantitatif doivent dire à cet artisan. */
  async etatPourArtisan(companyId: string) {
    const code = await this.departementDe(companyId);
    const ouverts = await this.departementsOuverts();
    const ouvert = !!code && ouverts.includes(code);
    const attente = code && !ouvert ? await this.prisma.attenteGroupe.findUnique({ where: { companyId_departement: { companyId, departement: code } } }) : null;
    return {
      departement: code,
      nom: code ? nomDuDepartement(code) : null,
      ouvert,
      ouverts: ouverts.map((c) => ({ code: c, nom: nomDuDepartement(c) })),
      attente: !!attente && !attente.prevenuLe,
      ...(ouvert ? {} : { phrase: phraseGroupeBientot(ouverts) }),
    };
  }

  /** « Me prévenir à l'ouverture » : un toucher, une seule ligne par département ; rien dans un département ouvert. */
  async attendre(companyId: string, departement?: string | null) {
    // Un chantier dans un département pas encore ouvert (27 décembre 2026) : « Me prévenir » vaut pour CE département.
    const code = departement && departementConnu(departement) ? departement : await this.departementDe(companyId);
    if (!code) throw validationFailed("Company address required", { reason: "zone_inconnue", message: "Ajoute l'adresse de ton entreprise dans ton profil : c'est elle qui dit ton département." });
    if (!(await this.estOuvert(code)))
      await this.prisma.attenteGroupe.upsert({ where: { companyId_departement: { companyId, departement: code } }, create: { companyId, departement: code }, update: { prevenuLe: null } });
    await this.verifierSeuils().catch(() => undefined);
    return this.etatPourArtisan(companyId);
  }

  async seuil(): Promise<number> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_SEUIL } });
    const n = typeof p?.valeur === "number" ? p.valeur : Number(p?.valeur);
    return Number.isInteger(n) && n >= SEUIL_OUVERTURE_MIN ? n : SEUIL_OUVERTURE_DEFAUT;
  }

  async reglerSeuil(n: number) {
    if (!Number.isInteger(n) || n < SEUIL_OUVERTURE_MIN || n > SEUIL_OUVERTURE_MAX) throw validationFailed("Bad threshold", { reason: "seuil", message: `Le seuil va de ${SEUIL_OUVERTURE_MIN} à ${SEUIL_OUVERTURE_MAX} couvreurs.` });
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_SEUIL }, create: { cle: CLE_SEUIL, valeur: n }, update: { valeur: n } });
    await this.verifierSeuils();
    return this.adminListe();
  }

  /** Les couvreurs inscrits, par département (adresse de l'entreprise d'abord) ; jamais un nom. */
  private async couvreursParDepartement(): Promise<Map<string, number>> {
    const compagnies = await this.prisma.company.findMany({ where: { trades: { has: METIER_OUVERTURE_GROUPE }, suspenduLe: null }, select: { address: true, departement: true } });
    const parDep = new Map<string, number>();
    for (const c of compagnies) {
      const code = departementDeLArtisan(c);
      if (code) parDep.set(code, (parDep.get(code) ?? 0) + 1);
    }
    return parDep;
  }

  /** La page de l'admin : chaque département qui a un couvreur, une attente ou une décision ; les ouverts d'abord. */
  async adminListe(): Promise<{ seuil: number; departements: LigneDepartement[] }> {
    await this.verifierSeuils().catch(() => undefined);
    const [seuil, couvreurs, attentes, decisions, ouverts] = await Promise.all([
      this.seuil(),
      this.couvreursParDepartement(),
      this.prisma.attenteGroupe.groupBy({ by: ["departement"], where: { prevenuLe: null }, _count: { _all: true } }),
      this.prisma.ouvertureGroupeDepartement.findMany(),
      this.departementsOuverts(),
    ]);
    const attenteDe = new Map(attentes.map((a) => [a.departement, a._count._all]));
    const decisionDe = new Map(decisions.map((d) => [d.code, d]));
    const codes = new Set([...couvreurs.keys(), ...attenteDe.keys(), ...decisionDe.keys(), ...ouverts]);
    const lignes = [...codes]
      .filter((c) => departementConnu(c))
      .map((code) => {
        const ouvert = ouverts.includes(code);
        const n = couvreurs.get(code) ?? 0;
        const d = decisionDe.get(code);
        return { code, nom: nomDuDepartement(code), couvreurs: n, attente: attenteDe.get(code) ?? 0, ouvert, seuilAtteint: !ouvert && n >= seuil, alerteSeuilLe: d?.alerteSeuilLe?.toISOString() ?? null, changeLe: d?.changeLe?.toISOString() ?? null };
      })
      .sort((a, b) => Number(b.ouvert) - Number(a.ouvert) || Number(b.seuilAtteint) - Number(a.seuilAtteint) || b.couvreurs - a.couvreurs || a.code.localeCompare(b.code));
    return { seuil, departements: lignes };
  }

  /**
   * Le seuil : un département FERMÉ qui atteint le seuil prévient Greg une fois (l'admin, et l'adresse des alertes ; simulé
   * sur le site de test). Jamais une ouverture automatique.
   */
  async verifierSeuils(): Promise<string[]> {
    const [seuil, couvreurs, ouverts] = await Promise.all([this.seuil(), this.couvreursParDepartement(), this.departementsOuverts()]);
    const prevenus: string[] = [];
    for (const [code, n] of couvreurs) {
      if (n < seuil || ouverts.includes(code) || !departementConnu(code)) continue;
      const d = await this.prisma.ouvertureGroupeDepartement.findUnique({ where: { code } });
      if (d?.alerteSeuilLe) continue;
      // L'alerte n'est notée qu'une fois : la ligne n'existe pas, ou n'a pas encore d'alerte (jamais deux alertes en même temps).
      const pris = d
        ? (await this.prisma.ouvertureGroupeDepartement.updateMany({ where: { code, alerteSeuilLe: null }, data: { alerteSeuilLe: this.now() } })).count === 1
        : await this.prisma.ouvertureGroupeDepartement.create({ data: { code, ouvert: false, changeLe: this.now(), alerteSeuilLe: this.now() } }).then(() => true, () => false);
      if (!pris) continue;
      const message = alerteSeuilAtteint(code, n, seuil);
      if (this.options.emailsReels) this.options.alerter(message, `groupe_ouverture:${code}`);
      else this.options.journal?.(`Alerte seuil simulée (site de test) : ${message}`);
      prevenus.push(code);
    }
    return prevenus;
  }

  /**
   * « Ouvrir les achats groupés » / « Fermer » (l'admin, journal tenu par le contrôleur). À l'ouverture, chaque artisan en
   * attente reçoit la cloche et un e-mail (simulé sur le site de test), une seule fois. Fermer ne retire aucun besoin déjà
   * publié : seules les nouvelles demandes sont refusées.
   */
  async changer(code: string, ouvert: boolean): Promise<{ code: string; ouvert: boolean; prevenus: number }> {
    if (!departementConnu(code)) throw validationFailed("Unknown department", { reason: "departement_inconnu" });
    await this.prisma.ouvertureGroupeDepartement.upsert({ where: { code }, create: { code, ouvert, changeLe: this.now() }, update: { ouvert, changeLe: this.now() } });
    let prevenus = 0;
    if (ouvert) {
      const attentes = await this.prisma.attenteGroupe.findMany({ where: { departement: code, prevenuLe: null }, select: { id: true, companyId: true } });
      const m = messageOuverture(code);
      for (const a of attentes) {
        // Noté AVANT l'envoi : un double clic de l'admin ne prévient jamais deux fois.
        const pris = (await this.prisma.attenteGroupe.updateMany({ where: { id: a.id, prevenuLe: null }, data: { prevenuLe: this.now() } })).count === 1;
        if (!pris) continue;
        await ecrireAlerte(this.prisma, a.companyId, { categorie: "groupe", genre: "information", titre: m.titre, detail: m.detail.slice(0, 120), action: "Voir les achats groupés", href: "/achats-groupes", cle: `groupe-ouvert:${code}` }).catch(() => false);
        await this.envoyer(a.companyId, m.objet, m.lignes);
        prevenus++;
      }
    }
    return { code, ouvert, prevenus };
  }

  private async envoyer(companyId: string, objet: string, lignes: string[]) {
    const reglage = await this.prisma.reglageAlertes.findUnique({ where: { companyId } }).catch(() => null);
    if (reglage && (!reglage.groupe || !reglage.email)) return;
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { emailsCoupesLe: true, contactEmail: true, memberships: { take: 1, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } } } });
    const to = c && !c.emailsCoupesLe ? (c.contactEmail ?? c.memberships[0]?.user.email) : null;
    if (!to) return;
    if (!this.options.emailsReels) {
      this.options.journal?.(`E-mail d'ouverture du groupé simulé (site de test) : « ${objet} »`);
      return;
    }
    const stop = this.options.lienStop ? ["", `Ne plus recevoir ces e-mails : ${this.options.lienStop(companyId)}`] : [];
    await this.email.send({ to, subject: objet, text: [...lignes, "", `${this.options.webAppUrl.replace(/\/$/, "")}/achats-groupes`, "", "Mobiiz", ...stop].join("\n") }).catch(() => undefined);
  }
}
