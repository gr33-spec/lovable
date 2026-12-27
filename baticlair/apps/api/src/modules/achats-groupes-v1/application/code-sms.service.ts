import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { CODE_SMS, CODE_SMS_GROUPE_VALIDITE_JOURS, debutDuJourAParis, portableE164, telephoneMasque, texteCodeSms, type ObjetCodeSms } from "@baticlair/domain";
import { DomainError, validationFailed } from "../../../platform/errors/domain-error.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentRequestContext } from "../../../platform/logging/request-context.js";
import type { SmsSender } from "../../../platform/sms/sms.js";
import type { TenantContext } from "../../tenancy/index.js";

/**
 * LE CODE SMS DU GROUPÉ (Greg, 18 décembre 2026) : 6 chiffres, 10 minutes, 5 essais, renvoi après 60 secondes. Il valide
 * chaque publication dans un groupé et chaque changement d'un numéro déjà validé. Le code est gardé haché.
 * Sans clé Brevo (site de test, local) : aucun SMS ne part, le code est fixe (`SMS_CODE_TEST`, 123456 par défaut) et
 * écrit dans les journaux ; la production sans clé refuse d'envoyer (jamais un code en clair là-bas).
 */
/**
 * PLAFOND DU JOUR (recette de nuit, 25 décembre 2026) : un compte demande au plus 5 SMS par jour (jour de Paris), tous
 * numéros et tous objets confondus. Avant : la seule attente était de 60 secondes pour le MÊME numéro ; en changeant de
 * numéro à chaque fois, un compte faisait partir des SMS payants, sans fin, vers n'importe quel portable.
 * Compté seulement quand un vrai SMS part (clé Brevo) ou en production : sans vrai envoi, le code fixe du site de test
 * ne coûte rien et ne dérange personne.
 */
export const SMS_PAR_COMPTE_ET_PAR_JOUR = 5;
export const PHRASE_TROP_DE_SMS = `Tu as déjà demandé ${SMS_PAR_COMPTE_ET_PAR_JOUR} codes par SMS aujourd'hui. Tu pourras en demander d'autres demain.`;

