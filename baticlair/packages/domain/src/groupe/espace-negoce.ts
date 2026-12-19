import { PHRASE_REMUNERATION_NEGOCE } from "./demande.js";
import { NOM_APP } from "./marque.js";

/**
 * L'ESPACE NÉGOCE AUTONOME (Greg, 23 octobre 2026) : « que Greg n'intervienne jamais entre un artisan et un négoce ».
 * Le négoce crée son accès depuis un lien d'invitation unique, déclare ses dépôts et ses paliers de livraison, s'abonne
 * à ses départements, reçoit chaque grille à la clôture, chiffre en prix fermes et tient sa grille 30 jours s'il est
 * retenu. Tout ici est du calcul pur et des textes (vouvoiement côté négoce).
 */

// ——— Les paliers de livraison (point 2) ———

interface PalierPayant {
  /** Ce prix HT par livraison vaut jusqu'à cette distance (km, par la route). */
  jusquaKm: number;
  prixHt: number;
}

/** « Gratuite jusqu'à X km », jusqu'à deux paliers payants, puis « je ne livre pas au-delà de N km ». Communs à tous les dépôts. */
export interface PaliersLivraison {
  gratuiteJusquaKm: number;
  paliers: PalierPayant[];
  maxKm: number;
}

/** Les valeurs proposées à l'inscription (modifiables) : 30 km gratuit, 80 € jusqu'à 60 km, 100 km au plus. */
export const PALIERS_DEFAUT: PaliersLivraison = { gratuiteJusquaKm: 30, paliers: [{ jusquaKm: 60, prixHt: 80 }], maxKm: 100 };

/** Les paliers tels que saisis, vérifiés : nombres positifs, distances croissantes, deux paliers payants au plus, max ≥ tout. */
export function lirePaliers(p: unknown): PaliersLivraison | null {
  if (!p || typeof p !== "object") return null;
  const v = p as { gratuiteJusquaKm?: unknown; paliers?: unknown; maxKm?: unknown };
  const nombre = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : typeof x === "string" && x.trim() ? lireNombre(x) : null);
  const gratuite = nombre(v.gratuiteJusquaKm);
  const max = nombre(v.maxKm);
  if (gratuite === null || max === null || max > 2000) return null;
  const brut = Array.isArray(v.paliers) ? v.paliers : [];
  if (brut.length > 2) return null;
  const paliers: PalierPayant[] = [];
  for (const x of brut) {
    const o = x as { jusquaKm?: unknown; prixHt?: unknown };
    const km = nombre(o.jusquaKm);
    const prix = nombre(o.prixHt);
    if (km === null || prix === null) return null;
    paliers.push({ jusquaKm: km, prixHt: prix });
  }
  let borne = gratuite;
  for (const x of paliers) {
    if (x.jusquaKm <= borne) return null;
    borne = x.jusquaKm;
  }
  if (max < borne) return null;
  return { gratuiteJusquaKm: gratuite, paliers, maxKm: max };
}

