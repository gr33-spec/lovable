import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { LecteurEmailRecu } from "../../../platform/email/contact-entrant.js";
import { forbidden, notFound } from "../../../platform/errors/domain-error.js";
import { exigerDeuxFacteurs } from "../../../platform/http/deux-facteurs.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG, EMAIL_RECU } from "../../../platform/tokens.js";
import { JournalEntrants } from "../../../platform/email/journal-entrants.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { ReponsesRecuesService } from "../application/reponses-recues.service.js";

const rattacherBody = z.object({ adresse: z.string().trim().min(3).max(120) });
/** Le motif d'une ouverture (Greg, 19 décembre 2026) : obligatoire, noté au journal de l'admin. */
const lireBody = z.object({ motif: z.string().trim().min(3).max(160) });
const TEXTE_MAX = 20_000;

/**
 * Correction après test de Greg (30 octobre 2026) : les e-mails reçus sur une adresse Mobiiz que personne n'a, mis de
 * côté ; l'admin les lit et les rattache à l'entreprise d'une adresse. Réservé aux `GROUPE_ADMINS`, code à 6 chiffres.
 */
@Controller("v1/admin/emails-mis-de-cote")
@UseGuards(TenantGuard)
export class AdminEmailsController {
  constructor(
    @Inject(ReponsesRecuesService) private readonly recus: ReponsesRecuesService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(EMAIL_RECU) private readonly lecteur: LecteurEmailRecu,
    @Inject(JournalEntrants) private readonly journal: JournalEntrants,
  ) {}

  private async garde(tenant: TenantContext): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { email: true } });
    if (!user || !this.config.groupe.admins.includes(user.email.toLowerCase())) throw forbidden("Reserved to admins");
    await exigerDeuxFacteurs(this.prisma, tenant.userId);
    return user.email;
  }

  @Get()
  async lister(@Tenant() tenant: TenantContext) {
    await this.garde(tenant);
    return { items: await this.recus.misDeCote() };
  }

  /**
   * Les e-mails bloqués (Greg, 22 novembre 2026) : tout message jugé suspect sur contact@ ou une adresse Mobiiz, avec sa
   * raison (DMARC, SPF et DKIM, usurpation de Mobiiz, pièce jointe dangereuse). Rien n'est supprimé en silence.
   */
  @Get("bloques")
  async bloques(@Tenant() tenant: TenantContext) {
    const email = await this.garde(tenant);
    await this.prisma.journalAdmin.create({ data: { userId: tenant.userId, email, action: "emails:bloques", cible: "liste" } });
    return { items: await this.journal.suspects() };
  }

  /**
   * LIRE UN E-MAIL MIS DE CÔTÉ, AVEC UN MOTIF (Greg, 19 décembre 2026, paquet 2 de l'audit). RÈGLE CHANGÉE : avant, la liste
   * montrait le texte de chaque e-mail → elle ne dit que l'expéditeur, l'objet et la date ; le contenu s'ouvre ici, avec un
   * motif (« signalement d'un artisan »…), et chaque ouverture est notée au journal de l'admin : qui, quand, quel e-mail,
   * pourquoi (registre RGPD, ligne 36).
   */
  @Post(":id/lire")
  @HttpCode(200)
  async lire(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(lireBody)) body: z.infer<typeof lireBody>) {
    const email = await this.garde(tenant);
    const r = await this.recus.lireMisDeCote(id);
    await this.prisma.journalAdmin.create({ data: { userId: tenant.userId, email, action: "email:lu", cible: `mis de côté ${id} · motif : ${body.motif}`.slice(0, 200) } });
    return r;
  }

  /** Le contenu d'un e-mail BLOQUÉ, relu chez Resend, aux mêmes conditions (motif obligatoire, ouverture notée). */
  @Post("bloques/:id/lire")
  @HttpCode(200)
  async lireBloque(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(lireBody)) body: z.infer<typeof lireBody>) {
    const email = await this.garde(tenant);
    const { trouve, emailId } = await this.journal.identifiantResend(id);
    if (!trouve) throw notFound("E-mail");
    await this.prisma.journalAdmin.create({ data: { userId: tenant.userId, email, action: "email:lu", cible: `bloqué ${id} · motif : ${body.motif}`.slice(0, 200) } });
    // Une pièce jointe bloquée n'est jamais téléchargée : seulement son nom.
    const lu = emailId ? await this.lecteur.lire(emailId).catch(() => null) : null;
    return { id, texte: lu?.text ? lu.text.slice(0, TEXTE_MAX) : null, pieces: lu ? lu.attachments.map((a) => a.filename) : [], relu: !!lu };
  }

  @Post(":id/rattacher")
  @HttpCode(200)
  async rattacher(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(rattacherBody)) body: z.infer<typeof rattacherBody>) {
    const email = await this.garde(tenant);
    const r = await this.recus.rattacherMisDeCote(id, body.adresse, this.lecteur);
    // Au journal de l'admin, comme ses autres gestes (relecture du 30 octobre 2026).
    await this.prisma.journalAdmin.create({ data: { userId: tenant.userId, email, action: "email:rattache", cible: `${id} → ${body.adresse}`.slice(0, 200) } });
    return r;
  }
}
