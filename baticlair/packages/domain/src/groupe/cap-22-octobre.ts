
import { NOM_APP } from "./marque.js";
const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")} ${n > 1 ? plusieurs : un}`;

/** Le métier dit qui est compté : « couvreurs » pour un couvreur, « artisans » sinon (multimétier, Greg, 23 octobre au soir). */
export function qui(metier: string | null | undefined, n: number): string {
  return metier === "roofing" || metier === "couverture" ? pluriel(n, "couvreur", "couvreurs") : pluriel(n, "artisan", "artisans");
}

// ——— Le suivi façon colis ———

/** « Suivi façon colis sur chaque chantier : Liste prête → Prix demandés → Prix reçus → Commandé. » */
const ETAPES_SUIVI = ["Liste prête", "Prix demandés", "Prix reçus", "Commandé"] as const;

interface EtatDuChantier {
  /** Une liste existe, avec au moins une ligne. */
  liste: boolean;
  /** Le devis est lu mais la liste n'est pas encore calculée : des questions attendent (plan « finition », bloc 5). */
  questions?: boolean;
  /** Des lignes restent à régler (orange) avant l'envoi. */
  lignesARegler: number;
  /** Négoces à qui une demande de prix est partie (envoi seul ou demande commune du groupe). */
  demandes: number;
  /** Devis reçus (envoi seul ou groupe). */
  devis: number;
  /** Une offre retenue, un bon de commande ou « commandé » déclaré. */
  commande: boolean;
  /** « C'est réglé » sans commande dans Mobiiz (commandé par téléphone, ou abandonné) : le chantier est terminé. */
  regle?: boolean;
  /** Le meilleur prix reçu (total HT de l'envoi seul, ou unitaire du groupe), pour la phrase ; null sinon. */
  meilleur?: string | null;
}

export interface Suivi {
  /** Index de la dernière étape faite (-1 : rien encore, la liste se prépare). */
  etape: number;
  etapes: { nom: (typeof ETAPES_SUIVI)[number]; fait: boolean }[];
  /** Ce qui se passe. */
  phrase: string;
  /** Ce qu'il faut faire, ou null quand il n'y a qu'à attendre. */
  aFaire: string | null;
  /** Les points à vérifier avant l'envoi (Greg, 8 décembre 2026 : « Commencer » mène au premier, puis au suivant). */
  aVerifier?: number;
}

export function suiviDuChantier(e: EtatDuChantier): Suivi {
  // LE CHANTIER SE TERMINE (Greg, 26 décembre 2026, iPhone : tous les devis reçus, resté « Étape 3 sur 4 »). RÈGLE CHANGÉE :
  // avant, seule une commande passée dans Mobiiz menait à la 4e étape → « C'est réglé » (commandé par téléphone ou abandonné) aussi.
  const etape = e.commande || e.regle ? 3 : e.devis > 0 ? 2 : e.demandes > 0 ? 1 : e.liste ? 0 : -1;
  const etapes = ETAPES_SUIVI.map((nom, i) => ({ nom, fait: i <= etape }));
  if (etape === -1 && e.questions) return { etape, etapes, phrase: "Ta liste se prépare.", aFaire: "Réponds aux questions : ta liste se calcule toute seule." };
  if (etape === -1) return { etape, etapes, phrase: "Ta liste se prépare.", aFaire: "Donne ta liste de matériaux : une photo, un PDF ou une capture." };
  if (etape === 0) {
    return e.lignesARegler > 0
      ? { etape, etapes, phrase: "Ta liste est là.", aFaire: `${pluriel(e.lignesARegler, "point", "points")} à vérifier, puis envoie-la à tes négoces.`, aVerifier: e.lignesARegler }
      : { etape, etapes, phrase: "Ta liste est prête.", aFaire: "Envoie-la à tes négoces, ou ajoute-la au groupé." };
  }
  if (etape === 1) return { etape, etapes, phrase: `Demande envoyée à ${pluriel(e.demandes, "négoce", "négoces")}. Tu seras prévenu à chaque réponse.`, aFaire: null };
  if (etape === 2) {
    const meilleur = e.meilleur ? ` Meilleur prix : ${e.meilleur}.` : "";
    return { etape, etapes, phrase: `${pluriel(e.devis, "devis reçu", "devis reçus")} sur ${pluriel(e.demandes, "demande", "demandes")}.${meilleur}`, aFaire: "Ouvre les devis et choisis chez qui commander." };
  }
  if (!e.commande) return { etape, etapes, phrase: "Chantier terminé.", aFaire: null };
  return { etape, etapes, phrase: "C'est commandé.", aFaire: null };
}

// ——— Le mail d'information au négoce ———

/**
 * « Un mail prévient aussi chaque négoce qu'il existe un regroupement de couvreurs. » Envoyé une fois, quand un artisan
 * ajoute un négoce qui n'était pas encore dans la base du secteur ; jamais le nom des autres artisans ni leurs chantiers.
 */
export function mailRegroupementAuNegoce(m: { negoce: string; departement: string; familles: readonly string[]; artisan: string; stop: string }): { objet: string; texte: string } {
  const qui = m.familles.includes("couverture") ? "couvreurs" : "artisans";
  const secteur = m.departement === "22" ? "des Côtes-d'Armor" : `du ${m.departement}`;
  return {
    objet: `Un regroupement ${qui === "couvreurs" ? "de couvreurs" : "d'artisans"} existe dans votre secteur`,
    texte: [
      "Bonjour,",
      "",
      `${m.artisan} vous a indiqué comme son négoce sur ${NOM_APP}. Des ${qui} ${secteur} y regroupent leurs listes de matériaux pour obtenir un meilleur prix.`,
      "",
      "Quand plusieurs d'entre eux ont besoin des mêmes articles, vous recevez une demande de prix commune par e-mail : un lien, vous déposez votre devis avec vos conditions de livraison (gratuite jusqu'à une distance que vous fixez, un prix par livraison au-delà). Rien à installer, aucun compte à créer.",
      "",
      `Pour ne plus rien recevoir : ${m.stop}`,
      "",
      NOM_APP,
    ].join("\n"),
  };
}

/** Un point géocodé (degrés décimaux). */
export interface Point {
  lat: number;
  lon: number;
}
