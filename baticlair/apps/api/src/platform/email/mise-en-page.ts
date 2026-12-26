import { NOM_APP } from "@baticlair/domain";
import type { TransactionalEmail } from "./email.port.js";

/**
 * LES E-MAILS RÉELS (Greg, 24 octobre 2026) : chaque e-mail qui part a le logo, le pied légal (l'éditeur, son adresse,
 * son SIRET) et un lien pour ne plus en recevoir. Les services écrivent leur texte ; la mise en page est faite ici, une
 * fois, pour tous (le texte reste la référence, le HTML en est la mise en forme).
 */

/** Les lignes de désabonnement écrites par les services : « Se désabonner : https://… », « Stop : … », etc. */
const LIGNE_STOP = /^(?:Ne plus recevoir ces e-mails|Se désabonner|Stop|Pour ne plus rien recevoir)\s*:\s*(https?:\/\/\S+)\s*$/im;

/**
 * DISCRÉTION DES INFOS SOCIÉTÉ (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : avant, le bloc légal complet, adresse du siège,
 * SIRET, RCS et capital, en pied de chaque e-mail) : seulement « Mobiiz » et le contact, plus le lien des mentions légales
 * (où se trouvent l'éditeur, son adresse et son immatriculation, comme le demande la loi pour l'identification).
 */
export const PIED_LEGAL = `${NOM_APP} · contact@mobiiz.fr`;
export const lienMentions = (webAppUrl: string) => `${webAppUrl}/mentions-legales`;
/**
 * L'INFORMATION SUR LES RÉPONSES (Greg, 26 octobre 2026, point D) : depuis que mobiiz.fr reçoit ses e-mails chez Resend,
 * une réponse peut passer par Mobiiz avant d'arriver à son destinataire ; chaque e-mail le dit.
 */
export const PHRASE_REPONSES = `Une réponse à cet e-mail peut être reçue par ${NOM_APP} pour être transmise à son destinataire, comme le décrit notre politique de confidentialité.`;

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/**
 * LES LONGS LIENS PASSENT À LA LIGNE (recette « public », 25 décembre 2026). Avant : l'adresse écrite sur une seule ligne
 * (confirmation d'e-mail, mot de passe, lien de connexion du négoce, demande groupée) dépassait de la carte sur téléphone et
 * l'e-mail défilait de côté. Le lien affiché se coupe où il faut ; l'adresse cliquée ne change pas.
 */
const COUPE_LIEN = "word-break:break-all;overflow-wrap:anywhere";
const liens = (t: string) => t.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" class="m-lien" style="color:#0E0E0E;${COUPE_LIEN}">${u}</a>`);
/** La carte du corps : un mot ou un lien trop long (dans un corps HTML écrit par un service aussi) ne l'élargit jamais. */
const STYLE_CARTE = "background:#FFFFFF;border-radius:16px;padding:24px;font-size:16px;line-height:1.55;color:#0E0E0E;overflow-wrap:anywhere;word-wrap:break-word";

/**
 * LES EN-TÊTES DE DÉSINSCRIPTION. `List-Unsubscribe` : le lien du pied. `List-Unsubscribe-Post` (RFC 8058, demandé par
 * Gmail et Yahoo pour le bouton « Se désabonner » en un clic) : seulement quand le lien est un vrai lien de désinscription
 * écrit par le service ; le site transmet alors le POST de la messagerie à l'API (`apps/web/src/proxy.ts`). Jamais sur un
 * simple lien vers des réglages (il ne désinscrit pas d'un clic).
 */
