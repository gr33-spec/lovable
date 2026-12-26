import { randomBytes } from "node:crypto";
import {
  codeFondateurLu,
  DUREE_CODE_FONDATEUR_DEFAUT,
  ESSAIS_CODE_FONDATEUR_PAR_JOUR,
  estDureeCodeFondateur,
  finPeriodeOfferte,
  genererCodeFondateur,
  messageCodeFondateur,
  PHRASES_CODE_FONDATEUR,
  phraseCodeFondateur,
} from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { StripeClient } from "./stripe.port.js";

/** Un code tel que l'admin le voit dans la liste « Codes fondateurs ». */
export interface CodeFondateurVue {
  id: string;
  code: string;
  mois: number;
  pourQui: string | null;
  creeLe: string;
  /** « pas encore utilisé » | « réservé » (saisi par un compte, paiement pas fini) | « utilisé » | « désactivé ». */
  etat: "libre" | "reserve" | "utilise" | "desactive";
  compte: { id: string; nom: string } | null;
  utiliseLe: string | null;
  offertJusquau: string | null;
  lien: string;
  /** Le message prêt à envoyer (SMS, e-mail, partage), avec la bonne durée. */
  message: string;
}

type Ligne = Awaited<ReturnType<PrismaService["codeFondateur"]["findFirstOrThrow"]>>;

/**
 * CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026 ; RÈGLE CHANGÉE : avant, un code commun « FONDATEUR », 6 mois
 * offerts puis 30 % à vie). Un code par couvreur, créé dans l'admin : X mois de Pro offerts (1, 3, 6 ou 12), puis 19,90 € HT
 * par mois garanti. Stripe tient la période et démarre le prélèvement seul (un code promotionnel limité à UNE utilisation,
 * sur un coupon « 100 % pendant X mois ») ; Mobiiz garde le code, son destinataire (pense-bête) et son état.
 *
 * Un seul compte : le premier compte qui saisit un code le réserve ; un autre compte lit « déjà utilisé ». Anti-devinette :
 * les essais ratés d'un compte sont comptés (10 par 24 heures), en plus du frein par appareil sur la route. Un code n'est
 * jamais écrit dans une page publique : le lien `/code/MBZ-…` ne fait que le garder le temps de l'inscription.
 */
