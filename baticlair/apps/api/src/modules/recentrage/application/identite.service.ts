import { signalerException } from "../../../platform/supervision/exceptions.js";
import { exigerNumeroInchange } from "../../../platform/sms/numero-valide.js";
import { departement as departementConnu, identiteAConfirmer, identiteComplete, libelleActivite, portableLisible, portableValide, prenomDe, PHRASE_IDENTITE, PHRASE_POURQUOI_SIRET, zoneDuCodePostal } from "@baticlair/domain";
import { siretBienForme } from "../../groupe/index.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { validationFailed } from "../../../platform/errors/domain-error.js";
import type { VerificationNegoceService } from "./verification-negoce.service.js";

/**
 * L'IDENTITÉ DE L'ARTISAN AU PREMIER ENVOI (Greg, lot final, point 1) : SIRET, prénom, portable, sur un seul écran. Le
 * SIRET remplit le nom de l'entreprise et l'adresse (annuaire des entreprises de l'État) et préremplit le prénom du
 * dirigeant ; le SIRET est ensuite vérifié comme avant (accès aux achats groupés). Modifiable dans Profil.
 */
export class IdentiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly annuaire: Pick<VerificationNegoceService, "fiche">,
    private readonly verifierSiret: (tenant: TenantContext) => Promise<{ verifie: boolean; message?: string } | unknown>,
  ) {}

  async lire(tenant: TenantContext) {
    const c = await this.prisma.company.findUniqueOrThrow({
      where: { id: tenant.companyId },
      select: { name: true, address: true, siret: true, phone: true, prenom: true, siretVerifieLe: true, departement: true, parcoursInscription: true, identiteConfirmeeLe: true },
    });
    const u = await this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { name: true } });
    const prenom = c.prenom ?? prenomDe(u?.name);
    // Le nouvel onboarding (19 novembre 2026) : une entreprise du parcours « essai » n'est complète qu'une fois confirmée.
    const aConfirmer = identiteAConfirmer(c);
    const dep = (code: string | null) => (code ? { code, nom: departementConnu(code)?.nom ?? code } : null);
    return {
      phrase: aConfirmer ? PHRASE_POURQUOI_SIRET : PHRASE_IDENTITE,
      entreprise: c.name,
      adresse: c.address,
      siret: c.siret,
      prenom,
      telephone: c.phone,
      complete: identiteComplete({ siret: c.siret, prenom: c.prenom, telephone: c.phone }) && !aConfirmer,
      siretVerifie: !!c.siretVerifieLe,
      aConfirmer,
      departement: dep(c.departement),
      departementEntreprise: dep(zoneDuCodePostal(c.address)),
    };
  }

  /** Ce que l'annuaire dit d'un SIRET, pour préremplir l'écran (rien n'est enregistré). */
  async apercu(siret: string) {
    const s = siret.replace(/\s/g, "");
    if (!siretBienForme(s)) throw validationFailed("Invalid SIRET", { reason: "siret_invalide" });
    const f = await this.annuaire.fiche(s);
    return { trouvee: !!f?.trouvee, active: !!f?.active, entreprise: f?.nom || null, adresse: f?.adresse ?? null, prenomDirigeant: f?.prenomDirigeant ?? null, activite: libelleActivite(f?.naf) };
  }

  async enregistrer(tenant: TenantContext, b: { siret: string; prenom: string; telephone: string }) {
    assertCanWrite(tenant);
    const siret = b.siret.replace(/\s/g, "");
    if (!siretBienForme(siret)) throw validationFailed("Invalid SIRET", { reason: "siret_invalide" });
    if (!portableValide(b.telephone)) throw validationFailed("Mobile phone expected", { reason: "portable_invalide" });
    const prenom = b.prenom.trim();
    if (!prenom) throw validationFailed("First name required", { reason: "prenom_requis" });
    const f = await this.annuaire.fiche(siret);
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { siret: true, name: true, address: true } });
    await exigerNumeroInchange(this.prisma, tenant.companyId, b.telephone);
    await this.prisma.company.update({
      where: { id: tenant.companyId },
      data: {
        siret,
        prenom,
        phone: portableLisible(b.telephone),
        // « Mon entreprise » est la seule source (Greg, 8 décembre 2026) : l'annuaire ne remplit que ce qui est vide, il
        // n'écrase jamais le nom ni l'adresse que l'artisan a écrits (avant : le nom de l'annuaire remplaçait le sien).
        ...(f?.trouvee && f.nom && !c.name.trim() ? { name: f.nom } : {}),
        ...(f?.trouvee && f.adresse && !c.address?.trim() ? { address: f.adresse } : {}),
        ...(c.siret !== siret ? { siretVerifieLe: null } : {}),
        // « C'est bien mon entreprise » : l'écran n'enregistre qu'après ce bouton (nouvel onboarding, 19 novembre 2026).
        identiteConfirmeeLe: new Date(),
      },
    });
    // Le SIRET vérifié comme avant (achats groupés) ; une panne de l'INSEE n'empêche pas l'envoi à ses négoces.
    const v = (await this.verifierSiret(tenant).catch(() => null)) as { verifie?: boolean; message?: string } | null;
    // Lot 6 : un SIRET que l'annuaire ne retient pas remonte dans la file d'exceptions (décision humaine).
    if (v && !v.verifie)
      await signalerException(this.prisma, { type: "entreprise_non_verifiee", cle: tenant.companyId, titre: `SIRET non vérifié pour une entreprise inscrite`, detail: `SIRET ${siret} : ${v.message ?? "non retenu par l'annuaire"}`, companyId: tenant.companyId });
    // L'achat groupé dit pourquoi un SIRET n'est pas retenu, sur place (correction après test de Greg, 30 octobre 2026).
    return { ...(await this.lire(tenant)), siretMessage: v && !v.verifie ? (v.message ?? null) : null };
  }
}
