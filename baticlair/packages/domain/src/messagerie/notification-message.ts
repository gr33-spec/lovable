import { liensDesactives } from "./entrant.js";

/**
 * UN E-MAIL À CHAQUE NOUVEAU MESSAGE (Greg, 6 décembre 2026, règle générale) : dès qu'un message arrive dans Mobiiz (un
 * client particulier par le site, un négoce, un achat groupé, une entreprise en Mission), l'artisan reçoit UN e-mail sur
 * sa vraie adresse, avec l'expéditeur, le début du message et le bouton « Voir le message ». Plusieurs messages rapprochés
 * font UN récapitulatif : au moins 15 minutes entre deux envois. Ce module ne dit que les mots et le rythme ; l'envoi,
 * la file et les réglages sont au serveur.
 *
 * RÈGLE CHANGÉE : avant, un e-mail différent par rubrique (« Nouveau message depuis votre page Mobiiz », la copie du
 * message du négoce « X t'a répondu par e-mail », « X a chiffré ta demande », « X ne peut pas chiffrer ta demande »,
 * « Ton offre groupée est disponible »), aucun regroupement.
 */

/** D'où vient le message. `client_reponse` : la réponse d'un client à un échange déjà ouvert. */
export type SorteNotificationMessage = "client" | "client_reponse" | "negoce" | "groupe" | "mission" | "message";

export interface NotificationMessage {
  sorte: SorteNotificationMessage;
  /** Le nom de l'expéditeur tel que l'artisan le reconnaît (« Claire Martin », « Négoce du Trieux », « Achat groupé »). */
  expediteur: string;
  /** Le début du message, tel qu'écrit (nettoyé, liens rendus non cliquables). */
  extrait: string;
  /** L'écran qui ouvre le message (« /messages/site/… »). */
  href: string;
}

/** Au moins 15 minutes entre deux e-mails de notification de message à la même entreprise. */
export const ESPACEMENT_NOTIFICATIONS_MS = 15 * 60_000;
/** Le début du message cité dans l'e-mail. */
export const EXTRAIT_NOTIFICATION = 180;

const QUI: Record<SorteNotificationMessage, string> = {
  client: "client",
  client_reponse: "client",
  negoce: "négoce",
  groupe: "groupé",
  mission: "entreprise",
  message: "",
};

/** L'objet d'un e-mail pour un seul message. */
export function objetNotification(m: Pick<NotificationMessage, "sorte">): string {
  if (m.sorte === "client") return "Tu as une nouvelle demande d'un client sur Mobiiz";
  if (m.sorte === "message") return "Tu as un nouveau message sur Mobiiz";
  // Le mot de l'appli (Greg, 8 décembre 2026) : « groupé ». Avant : « d'un achat groupé ».
  if (m.sorte === "groupe") return "Tu as un nouveau message du groupé sur Mobiiz";
  if (m.sorte === "mission") return "Tu as un nouveau message d'une entreprise sur Mobiiz";
  return `Tu as un nouveau message d'un ${QUI[m.sorte]} sur Mobiiz`;
}

/** L'objet du récapitulatif (ou d'un seul message). */
export function objetRecapitulatif(messages: readonly Pick<NotificationMessage, "sorte">[]): string {
  if (messages.length === 1) return objetNotification(messages[0]!);
  return `Tu as ${messages.length} nouveaux messages sur Mobiiz`;
}

/** Le début d'un message : une ligne, liens non cliquables, coupé au mot. */
export function extraitDuMessage(texte: string | null | undefined, longueur = EXTRAIT_NOTIFICATION): string {
  const propre = liensDesactives((texte ?? "").replace(/\s+/g, " ").trim());
  if (propre.length <= longueur) return propre;
  const coupe = propre.slice(0, longueur);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > longueur * 0.6 ? coupe.slice(0, espace) : coupe).trimEnd()}…`;
}

/** Une ligne d'expéditeur sans retour à la ligne ni signe d'adresse (jamais une fausse adresse dans un e-mail). */
export function expediteurPropre(nom: string): string {
  return nom.replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Expéditeur inconnu";
}

/** Ce que l'e-mail dit de l'expéditeur : « Claire Martin, client », « Négoce du Trieux, négoce ». */
export function ligneExpediteur(m: Pick<NotificationMessage, "sorte" | "expediteur">): string {
  const qui = QUI[m.sorte];
  return qui ? `${expediteurPropre(m.expediteur)}, ${qui}` : expediteurPropre(m.expediteur);
}

/**
 * Le rythme : l'e-mail part tout de suite si le dernier est parti il y a au moins 15 minutes (ou jamais) ; sinon il part
 * au plus tôt à `pasAvant`, en récapitulatif avec ce qui arrive d'ici là.
 */
export function quandEnvoyer(dernierEnvoi: Date | null, maintenant: Date): { maintenant: true } | { maintenant: false; pasAvant: Date } {
  if (!dernierEnvoi) return { maintenant: true };
  const pasAvant = new Date(dernierEnvoi.getTime() + ESPACEMENT_NOTIFICATIONS_MS);
  return pasAvant.getTime() <= maintenant.getTime() ? { maintenant: true } : { maintenant: false, pasAvant };
}

/** Le texte de l'e-mail (un message, ou le récapitulatif) ; `lien` rend un écran en adresse absolue. */
export function texteNotification(messages: readonly NotificationMessage[], lien: (href: string) => string): { texte: string; bouton: { libelle: string; url: string } } {
  if (messages.length === 1) {
    const m = messages[0]!;
    const intro = m.sorte === "client" ? `${expediteurPropre(m.expediteur)} t'a écrit depuis ton site :` : m.sorte === "client_reponse" ? `${expediteurPropre(m.expediteur)} t'a répondu :` : `${ligneExpediteur(m)} :`;
    const bouton = { libelle: "Voir le message", url: lien(m.href) };
    return { texte: ["Bonjour,", "", intro, m.extrait ? `« ${m.extrait} »` : "(message sans texte)", "", `Voir le message : ${bouton.url}`].join("\n"), bouton };
  }
  const bouton = { libelle: "Voir mes messages", url: lien("/messages") };
  return {
    texte: ["Bonjour,", "", `Tu as ${messages.length} nouveaux messages sur Mobiiz :`, "", ...messages.map((m) => `- ${ligneExpediteur(m)} : « ${m.extrait || "(sans texte)"} »`), "", `Voir mes messages : ${bouton.url}`].join("\n"),
    bouton,
  };
}

/** Le pied commun : où couper ces e-mails. */
export const PIED_NOTIFICATION_MESSAGE = "Tu reçois cet e-mail parce qu'un message t'attend dans Mobiiz. Pour ne plus les recevoir : Profil › Notifications.";
