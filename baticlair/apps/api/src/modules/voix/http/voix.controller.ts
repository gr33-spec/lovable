import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { z } from "zod";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { TEXTE_MAX, VoixService } from "../application/voix.service.js";
import { ConversationVoixService } from "../application/conversation-voix.js";

const corps = z.object({ texte: z.string().trim().min(1).max(TEXTE_MAX), conversation: z.boolean().default(false) });
const offre = z.object({ sdp: z.string().min(20).max(40_000).startsWith("v=") });
const n = z.number().min(0).max(5_000_000).default(0);
const usage = z.object({ audioEntree: n, audioEntreeCache: n, texteEntree: n, texteEntreeCache: n, audioSortie: n, texteSortie: n, secondesTranscrites: z.number().min(0).max(7200).default(0) });

const echec = z.object({ etape: z.enum(["webrtc", "micro_refuse", "micro", "coupee", "plafond", "panne", "reseau", "canal", "trop_long"]), detail: z.string().max(200).default("") });

/** La voix naturelle de Mobiiz (`VoixService`) : un mp3, ou 204 quand l'écran doit reprendre la voix du téléphone. */
@Controller("v1/voix")
@UseGuards(TenantGuard)
export class VoixController {
  constructor(
    @Inject(VoixService) private readonly voix: VoixService,
    @Inject(ConversationVoixService) private readonly conversation: ConversationVoixService,
  ) {}

  @Get("etat")
  etat() {
    return { allumee: this.voix.allumee, conversation: this.conversation.allumee };
  }

  /** La conversation à voix haute : l'offre WebRTC du téléphone, la réponse d'OpenAI (échangée par le serveur), ou la raison du refus. */
  @Throttle({ default: HOURLY(30) })
  @Post("conversation")
  @HttpCode(200)
  async ouvrir(@Tenant() tenant: TenantContext, @Body(new ZodPipe(offre)) b: z.infer<typeof offre>) {
    const r = await this.conversation.ouvrir(tenant.companyId, b.sdp, tenant.userId ?? null);
    return "sdp" in r ? { sdp: r.sdp, modele: r.modele } : { raison: r.raison };
  }

  /**
   * Pourquoi la conversation ne s'est pas ouverte sur ce téléphone (26 décembre 2026 : l'échec du micro de Safari n'avait
   * laissé aucune trace). Écrit dans les journaux seulement : l'étape, le message du navigateur, jamais ce qui est dit.
   */
  @Throttle({ default: HOURLY(60) })
  @Post("conversation/echec")
  @HttpCode(204)
  echec(@Tenant() tenant: TenantContext, @Body(new ZodPipe(echec)) e: z.infer<typeof echec>) {
    console.warn(`conversation voix pas ouverte (${e.etape}) pour ${tenant.companyId} : ${(e.detail ?? "").replace(/[\r\n]+/g, " ")}`);
  }

  /**
   * Ce que la conversation a consommé (déclaré à chaque réponse), compté dans les plafonds. Seulement pour une conversation
   * ouverte par le serveur pour ce compte (recette de nuit, 25 décembre 2026) : sinon rien n'est compté, et la réponse le
   * dit dans « X-Voix » (toujours 204 : l'écran n'attend rien et ne doit pas s'arrêter pour ça).
   */
  @Throttle({ default: HOURLY(2000) })
  @Post("conversation/usage")
  @HttpCode(204)
  async usage(@Tenant() tenant: TenantContext, @Body(new ZodPipe(usage)) u: z.infer<typeof usage>, @Res({ passthrough: true }) res: Response) {
    const note = await this.conversation.noter(tenant.companyId, tenant.userId ?? null, { audioEntree: u.audioEntree ?? 0, audioEntreeCache: u.audioEntreeCache ?? 0, texteEntree: u.texteEntree ?? 0, texteEntreeCache: u.texteEntreeCache ?? 0, audioSortie: u.audioSortie ?? 0, texteSortie: u.texteSortie ?? 0, secondesTranscrites: u.secondesTranscrites ?? 0 });
    if (note.compte === false) res.setHeader("X-Voix", note.raison);
  }

  /** Une phrase de la conversation, au fil de l'eau (PCM 24 kHz) ; 204 : l'écran reprend une autre voix. */
  @Throttle({ default: HOURLY(1500) })
  @Post("phrase")
  async phrase(@Tenant() tenant: TenantContext, @Body(new ZodPipe(corps)) b: z.infer<typeof corps>, @Res() res: Response) {
    const r = await this.voix.phrase(tenant.companyId, tenant.userId, b.texte ?? "", (m) => {
      if (!res.headersSent) {
        res.status(200).setHeader("Content-Type", "application/octet-stream");
        res.setHeader("Cache-Control", "no-store, no-transform");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders();
      }
      if (!res.writableEnded) res.write(m);
    });
    if (!res.headersSent) {
      if ("raison" in r) res.setHeader("X-Voix", r.raison);
      res.status(204);
    }
    res.end();
  }

  @Throttle({ default: HOURLY(300) })
  @Post()
  async dire(@Tenant() tenant: TenantContext, @Body(new ZodPipe(corps)) b: z.infer<typeof corps>, @Res() res: Response) {
    const r = await this.voix.dire(tenant.companyId, tenant.userId, b.texte ?? "", b.conversation ?? false);
    if (!("audio" in r)) {
      res.setHeader("X-Voix", r.raison);
      res.status(204).end();
      return;
    }
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.send(r.audio);
  }
}
