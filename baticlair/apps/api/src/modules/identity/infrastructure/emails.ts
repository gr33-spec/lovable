import type { TransactionalEmail } from "../../../platform/email/email.port.js";

/**
 * Gabarits des e-mails d'identité (français, tutoiement comme le reste de l'app ; test complet du 21 octobre 2026). À migrer dans le catalogue
 * i18n partagé lorsque celui-ci existera (phase 1, packages/i18n).
 */
/** « Bonjour Jean, », ou « Bonjour, » pour un compte du nouvel onboarding (aucun nom demandé). */
const bonjour = (name: string | null | undefined) => (name?.trim() ? `Bonjour ${name.trim()},` : "Bonjour,");

/**
 * LE LIEN DE CONNEXION (Greg, 19 novembre 2026) : la façon normale de se reconnecter sans mot de passe. Un lien à usage
 * unique, valable 15 minutes.
 */
export function verificationEmail(to: string, name: string, url: string): TransactionalEmail {
  return {
    to,
    compte: true,
    subject: "Confirme ton adresse e-mail",
    text: [
      bonjour(name),
      "",
      "Pour confirmer ton adresse e-mail, ouvre ce lien :",
      url,
      "",
      "Ce lien est valable 24 heures. Si tu n'es pas à l'origine de cette demande, ignore ce message.",
    ].join("\n"),
  };
}

/** « Corriger mon e-mail » : le lien part à la NOUVELLE adresse. */
export function nouvelleAdresseEmail(to: string, name: string, url: string): TransactionalEmail {
  return {
    to,
    compte: true,
    subject: "Confirme ta nouvelle adresse e-mail",
    text: [bonjour(name), "", "Pour utiliser cette adresse avec ton compte Mobiiz, ouvre ce lien :", url, "", "Ce lien est valable 24 heures. Tant qu'il n'est pas ouvert, ton ancienne adresse reste active. Si tu n'as rien demandé, ignore ce message."].join("\n"),
  };
}

/** L'adresse actuelle est prévenue, sans dire la nouvelle. */
export function changementDemandeEmail(to: string, name: string): TransactionalEmail {
  return {
    to,
    compte: true,
    subject: "Changement d'adresse e-mail demandé",
    text: [bonjour(name), "", "Une nouvelle adresse e-mail a été demandée pour ton compte Mobiiz. Celle-ci reste active tant que la nouvelle n'est pas confirmée.", "", "Ce n'est pas toi ? Change ton mot de passe tout de suite et écris-nous à contact@mobiiz.fr."].join("\n"),
  };
}

export function resetPasswordEmail(to: string, name: string, url: string): TransactionalEmail {
  return {
    to,
    compte: true,
    // Le même e-mail sert à retrouver un mot de passe oublié et à créer le premier (8 décembre 2026 ; avant : « Ton nouveau
    // mot de passe », qui ne parlait pas à un artisan qui n'en avait jamais eu).
    subject: "Choisis ton mot de passe",
    text: [
      bonjour(name),
      "",
      "Pour choisir ton mot de passe et te reconnecter, ouvre ce lien :",
      url,
      "",
      "Ce lien est valable 1 heure. Si tu n'as rien demandé, ignore ce message : ton mot de passe reste inchangé.",
    ].join("\n"),
  };
}
