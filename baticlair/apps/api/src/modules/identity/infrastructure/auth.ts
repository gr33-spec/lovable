import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { haveIBeenPwned } from "better-auth/plugins/haveibeenpwned";
import { captcha } from "better-auth/plugins";
import type { ApresConfirmationEmail } from "../../../platform/cycle/apres-confirmation-email.js";
import { ENDPOINTS_TURNSTILE } from "../../../platform/http/turnstile.js";
import { PREVIEW_ORIGIN_JOKER, type AppConfig } from "../../../platform/config/config.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../../platform/email/email.port.js";
import { changementDemandeEmail, nouvelleAdresseEmail, resetPasswordEmail, verificationEmail } from "./emails.js";
import { NOM_APP } from "@baticlair/domain";
import { Logger } from "@nestjs/common";

const journal = new Logger("Securite");

export const AUTH_BASE_PATH = "/v1/auth";
export const PHRASE_COMPTE_SUSPENDU = "Ton compte est suspendu. Écris à contact@mobiiz.fr pour en parler.";

/**
 * Instance Better Auth (ADR-0007). Elle ne sort pas du module identity :
 * le reste de l'application ne connaît que `AuthenticatedUser`.
 *
 * Décision produit PD-015 : la vérification de l'e-mail n'empêche pas de
 * commencer à utiliser le produit ; elle sera exigée avant tout envoi vers
 * des tiers (demandes de prix aux fournisseurs).
 */
/** La clé du réglage admin « couper les inscriptions gratuites » (`parametre_groupe`). */
export const CLE_INSCRIPTIONS_FERMEES = "inscriptions:fermees";

/**
 * MOT DE PASSE OUBLIÉ, RECONNECTÉ DIRECTEMENT (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, après le nouveau mot de
 * passe, retour à l'écran Connexion pour le retaper ; et « Recevoir un lien de connexion » à part, retiré). Le lien de
 * l'e-mail mène au choix du nouveau mot de passe ; une fois enregistré, la personne est connectée sur cet appareil (les
 * autres sessions restent coupées). Le jeton est lu AVANT d'être consommé (avant : l'utilisateur ; après : la session).
 */
const ATTENTE_RESET = new Map<string, string>();

