import { MENTION_RATIOS, priceLeak, NEW_PROJECT_NAME, brefComplet, brefMorceauComplet, sansFaconnage, mentionDeMiseAJour, type LigneDeVersion } from "@baticlair/domain";
import { NOM_APP, CONDITIONS_PDF, hexCouleurPdf, MODELE_PDF_DEFAUT, PHRASE_REPONSE_PDF, quantiteEtUnite, TITRE_PDF, type ModelePdf } from "@baticlair/domain";
// Le test du prix (§42.2, §43.5) vit dans le domaine, à côté du bref (§50.7) qui s'en sert aussi.
export { priceLeak };
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";

/**
 * CE QUE REÇOIT LE FOURNISSEUR (référentiel §42, §43, §45) : une DEMANDE DE DEVIS, jamais une commande.
 * Un mail court (§45.2) et un seul PDF structuré (§45.3), assemblés depuis des données déjà calculées, sans IA.
 * L'aperçu avant envoi (§45.9), l'export « Exporter la liste en PDF » et le PDF joint sont trois rendus du MÊME
 * document (`packetDocument`). Aucun prix n'y entre : les montants du devis client n'existent pas ici.
 */
export interface PacketSupply {
  designation: string;
  /** Dans l'unité de vente, avec la longueur à couvrir quand elle diffère (« 4 longueurs de 4 m (13 ml à couvrir) »). */
  quantite: string;
  /** Ce qui sert au comptoir (« pour façonner 13 ml de bande, développé 33 cm », « croquis joint »). */
  precision: string | null;
  /** En fin de tableau, groupe « consommables » (§45.3, §45.8). */
  consommable?: boolean;
  /** Clé de l'article dans la liste : l'aperçu (§45.9) corrige la liste elle-même. Jamais imprimée. */
  cle?: string;
}

/** L'en-tête et la signature : les coordonnées du compte, jamais saisies à l'envoi (§45.2, §45.3). */
export interface PacketSender {
  /** Prénom ou nom de l'artisan (signature du mail). */
  nom: string;
  adresse: string | null;
  siret: string | null;
  telephone: string | null;
  /** L'e-mail de contact de l'entreprise, IMPRIMÉ sur le document ; jamais l'e-mail de connexion de l'artisan. */
  email: string | null;
  /** L'adresse de réponse de secours (en-tête du mail seulement, jamais imprimée) quand l'adresse Mobiiz n'existe pas. */
  emailReponse?: string | null;
}

export interface SupplierPacket {
  entreprise: string;
  chantier: string;
  commune: string | null;
  /** Date de la demande, AAAA-MM-JJ. */
  date: string;
  /** Lignes prêtes à charger, en texte (« désignation : quantité ») ; les demandes d'avant le §45 n'ont que celles-ci. */
  articles: string[];
  /** Bloc 3 « À préciser avec vous » : la ligne du devis et sa mesure, « merci de proposer ce que vous avez ». */
  a_chiffrer: string[];
  /** Bloc 1 « Le chantier en bref » : 5 à 8 faits confirmés, jamais une hypothèse de l'app. */
  resume: string[];
  /** Le bref du négoce (`brefDuNegoce`) : une phrase propre, une info par morceau ; prime sur le résumé de l'écran. */
  bref_negoce?: string | null;
  /** Bloc 4 (§42) : le devis sans les prix, une ligne par ouvrage. */
  detail: { libelle: string; mesure: string | null; precisions: string[] }[];
  /** Case « Joindre le détail du devis » (§42.2) : bloc 4 et PS du mail. */
  joindre_detail: boolean;
  /** Lien « une question ? » (§43.2, v3.1) ; null tant qu'il n'existe pas. */
  question_lien: string | null;
  /** Croquis joints à un article (dimensions d'une couvertine…) : rendus en pages du PDF, joints au mail. */
  croquis?: { article: string; id: string; nom: string; commentaire: string | null }[];
  /** §45 : bloc 2 « Fournitures à chiffrer », tableau désignation · quantité · précision. */
  fournitures?: PacketSupply[];
  /** §45.2 : la première phrase du mail, tirée du devis (« Je vous envoie la liste des fournitures pour… »). */
  phrase?: string;
  /** §45.2 : la signature et l'en-tête. */
  expediteur?: PacketSender;
  /** §45.3 : référence courte du chantier, à droite de l'en-tête. */
  reference?: string;
  /** Le mot de l'artisan, s'il en a écrit un, en paragraphe du mail. */
  message?: string | null;
  /**
   * L'e-mail réécrit par l'artisan dans l'aperçu (Greg, 24 décembre 2026), pour ce chantier ; il remplace tout le texte.
   * Gardé avec ses repères (`modeleDuMail`) : le nombre d'articles, la livraison et le lien restent justes à l'envoi.
   */
  mail?: string | null;
  /** Réponse souhaitée avant le… (date en toutes lettres). */
  echeance?: string | null;
  /** Lot final, point 3 : le prénom de l'artisan (signature « Jean, Toitures Martin »). */
  prenom?: string | null;
  /** Lot final, point 3 : la famille de la demande (« couverture »), dans l'objet. */
  famille?: string | null;
  /** Lot final, point 4 : tutoiement choisi dans l'aperçu (vouvoiement par défaut). */
  tutoie?: boolean;
  /** §52 : le métier n'a pas encore été relu par un artisan ; le PDF porte « Ratios en cours de validation ». */
  ratios_en_validation?: boolean;
  /** Assistant (Greg, 31 octobre 2026, points 9 et 11) : l'adresse du chantier, si l'artisan la donne. */
  adresse_chantier?: string | null;
  /** Assistant, point 11 : « Livraison sur chantier le 12 novembre », « Retrait au dépôt »… si l'artisan le dit. */
  livraison?: string | null;
  /**
   * LES VERSIONS APRÈS L'ENVOI (Greg, 24 décembre 2026) : la version de la liste que porte cette demande (1 au premier envoi)
   * et la liste ENTIÈRE figée à ce moment, pour dire plus tard ce qui a changé depuis.
   */
  version?: number;
  liste_figee?: LigneDeVersion[];
  /** Une demande qui met à jour une liste déjà envoyée : sa version et ce qui change, dit en tête du mail et du PDF. */
  mise_a_jour?: { version: number; changements: string[] };
}

