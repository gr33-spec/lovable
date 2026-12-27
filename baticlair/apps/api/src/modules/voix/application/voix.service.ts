import { debutDuMoisAParis } from "@baticlair/domain";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { VeilleBudgetIa } from "../../../platform/reglages/veille-budget-ia.js";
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
/** 15 $ le million de caractères = 15 micro-dollars par caractère. */
export const MICRO_USD_PAR_CARACTERE = 15;
export const VOIX_PAR_DEFAUT = "nova";
export const TEXTE_MAX = 600;

/** Le strict nécessaire de `fetch` (typé ici : la compilation de l'hébergeur ne connaît pas le `Response` du navigateur). */
export type LireHttp = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;

export type ResultatVoix = { ok: true; audio: Buffer } | { ok: false; raison: "coupee" | "plafond" | "panne" };

export class VoixService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly veille: Pick<VeilleBudgetIa, "autorise" | "oublier">,
    private readonly usdToEur: number,
    private readonly env: { cle?: string; plafondEur: number; voix: string; voixConversation?: string },
    private readonly lire: LireHttp = fetch as unknown as LireHttp,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get allumee(): boolean {
    return !!this.env.cle && this.env.plafondEur > 0;
  }

  /** Les euros de voix dépensés ce mois-ci (Paris). */
  async depenseDuMois(): Promise<number> {
    const agg = await this.prisma.aiExecution.aggregate({ where: { task: TACHE_VOIX, createdAt: { gte: debutDuMoisAParis(this.now()) } }, _sum: { costMicroUsd: true } });
    return new CoutsIa(this.prisma, this.usdToEur).eur(agg._sum.costMicroUsd);
  }

  async dire(companyId: string, userId: string | null, texte: string, conversation = false): Promise<ResultatVoix> {
    const phrase = texte.trim().slice(0, TEXTE_MAX);
    if (!this.allumee || !phrase) return { ok: false, raison: "coupee" };
    const cout = new CoutsIa(this.prisma, this.usdToEur).eur(phrase.length * MICRO_USD_PAR_CARACTERE);
    if ((await this.depenseDuMois()) + cout > this.env.plafondEur) return { ok: false, raison: "plafond" };
    if (!(await this.veille.autorise(TACHE_VOIX))) return { ok: false, raison: "plafond" };
    const modele = conversation ? MODELE_VOIX_CONVERSATION : MODELE_VOIX;
    const debut = Date.now();
    let audio: Buffer | null = null;
    try {
      const r = await this.lire("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.env.cle}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: modele, voice: conversation ? (this.env.voixConversation ?? this.env.voix) : this.env.voix, input: phrase, response_format: "mp3", ...(conversation ? { instructions: "Un collègue couvreur au téléphone : naturel, vif, bref." } : {}) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) audio = Buffer.from(await r.arrayBuffer());
    } catch {
      audio = null;
    }
    await this.prisma.aiExecution
      .create({
        data: {
          companyId, userId, task: TACHE_VOIX, route: "text", provider: "openai", model: modele, promptId: "voix", promptVersion: 1,
          inputTokens: phrase.length, costMicroUsd: BigInt(audio ? phrase.length * MICRO_USD_PAR_CARACTERE : 0), priceTableVersion: "openai-tts-2026-12",
          status: audio ? "success" : "provider_error", errorCode: audio ? null : "voix_panne", durationMs: Date.now() - debut,
        },
      })
      .catch(() => undefined);
    this.veille.oublier();
    return audio && audio.length > 0 ? { ok: true, audio } : { ok: false, raison: "panne" };
  }
}
