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
};

const mots = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** La forme courte d'une question (3 à 6 mots), sinon sa phrase telle quelle. */
export function questionCourte(cle: string, texte: string, nom?: string): string {
  if (/^(?:engine:)?chantier:commune$/.test(cle)) return "Commune du chantier ?";
  const m = /^(?:engine:)?param:([a-z0-9_]+)(?:@([^:]+))?$/.exec(cle);
  if (m) {
    const [, donnee, portee] = m;
    // Le pliage, une fois pour tout le devis.
    if (donnee === "faconnage" && portee === "pieces-pliees") return "Pliage des pièces zinc ?";
    // Le développé d'une pièce nommée : « Rives zinc : développé de la bande zinc ? » → « Développé : rives zinc ? ».
    const piece = donnee === "developpe" ? /^(.+?)\s*:\s*d[ée]velopp[ée]/i.exec(texte)?.[1] : undefined;
    if (piece) return `Développé : ${piece.charAt(0).toLowerCase()}${piece.slice(1)} ?`;
    if (COURTES[donnee!] && (!portee || donnee === "type_crochet")) return COURTES[donnee!]!;
  }
  // Une donnée hors de la table, dont la phrase est longue et le nom court (une valeur par défaut : « Rampant ? ») : son nom.
  if (nom && mots(texte) > 6 && mots(nom) <= 5 && !nom.includes(":") && !/\?$/.test(nom) && !m) return `${nom} ?`;
  return texte;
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