/** Le fichier d'un croquis, lu au moment de rendre le PDF (jamais gardé dans la demande figée). */
export interface SketchFile {
  id: string;
  mimeType: string;
  bytes: Uint8Array;
}

const dateFr = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, "1er ");
};

/**
 * « Test » → « chantier Test » ; un nom qui le dit déjà reste tel quel. Un chantier encore sans nom (créé depuis le « + »,
 * devis sans client ni ville : test complet du 21 octobre, « chantier Nouveau chantier » dans l'objet) devient « chantier ».
 */
export const chantierLabel = (name: string) => (name.trim() === NEW_PROJECT_NAME ? "chantier" : /^chantier\b/i.test(name.trim()) ? name.trim() : `chantier ${name.trim()}`);

/** §45.2 : « Demande de devis · [entreprise] · [nom du chantier] ([ville]) ». */
export function packetSubject(p: SupplierPacket): string {
  // Lot final, point 3 (Greg) : « Entreprise Dupont : demande de prix couverture, Paimpol ».
  const quoi = ["demande de prix", p.famille?.trim().toLowerCase()].filter(Boolean).join(" ");
  const objet = `${p.entreprise.trim() || "Demande de prix"}${p.entreprise.trim() ? ` : ${quoi}` : ""}${p.commune ? `, ${p.commune}` : ""}`;
  // Greg, 24 décembre 2026 : une liste modifiée après son envoi repart en « Mise à jour (version 2) », dit dès l'objet.
  return p.mise_a_jour ? `${mentionDeMiseAJour(p.mise_a_jour.version)} · ${objet}` : objet;
}

/** Le titre du bloc « ce qui change » d'une mise à jour, en tête du PDF. */
export const titreDeMiseAJour = (version: number): string => `${mentionDeMiseAJour(version)} : ce qui change`;

/** Le paragraphe du mail d'une mise à jour : elle remplace la liste déjà envoyée, et ce qui change, ligne par ligne. */
function paragrapheDeMiseAJour(p: SupplierPacket): string[] {
  if (!p.mise_a_jour) return [];
  const tu = !!p.tutoie;
  return [`${mentionDeMiseAJour(p.mise_a_jour.version)} : cette liste remplace celle que je ${tu ? "t'ai" : "vous ai"} déjà envoyée. Ce qui change :\n${p.mise_a_jour.changements.map((c) => `- ${c}`).join("\n")}`];
}

/**
 * Le pied du mail, discret. Greg, 12 novembre 2026 (dossier de corrections UX, point 5) : une demande de prix
 * individuelle ne porte jamais la signature des achats groupés (« des artisans qui achètent ensemble »).
 */
export const PIED_MAIL_NEGOCE = `Demande de prix envoyée avec ${NOM_APP}.`;

/** La signature : « Jean, Toitures Martin » (lot final, point 3). Jamais l'e-mail personnel de l'artisan. */
export function packetSignature(p: SupplierPacket): string {
  const prenom = p.prenom?.trim() || p.expediteur?.nom?.trim().split(/\s+/)[0] || "";
  return [prenom, p.entreprise.trim()].filter(Boolean).join(", ");
}

/** Le texte libre par défaut, le seul que l'artisan peut modifier dans l'aperçu (lot final, point 4). */
export function texteLibreParDefaut(p: SupplierPacket): string {
  const tu = !!p.tutoie;
  const phrase = (p.phrase ?? `Je vous envoie la liste des fournitures pour le ${chantierLabel(p.chantier)}${p.commune ? ` à ${p.commune}` : ""}.`).replace(/\bJe vous envoie\b/, tu ? "Je t'envoie" : "Je vous envoie");
  return `${phrase} ${tu ? "Peux-tu m'envoyer ta proposition tarifaire ?" : "Pourriez-vous m'adresser votre proposition tarifaire ?"}`;
}

/** Le lien de réponse tel que l'aperçu le montre (le vrai est propre à chaque négoce, créé à l'envoi). */
export const LIEN_APERCU = "(votre lien personnel)";
/** Le lien pour créer son accès négoce, tel que l'aperçu le montre (le vrai est propre à chaque négoce ; absent s'il a déjà son accès). */
export const LIEN_ACCES_APERCU = "(son lien pour créer son accès)";

/**
 * LE MAIL AU NÉGOCE. RÈGLE CHANGÉE (Greg, 17 novembre 2026) : court et neutre, « Bonjour, » sans prénom, une phrase qui dit
 * le chantier et le nombre d'articles, comment répondre (répondre à l'e-mail, ou chiffrer en ligne), le portable, la
 * signature. Plus de paragraphe sur la création d'un compte (elle se propose en bas de la page de chiffrage), plus de
 * pied « envoyé avec ». Avant : le prénom du commercial, un texte libre plus long, l'invitation à créer son accès.
 * Ce qui ne change pas : jamais de pression, jamais le nombre de négoces consultés, jamais l'e-mail personnel de
 * l'artisan ; la date n'apparaît que si l'artisan en a choisi une.
 */
export function packetMail(p: SupplierPacket, o: { prenomCommercial?: string | null; lien?: string | null; acces?: string | null } = {}): string {
  const tu = !!p.tutoie;
  const tel = p.expediteur?.telephone?.trim();
  // Seules les lignes chiffrées partent (un point non réglé reste dans l'app) : le compte dit ce que le PDF montre.
  const n = enVoie(p).length;
  const metier = p.famille?.trim().toLowerCase();
  // « un chantier de couverture ardoise à Ploubazlanec » : le chantier tel que le bref le nomme, sans ses mesures ; sinon
  // le métier et la commune.
  const nomme = /\bpour (un chantier[^:.]*)/.exec(p.phrase ?? "")?.[1]?.trim();
  // L'artisan a réécrit l'e-mail dans l'aperçu : c'est le sien qui part, avec le vrai lien du négoce.
  if (p.mail?.trim()) return mailDeLArtisan(p, p.mail, o.lien ?? null);
  const chantier = (nomme ? sansFaconnage(nomme) : null) || `un chantier${metier ? ` de ${metier}` : ""}${p.commune ? ` à ${p.commune}` : ""}`;
  const voici = `Voici une demande de prix pour ${chantier} (liste en pièce jointe, ${n} article${n > 1 ? "s" : ""}).`;
  return [
    "Bonjour,",
    ...paragrapheDeMiseAJour(p),
    // Le texte que l'artisan a écrit lui-même dans l'aperçu remplace la phrase d'ouverture ; sinon la phrase neutre.
    ...(p.message?.trim() ? [p.message.trim(), `La liste est en pièce jointe (${n} article${n > 1 ? "s" : ""}).`] : [voici]),
    phraseLivraison(p.commune),
    ...(p.echeance ? [tu ? `Si possible, réponse souhaitée avant le ${p.echeance}.` : `Si possible, réponse souhaitée avant le ${p.echeance}.`] : []),
    // Le lien est seul sur sa ligne, sans point derrière : un point collé à une adresse la casse dans certaines messageries.
    // RÈGLE CHANGÉE (Greg, 11 décembre 2026 : « presque tous font leur devis dans leur logiciel ») : le devis PDF d'abord,
    // comme la page du lien ; avant, « chiffrez en ligne en 2 minutes ».
    phraseReponse(tu, o.lien ?? null),
    ...(tel ? [`Une question ? ${tel}.`] : []),
    `Merci d'avance,\n${packetSignature(p)}`,
  ].join("\n");
}

