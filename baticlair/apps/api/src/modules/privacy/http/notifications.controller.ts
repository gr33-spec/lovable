import { Body, Controller, Get, HttpCode, Inject, Post } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import type { PushSender } from "../../../platform/push/push.port.js";
import { PUSH_SENDER } from "../../../platform/tokens.js";

/** L'abonnement tel que le navigateur le donne (`PushSubscription.toJSON()`). */
const pushBody = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "https obligatoire"),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});

/**
 * Les notifications du téléphone (Web Push) : la clé publique et l'abonnement de CET appareil. RÈGLE CHANGÉE (Greg,
 * 9 décembre 2026) : l'ancien interrupteur « Activer les notifications » et son invitation après le premier envoi (un
 * simple drapeau, qui ne branchait pas le téléphone) sont supprimés ; Profil › Notifications › « Sur ce téléphone » et la
 * question « Être prévenu des groupés ? » abonnent vraiment l'appareil.
 */
@Controller("v1/me/notifications")
export class NotificationsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
  ) {}

  /** §48 : la clé publique pour s'abonner aux notifications du serveur (« je te préviens quand c'est prêt »). */
  @Get("push-key")
  pushKey() {
    return { publicKey: this.push.publicKey };
  }

  /**
   * L'abonnement de CET appareil : le serveur prévient quand la lecture ou le calcul finit, même application fermée.
   * Un appareil passé à une autre personne change de propriétaire.
   */
  @Post("push")
  @HttpCode(200)
  async subscribe(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(pushBody)) body: z.infer<typeof pushBody>) {
    const data = { userId: user.userId, p256dh: body.keys.p256dh, auth: body.keys.auth };
    await this.prisma.pushSubscription.upsert({ where: { endpoint: body.endpoint }, create: { endpoint: body.endpoint, ...data }, update: data });
    return { subscribed: true };
  }
}
