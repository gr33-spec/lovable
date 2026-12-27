import { createHash } from "node:crypto";
import { debutDuMoisAParis, phraseDeTousLesJours } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { VeilleBudgetIa } from "../../../platform/reglages/veille-budget-ia.js";
import { creditIa } from "../../../platform/ai/credit-ia.js";
import { CoutsIa } from "../../../platform/couts-ia/couts-ia.js";

/**
 * LA VOIX NATURELLE DE MOBIIZ (Greg, 23 décembre 2026 : « ça fait une voix de robot » ; « Ok pour OpenAI ») : la phrase
 * que Mobiiz dit dans la conversation à voix haute est lue par la voix d'OpenAI (`tts-1`, 15 $ le million de caractères,
 * page du modèle lue le 23 décembre 2026). Seul le texte de Mobiiz part chez OpenAI, jamais ce que dit l'artisan.
 * Garde-fous : un plafond par mois (`VOIX_PLAFOND_EUR`, 10 € par défaut, mois de Paris) et le budget IA du jour ; au-delà,
 * sans clé ou en panne, l'écran reprend la voix du téléphone (rien ne casse).
 */
export const TACHE_VOIX = "voix";
export const MODELE_VOIX = "tts-1";
/** Le petit « Ok. » de la conversation : la même voix qu'elle (27 décembre 2026), que `tts-1` n'a pas. Compté au même tarif, arrondi au-dessus. */
export const MODELE_VOIX_CONVERSATION = "gpt-4o-mini-tts";
const TON_DE_COLLEGUE = "Un collègue couvreur au téléphone : naturel, vif, bref.";
/** 15 $ le million de caractères = 15 micro-dollars par caractère. */
export const MICRO_USD_PAR_CARACTERE = 15;
export const VOIX_PAR_DEFAUT = "nova";
export const TEXTE_MAX = 600;
/** Une vingtaine de Mo au plus en base. */
export const SONS_GARDES = 150;

/** Le strict nécessaire de `fetch` (typé ici : la compilation de l'hébergeur ne connaît pas le `Response` du navigateur). */
export type LireHttp = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer>; body?: unknown }>;

export type ResultatVoix = { ok: true; audio: Buffer } | { ok: false; raison: "coupee" | "plafond" | "panne" };