const phraseReponse = (tu: boolean, lien: string | null) =>
  `Pour répondre : ${tu ? "réponds" : "répondez"} simplement à cet e-mail avec ${tu ? "ton" : "votre"} devis PDF en pièce jointe${lien ? `, ou ${tu ? "dépose-le" : "déposez-le"} sur cette page (sans compte) :\n${lien}` : "."}`;

const compteArticles = (p: SupplierPacket) => {
  const n = enVoie(p).length;
  return `${n} article${n > 1 ? "s" : ""}`;
};

/**
 * L'E-MAIL MODIFIÉ PAR L'ARTISAN (Greg, 24 décembre 2026 : « la possibilité de modifier le mail à cet endroit »). Le texte tel
 * qu'il l'a écrit, où trois passages que l'app connaît deviennent des repères : le nombre d'articles, la phrase de livraison
 * et le lien. Une liste changée après coup, ou une demande partie en plusieurs lots, ne dit donc jamais un faux nombre.
 */
export function modeleDuMail(p: SupplierPacket, texte: string): string {
  return texte
    .replace(/\r\n?/g, "\n")
    .replace(`(liste en pièce jointe, ${compteArticles(p)})`, "(liste en pièce jointe, {articles})")
    .replace(`en pièce jointe (${compteArticles(p)})`, "en pièce jointe ({articles})")
    .replace(phraseLivraison(p.commune), "{livraison}")
    // Le lien est seul sur sa ligne : c'est là qu'il devient le bouton « Déposer mon devis » ; une seule fois.
    .split(LIEN_APERCU)
    .map((t, i) => (i === 0 ? t.replace(/[ \t]+$/, "") : t.replace(/^[ \t]*\.?[ \t]*/, "")))
    .reduce((debut, suite, i) => (i === 1 ? `${debut}${debut && !debut.endsWith("\n") ? "\n" : ""}{lien}${suite && !suite.startsWith("\n") ? "\n" : ""}${suite}` : `${debut}${suite}`))
    .trim();
}

function mailDeLArtisan(p: SupplierPacket, modele: string, lien: string | null): string {
  let t = modele.trim().replace("{articles}", () => compteArticles(p)).replace("{livraison}", () => phraseLivraison(p.commune));
  if (p.echeance && !t.includes(p.echeance)) t += `\nSi possible, réponse souhaitée avant le ${p.echeance}.`;
  // Sans le lien, le négoce ne pourrait plus déposer son devis : effacé par l'artisan, il revient à la fin.
  if (lien) t = t.includes("{lien}") ? t.replace("{lien}", () => lien) : `${t}\n\n${phraseReponse(!!p.tutoie, lien)}`;
  else t = t.replace(/, ou d[ée]pose[zr]?-le sur cette page \(sans compte\) :\n\{lien\}/, ".").replace("{lien}", "");
  return t;
}

/** Mise en forme HTML (texte et HTML, pour la délivrabilité). */
export { mailEnHtml } from "../../../platform/email/mail-html.js";

/** Les demandes d'avant le §45 : « Ardoises : 9 200 pièces » → une ligne du tableau. */
function supplies(p: SupplierPacket): PacketSupply[] {
  if (p.fournitures) return p.fournitures;
  return p.articles.map((a) => {
    const i = a.lastIndexOf(" : ");
    return i > 0 ? { designation: a.slice(0, i), quantite: a.slice(i + 3), precision: null } : { designation: a, quantite: "", precision: null };
  });
}

/** Les lignes qui partent : celles qui ont une quantité (jamais « ? » ni « à préciser »). */
const enVoie = (p: SupplierPacket): PacketSupply[] => supplies(p).filter((r) => r.quantite.trim() && !/\?|à préciser/i.test(r.quantite));

/** LE DOCUMENT (§45.3), tel que le fournisseur le reçoit : le PDF et l'aperçu (§45.9) en sont deux rendus. */
export interface PacketDocument {
  entete: {
    entreprise: string;
    /** Adresse, SIRET, téléphone et mail (ce que le compte en a). */
    coordonnees: string[];
    titre: string;
    chantier: string;
    ville: string | null;
    date: string;
    reference: string | null;
    /** §52 : « Ratios en cours de validation » quand le métier n'a pas encore été relu par un artisan, sinon null. */
    mention: string | null;
  };
  destinataire: string | null;
  blocs: (
    /** `numero` 0 : un bloc sans numéro (le bref, en petit dans un cadre). */
    | { numero: number; titre: string; kind: "list"; lignes: string[] }
    | { numero: number; titre: string; kind: "table"; colonnes: [string, string, string]; lignes: PacketSupply[] }
  )[];
  croquis: { article: string; nom: string; commentaire: string | null }[];
  /** Assistant, point 9 : l'adresse du chantier et la livraison, quand elles sont connues (rien d'inventé). */
  chantierInfos: string[];
  /**
   * Assistant, point 10 : « Merci d'envoyer votre proposition commerciale à l'adresse suivante : » et l'adresse où la
   * réponse revient (celle qui sert déjà de « Répondre à » du mail ; jamais une adresse inventée), puis les conditions.
   */
  reponse: { phrase: string; adresse: string; conditions: string } | null;
  pied: { question: string | null; mention: string };
}