function enTetesStop(stop: { url: string; propre: boolean } | null): Record<string, string> {
  if (!stop) return {};
  return stop.propre ? { "List-Unsubscribe": `<${stop.url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : { "List-Unsubscribe": `<${stop.url}>` };
}

/**
 * CLAIR ET SOMBRE (Greg, 8 décembre 2026 : « bien sur iPhone et dans Gmail, en clair comme en sombre »). Avant, le logo
 * noir sur fond transparent disparaissait quand Mail ou Gmail passent l'e-mail en sombre (ils foncent le fond, jamais les
 * images). Maintenant : le logo est posé sur une plaque blanche dans l'image même (`logo-email.png`), lisible partout ;
 * l'e-mail se déclare « clair et sombre » et donne ses vraies couleurs sombres (Mail d'Apple les suit ; Gmail inverse
 * lui-même, la plaque du logo tient).
 */
const STYLE_SOMBRE = [
  `:root{color-scheme:light dark;supported-color-schemes:light dark}`,
  `@media (prefers-color-scheme: dark){`,
  `.m-fond{background:#111111 !important;color:#F4F1EA !important}`,
  `.m-carte{background:#1C1C1C !important;color:#F4F1EA !important}`,
  `.m-carte a,.m-lien{color:#FED206 !important}`,
  `.m-carte a.m-bouton{color:#130901 !important}`,
  `.m-carte a.m-contour{color:#F4F1EA !important;border-color:#F4F1EA !important}`,
  `.m-pied,.m-pied a{color:#B9B2A8 !important}`,
  `.m-citation{background:#262626 !important;color:#F4F1EA !important}`,
  `.m-signature{color:#F4F1EA !important}`,
  `}`,
].join("");

/**
 * TUTOIEMENT OU VOUVOIEMENT DU PIED (Greg, 12 décembre 2026, capture « Devis bien reçu » : « Gérer tes e-mails » chez un
 * négoce). Un e-mail à un négoce ou à un client vouvoie, jusque dans son pied : le drapeau `vous` du service, sinon un
 * e-mail parti au nom de l'artisan (demande, commande, réponse, relance, transfert : toujours vers un négoce ou un client),
 * sinon le texte lui-même (« vous », « votre » et jamais « tu », « ton », « tes »). L'artisan, lui, est tutoyé.
 */
export function vouvoie(email: Pick<TransactionalEmail, "text" | "vous" | "envoi" | "negoce">): boolean {
  if (email.vous !== undefined) return email.vous;
  if (email.negoce) return true;
  if (email.envoi) return true;
  const t = email.text.replace(LIGNE_STOP, "");
  return /\b(vous|votre|vos)\b/i.test(t) && !/\b(tu|ton|tes|toi|t'as)\b/i.test(t);
}

/**
 * Le lien de désabonnement de l'e-mail : celui qu'il écrit, sinon la page de ses réglages. RÈGLE CHANGÉE (recette « public »,
 * 25 décembre 2026) : un destinataire SANS COMPTE (`sansCompte` : visiteur qui signale un problème, expéditeur d'un e-mail à
 * une adresse inconnue) n'a pas de réglages : aucun lien (null) ; avant, « Gérer tes e-mails » le menait à `/compte`, une
 * connexion d'artisan qu'il n'a pas.
 */
export function lienDesabonnement(email: Pick<TransactionalEmail, "text" | "negoce" | "sansCompte">, webAppUrl: string): { url: string; propre: boolean } | null {
  const m = LIGNE_STOP.exec(email.text);
  if (!m && email.sansCompte) return null;
  // Un négoce n'a pas de compte artisan : jamais `/compte` (25 décembre 2026), son espace négoce à la place.
  return m ? { url: m[1]!, propre: true } : { url: `${webAppUrl}${email.negoce ? "/negoce/connexion" : "/compte"}`, propre: false };
}

/** L'e-mail tel qu'il part : HTML avec logo et pied, texte avec le pied légal, en-tête List-Unsubscribe. */
export function miseEnPage(email: TransactionalEmail, webAppUrl: string): TransactionalEmail & { headers: Record<string, string> } {
  // Un message externe n'est jamais habillé en Mobiiz : ni logo, ni pied, ni lien cliquable ; le texte tel quel.
  if (email.externe) return { ...email, html: htmlExterne(email.text), headers: {} };
  if (email.client) return miseEnPageClient(email, email.client, webAppUrl);
  const stop = lienDesabonnement(email, webAppUrl);
  const texteSansStop = stop?.propre ? email.text.replace(LIGNE_STOP, "").trimEnd() : email.text.trimEnd();
  const corps =
    email.html ??
    texteSansStop
      .split(/\n{2,}/)
      .map((p) => `<p style="margin:0 0 14px">${liens(echapper(p)).replace(/\n/g, "<br>")}</p>`)
      .join("");
  const motStop = stop?.propre ? "Ne plus recevoir ces e-mails" : vouvoie(email) ? "Gérer vos e-mails" : "Gérer tes e-mails";
  const html = [
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>${STYLE_SOMBRE}</style></head>`,
    `<body class="m-fond" style="margin:0;background:#F4F4F2;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0E0E0E">`,
    `<div class="m-fond" style="max-width:560px;margin:0 auto;padding:24px 16px;background:#F4F4F2">`,
    `<div style="padding:0 0 16px"><img src="${webAppUrl}/marque/logo-email.png" alt="${NOM_APP}" width="122" height="40" style="height:40px;width:auto;display:block;border:0"></div>`,
    `<div class="m-carte" style="${STYLE_CARTE}">${corps}</div>`,
    `<div class="m-pied" style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:#555555">`,
    `<p style="margin:0 0 8px">${echapper(PIED_LEGAL)} · <a href="${lienMentions(webAppUrl)}" style="color:#555555;white-space:nowrap">Mentions légales</a></p>`,
    `<p style="margin:0 0 8px">${echapper(PHRASE_REPONSES)}</p>`,
    stop ? `<p style="margin:0"><a href="${stop.url}" style="color:#555555">${motStop}</a></p>` : "",
    `</div></div></body></html>`,
  ].join("");
  const text = `${texteSansStop}\n\n--\n${PIED_LEGAL} · Mentions légales : ${lienMentions(webAppUrl)}\n${PHRASE_REPONSES}${stop ? `\n${motStop} : ${stop.url}` : ""}`;
  return { ...email, text, html, headers: enTetesStop(stop) };
}

/**
 * L'E-MAIL AU CLIENT DE L'ARTISAN (Greg, 11 décembre 2026). RÈGLE CHANGÉE : avant, le logo Mobiiz en tête, le slogan
 * « Plus on est, moins on paie » et « Gérer tes e-mails » → l'artisan en premier (son logo et son nom), le corps, puis tout
 * en bas, en petit, « Envoyé via Mobiiz », les mentions légales, la phrase sur les réponses et « Gérer vos e-mails ».
 */
function miseEnPageClient(email: TransactionalEmail, client: { nom: string; logo: string | null }, webAppUrl: string): TransactionalEmail & { headers: Record<string, string> } {
  const stop = lienDesabonnement(email, webAppUrl);
  const texteSansStop = stop?.propre ? email.text.replace(LIGNE_STOP, "").trimEnd() : email.text.trimEnd();
  const corps =
    email.html ??
    texteSansStop
      .split(/\n{2,}/)
      .map((p) => `<p style="margin:0 0 14px">${liens(echapper(p)).replace(/\n/g, "<br>")}</p>`)
      .join("");
  const motStop = stop?.propre ? "Ne plus recevoir ces e-mails" : "Gérer vos e-mails";
  const logo = client.logo ? (/^https?:\/\//.test(client.logo) ? client.logo : `${webAppUrl}${client.logo}`) : null;
  const html = [
    `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>${STYLE_SOMBRE}</style></head>`,
    `<body class="m-fond" style="margin:0;background:#F4F4F2;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0E0E0E">`,
    `<div class="m-fond" style="max-width:560px;margin:0 auto;padding:24px 16px;background:#F4F4F2">`,
    `<div class="m-signature" style="padding:0 0 16px;font-size:18px;font-weight:800;color:#0E0E0E">`,
    logo ? `<img src="${echapper(logo)}" alt="" height="44" style="height:44px;width:auto;max-width:180px;display:block;border:0;margin:0 0 8px;border-radius:8px;background:#FFFFFF">` : "",
    `${echapper(client.nom)}</div>`,
    `<div class="m-carte" style="${STYLE_CARTE}">${corps}</div>`,
    `<div class="m-pied" style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:#777777">`,
    `<p style="margin:0 0 6px">Envoyé via ${NOM_APP} · <a href="${lienMentions(webAppUrl)}" style="color:#777777;white-space:nowrap">Mentions légales</a></p>`,
    `<p style="margin:0 0 6px">${echapper(PHRASE_REPONSES)}</p>`,
    stop ? `<p style="margin:0"><a href="${stop.url}" style="color:#777777">${motStop}</a></p>` : "",
    `</div></div></body></html>`,
  ].join("");
  const text = `${texteSansStop}\n\n--\nEnvoyé via ${NOM_APP} · Mentions légales : ${lienMentions(webAppUrl)}\n${PHRASE_REPONSES}${stop ? `\n${motStop} : ${stop.url}` : ""}`;
  return { ...email, text, html, headers: enTetesStop(stop) };
}

/**
 * LA LISTE BLANCHE DE LA PRÉVISUALISATION : seules les adresses (ou les domaines « @exemple.fr ») de `EMAILS_AUTORISES`
 * reçoivent leurs e-mails ; les autres vont à l'adresse de test, objet « [TEST → destinataire réel] … ». Sans adresse de
 * test, l'e-mail ne part pas. En production, la garde est éteinte (null).
 */
export interface GardeEnvoi {
  autorises: readonly string[];
  redirigerVers: string | null;
}

export function autorise(garde: GardeEnvoi, to: string): boolean {
  const a = to.trim().toLowerCase();
  return garde.autorises.some((x) => (x.startsWith("@") ? a.endsWith(x) : a === x));
}

/** Les domaines réservés aux exemples et aux tests (RFC 2606, et leurs équivalents français) : jamais un vrai envoi. */
const DOMAINE_DE_TEST = /@([a-z0-9-]+\.)*(example\.(com|org|net|fr)|exemple\.(com|org|net|fr)|test|invalid|localhost)$/i;
export const adresseDeTest = (to: string): boolean => DOMAINE_DE_TEST.test(to.trim());

/**
 * L'e-mail après la garde : tel quel, redirigé vers l'adresse de test, ou null (il ne part pas). RÈGLE CHANGÉE (Greg,
 * 23 novembre 2026) : un e-mail de compte (`compte`) part à son vrai destinataire, sauf vers une adresse réservée aux
 * tests ; avant, il était détourné comme les autres et l'ami qui s'inscrivait ne pouvait jamais valider son adresse.
 */
export function garder(garde: GardeEnvoi | null, email: TransactionalEmail): TransactionalEmail | null {
  if (!garde || autorise(garde, email.to)) return email;
  if (email.compte && !adresseDeTest(email.to)) return email;
  if (!garde.redirigerVers) return null;
  return { ...email, to: garde.redirigerVers, subject: `[TEST → ${email.to}] ${email.subject}` };
}

/**
 * Le HTML d'un message externe : le texte échappé, sans aucun lien (un texte « https://… » reste du texte), dans une
 * page neutre, sans logo ni couleur de la marque ; la première ligne (le bandeau) sur fond gris.
 */
export function htmlExterne(texte: string): string {
  const [bandeau, ...reste] = texte.split("\n");
  return [
    `<!doctype html><html lang="fr"><body style="margin:0;background:#FFFFFF;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#222222">`,
    `<div style="max-width:640px;margin:0 auto;padding:16px">`,
    `<div style="background:#EDEDED;border:1px solid #CCCCCC;border-radius:6px;padding:10px 12px;font-size:14px;font-weight:700;color:#333333">${echapper(bandeau ?? "")}</div>`,
    `<div style="white-space:pre-wrap;font-size:14px;line-height:1.5;padding:12px 2px">${echapper(reste.join("\n"))}</div>`,
    `</div></body></html>`,
  ].join("");
}