export class CodeSmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
    private readonly options: { production: boolean; secret: string; domaine: string | null },
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** L'interrupteur des tests anciens (`CODE_SMS_GROUPE=off`) ; allumé partout ailleurs, et toujours en production. */
  actif(): boolean {
    return this.options.production || process.env.CODE_SMS_GROUPE !== "off";
  }

  /** Le code fixe, seulement sans vrai envoi et hors production ; affiché à l'écran du site de test. */
  private codeDeTest(): string | null {
    if (this.sms.reel || this.options.production) return null;
    const c = (process.env.SMS_CODE_TEST ?? "123456").replace(/\D/g, "");
    return c.length === CODE_SMS.chiffres ? c : "123456";
  }

  private hacher(id: string, code: string): string {
    return createHash("sha256").update(`${this.options.secret}:${id}:${code}`).digest("hex");
  }

  async envoyer(tenant: TenantContext, objet: ObjetCodeSms, nouveauNumero?: string | null) {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { phone: true } });
    const telephone = portableE164(objet === "telephone" ? nouveauNumero : c.phone);
    if (!telephone) throw validationFailed("Mobile phone required", { reason: "portable_manquant", message: "Il faut un portable (06 ou 07) pour recevoir le code. Ajoute-le dans ton profil." });
    if (this.options.production && !this.sms.reel) throw new DomainError("conflict", "SMS unavailable", { reason: "sms_indisponible", message: "La validation par SMS n'est pas encore ouverte. Réessaie plus tard." });
    const maintenant = this.now();
    const dernier = await this.prisma.codeSms.findFirst({ where: { userId: tenant.userId, objet }, orderBy: { envoyeLe: "desc" }, select: { envoyeLe: true, telephone: true } });
    const attente = dernier && dernier.telephone === telephone ? CODE_SMS.renvoiSecondes - Math.floor((maintenant.getTime() - dernier.envoyeLe.getTime()) / 1000) : 0;
    if (attente > 0) throw new DomainError("too_many_requests", "Too soon", { reason: "renvoi_trop_tot", secondes: attente, telephone: telephoneMasque(telephone), message: `Tu pourras demander un nouveau code dans ${attente} secondes.`, ...(this.codeDeTest() ? { codeDeTest: this.codeDeTest() } : {}) });
    const plafonne = this.sms.reel || this.options.production;
    const duJour = { companyId: tenant.companyId, envoyeLe: { gte: debutDuJourAParis(maintenant) } };
    const trop = () => new DomainError("too_many_requests", "Too many SMS today", { reason: "sms_du_jour", limite: SMS_PAR_COMPTE_ET_PAR_JOUR, message: PHRASE_TROP_DE_SMS });
    if (plafonne && (await this.prisma.codeSms.count({ where: duJour })) >= SMS_PAR_COMPTE_ET_PAR_JOUR) throw trop();
    const code = this.codeDeTest() ?? String(randomInt(0, 10 ** CODE_SMS.chiffres)).padStart(CODE_SMS.chiffres, "0");
    const id = crypto.randomUUID();
    await this.prisma.codeSms.create({ data: { id, companyId: tenant.companyId, userId: tenant.userId, objet, telephone, codeHash: this.hacher(id, code), envoyeLe: maintenant, expireLe: new Date(maintenant.getTime() + CODE_SMS.validiteMinutes * 60_000) } });
    // Deux demandes au même instant : relu une fois la ligne écrite ; celle de trop est retirée, aucun SMS ne part.
    if (plafonne && (await this.prisma.codeSms.count({ where: duJour })) > SMS_PAR_COMPTE_ET_PAR_JOUR) {
      await this.prisma.codeSms.delete({ where: { id } });
      throw trop();
    }
    const parti = await this.sms.envoyer(telephone, texteCodeSms(code, objet, this.options.domaine));
    if (!parti) throw new DomainError("conflict", "SMS failed", { reason: "sms_echec", message: "Le SMS n'a pas pu partir. Réessaie dans une minute." });
    return { telephone: telephoneMasque(telephone), renvoiDansSecondes: CODE_SMS.renvoiSecondes, valideMinutes: CODE_SMS.validiteMinutes, ...(this.codeDeTest() ? { codeDeTest: this.codeDeTest() } : {}) };
  }

  /** L'appareil : l'empreinte de la connexion en cours (une connexion = un appareil), jamais son identifiant en clair. */
  private appareil(): string | null {
    const id = currentRequestContext()?.sessionId;
    return id ? createHash("sha256").update(`${this.options.secret}:appareil:${id}`).digest("hex") : null;
  }

  /**
   * UNE FOIS TOUS LES 30 JOURS, PAR APPAREIL (décision de Greg, 27 décembre 2026). RÈGLE CHANGÉE : avant, un code à chaque
   * publication. Le code validé sur CET appareil depuis moins de 30 jours, pour le portable qui est toujours celui de
   * l'entreprise, vaut sans nouveau code ; un autre téléphone, un autre ordinateur, une nouvelle connexion ou un numéro
   * changé redemandent le code.
   */
  async recent(tenant: TenantContext): Promise<boolean> {
    const appareil = this.appareil();
    if (!appareil) return false;
    const c = await this.prisma.company.findUnique({ where: { id: tenant.companyId }, select: { phone: true, telephoneVerifie: true } });
    if (!c?.telephoneVerifie || portableE164(c.phone) !== c.telephoneVerifie) return false;
    const depuis = new Date(this.now().getTime() - CODE_SMS_GROUPE_VALIDITE_JOURS * 86_400_000);
    return !!(await this.prisma.codeSms.findFirst({ where: { companyId: tenant.companyId, userId: tenant.userId, appareil, telephone: c.telephoneVerifie, valideLe: { gte: depuis } }, select: { id: true } }));
  }

  /** Vérifie et consomme le dernier code ; un mauvais code compte un essai (5 au plus). Rend le numéro validé. */
  async verifier(tenant: TenantContext, objet: ObjetCodeSms, saisi: string | null | undefined): Promise<string> {
    const code = (saisi ?? "").replace(/\D/g, "");
    if (!code) throw validationFailed("SMS code required", { reason: "code_sms_requis", message: "Entre le code reçu par SMS." });
    const maintenant = this.now();
    // Toujours le DERNIER code envoyé : un code déjà servi, ou remplacé par un nouveau, ne vaut plus.
    const c = await this.prisma.codeSms.findFirst({ where: { userId: tenant.userId, companyId: tenant.companyId, objet }, orderBy: { envoyeLe: "desc" } });
    if (!c || c.valideLe || c.expireLe <= maintenant) throw validationFailed("SMS code expired", { reason: "code_sms_expire", message: "Ce code n'est plus valable : demande un nouveau code." });
    if (c.essais >= CODE_SMS.essaisMax) throw validationFailed("SMS code locked", { reason: "code_sms_bloque", message: "Trop d'essais : demande un nouveau code." });
    const attendu = Buffer.from(c.codeHash, "hex");
    const recu = Buffer.from(this.hacher(c.id, code), "hex");
    if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) {
      const r = await this.prisma.codeSms.update({ where: { id: c.id }, data: { essais: { increment: 1 } }, select: { essais: true } });
      const restants = Math.max(0, CODE_SMS.essaisMax - r.essais);
      throw validationFailed("Wrong SMS code", { reason: "code_sms_faux", restants, message: restants > 0 ? `Ce n'est pas le bon code. Encore ${restants} essai${restants > 1 ? "s" : ""}.` : "Trop d'essais : demande un nouveau code." });
    }
    // Consommé une seule fois, même si deux validations arrivent au même instant.
    const pris = await this.prisma.codeSms.updateMany({ where: { id: c.id, valideLe: null }, data: { valideLe: maintenant, appareil: this.appareil() } });
    if (pris.count === 0) throw validationFailed("SMS code used", { reason: "code_sms_expire", message: "Ce code a déjà servi : demande un nouveau code." });
    await this.prisma.company.update({ where: { id: tenant.companyId }, data: { telephoneVerifie: c.telephone, telephoneVerifieLe: maintenant, ...(objet === "telephone" ? { phone: `0${c.telephone.slice(3)}` } : {}) } });
    return c.telephone;
  }
}