const BREF = "Le chantier en bref";
/**
 * LIVRAISON (Greg, 30 novembre 2026) : « Par défaut, toute demande part EN LIVRAISON. » Le PDF et l'e-mail le disent
 * toujours ; si l'artisan va chercher le matériel lui-même, il déduit la ligne du devis du négoce (aucune question).
 */
export function phraseLivraison(commune: string | null | undefined): string {
  const c = commune?.trim();
  return `Livraison sur chantier${c ? ` à ${c}` : ""}. Merci d'indiquer le prix de la livraison sur une ligne séparée.`;
}
/** Le titre de la section de contexte (elle s'appelait « Détail du devis » et répétait le tableau). */
export const TITRE_COMPLEMENTS = "Informations complémentaires sur le chantier";
/**
 * LA DESCRIPTION COMPACTE (Greg, 5 décembre 2026, point 5) : en tête du PDF, deux ou trois petites lignes qui disent le
 * chantier ; jamais une référence, une dimension ni une quantité (elles sont dans le tableau). « Couverture en ardoises
 * (50 m²), format 32×22. » devient « Couverture en ardoises. ».
 */
export function descriptionCompacte(phrase: string): string | null {
  // Un fait « donnée : valeur » dont la valeur est un nombre (« Longueur du rampant : 7 m », « Ø 80 ») part en entier.
  const morceaux = phrase.replace(/[.!?]$/, "").split(/,\s+|;\s+/).filter((m) => {
    const v = /\s:\s(.+)$/.exec(m)?.[1];
    return !(v !== undefined ? /\d/.test(v) : /^Ø\s*\d/.test(m.trim()));
  });
  const t = morceaux
    .map((avant) => {
      const m = avant
        .replace(/\s*\([^)]*\d[^)]*\)/g, "")
        .replace(/\b(?:format|dév\.?|développé|Ø|diam\.?|largeur|longueur|épaisseur|section|pente|rampant|réf\.?|référence)\s*:?\s*\d(?:[\d\s,.x×/]*\d)?(?:\s*(?:m²|m2|ml|mm|cm|m|°|%))?/giu, "")
        .replace(/\b\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?(?:\s*(?:cm|mm|m))?/gu, "")
        .replace(/\b\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|mm|cm|m|°|%|kg|pièces?|u)(?![\p{L}])/giu, "")
        .replace(/\b[A-Z]{1,3}\d{2,}\b/g, "")
        .replace(/^\s*\d+(?:[.,]\d+)?\s+/, "")
        .replace(/\s*(?:\b(?:de|d'|à|en)\s*)?\b\d+(?:[.,]\d+)?\b/giu, "")
        .replace(/(?:\s+(?:de|du|des|d'|à|sur|en))+\s*$/giu, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      // Une mesure dont le chiffre est parti (« Longueur du rampant 7 m ») ne laisse que son nom : rien à décrire.
      return /\d/.test(avant) && /^(?:longueur|largeur|hauteur|surface|épaisseur|diamètre|pente|rampant|développé)$/iu.test(m) ? "" : m;
    })
    .filter((m) => /\p{L}{3,}/u.test(m) && brefMorceauComplet(m))
    .join(", ");
  if (!t) return null;
  const phraseFinie = t.charAt(0).toUpperCase() + t.slice(1);
  return `${phraseFinie}.`;
}

/**
 * DROIT AU BUT (Greg, 17 novembre 2026) : « le négoce reçoit une commande claire, rien d'autre ». Le document allégé :
 * l'en-tête (l'entreprise, l'adresse de réponse Mobiiz, le nom du chantier, la date, la référence), deux lignes de
 * description au plus, le tableau (la section « À préciser » est retirée le 5 décembre 2026). RÈGLES CHANGÉES : avant, une
 * section 3 « Informations complémentaires sur le chantier », l'e-mail
 * personnel de l'artisan dans l'en-tête et le pied. Maintenant : jamais l'e-mail personnel (la réponse revient à l'adresse
 * Mobiiz du chantier, dans le bloc de réponse, qui garde le texte de Greg), aucune note destinée à l'artisan, aucun
 * « ? » ; une ligne sans quantité n'est pas dans le tableau, elle est « À préciser ».
 */
export function packetDocument(p: SupplierPacket, options: { destinataire?: string | null; reponse?: string | null } = {}): PacketDocument {
  const s = p.expediteur;
  const reponse = options.reponse?.trim() || null;
  // Jamais l'e-mail personnel de l'artisan : la réponse revient à l'adresse Mobiiz du chantier, dite dans le bloc de réponse.
  const coordonnees = [s?.adresse, s?.siret ? `SIRET ${s.siret}` : null, s?.telephone?.trim() || null].filter((x): x is string => !!x);
  const blocs: PacketDocument["blocs"] = [];
  let n = 0;
  // Une mise à jour le dit EN TÊTE, avec ce qui change (Greg, 24 décembre 2026) ; la liste entière suit, comme toujours.
  if (p.mise_a_jour) blocs.push({ numero: 0, titre: titreDeMiseAJour(p.mise_a_jour.version), kind: "list", lignes: p.mise_a_jour.changements.length ? p.mise_a_jour.changements : ["La liste ci-dessous remplace la précédente."] });
  // Deux lignes de description, pas plus : le bref de l'écran, coupé en phrases.
  // Faux couvreur G2 (4 décembre 2026, juge : la commune dite trois fois) : l'en-tête et « Livraison sur chantier à … » la
  // donnent déjà ; « Chantier à <commune>. » ne se redit pas dans le bref (« , bord de mer » reste, seul).
  const commune = p.commune?.trim();
  const sansRedite = (t: string): string | null => {
    const m = commune ? /^Chantier à (.+?)(?:, (.+?))?\.$/.exec(t) : null;
    if (!m || m[1]!.trim().toLowerCase() !== commune!.toLowerCase()) return t;
    return m[2] ? `${m[2].charAt(0).toUpperCase()}${m[2].slice(1)}.` : null;
  };
  // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : le bref du négoce est une phrase propre tirée des faits (« Couverture zinc à
  // joint debout, 2 pans de 17 × 6 m (204 m²), zinc naturel 0,65 mm. ») ; à défaut, le résumé de l'écran compacté, et
  // jamais une phrase coupée (`brefComplet`).
  const brefNet = p.bref_negoce?.trim() && brefComplet(p.bref_negoce) ? p.bref_negoce.trim() : null;
  const phrases = brefNet
    ? [brefNet]
    : p.resume.flatMap((t) => t.split(/(?<=[.!?])\s+/)).map((t) => sansRedite(t.trim())).map((t) => (t ? descriptionCompacte(t) : null)).filter((t): t is string => !!t && brefComplet(t));
  const sansTravail = phrases.map((t) => sansFaconnage(t)).filter((t) => t.length > 1).map((t) => (/[.!?]$/.test(t) ? t : `${t}.`));
  if (sansTravail.length > 0) blocs.push({ numero: 0, titre: BREF, kind: "list", lignes: sansTravail.slice(0, 3) });
  // Du gros au petit, matériau principal en premier, consommables en dernier (§45.3).
  // Retour du fondateur (2026-10-12) : « 222 ml : écris 222 m » ; un mètre linéaire se dit « m » dans le document.
  const metres = (t: string) => t.replace(/(\d)\s*ml\b/g, "$1 m");
  // Greg, 12 décembre 2026 : « on commande des fournitures, jamais du travail » : aucun mot de façonnage chez le négoce.
  const propre = (t: string) => sansFaconnage(t.replace(/\s*[;,]?\s*[^;,]*au choix du fournisseur/gi, "").replace(/\s*\([^)]*\?[^)]*\)/g, "").trim());
  const rows = supplies(p).map((r) => ({ ...r, designation: propre(r.designation), quantite: metres(r.quantite), precision: r.precision ? propre(metres(r.precision)) || null : null }));
  const chiffrees = rows.filter((r) => r.quantite.trim() && !/\?|à préciser/i.test(r.quantite));
  const ordered = [...chiffrees.filter((r) => !r.consommable), ...chiffrees.filter((r) => r.consommable)];
  if (ordered.length > 0) blocs.push({ numero: ++n, titre: "Fournitures à chiffrer", kind: "table", colonnes: ["Désignation", "Quantité", "Précision"], lignes: ordered });
  // RÈGLE CHANGÉE (Greg, 5 décembre 2026, « ce que voit l'artisan ≠ ce que reçoit le négoce ») : avant, une section
  // « 2. À préciser » listait les lignes sans quantité et celles à chiffrer → un point non réglé ne part jamais chez le
  // négoce : il reste dans l'app, en haut de la liste (« À valider avant l'envoi »), jusqu'à sa réponse.
  const tel = s?.telephone?.trim();
  return {
    entete: { entreprise: p.entreprise, coordonnees, titre: TITRE_PDF, chantier: chantierLabel(p.chantier), ville: p.commune, date: dateFr(p.date), reference: p.reference ?? null, mention: p.ratios_en_validation ? MENTION_RATIOS : null },
    destinataire: options.destinataire ?? null,
    blocs,
    croquis: (p.croquis ?? []).map((c) => ({ article: c.article, nom: c.nom, commentaire: c.commentaire })),
    chantierInfos: [p.adresse_chantier?.trim() ? `Adresse du chantier : ${p.adresse_chantier.trim()}` : null, p.livraison?.trim() ? `Livraison : ${p.livraison.trim()}` : null, phraseLivraison(p.commune)].filter((x): x is string => !!x),
    // Le bloc de réponse (texte de Greg, 31 octobre 2026, mot pour mot) : l'adresse où répondre, puis ce qu'on attend du négoce.
    reponse: reponse ? { phrase: PHRASE_REPONSE_PDF, adresse: reponse, conditions: CONDITIONS_PDF } : null,
    pied: { question: tel ? `Une question sur ce chantier ? ${tel}` : null, mention: `Généré avec ${NOM_APP}` },
  };
}

/** Le texte du document, ligne à ligne : ce que l'aperçu montre et ce que le PDF écrit (§45.7 test 10). */
export function packetDocumentLines(d: PacketDocument): string[] {
  const out = [d.entete.entreprise, ...d.entete.coordonnees, d.entete.titre, d.entete.chantier, ...(d.entete.ville ? [d.entete.ville] : []), d.entete.date, ...(d.entete.reference ? [`Réf. ${d.entete.reference}`] : []), ...(d.entete.mention ? [d.entete.mention] : [])];
  if (d.destinataire) out.push(`À l'attention de : ${d.destinataire}`);
  out.push(...d.chantierInfos);
  for (const b of d.blocs) {
    out.push(b.numero > 0 ? `${b.numero}. ${b.titre}` : b.titre);
    if (b.kind === "list") out.push(...b.lignes);
    else for (const r of b.lignes) out.push([r.designation, r.quantite, r.precision ?? ""].join(" | "));
  }
  for (const c of d.croquis) out.push(`Croquis : ${[c.article, c.nom, ...(c.commentaire ? [c.commentaire] : [])].join(" · ")}`);
  if (d.reponse) out.push(d.reponse.phrase, d.reponse.adresse, d.reponse.conditions);
  return out;
}


/** Le vocabulaire du §45.4 : rien de la cuisine interne ne sort, jamais « commande ». */
export function forbiddenWord(text: string): string | null {
  // Le nom de l'application, l'ancien comme le nouveau (24 octobre 2026), n'apparaît jamais chez le fournisseur.
  const m = new RegExp(`\\b(?:commandes?|commander|command[ée]e?s?|bon de commande|r[ée]f[ée]rentiel|moteur|BatiClair|${NOM_APP}|zone climatique|poids pos[ée]|marge comprise|r[èe]gle de calcul)\\b`, "i").exec(text);
  return m ? m[0] : null;
}

/** Les caractères que la police standard du PDF ne sait pas écrire (WinAnsi) : remplacés, jamais une erreur. */
/** Les initiales de l'entreprise (« BATI INVEST » → « BI », « Couverture Le Goff » → « CL ») : deux lettres au plus. */
export function initiales(nom: string): string {
  const mots = nom.trim().split(/[\s'’-]+/).filter((m) => /^[\p{L}\d]/u.test(m) && !/^(?:de|du|des|la|le|les|et|sarl|sas|sasu|eurl|ei|sa)$/i.test(m));
  return mots.slice(0, 2).map((m) => m[0]!.toUpperCase()).join("");
}

function pdfSafe(text: string): string {
  return text
    .replace(/≈/g, "env.")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFFŒœ–—‘’“”…€•]/g, "?");
}

const INK = rgb(0.11, 0.12, 0.15);
const MUTED = rgb(0.42, 0.44, 0.5);
const RULE = rgb(0.85, 0.86, 0.89);
const BAND = rgb(0.95, 0.96, 0.97);
const BLANC = rgb(1, 1, 1);

/** « #FED206 » → la couleur pdf-lib, et l'encre lisible dessus (noire sur une teinte claire, blanche sur une foncée). */
function teinte(hex: string): { fond: ReturnType<typeof rgb>; texte: ReturnType<typeof rgb>; doux: ReturnType<typeof rgb>; claire: boolean } {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const claire = lum > 0.55;
  return { fond: rgb(r, g, b), texte: claire ? INK : BLANC, doux: rgb(r + (1 - r) * 0.86, g + (1 - g) * 0.86, b + (1 - b) * 0.86), claire };
}

/** Une zone d'une ligne du tableau dans le PDF rendu (points PDF, origine en bas à gauche), pour l'aperçu interactif. */
export interface ZonePdf {
  cle: string;
  page: number;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface OptionsPdf {
  logo?: { bytes: Uint8Array; type: string } | null;
  destinataire?: string | null;
  /** Assistant, point 8 : Essentiel, Classique (par défaut) ou Détaillé : la même donnée, trois présentations. */
  modele?: ModelePdf | null;
  /** Assistant, point 12 : la couleur principale (identifiant de `COULEURS_PDF`). */
  couleur?: string | null;
  /** Assistant, point 10 : l'adresse où revient la réponse du négoce. */
  reponse?: string | null;
  /** Rempli, s'il est donné, des zones des lignes (clé de l'article, page, rectangle). */
  zones?: ZonePdf[];
}

/**
 * LE PDF « Demande de prix — Matériaux » (§45.3 ; assistant, points 8 à 12) : portrait, en-tête et pied sur toutes les
 * pages, les blocs dans l'ordre, le tableau désignation · caractéristiques · quantité · unité, puis l'adresse de réponse.
 * Le logo du compte à gauche (sinon le nom en gros). Trois modèles, une seule mise en page de fond :
 * - Essentiel : sans bref ni couleur de fond, le tableau et la réponse ;
 * - Classique (par défaut) : un filet de couleur, le bref encadré, le tableau à en-tête coloré ;
 * - Détaillé : en plus, les lignes numérotées et alternées, le bloc chantier et la description en clair.
 */
export async function packetPdf(p: SupplierPacket, sketches: readonly SketchFile[] = [], options: OptionsPdf = {}): Promise<Uint8Array> {
  const d = packetDocument(p, { destinataire: options.destinataire ?? null, reponse: options.reponse ?? null });
  const modele: ModelePdf = options.modele ?? MODELE_PDF_DEFAUT;
  const couleur = teinte(hexCouleurPdf(options.couleur));
  // Un filet prend la teinte ; un titre de couleur sur fond blanc : la teinte si elle est foncée, sinon l'encre.
  const accentTrait = couleur.fond;
  const accentTexte = couleur.claire ? INK : couleur.fond;
  const doc = await PDFDocument.create();
  doc.setTitle(packetSubject(p));
  doc.setProducer(NOM_APP);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | null = null;
  try {
    if (options.logo) logo = options.logo.type === "image/png" ? await doc.embedPng(options.logo.bytes) : await doc.embedJpg(options.logo.bytes);
  } catch {
    logo = null; // Un logo illisible : le nom de l'entreprise en gros, jamais une erreur d'envoi.
  }
  const A4: [number, number] = [595.28, 841.89];
  const margin = 48;
  const footer = 54;
  const width = A4[0] - 2 * margin;
  const headed: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const wrap = (text: string, font: PDFFont, size: number, max: number): string[] => {
    const lines: string[] = [];
    let current = "";
    for (const w of pdfSafe(text).split(" ")) {
      const candidate = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= max) current = candidate;
      else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
    return lines.length > 0 ? lines : [""];
  };
  const right = (text: string, font: PDFFont, size: number, top: number, color = INK) => {
    const t = pdfSafe(text);
    page.drawText(t, { x: A4[0] - margin - font.widthOfTextAtSize(t, size), y: top, size, font, color });
  };

  /** L'en-tête de chaque page : logo et coordonnées à gauche, le titre, le chantier, la date et la référence à droite. */
  const header = () => {
    // Classique et Détaillé : un filet de la couleur choisie en haut de chaque page.
    if (modele !== "essentiel") page.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: accentTrait });
    const top = A4[1] - margin;
    let left = top;
    if (logo) {
      const scale = Math.min(150 / logo.width, 54 / logo.height, 1);
      page.drawImage(logo, { x: margin, y: top - logo.height * scale, width: logo.width * scale, height: logo.height * scale });
      left = top - logo.height * scale - 6;
      page.drawText(pdfSafe(d.entete.entreprise), { x: margin, y: left - 9, size: 9.5, font: bold, color: INK });
      left -= 12;
    } else {
      // Greg, 17 novembre 2026 : « Logo de l'entreprise ou initiales, jamais le logo Mobiiz. »
      const ini = pdfSafe(initiales(d.entete.entreprise));
      if (ini) {
        page.drawRectangle({ x: margin, y: top - 40, width: 40, height: 40, color: modele === "essentiel" ? INK : accentTrait });
        page.drawText(ini, { x: margin + (40 - bold.widthOfTextAtSize(ini, 16)) / 2, y: top - 26, size: 16, font: bold, color: modele === "essentiel" || !couleur.claire ? BLANC : INK });
        left = top - 46;
      }
      for (const l of wrap(d.entete.entreprise, bold, 13, width * 0.5)) {
        page.drawText(l, { x: margin, y: left - 13, size: 13, font: bold, color: INK });
        left -= 17;
      }
    }
    for (const c of d.entete.coordonnees) {
      for (const l of wrap(c, regular, 8.5, width * 0.5)) {
        page.drawText(l, { x: margin, y: left - 9, size: 8.5, font: regular, color: MUTED });
        left -= 11;
      }
    }
    let r = top;
    right(d.entete.titre, bold, 15, r - 15, modele === "essentiel" ? INK : accentTexte);
    r -= 20;
    for (const t of [d.entete.chantier, d.entete.ville, d.entete.date, d.entete.reference ? `Réf. ${d.entete.reference}` : null]) {
      if (!t) continue;
      right(t, regular, 9.5, r - 10);
      r -= 13;
    }
    // §52 : sous le chantier, en gras, la mention du métier pas encore relu par un artisan.
    if (d.entete.mention) {
      right(d.entete.mention, bold, 9.5, r - 10);
      r -= 13;
    }
    const bottom = Math.min(left, r) - 10;
    page.drawLine({ start: { x: margin, y: bottom }, end: { x: A4[0] - margin, y: bottom }, thickness: 0.8, color: RULE });
    y = bottom - 16;
  };
  const newPage = () => {
    page = doc.addPage(A4);
    headed.push(page);
    header();
  };
  const room = (h: number) => {
    if (y - h < footer + 8) newPage();
  };
  const write = (text: string, font: PDFFont, size: number, opts: { indent?: number; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    for (const line of wrap(text, font, size, width - (opts.indent ?? 0))) {
      room(size * 1.4);
      page.drawText(line, { x: margin + (opts.indent ?? 0), y: y - size, size, font, color: opts.color ?? INK });
      y -= size * 1.4;
    }
    y -= opts.gap ?? 0;
  };

  newPage();
  if (d.destinataire) {
    write("Destinataire", regular, 8.5, { color: MUTED });
    write(d.destinataire, bold, 11, { gap: 10 });
  }
  // Le chantier (adresse, livraison) : seulement ce que l'artisan a donné.
  if (d.chantierInfos.length > 0) {
    write("Chantier", bold, 8.5, { color: MUTED });
    for (const l of d.chantierInfos) write(l, regular, 10);
    y -= 10;
  }
  const numerote = modele === "detaille";
  // Désignation · caractéristiques · quantité · unité (point 9) ; Essentiel : les caractéristiques sous la désignation.
  // Droit au but (Greg, 17 novembre 2026) : la colonne « Caractéristiques » ne se montre que si une ligne en a (ce que
  // l'artisan a écrit lui-même, un croquis joint) ; vide, elle laisse sa place à la désignation.
  const avecPrecisions = d.blocs.some((b) => b.kind === "table" && b.lignes.some((r) => !!r.precision));
  const precisionCol = avecPrecisions ? "Caractéristiques" : "";
  const cols =
    modele === "essentiel"
      ? [width * 0.62, width * 0.14, width * 0.24]
      : numerote
        ? avecPrecisions ? [width * 0.06, width * 0.36, width * 0.28, width * 0.12, width * 0.18] : [width * 0.06, width * 0.62, width * 0.02, width * 0.12, width * 0.18]
        : avecPrecisions ? [width * 0.4, width * 0.3, width * 0.12, width * 0.18] : [width * 0.68, width * 0.02, width * 0.12, width * 0.18];
  const entetes = modele === "essentiel" ? ["Désignation", "Quantité", "Unité"] : numerote ? ["N°", "Désignation", precisionCol, "Quantité", "Unité"] : ["Désignation", precisionCol, "Quantité", "Unité"];
  let numero = 0;
  for (const b of d.blocs) {
    if (b.kind === "list" && b.numero === 0 && b.titre !== BREF) {
      // La mise à jour : dans tous les modèles, en clair, avant tout le reste.
      room(40);
      write(b.titre, bold, 11, { gap: 4 });
      for (const l of b.lignes) {
        room(14);
        page.drawText("•", { x: margin + 2, y: y - 10, size: 10, font: regular, color: MUTED });
        write(l, regular, 10, { indent: 14 });
      }
      y -= 12;
      continue;
    }
    if (b.kind === "list" && b.numero === 0) {
      if (modele === "essentiel") continue; // Essentiel : la liste seule.
      if (numerote) {
        // Détaillé : la description du chantier en clair, en paragraphe.
        room(40);
        write("Description du chantier", bold, 11, { gap: 4, color: accentTexte });
        for (const l of b.lignes) write(l, regular, 10, { gap: 2 });
        y -= 12;
        continue;
      }
      // Le bref : un paragraphe en petit, dans un cadre fin, avant la liste (retour du fondateur, 2026-10-11).
      const pad = 10;
      const size = 8.5;
      const lines = b.lignes.flatMap((l) => wrap(l, regular, size, width - 2 * pad));
      const h = pad + 11 + lines.length * size * 1.4 + pad - 2;
      room(h + 14);
      page.drawRectangle({ x: margin, y: y - h, width, height: h, color: BAND, borderColor: RULE, borderWidth: 0.8 });
      page.drawText(pdfSafe(b.titre), { x: margin + pad, y: y - pad - 7.5, size: 7.5, font: bold, color: MUTED });
      let ty = y - pad - 11;
      for (const l of lines) {
        page.drawText(l, { x: margin + pad, y: ty - size, size, font: regular, color: INK });
        ty -= size * 1.4;
      }
      y -= h + 18;
      continue;
    }
    // Les fournitures, ce que le fournisseur chiffre : le plus grand titre de la page.
    const big = b.kind === "table";
    room(big ? 48 : 40);
    write(`${b.numero}. ${b.titre}`, bold, big ? 14 : 12, { gap: big ? 6 : 4 });
    if (b.kind === "list") {
      for (const l of b.lignes) {
        room(14);
        page.drawText("•", { x: margin + 2, y: y - 10, size: 10, font: regular, color: MUTED });
        write(l, regular, 10, { indent: 14 });
      }
      y -= 10;
      continue;
    }
    const headRow = () => {
      room(22);
      const fond = modele === "essentiel" ? BAND : couleur.fond;
      const encre = modele === "essentiel" ? MUTED : couleur.texte;
      page.drawRectangle({ x: margin, y: y - 16, width, height: 16, color: fond });
      let x = margin + 4;
      entetes.forEach((c, i) => {
        page.drawText(pdfSafe(c), { x, y: y - 11.5, size: 8.5, font: bold, color: encre });
        x += cols[i]!;
      });
      y -= 20;
    };
    headRow();
    let consumables = false;
    for (const r of b.lignes) {
      if (r.consommable && !consumables) {
        consumables = true;
        room(18);
        write("Consommables", bold, 8.5, { color: MUTED, indent: 4 });
      }
      numero += 1;
      const { quantite, unite } = quantiteEtUnite(r.quantite);
      const precision = r.precision ?? "";
      const cells: { lignes: string[]; font: PDFFont; size: number; color: ReturnType<typeof rgb> }[] =
        modele === "essentiel"
          ? [
              { lignes: [...wrap(r.designation, regular, 9.5, cols[0]! - 10), ...(precision ? wrap(precision, regular, 8, cols[0]! - 10) : [])], font: regular, size: 9.5, color: INK },
              { lignes: wrap(quantite, bold, 9.5, cols[1]! - 8), font: bold, size: 9.5, color: INK },
              { lignes: wrap(unite, regular, 9, cols[2]! - 8), font: regular, size: 9, color: INK },
            ]
          : [
              ...(numerote ? [{ lignes: [String(numero)], font: regular, size: 8.5, color: MUTED }] : []),
              { lignes: wrap(r.designation, regular, 9.5, cols[numerote ? 1 : 0]! - 10), font: regular, size: 9.5, color: INK },
              { lignes: wrap(precision, regular, 8.5, cols[numerote ? 2 : 1]! - 8), font: regular, size: 8.5, color: MUTED },
              { lignes: wrap(quantite, bold, 9.5, cols[numerote ? 3 : 2]! - 8), font: bold, size: 9.5, color: INK },
              { lignes: wrap(unite, regular, 9, cols[numerote ? 4 : 3]! - 8), font: regular, size: 9, color: INK },
            ];
      const h = Math.max(...cells.map((c) => c.lignes.length)) * 12.5 + 6;
      if (y - h < footer + 8) {
        newPage();
        headRow();
      }
      if (numerote && numero % 2 === 0) page.drawRectangle({ x: margin, y: y - h + 2, width, height: h, color: couleur.doux });
      let x = margin + 4;
      cells.forEach((c, i) => {
        c.lignes.forEach((l, k) => {
          // Essentiel : la précision sous la désignation, en petit et en gris.
          const sousLigne = modele === "essentiel" && i === 0 && k >= wrap(r.designation, regular, 9.5, cols[0]! - 10).length;
          page.drawText(l, { x, y: y - 10 - k * 12.5, size: sousLigne ? 8 : c.size, font: c.font, color: sousLigne ? MUTED : c.color });
        });
        x += cols[i]!;
      });
      if (r.cle && options.zones) options.zones.push({ cle: r.cle, page: headed.indexOf(page), x: margin, y: y - h + 2, largeur: width, hauteur: h });
      y -= h;
      page.drawLine({ start: { x: margin, y: y + 2 }, end: { x: A4[0] - margin, y: y + 2 }, thickness: 0.4, color: RULE });
    }
    y -= 12;
  }
  if (d.croquis.length > 0) {
    room(30);
    write("Croquis joints (en fin de document)", bold, 10, { gap: 2 });
    for (const c of d.croquis) write([c.article, c.nom, ...(c.commentaire ? [c.commentaire] : [])].join(" · "), regular, 9.5, { indent: 14 });
    y -= 8;
  }
  // La réponse (point 10) : la phrase, l'adresse en gras, les conditions ; un cadre au filet de la couleur choisie.
  if (d.reponse) {
    const pad = 12;
    const adresse = wrap(d.reponse.adresse, bold, 11, width - 2 * pad);
    const phrase = wrap(d.reponse.phrase, regular, 9.5, width - 2 * pad);
    const conditions = wrap(d.reponse.conditions, regular, 8.5, width - 2 * pad);
    const h = pad + phrase.length * 13 + 4 + adresse.length * 15 + 6 + conditions.length * 11.5 + pad - 4;
    room(h + 10);
    page.drawRectangle({ x: margin, y: y - h, width, height: h, color: modele === "essentiel" ? BLANC : couleur.doux, borderColor: modele === "essentiel" ? RULE : accentTrait, borderWidth: modele === "essentiel" ? 0.8 : 1.2 });
    let ty = y - pad;
    for (const l of phrase) {
      page.drawText(l, { x: margin + pad, y: ty - 9.5, size: 9.5, font: regular, color: INK });
      ty -= 13;
    }
    ty -= 4;
    for (const l of adresse) {
      page.drawText(l, { x: margin + pad, y: ty - 11, size: 11, font: bold, color: INK });
      ty -= 15;
    }
    ty -= 6;
    for (const l of conditions) {
      page.drawText(l, { x: margin + pad, y: ty - 8.5, size: 8.5, font: regular, color: MUTED });
      ty -= 11.5;
    }
    y -= h + 10;
  }
  // Les croquis des articles, à la suite : une page par photo (titrée de l'article), les pages d'un PDF telles quelles.
  for (const c of p.croquis ?? []) {
    const file = sketches.find((s) => s.id === c.id);
    if (!file) continue;
    try {
      if (file.mimeType === "application/pdf") {
        const src = await PDFDocument.load(file.bytes, { ignoreEncryption: true });
        for (const copied of await doc.copyPages(src, src.getPageIndices())) doc.addPage(copied);
        continue;
      }
      const image = file.mimeType === "image/png" ? await doc.embedPng(file.bytes) : file.mimeType === "image/jpeg" ? await doc.embedJpg(file.bytes) : null;
      newPage();
      write(`Croquis — ${c.article}`, bold, 12, { gap: 2 });
      if (c.commentaire) write(c.commentaire, regular, 10, { gap: 4 });
      if (!image) {
        write(`${c.nom} : format d'image joint au mail (non affichable dans ce PDF).`, regular, 10);
        continue;
      }
      const box = { w: width, h: y - footer - 8 };
      const scale = Math.min(box.w / image.width, box.h / image.height, 1);
      page.drawImage(image, { x: margin, y: y - image.height * scale, width: image.width * scale, height: image.height * scale });
    } catch {
      // Un fichier illisible ne bloque jamais la demande : il reste cité dans « Croquis joints » et joint au mail.
    }
  }
  // Le pied de chaque page : la question et le contact, le numéro de page, et en petit « Généré avec Mobiiz ».
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    if (!headed.includes(pg)) return;
    pg.drawLine({ start: { x: margin, y: footer - 4 }, end: { x: A4[0] - margin, y: footer - 4 }, thickness: 0.6, color: RULE });
    if (d.pied.question) pg.drawText(pdfSafe(d.pied.question), { x: margin, y: footer - 18, size: 8.5, font: regular, color: INK });
    const num = `Page ${i + 1} / ${pages.length}`;
    pg.drawText(num, { x: A4[0] - margin - regular.widthOfTextAtSize(num, 8.5), y: footer - 18, size: 8.5, font: regular, color: MUTED });
    pg.drawText(pdfSafe(d.pied.mention), { x: margin, y: footer - 31, size: 6.5, font: regular, color: MUTED });
  });
  return doc.save();
}