/** Le contenu d'un lien de confirmation (déjà signé ou vérifié par Better Auth) : `updateTo` quand il change l'adresse. */
function contenuDuLien(url: string | undefined): { email?: string; updateTo?: string } {
  try {
    const jeton = new URL(url ?? "").searchParams.get("token") ?? "";
    return JSON.parse(Buffer.from(jeton.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string; updateTo?: string };
  } catch {
    return {};
  }
}

export function createAuth(config: AppConfig, prisma: PrismaService, email: TransactionalEmailSender, apres?: ApresConfirmationEmail) {
  const { google, microsoft } = config.oauth;
  return betterAuth({
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/reset-password") return;
        const jeton = (ctx.body as { token?: unknown } | undefined)?.token;
        if (typeof jeton !== "string" || !jeton) return;
        const v = await ctx.context.internalAdapter.findVerificationValue(`reset-password:${jeton}`);
        if (v && v.expiresAt > new Date()) ATTENTE_RESET.set(jeton, v.value);
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/reset-password") return;
        const jeton = (ctx.body as { token?: unknown } | undefined)?.token;
        if (typeof jeton !== "string") return;
        const userId = ATTENTE_RESET.get(jeton);
        ATTENTE_RESET.delete(jeton);
        const rendu = ctx.context.returned;
        if (!userId || rendu instanceof Error) return;
        const user = await ctx.context.internalAdapter.findUserById(userId);
        if (!user) return;
        // A3 (Greg, 8 décembre 2026) : la personne a maintenant choisi son mot de passe.
        await prisma.user.update({ where: { id: user.id }, data: { motDePasseChoisi: true } }).catch(() => undefined);
        const session = await ctx.context.internalAdapter.createSession(user.id);
        if (session) await setSessionCookie(ctx, { session, user });
      }),
    },
    appName: NOM_APP,
    baseURL: config.apiPublicUrl,
    basePath: AUTH_BASE_PATH,
    secret: config.authSecret,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    trustedOrigins: [...config.webAppOrigins, ...(config.previewOriginPattern ? [PREVIEW_ORIGIN_JOKER] : [])],
    telemetry: { enabled: false },
    // Un mot de passe déjà fuité est refusé (inscription, changement, réinitialisation) : k-anonymat, rien d'autre ne part.
    // Turnstile (Cloudflare) sur l'inscription et le mot de passe oublié, dès que la clé secrète est posée.
    plugins: [
      ...(config.motsDePasseFuites ? [haveIBeenPwned({ customPasswordCompromisedMessage: "Ce mot de passe a déjà fuité sur Internet. Choisis-en un autre." })] : []),
      ...(config.turnstileSecret ? [captcha({ provider: "cloudflare-turnstile", secretKey: config.turnstileSecret, endpoints: [...ENDPOINTS_TURNSTILE] })] : []),
    ],
    // Recentrage (Greg, 25 octobre 2026) : l'admin peut couper temporairement les inscriptions gratuites (coût IA) ;
    // un nouveau compte est alors refusé avec une phrase claire. Les comptes existants ne changent pas.
    databaseHooks: {
      // Journal de sécurité : un mot de passe changé ou réinitialisé laisse une trace (qui, quand), jamais le mot de passe.
      account: {
        update: {
          after: async (compte) => {
            if (compte.providerId === "credential") journal.log(`mot_de_passe_modifie user=${compte.userId}`);
          },
        },
      },
      // Un compte suspendu par l'admin (Greg, 9 décembre 2026) ne peut plus se connecter : aucune session ne se crée.
      session: {
        create: {
          before: async (session) => {
            const suspendu = await prisma.membership.findFirst({ where: { userId: session.userId, company: { suspenduLe: { not: null } } }, select: { id: true } });
            if (suspendu) throw new APIError("FORBIDDEN", { message: PHRASE_COMPTE_SUSPENDU, code: "COMPTE_SUSPENDU" });
          },
        },
      },
      user: {
        create: {
          before: async () => {
            const p = await prisma.parametreGroupe.findUnique({ where: { cle: CLE_INSCRIPTIONS_FERMEES } });
            if (p?.valeur === true) throw new APIError("FORBIDDEN", { message: "Les inscriptions sont fermées pour quelques jours. Réessaie bientôt.", code: "INSCRIPTIONS_FERMEES" });
          },
        },
      },
    },
    session: {
      // Session longue et glissante : l'artisan ne ressaisit pas son mot de passe sans cesse.
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 10,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await email.send(resetPasswordEmail(user.email, user.name, url));
      },
    },
    // CORRIGER SON E-MAIL (Greg, 26 décembre 2026) : la nouvelle adresse reçoit un lien ; l'ancienne reste active tant qu'il
    // n'est pas ouvert. Une adresse déjà prise reçoit la même réponse, sans e-mail (on ne révèle pas les comptes).
    user: { changeEmail: { enabled: true } },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        if (!contenuDuLien(url).updateTo) return void (await email.send(verificationEmail(user.email, user.name, url)));
        await email.send(nouvelleAdresseEmail(user.email, user.name, url));
        // L'adresse actuelle, si elle est confirmée, est prévenue : une session volée ne change pas l'adresse en silence.
        const actuel = await prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } });
        if (actuel?.emailVerified && actuel.email !== user.email) await email.send(changementDemandeEmail(actuel.email, user.name)).catch(() => undefined);
      },
      // « Confirme ton e-mail pour envoyer » (Greg, 26 décembre 2026) : ce qui attendait part tout seul.
      afterEmailVerification: async (user, request) => {
        // L'adresse de contact qui recopiait l'ancienne adresse suit la nouvelle ; une autre adresse de contact ne bouge pas.
        // L'hébergeur compile avec un type Request sans `url` (mise en ligne refusée le 26 décembre 2026) : on la nomme ici.
        const ancienne = contenuDuLien((request as unknown as { url?: string } | undefined)?.url);
        if (ancienne.updateTo && ancienne.email)
          await prisma.company.updateMany({ where: { contactEmail: { equals: ancienne.email, mode: "insensitive" }, memberships: { some: { userId: user.id, role: "owner" } } }, data: { contactEmail: user.email } }).catch(() => undefined);
        await apres?.jouer(user.id);
      },
    },
    // NON CONNECTÉ tant que les identifiants OAuth ne sont pas fournis.
    // « CONTINUER AVEC GOOGLE » (Greg, 19 décembre 2026) : sur la page Connexion, pour un compte Mobiiz qui existe déjà
    // (même adresse, e-mail confirmé des deux côtés : le compte Google s'y rattache). Jamais une création de compte par
    // Google (`disableImplicitSignUp`) : l'inscription garde ses étapes (métier, département, conditions, portable).
    socialProviders: {
      ...(google ? { google: { clientId: google.clientId, clientSecret: google.clientSecret, disableImplicitSignUp: true, prompt: "select_account" as const } } : {}),
      ...(microsoft ? { microsoft: { clientId: microsoft.clientId, clientSecret: microsoft.clientSecret } } : {}),
    },
    // Force brute et inscriptions en rafale : compteurs par adresse IP, en base (partagés entre
    // les instances). Les fenêtres sont courtes : un artisan qui se trompe trois fois n'est pas gêné.
    rateLimit: {
      enabled: config.rateLimit.enabled,
      storage: "database",
      modelName: "rateLimit",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 3600, max: 5 },
        "/request-password-reset": { window: 3600, max: 3 },
        "/forget-password": { window: 3600, max: 3 },
        "/send-verification-email": { window: 3600, max: 3 },
        "/change-email": { window: 3600, max: 5 },
        // Lot B (Greg, 15 novembre 2026) : le changement de mot de passe depuis le compte, cinq essais par heure.
        "/change-password": { window: 3600, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: config.env === "production" || config.env === "staging",
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
