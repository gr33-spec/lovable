import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { DomainError } from "../errors/domain-error.js";
import { emailConfirmeExige, PHRASE_EMAIL_A_CONFIRMER } from "../cycle/apres-confirmation-email.js";

/**
 * RIEN NE PART CHEZ UN NÉGOCE NI CHEZ UN CLIENT TANT QUE L'E-MAIL DE L'ARTISAN N'EST PAS CONFIRMÉ (Greg, 26 décembre 2026).
 * RÈGLE CHANGÉE : avant, un compte à l'adresse jamais vérifiée pouvait écrire à n'importe qui. L'envoi d'une demande de prix,
 * lui, n'est pas refusé sec : il attend (`EnvoisEnAttente`).
 */
@Injectable()
export class EmailConfirmeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: { emailVerified: boolean } }>();
    if (user && !user.emailVerified && emailConfirmeExige()) throw new DomainError("forbidden", "Email not confirmed", { reason: "email_non_confirme", phrase: PHRASE_EMAIL_A_CONFIRMER });
    return true;
  }
}