function lireNombre(t: string): number | null {
  const n = Number(t.replace(/[\s€  km]/gi, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Le prix d'UNE livraison selon les paliers : 0 jusqu'à la distance gratuite, le palier payant dont la borne couvre la
 * distance, `null` au-delà de la distance maximale (« ne livre pas »). Une distance inconnue (adresse introuvable) se
 * compte au dernier palier payant ; sans palier payant, elle n'est pas livrable : on n'annonce jamais une livraison
 * gratuite qu'on n'a pas vérifiée.
 */
export function fraisDeLivraisonPaliers(distanceKm: number | null, p: PaliersLivraison): number | null {
  if (distanceKm === null) return p.paliers.at(-1)?.prixHt ?? null;
  if (distanceKm > p.maxKm) return null;
  if (distanceKm <= p.gratuiteJusquaKm) return 0;
  const palier = p.paliers.find((x) => distanceKm <= x.jusquaKm);
  if (palier) return palier.prixHt;
  // Entre le dernier palier payant et la distance maximale : le dernier palier vaut ; sans palier payant, la zone
  // gratuite seule est livrée.
  return p.paliers.at(-1)?.prixHt ?? null;
}

/** Le lien magique de connexion (point 1) : pas de mot de passe. */
export function mailLienDeConnexion(m: { lien: string }): { objet: string; texte: string } {
  return {
    objet: `Votre lien de connexion ${NOM_APP}`,
    texte: ["Bonjour,", "", "Voici votre lien de connexion à votre espace négoce (valable 30 minutes) :", m.lien, "", "Si vous n'avez rien demandé, ignorez cet e-mail.", "", NOM_APP].join("\n"),
  };
}

/** Après l'inscription : la seule chose que le négoce voit. */
/** Après l'inscription d'un négoce : ce qui arrive ensuite (les demandes de prix et les consultations d'achat groupé). */
export const PHRASE_APRES_INSCRIPTION_NEGOCE = "C'est fait. Vous recevrez par e-mail les demandes de prix des artisans de votre secteur.";
/**
 * L'ABONNEMENT EN UN GESTE (Greg, 13 décembre 2026), sur la page de chiffrage après le devis : la question, le texte exact
 * du consentement (gardé avec sa date, RGPD) et la phrase de fin.
 */
export const QUESTION_ABONNEMENT_ZONE = "Recevoir les prochaines demandes des artisans de votre secteur ?";
export const CONSENTEMENT_ZONE =
  "J'accepte de recevoir par e-mail les demandes de prix et les achats groupés des artisans de mes départements. Je peux me désinscrire en un clic dans chaque e-mail.";
export const PHRASE_APRES_ABONNEMENT_ZONE =
  "C'est fait. Vous recevrez par e-mail les demandes des artisans de votre secteur. Pour retrouver votre espace : « Recevoir un lien de connexion », avec cette adresse e-mail.";

// ——— Les conditions (point 7), 10 points, vouvoiement ———

/**
 * La version des conditions (mise en conformité du 24 octobre 2026). Une version MAJEURE (`CONDITIONS_NEGOCE_MAJEURE`)
 * est redemandée au négoce avant sa prochaine réponse (page de chiffrage) et à sa prochaine connexion (espace négoce) ;
 * la date et la version acceptées sont gardées.
 *
 * RÈGLE CHANGÉE (Greg, 19 décembre 2026, paquet 2 de l'audit, `docs/legal-2026-12.md`) : avant, 19 points écrits pour
 * l'ancien groupé (grilles, paliers, garantie 30 jours, chasseur, non-sollicitation, « Commander à ce prix ») → 12 points
 * pour ce qui existe : la demande de prix d'un artisan (devis PDF), les sessions d'achats groupés (volume total, codes
 * postaux, livraison chiffrée par code postal, retrait déduit), gratuit, aucune commission sans contrat. Version majeure.
 */
export const CONDITIONS_NEGOCE_VERSION = "2026-12-19";
export const CONDITIONS_NEGOCE_MAJEURE = "2026-12-19";
/** Une version acceptée est-elle à jour ? Les versions sont des dates : l'ordre alphabétique suffit. */
export const conditionsNegoceAJour = (acceptee: string | null | undefined) => !!acceptee && acceptee >= CONDITIONS_NEGOCE_MAJEURE;

/** Ce qui change, en trois lignes : l'écran « Nos conditions ont changé » de l'espace négoce (vouvoiement). */
export const RESUME_CONDITIONS_NEGOCE: readonly string[] = [
  "Plus de grilles ni de « regroupements négociés » : vous répondez par votre devis, comme d'habitude.",
  "Achats groupés : volume total et codes postaux, jamais le nom des artisans ; livraison chiffrée par code postal.",
  "Toujours gratuit pour vous, aucune commission.",
];

export const CONDITIONS_NEGOCE: readonly { titre: string; texte: string }[] = [
  { titre: "Ni vendeur ni acheteur", texte: `BATI INVEST (${NOM_APP}) transmet les demandes des artisans et vos réponses, sans rien vendre ni acheter. Le contrat de vente est conclu directement entre l'artisan et vous : il commande chez vous, vous le livrez et le facturez comme d'habitude. ${NOM_APP} n'encaisse aucun paiement et ne porte aucun risque d'impayé.` },
  { titre: "Gratuit pour vous", texte: `${PHRASE_REMUNERATION_NEGOCE} Recevoir les demandes, y répondre et vous inscrire sont gratuits. Au lancement, ${NOM_APP} ne vous facture aucune commission, quel que soit le type de demande. Sans contrat écrit et signé avec vous, rien ne vous est facturé.` },
  { titre: "Les demandes de prix d'un artisan", texte: "Un artisan vous envoie sa liste à son nom. Vous répondez avec votre devis : en réponse à l'e-mail, ou déposé sur la page de la demande, sans compte. Vous pouvez aussi saisir vos prix ligne par ligne, demander une précision, ou indiquer que vous ne chiffrez pas. Une relance peut partir si vous n'avez pas répondu. L'artisan peut aussi vous prévenir lui-même par SMS. Votre devis est transmis tel quel à l'artisan ; c'est lui qui décide de commander." },
  { titre: "Les achats groupés", texte: `${NOM_APP} réunit les besoins de plusieurs artisans d'un même métier et d'un même département pour un article donné. À la clôture d'une session, vous pouvez être consulté : vous recevez le volume total par article et les codes postaux des chantiers, jamais le nom des artisans. Vous répondez par un devis PDF, avant la date indiquée (une relance part à mi-délai). Vous chiffrez la livraison pour chaque code postal, et vous indiquez la ville de votre dépôt. Si un artisan vient chercher sa commande à votre dépôt, il vous en prévient par ${NOM_APP} et la livraison est retirée de sa facture.` },
  { titre: "Après une offre groupée", texte: `${NOM_APP} vérifie que votre offre est complète et lisible, puis la transmet aux artisans concernés. Chacun décide de commander ou non, et commande directement chez vous ; ses coordonnées vous parviennent alors. Vous restez libre de maintenir ou non votre offre si le volume commandé est plus faible que le volume annoncé.` },
  { titre: "Confidentialité des artisans", texte: "Pendant une consultation groupée, vous ne voyez d'un artisan ni son nom, ni son entreprise, ni son téléphone, ni son adresse : seulement les articles, les quantités totales et les codes postaux." },
  { titre: "Concurrence : vos prix restent les vôtres", texte: "Les prix d'un négoce ne sont jamais communiqués à un autre négoce, ni pendant ni après une consultation. Il n'existe aucun classement public. Vos prix ne sont jamais alignés automatiquement sur ceux d'un autre négoce." },
  { titre: "Usage statistique anonymisé", texte: "Les prix que vous donnez peuvent servir, anonymisés et agrégés (moyennes arrondies, par département), à des statistiques de prix du secteur. Jamais votre nom, ni celui d'un artisan, ni un prix isolé." },
  { titre: "Liberté de ne pas répondre", texte: "Vous répondez aux demandes que vous voulez. Ne pas répondre n'a aucune conséquence." },
  { titre: "Inscription et désinscription", texte: `Après une réponse, vous pouvez demander à recevoir les prochaines demandes des artisans de votre secteur. Vous pouvez vous désabonner d'un département ou de tout, ou supprimer votre compte, à tout moment, depuis votre espace ou le lien « Ne plus recevoir ces e-mails » présent dans chaque e-mail. « Ne plus jamais être contacté » vous retire pour de bon : aucun artisan ne pourra plus vous écrire par ${NOM_APP}.` },
  { titre: "Vos données", texte: "Votre e-mail, votre SIRET et vos départements servent uniquement à vous envoyer les demandes de votre secteur et vos consultations. Vous pouvez les télécharger ou supprimer votre compte depuis votre espace. Voir la page Confidentialité." },
  { titre: "Versions et droit applicable", texte: "Chaque version de ces conditions porte sa date. Une nouvelle version importante vous est présentée avant votre prochaine réponse ou à votre prochaine connexion, avec un résumé, et vous l'acceptez pour continuer ; la date et la version acceptées sont enregistrées. Ces conditions sont soumises au droit français ; en cas de litige, après recherche d'une solution amiable, le tribunal de commerce de Saint-Brieuc est seul compétent." },
];
