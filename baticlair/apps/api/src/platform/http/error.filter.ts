import type { PrismaService } from "../database/prisma.service.js";
import { entrepriseDuCompte, lienFicheArtisan, noterErreurArtisan } from "../support/erreurs-artisan.js";
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { Response } from "express";
import { ZodError } from "zod";
import { DomainError, type ErrorCode } from "../errors/domain-error.js";
import { NO_ALERTS, type Alerter } from "../alerts/alerter.js";
import type { AppLogger } from "../logging/logger.js";
import { currentRequestContext, toSupportId } from "../logging/request-context.js";

const STATUS: Record<ErrorCode, number> = {
  validation_failed: 400,
  company_selection_required: 400,
  unauthenticated: 401,
  forbidden: 403,
  onboarding_required: 403,
  not_found: 404,
  conflict: 409,
  request_in_progress: 409,
  payload_too_large: 413,
  too_many_requests: 429,
  unreadable_document: 422,
  no_referential: 422,
  analysis_quota_reached: 402,
  plan_limit_reached: 402,
  abonnement_requis: 402,
  ai_unavailable: 503,
  analysis_failed: 502,
  email_not_sent: 502,
  internal_error: 500,
};

const FROM_HTTP_STATUS: Record<number, ErrorCode> = {
  400: "validation_failed",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  415: "validation_failed",
  429: "too_many_requests",
};

/** Codes pour lesquels une nouvelle tentative a une chance d'aboutir. */
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(["internal_error", "request_in_progress", "too_many_requests", "email_not_sent"]);

/** Erreurs HTTP levées hors de NestJS (ex. parseur de corps : trop gros, JSON invalide). */
function httpStatusOf(exception: unknown): number | undefined {
  if (typeof exception !== "object" || exception === null) return undefined;
  const e = exception as { status?: unknown; statusCode?: unknown };
  const status = typeof e.status === "number" ? e.status : e.statusCode;
  return typeof status === "number" && status >= 400 && status < 500 ? status : undefined;
}

/**
 * Format d'erreur unique de l'API :
 * `{ error: { code, message, supportId, retryable, details? } }`.
 * Une erreur inattendue n'expose jamais sa cause au client.
 */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(
    private readonly logger: AppLogger,
    private readonly alerter: Alerter = NO_ALERTS,
    /** Greg, 9 décembre 2026 : une erreur serveur est rattachée à l'artisan connecté, avec le lien vers sa fiche. */
    private readonly support: { prisma: PrismaService; webAppUrl: string } | null = null,
  ) {}

  /** L'erreur notée sur la fiche de l'artisan, puis l'alerte avec le lien ; une panne ici n'empêche jamais l'alerte. */
  private async rattacher(userId: string, companyId: string | null, code: string, route: string, texte: string): Promise<void> {
    const { prisma, webAppUrl } = this.support!;
    const entreprise = await (companyId ? Promise.resolve(companyId) : entrepriseDuCompte(prisma, userId)).catch(() => null);
    if (entreprise) await noterErreurArtisan(prisma, { companyId: entreprise, userId, sorte: "serveur", page: route, message: code, cle: `${code} ${route}` }).catch((err: unknown) => this.logger.warn({ err }, "erreur serveur non notée"));
    this.alerter.alert("server_error", entreprise ? `${texte}\nFiche de l'artisan : ${lienFicheArtisan(webAppUrl, entreprise)}` : texte, { cle: `${code} ${route}` });
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = currentRequestContext()?.requestId ?? "unknown";

    let code: ErrorCode = "internal_error";
    let message = "Unexpected error";
    let details: unknown;

    if (exception instanceof DomainError) {
      ({ code, message, details } = exception);
    } else if (exception instanceof ZodError) {
      code = "validation_failed";
      message = "Invalid request";
      details = exception.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    } else if (exception instanceof HttpException) {
      code = FROM_HTTP_STATUS[exception.getStatus()] ?? "internal_error";
      message = exception.message;
    } else if (httpStatusOf(exception) !== undefined) {
      code = FROM_HTTP_STATUS[httpStatusOf(exception)!] ?? "validation_failed";
      message = code === "payload_too_large" ? "Request body too large" : "Invalid request";
    }

    const status = STATUS[code];
    if (status >= 500) {
      this.logger.error({ err: exception }, "unhandled error");
      // Le code support suffit pour retrouver l'erreur dans le journal ; rien du client dans l'alerte.
      const req = host.switchToHttp().getRequest<{ method?: string; route?: { path?: string }; user?: { userId?: string }; tenant?: { companyId?: string } }>();
      const route = `${req.method ?? "?"} ${req.route?.path ?? "?"}`;
      const texte = `${code} sur ${route} (code support ${toSupportId(requestId)}).`;
      // Deux erreurs identiques (même code, même route) ne font qu'une alerte par heure, jamais une par requête.
      if (!this.support || !req.user?.userId) this.alerter.alert("server_error", texte, { cle: `${code} ${route}` });
      else void this.rattacher(req.user.userId, req.tenant?.companyId ?? null, code, route, texte);
    }

    res.status(status).json({
      error: {
        code,
        message,
        supportId: toSupportId(requestId),
        retryable: RETRYABLE.has(code),
        ...(details !== undefined ? { details } : {}),
      },
    });
  }
}