export class CodesFondateursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly stripe: StripeClient | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Stripe est-il le moyen de paiement (site de test, production) ? Sinon le paiement simulé tient la période offerte. */
  private get viaStripe(): boolean {
    return this.config.abonnement.paiement === "stripe" && !!this.stripe;
  }

  /** Le lien magique d'un code : l'adresse du site, toujours, jamais une adresse inventée. */
  lien(code: string): string {
    return `${this.config.webAppUrl.replace(/\/$/, "")}/code/${code}`;
  }

  private vue(l: Ligne, noms: Map<string, string>): CodeFondateurVue {
    const compteId = l.utiliseParCompanyId ?? l.reserveParCompanyId;
    return {
      id: l.id,
      code: l.code,
      mois: l.mois,
      pourQui: l.pourQui,
      creeLe: l.creeLe.toISOString(),
      etat: l.utiliseLe ? "utilise" : l.desactiveLe ? "desactive" : l.reserveParCompanyId ? "reserve" : "libre",
      compte: compteId ? { id: compteId, nom: noms.get(compteId) || "Compte sans nom" } : null,
      utiliseLe: l.utiliseLe?.toISOString() ?? null,
      offertJusquau: l.offertJusquau?.toISOString() ?? null,
      lien: this.lien(l.code),
      message: messageCodeFondateur({ code: l.code, mois: l.mois, lien: this.lien(l.code) }),
    };
  }

  async lister(): Promise<{ codes: CodeFondateurVue[]; durees: readonly number[]; dureeDefaut: number }> {
    const lignes = await this.prisma.codeFondateur.findMany({ orderBy: { creeLe: "desc" }, take: 500 });
    const ids = [...new Set(lignes.flatMap((l) => [l.utiliseParCompanyId, l.reserveParCompanyId]).filter((x): x is string => !!x))];
    const noms = new Map((await this.prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
    return { codes: lignes.map((l) => this.vue(l, noms)), durees: [1, 3, 6, 12], dureeDefaut: DUREE_CODE_FONDATEUR_DEFAUT };
  }

  /** « Créer un code » : un code neuf, chez Stripe d'abord (s'il échoue, rien n'est gardé), puis chez Mobiiz ; et le message prêt. */
  async creer(c: { mois: unknown; pourQui?: string | null; par: string }): Promise<{ code: CodeFondateurVue; message: string }> {
    const mois = c.mois === undefined ? DUREE_CODE_FONDATEUR_DEFAUT : c.mois;
    if (!estDureeCodeFondateur(mois)) throw validationFailed("Bad duration", { reason: "duree_code", phrase: "Choisis 1, 3, 6 ou 12 mois." });
    const pourQui = c.pourQui?.trim().slice(0, 80) || null;
    for (let essai = 0; essai < 5; essai++) {
      const code = genererCodeFondateur((n) => randomBytes(n));
      if (await this.prisma.codeFondateur.findUnique({ where: { code }, select: { id: true } })) continue;
      const stripePromoId = this.viaStripe && this.stripe!.creerCodePromo ? await this.stripe!.creerCodePromo({ code, mois }) : null;
      const l = await this.prisma.codeFondateur.create({ data: { code, mois, pourQui, creePar: c.par, stripePromoId } });
      const vue = this.vue(l, new Map());
      return { code: vue, message: vue.message };
    }
    throw new Error("codes fondateurs : aucun code libre en 5 tirages");
  }

  /** « Désactiver » : seulement un code pas encore utilisé ; chez Stripe aussi (plus aucun paiement ne peut le prendre). */
  async desactiver(id: string): Promise<CodeFondateurVue> {
    const l = await this.prisma.codeFondateur.findUnique({ where: { id } });
    if (!l) throw notFound("Code");
    if (l.utiliseLe) throw validationFailed("Code already used", { reason: "code_utilise", phrase: "Ce code a déjà été utilisé : il ne se désactive plus." });
    if (l.stripePromoId && this.viaStripe && this.stripe!.desactiverCodePromo) await this.stripe!.desactiverCodePromo(l.stripePromoId);
    const d = l.desactiveLe ? l : await this.prisma.codeFondateur.update({ where: { id }, data: { desactiveLe: this.now() } });
    return this.vue(d, new Map());
  }

  /** Les essais ratés d'un compte sur 24 heures (anti-devinette). */
  private async essaisRates(companyId: string): Promise<number> {
    return this.prisma.evenementAbonnement.count({ where: { companyId, type: "code_refuse", createdAt: { gte: new Date(this.now().getTime() - 24 * 3600_000) } } });
  }
  private async noterEssaiRate(companyId: string) {
    await this.prisma.evenementAbonnement.create({ data: { companyId, type: "code_refuse", source: "artisan" } }).catch(() => undefined);
  }

  /**
   * Un code saisi (lien magique ou « J'ai un code ») : vérifié, puis RÉSERVÉ à ce compte. Rend la durée et la phrase
   * (« 3 mois offerts, puis 19,90 € HT/mois à vie »). Toute erreur dit une phrase simple ; jamais pourquoi un code inconnu
   * est inconnu.
   */
  async verifier(companyId: string, saisi: unknown): Promise<{ code: string; mois: number; phrase: string }> {
    const a = await this.prisma.abonnement.findUnique({ where: { companyId }, select: { statut: true, periodeFin: true } });
    if (a?.statut === "actif" && a.periodeFin && a.periodeFin > this.now()) throw validationFailed("Already subscribed", { reason: "deja_abonne", phrase: PHRASES_CODE_FONDATEUR.dejaAbonne });
    if ((await this.essaisRates(companyId)) >= ESSAIS_CODE_FONDATEUR_PAR_JOUR) throw validationFailed("Too many tries", { reason: "code_trop_d_essais", phrase: PHRASES_CODE_FONDATEUR.tropDEssais });
    const code = codeFondateurLu(saisi);
    const l = code ? await this.prisma.codeFondateur.findUnique({ where: { code } }) : null;
    if (!l) {
      await this.noterEssaiRate(companyId);
      throw validationFailed("Unknown code", { reason: "code_inconnu", phrase: PHRASES_CODE_FONDATEUR.inconnu });
    }
    const aMoi = (l.utiliseParCompanyId ?? l.reserveParCompanyId) === companyId;
    if (l.desactiveLe || l.utiliseLe || (l.reserveParCompanyId && !aMoi)) {
      await this.noterEssaiRate(companyId);
      throw validationFailed("Code already used", { reason: "code_deja_utilise", phrase: PHRASES_CODE_FONDATEUR.dejaUtilise });
    }
    if (!l.reserveParCompanyId) {
      // Réservé à ce compte d'un seul tenant : deux comptes qui saisissent le même code au même instant, un seul l'a.
      const r = await this.prisma.codeFondateur.updateMany({ where: { id: l.id, reserveParCompanyId: null, desactiveLe: null, utiliseLe: null }, data: { reserveParCompanyId: companyId, reserveLe: this.now() } });
      if (r.count === 0) throw validationFailed("Code already used", { reason: "code_deja_utilise", phrase: PHRASES_CODE_FONDATEUR.dejaUtilise });
    }
    return { code: l.code, mois: l.mois, phrase: phraseCodeFondateur(l.mois) };
  }

  /** Au moment de payer : le code de ce compte (réservé, ni utilisé ni désactivé), avec son identifiant Stripe. */
  async pourPaiement(companyId: string, saisi: unknown): Promise<{ code: string; mois: number; stripePromoId: string | null }> {
    await this.verifier(companyId, saisi);
    const l = await this.prisma.codeFondateur.findUniqueOrThrow({ where: { code: codeFondateurLu(saisi)! } });
    if (this.viaStripe && !l.stripePromoId) throw validationFailed("Code not ready", { reason: "code_inconnu", phrase: PHRASES_CODE_FONDATEUR.inconnu });
    return { code: l.code, mois: l.mois, stripePromoId: l.stripePromoId };
  }

  /** Le paiement est fait (Checkout terminé, ou paiement simulé) : le code est utilisé par ce compte, pour de bon. */
  async marquerUtilise(companyId: string, code: string, debut = this.now()): Promise<Date | null> {
    const l = await this.prisma.codeFondateur.findUnique({ where: { code } });
    if (!l) return null;
    if (l.utiliseLe) return l.utiliseParCompanyId === companyId ? l.offertJusquau : null;
    const offertJusquau = finPeriodeOfferte(debut, l.mois);
    await this.prisma.codeFondateur.update({ where: { id: l.id }, data: { utiliseParCompanyId: companyId, utiliseLe: debut, offertJusquau, reserveParCompanyId: l.reserveParCompanyId ?? companyId } });
    await this.prisma.abonnement.updateMany({ where: { companyId }, data: { codePromo: code } });
    return offertJusquau;
  }

  /** « Mon abonnement » : « Offert jusqu'au [date], puis 19,90 € HT/mois » tant que la période offerte court. */
  async offertPour(companyId: string, maintenant = this.now()): Promise<{ code: string; jusquau: Date } | null> {
    const l = await this.prisma.codeFondateur.findFirst({ where: { utiliseParCompanyId: companyId, offertJusquau: { gt: maintenant } }, orderBy: { utiliseLe: "desc" } });
    return l?.offertJusquau ? { code: l.code, jusquau: l.offertJusquau } : null;
  }
}