export class VoixService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly veille: Pick<VeilleBudgetIa, "autorise" | "oublier">,
    private readonly usdToEur: number,
    private readonly env: { cle?: string; plafondEur: number; voix: string; voixConversation?: string; /** Banc vocal seulement : un relais à la place d'OpenAI (jamais en production). */ serveur?: string },
    private readonly lire: LireHttp = fetch as unknown as LireHttp,
    private readonly now: () => Date = () => new Date(),
    /** Ce compte peut-il faire parler Mobiiz (e-mail pas confirmé : ses garde-fous, `DroitsService.refusSansEmail`) ? */
    private readonly permis: (companyId: string, userId: string | null) => Promise<boolean> = async () => true,
  ) {}

  /**
   * LES DROITS D'UNE PHRASE, RELUS TOUTES LES 20 SECONDES PAR COMPTE (vitesse, 27 décembre 2026) : trois lectures en base avant chaque
   * phrase retardaient sa voix ; une phrase coûte moins d'un dixième de centime, les plafonds se relisent assez souvent.
   */
  private droits = new Map<string, { le: number; restant: number }>();
  private async autorise(companyId: string, userId: string | null, cout: number): Promise<boolean> {
    const t = Date.now();
    const d = this.droits.get(companyId);
    if (d && t - d.le < 20_000 && d.restant > cout) {
      d.restant -= cout;
      return true;
    }
    const [depense, veille, permis, vide] = await Promise.all([this.depenseDuMois(), this.veille.autorise(TACHE_VOIX), this.permis(companyId, userId).catch(() => false), creditIa.epuise("openai")]);
    const ok = depense + cout <= this.env.plafondEur && veille && permis && !vide;
    if (this.droits.size > 500) this.droits.clear();
    if (ok) this.droits.set(companyId, { le: t, restant: Math.min(0.05, this.env.plafondEur - depense - cout) });
    else this.droits.delete(companyId);
    return ok;
  }

  get allumee(): boolean {
    return !!this.env.cle && this.env.plafondEur > 0;
  }

  /** Les euros de voix dépensés ce mois-ci (Paris). */
  async depenseDuMois(): Promise<number> {
    const agg = await this.prisma.aiExecution.aggregate({ where: { task: TACHE_VOIX, createdAt: { gte: debutDuMoisAParis(this.now()) } }, _sum: { costMicroUsd: true } });
    return new CoutsIa(this.prisma, this.usdToEur).eur(agg._sum.costMicroUsd);
  }

  /**
   * UNE PHRASE DE LA CONVERSATION, AU FIL DE L'EAU (Greg, 27 décembre 2026) : le texte de Mobiiz et lui seul, en PCM 24 kHz ; le premier
   * morceau part au téléphone dès qu'il est fabriqué. Mêmes plafonds, même journal que `dire`.
   */
  async phrase(companyId: string, userId: string | null, texte: string, suite: (morceau: Uint8Array) => void): Promise<{ ok: true } | { ok: false; raison: "coupee" | "plafond" | "panne" }> {
    const phrase = texte.trim().slice(0, TEXTE_MAX);
    if (!this.allumee || !phrase) return { ok: false, raison: "coupee" };
    const cout = new CoutsIa(this.prisma, this.usdToEur).eur(phrase.length * MICRO_USD_PAR_CARACTERE);
    if (!(await this.autorise(companyId, userId, cout))) return { ok: false, raison: "plafond" };
    const debut = Date.now();
    let recus = 0;
    const cle = phraseDeTousLesJours(phrase) ? createHash("sha256").update(JSON.stringify([MODELE_VOIX_CONVERSATION, this.env.voixConversation ?? this.env.voix, TON_DE_COLLEGUE, phrase])).digest("hex") : null;
    const garde = cle ? await this.sonGarde(cle) : null;
    if (garde) {
      suite(garde);
      return { ok: true };
    }
    const morceaux: Uint8Array[] = [];
    let entiere = false;
    try {
      const r = await this.lire(`${this.env.serveur ?? "https://api.openai.com"}/v1/audio/speech`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.cle}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODELE_VOIX_CONVERSATION, voice: this.env.voixConversation ?? this.env.voix, input: phrase, response_format: "pcm", instructions: TON_DE_COLLEGUE }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) await this.refus(r);
      if (r.ok && r.body)
        for await (const m of r.body as unknown as AsyncIterable<Uint8Array>) {
          recus += m.length;
          if (cle) morceaux.push(m);
          suite(m);
        }
      entiere = recus > 0;
    } catch {
      // coupé en route : ce qui est parti est dit
    }
    await Promise.all([this.noter(companyId, userId, MODELE_VOIX_CONVERSATION, phrase, recus > 0, debut), cle && entiere ? this.garderLeSon(cle, Buffer.concat(morceaux)) : null]);
    return recus > 0 ? { ok: true } : { ok: false, raison: "panne" };
  }

  /**
   * LE SON DES PHRASES DE TOUS LES JOURS (vitesse, 27 décembre 2026 : fabriquer une voix prend près d'une seconde, parfois quatre) : les
   * questions de Mobiiz et « Voilà ta liste. » sont fabriquées une fois, puis partent tout de suite, pour tout le monde. RÈGLE CHANGÉE :
   * avant, chaque phrase était refaite à chaque fois (gardée seulement sur le téléphone qui l'avait déjà entendue).
   */
  private sons = new Map<string, Buffer>();
  private async sonGarde(cle: string): Promise<Buffer | null> {
    const deja = this.sons.get(cle);
    if (deja) return deja;
    const l = await (async () => this.prisma.voixPhrase.findUnique({ where: { cle }, select: { son: true } }))().catch(() => null);
    if (!l) return null;
    const son = Buffer.from(l.son);
    if (this.sons.size >= 60) this.sons.delete(this.sons.keys().next().value!);
    this.sons.set(cle, son);
    return son;
  }
  private async garderLeSon(cle: string, son: Buffer): Promise<void> {
    try {
      if (son.length > 600_000 || (await this.prisma.voixPhrase.count()) >= SONS_GARDES) return;
      await this.prisma.voixPhrase.upsert({ where: { cle }, create: { cle, son: new Uint8Array(son) }, update: {} });
    } catch {
      // la phrase est dite, c'est l'essentiel
    }
  }

  async dire(companyId: string, userId: string | null, texte: string, conversation = false): Promise<ResultatVoix> {
    const phrase = texte.trim().slice(0, TEXTE_MAX);
    if (!this.allumee || !phrase) return { ok: false, raison: "coupee" };
    const cout = new CoutsIa(this.prisma, this.usdToEur).eur(phrase.length * MICRO_USD_PAR_CARACTERE);
    if (!(await this.autorise(companyId, userId, cout))) return { ok: false, raison: "plafond" };
    const modele = conversation ? MODELE_VOIX_CONVERSATION : MODELE_VOIX;
    const debut = Date.now();
    let audio: Buffer | null = null;
    try {
      const r = await this.lire("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.cle}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: modele, voice: conversation ? (this.env.voixConversation ?? this.env.voix) : this.env.voix, input: phrase, response_format: "mp3", ...(conversation ? { instructions: TON_DE_COLLEGUE } : {}) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) audio = Buffer.from(await r.arrayBuffer());
      else await this.refus(r);
    } catch {
      audio = null;
    }
    await this.noter(companyId, userId, modele, phrase, !!audio, debut);
    return audio && audio.length > 0 ? { ok: true, audio } : { ok: false, raison: "panne" };
  }

  /** Le compte OpenAI est vide : l'admin est prévenu, la voix du téléphone prend le relais (`credit-ia.ts`). */
  private async refus(r: { arrayBuffer(): Promise<ArrayBuffer> }) {
    const motif = Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))).toString("utf8").slice(0, 300);
    if (await creditIa.noter("openai", motif)) this.droits.clear();
  }

  private async noter(companyId: string, userId: string | null, modele: string, phrase: string, dite: boolean, debut: number) {
    await this.prisma.aiExecution
      .create({
        data: {
          companyId, userId, task: TACHE_VOIX, route: "text", provider: "openai", model: modele, promptId: "voix", promptVersion: 1,
          inputTokens: phrase.length, costMicroUsd: BigInt(dite ? phrase.length * MICRO_USD_PAR_CARACTERE : 0), priceTableVersion: "openai-tts-2026-12",
          status: dite ? "success" : "provider_error", errorCode: dite ? null : "voix_panne", durationMs: Date.now() - debut,
        },
      })
      .catch(() => undefined);
    this.veille.oublier();
  }
}
