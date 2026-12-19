/**
 * DES MOTS SIMPLES DANS LA DISCUSSION (Greg, 16 novembre 2026 : « pas de "Zone climatique" ni "Bord de mer, ou plus de
 * 500 m". Exemple : "Ton chantier est où ?" avec "Bord de mer", "Intérieur des terres", "Montagne" »). Seuls les MOTS
 * changent : la clé et les valeurs envoyées au calcul restent celles du référentiel (le bord de mer et la montagne sont la
 * même zone, deux boutons pour une même valeur). Aucun import : l'écran l'utilise tel quel.
 */
export interface QuestionAffichee {
  texte: string;
  options: { label: string; value: string; dit?: string[] }[];
}

const ZONE = /^(?:engine:)?param:zone(?:@|$)/;

/**
 * DES QUESTIONS DE 3 À 6 MOTS (Greg, 6 décembre 2026, iPhone : « Commune du chantier ? », « Taille des crochets ? »). RÈGLE
 * CHANGÉE : avant, la phrase entière de la fiche (« Dernière chose : ton chantier est dans quelle commune (pour la
 * livraison) ? ») → la forme courte de la donnée ; les boutons disent le reste. Seuls les mots changent, jamais la clé ni
 * les valeurs. Une question qui a besoin de son contexte (un doute écrit au devis : « 13 m d'arêtiers : chaque arêtier, ou
 * les 4 en tout ? ») garde sa phrase.
 */
const COURTES: Readonly<Record<string, string>> = {
  longueur_crochet: "Taille des crochets ?",
  type_crochet: "Agrafe ou pointe ?",
  qualite_ardoise: "Qualité de l'ardoise ?",
  egout_compris: "Égout et coupes compris ?",
  modele_gouttiere: "Modèle de gouttière ?",
  developpe_gouttiere: "Développé de la gouttière ?",
  espacement_crochets: "Espacement des crochets ?",
  diametre_descente: "Diamètre des descentes ?",
  matiere_descente: "Matière des descentes ?",
  nb_descentes: "Combien de descentes ?",
  hauteur_descente: "Hauteur d'une descente ?",
  epaisseur_zinc: "Épaisseur du zinc ?",
  largeur_bobine: "Largeur de bobine ?",
  largeur_bobine_tasseaux: "Largeur de bobine ?",
  longueur_rampant: "Longueur du rampant ?",
  pente: "Pente du toit ?",
  // 8 MOTS AU PLUS, UNE LIGNE, DES BOUTONS (Greg, 12 décembre 2026, dictée zinc réelle). Les boutons disent le reste.
  situation: "Exposition du chantier ?",
  ardoises_a_prevoir: "Combien d'ardoises à prévoir ?",
  longueur_rives: "Longueur totale des rives ?",
  longueur_pieces: "Pièces pliées : 2 m ou 1 m ?",
  raccord_couverture: "Raccord pour quelle couverture ?",
  pose_fenetres: "Fenêtres séparées ou ensemble ?",
  perimetre_cheminee: "Cheminée de 1 × 1 m ?",
  bacs_longs: "Rampant long : bobine ou bacs ?",
  fixation_crochet: "Crochets : chevrons ou bandeau ?",
  longueur_tube: "Tubes de 2 m ou 4 m ?",
  monopente: "Un pan ou deux ?",
  nb_pans: "Un pan ou deux ?",
  coudes_par_descente: "Coudes par descente ?",
  dauphin: "Un dauphin par descente ?",
  toit_complique: "Toit compliqué ?",
  aretier_ferme: "Arêtiers : ardoise ou zinc ?",
  sortie_faconnee: "Tu façonnes ta sortie ?",
  rives_tasseaux: "Fin du pan, de chaque côté ?",
};

/** Le nombre de MOTS d'une question (un signe seul, « ? », « : », « × », n'est pas un mot). */
export const motsDeQuestion = (t: string) => t.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
export const MOTS_MAX_QUESTION = 8;

/**
 * Le filet des 8 mots, pour une question qui n'a pas sa forme courte : sans sa parenthèse, sans la phrase d'explication qui
 * la précède (« Tu vas remanier. Je te prévois… ? » → la dernière phrase), puis le nom de la donnée. Une question qui cite
 * une valeur du devis (un doute écrit : des chiffres dans la phrase) garde ses chiffres.
 */
function auPlusHuitMots(texte: string, nom?: string): string {
  if (motsDeQuestion(texte) <= MOTS_MAX_QUESTION) return texte;
  let t = texte.replace(/\s*\([^)]*\)/g, "").replace(/\s+\?/g, " ?").trim();
  if (motsDeQuestion(t) <= MOTS_MAX_QUESTION) return t;
  const phrases = t.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const derniere = phrases[phrases.length - 1]!;
  if (phrases.length > 1 && /\?$/.test(derniere) && motsDeQuestion(derniere) <= MOTS_MAX_QUESTION && motsDeQuestion(derniere) >= 2) return derniere;
  if (nom && motsDeQuestion(nom) <= 6 && !/\d/.test(t)) return `${nom.replace(/\s*\?$/, "")} ?`;
  return t;
}

