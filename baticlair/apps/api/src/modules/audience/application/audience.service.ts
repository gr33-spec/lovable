import { createHash, randomBytes } from "node:crypto";
import { appareilDe, estUnRobot, jourAParis, pageMesuree, provenanceDe } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

export interface VisiteRecue {
  chemin: string;
  provenance?: string | null;
  ip: string | null;
  ua: string | null;
  hote: string | null;
  /** Le compte connecté, s'il y en a un (admin et propriétaire du site exclus). */
  qui: { admin: boolean; companyId: string | null } | null;
}

/**
 * LA MESURE D'AUDIENCE MAISON (Greg, 18 décembre 2026). Une visite = une ligne de compteur du jour (page, provenance,
 * appareil). Le visiteur unique du jour : sha256(sel du jour + adresse + navigateur + portée), gardé le temps de la journée
 * puis effacé avec le sel (purge de nuit, et ménage du jour suivant ici) ; l'adresse et le navigateur ne sont jamais écrits.
 */
export class AudienceService {
  private menageFait = "";
  constructor(private readonly prisma: PrismaService) {}

  /** Rend vrai quand la visite a été comptée (faux : robot, admin, propriétaire, page non mesurée, site hors ligne). */
  async compter(v: VisiteRecue, maintenant = new Date()): Promise<boolean> {
    const page = pageMesuree(v.chemin);
    if (!page || estUnRobot(v.ua) || v.qui?.admin) return false;
    let cle: string;
    let pageEntrepriseId: string | null = null;
    if ("site" in page) {
      const p = await this.prisma.pageEntreprise.findUnique({ where: { adresse: page.site }, select: { companyId: true, visible: true, masqueeLe: true } });
      if (!p || !p.visible || p.masqueeLe) return false;
      if (v.qui?.companyId === p.companyId) return false;
      cle = `site:${p.companyId}`;
      pageEntrepriseId = p.companyId;
    } else cle = page.page;
    const jourTexte = jourAParis(maintenant);
    const jour = new Date(`${jourTexte}T00:00:00Z`);
    await this.menage(jour, jourTexte);
    const sel = await this.selDuJour(jour);
    const portee = pageEntrepriseId ? `site:${pageEntrepriseId}` : "mobiiz";
    const empreinte = createHash("sha256").update(`${sel}|${v.ip ?? ""}|${v.ua ?? ""}|${portee}`).digest("hex");
    const nouveau = (await this.prisma.$executeRaw`INSERT INTO visite_empreinte (jour, empreinte) VALUES (${jour}::date, ${empreinte}) ON CONFLICT DO NOTHING`) > 0;
    const provenance = provenanceDe(v.provenance, v.hote);
    const appareil = appareilDe(v.ua);
    await this.prisma.$executeRaw`
      INSERT INTO visite_jour (id, jour, cle, page_entreprise_id, provenance, appareil, vues, visiteurs)
      VALUES (gen_random_uuid(), ${jour}::date, ${cle}, ${pageEntrepriseId}::uuid, ${provenance}, ${appareil}, 1, ${nouveau ? 1 : 0})
      ON CONFLICT (jour, cle, provenance, appareil) DO UPDATE SET vues = visite_jour.vues + 1, visiteurs = visite_jour.visiteurs + EXCLUDED.visiteurs`;
    return true;
  }

  private async selDuJour(jour: Date): Promise<string> {
    await this.prisma.$executeRaw`INSERT INTO visite_sel (jour, sel) VALUES (${jour}::date, ${randomBytes(32).toString("hex")}) ON CONFLICT DO NOTHING`;
    const s = await this.prisma.visiteSel.findUnique({ where: { jour } });
    return s!.sel;
  }

  /** Une fois par jour et par instance : les sels et empreintes d'avant aujourd'hui partent (la purge de nuit le fait aussi). */
  private async menage(jour: Date, jourTexte: string): Promise<void> {
    if (this.menageFait === jourTexte) return;
    this.menageFait = jourTexte;
    await this.prisma.visiteSel.deleteMany({ where: { jour: { lt: jour } } }).catch(() => undefined);
    await this.prisma.visiteEmpreinte.deleteMany({ where: { jour: { lt: jour } } }).catch(() => undefined);
  }
}