const mots = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** La forme courte d'une question (3 à 6 mots), sinon sa phrase telle quelle. */
export function questionCourte(cle: string, texte: string, nom?: string): string {
  if (/^(?:engine:)?chantier:commune$/.test(cle)) return "Commune du chantier ?";
  const m = /^(?:engine:)?param:([a-z0-9_]+)(?:@([^:]+))?$/.exec(cle);
  if (m) {
    const [, donnee, portee] = m;
    // Le pliage, une fois pour tout le devis.
    if (donnee === "faconnage" && portee === "pieces-pliees") return "Pliage des pièces zinc ?";
    if (donnee === "faconnage" && /joint-debout|tasseaux/.test(portee ?? "")) return "Tu façonnes tes bacs ?";
    if (donnee === "faconnage") {
      const p = /^([^:,]{3,28})\s*:/.exec(texte)?.[1];
      return p ? `Pliage : ${p.charAt(0).toLowerCase()}${p.slice(1)} ?` : "Pliage des pièces zinc ?";
    }
    // « Pour le faîtage, combien de feuilles de zinc te faut-il ? » → « Combien de feuilles pour le faîtage ? ».
    const feuilles = /^Pour (.+?), combien de feuilles/i.exec(texte)?.[1];
    if (feuilles) return auPlusHuitMots(`Combien de feuilles pour ${feuilles} ?`, "Combien de feuilles de zinc");
    // Un doute écrit au devis : « Le devis dit 11 cm, le calcul donne 14 cm. Je garde lequel ? » → « Devis 11 cm, calcul 14 cm : lequel ? ».
    const ecart = /^Le devis dit (.+?), le calcul donne (.+?)\. Je garde lequel \?$/.exec(texte);
    if (ecart) return `Devis ${ecart[1]}, calcul ${ecart[2]} : lequel ?`;
    // Le développé d'une pièce nommée : « Rives zinc : développé de la bande zinc ? » → « Développé : rives zinc ? ».
    const piece = donnee === "developpe" ? /^(.+?)\s*:\s*d[ée]velopp[ée]/i.exec(texte)?.[1] : undefined;
    if (piece) return `Développé : ${piece.charAt(0).toLowerCase()}${piece.slice(1)} ?`;
    if (COURTES[donnee!] && (!portee || donnee === "type_crochet" || motsDeQuestion(texte) > MOTS_MAX_QUESTION)) return COURTES[donnee!]!;
    return auPlusHuitMots(texte, nom);
  }
  // Une donnée hors de la table, dont la phrase est longue et le nom court (une valeur par défaut : « Rampant ? ») : son nom.
  if (nom && mots(texte) > 6 && mots(nom) <= 5 && !nom.includes(":") && !/\?$/.test(nom) && !m) return `${nom} ?`;
  return auPlusHuitMots(texte);
}

export function questionEnMotsSimples(cle: string, texte: string, options: readonly { label: string; value: string; dit?: string[] }[], nom?: string): QuestionAffichee {
  if (ZONE.test(cle) && options.some((o) => o.value === "3") && options.some((o) => o.value === "1")) {
    const autres = options.filter((o) => !["1", "2", "3"].includes(o.value));
    return {
      texte: "Ton chantier est où ?",
      options: [
        { label: "Bord de mer", value: "3" },
        { label: "Intérieur des terres", value: "1" },
        { label: "Montagne", value: "3" },
        ...(options.some((o) => o.value === "2") ? [{ label: "Entre les deux", value: "2" }] : []),
        ...autres,
      ],
    };
  }
  return { texte: questionCourte(cle, texte, nom), options: [...options] };
}

/**
 * LE MOT DU COUVREUR (Greg, 19 décembre 2026, iPhone : « Tu veux poser la fenêtre ? » pour une fenêtre de toit). Sur un
 * chantier de couverture, « fenêtre » seul est ambigu : on dit « fenêtre de toit » (ou « Velux », seulement quand le mot est
 * dit). Une porte-fenêtre, une « fenêtre de toit » déjà dite, un Velux ne bougent pas.
 */
export function fenetreDuCouvreur(texte: string): string {
  return texte.replace(/(?<![-\p{L}])([Ff])en[êe]tre(s?)(?![-\p{L}])(?!\s+(?:de\s+toit|de\s+toiture|velux)\b)/giu, (_m, f: string, s: string) => `${f}enêtre${s} de toit`);
}
