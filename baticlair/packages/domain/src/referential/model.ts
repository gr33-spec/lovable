/**
 * Référentiel métier BatiClair : ce que BatiClair SAIT, avec la preuve.
 *
 * Il sert deux fois : pour transformer un ouvrage du devis client en liste
 * d'achat (quantitatif), puis pour lire et comparer les réponses des
 * fournisseurs (même famille, mêmes caractéristiques clés). Un métier =
 * un fichier de données de ce format ; le moteur ne change pas.
 *
 * Règle d'or : aucune valeur sans source. Seules les valeurs « verified »
 * servent au calcul ; un brouillon (trouvé sur le web, proposé par l'IA)
 * attend qu'une personne identifiée le vérifie.
 */

/** D'où vient une valeur, de la plus fiable à la moins fiable. */
export type SourceKind =
  /** Fiche technique ou documentation officielle du fabricant. */
  | "manufacturer"
  /** Norme, DTU, avis technique, documentation reconnue. */
  | "standard"
  /** Règle métier BatiClair (géométrie, usage) validée par un professionnel. */
  | "baticlair_rule"
  /** Fiche d'un distributeur (catalogue, site marchand). */
  | "retailer"
  /** Définition (1 pièce = 1 pièce) : rien à prouver. */
  | "definition"
  /**
   * Pratique de métier écrite et validée par un professionnel identifié
   * (référentiel du fondateur). Peut porter une règle, une hypothèse par
   * défaut, et les données d'un produit GÉNÉRIQUE (« faîtière standard ») ;
   * jamais celles d'un produit de marque.
   */
  | "trade_practice"
  | "other";

export interface Source {
  id: string;
  kind: SourceKind;
  title: string;
  publisher?: string;
  url?: string;
  /** Référence d'un document sans adresse (« NF DTU 40.29, § 6.3 »). */
  documentRef?: string;
  /** Date de récupération (AAAA-MM-JJ). */
  retrievedAt: string;
  note?: string;
}

export type VerificationStatus = "draft" | "verified" | "deprecated";

export interface Verification {
  status: VerificationStatus;
  /** Obligatoires dès que la valeur est « verified ». */
  verifiedAt?: string;
  verifiedBy?: string;
  note?: string;
}

/** Ce qui accompagne toute donnée du référentiel. */
export interface Provenance {
  /** Identifiant d'une `Source`. */
  source: string;
  verification: Verification;
  /** Incrémentée à chaque changement de la valeur. */
  version: number;
  note?: string;
  /** §47.1 : les sources se contredisent (statut « contradiction » du tiroir) ; la valeur retenue reste à confirmer. */
  conflict?: string;
}

/**
 * Les cinq natures de savoir, JAMAIS mélangées :
 *  - caractéristique fabricant (largeur utile, pureau mini/maxi) ;
 *  - condition de pose (recouvrement de l'écran selon la pente, pente
 *    minimale admissible : elle autorise ou non un produit, elle ne fixe
 *    pas une quantité) ;
 *  - donnée du chantier (surface, pente, longueurs, pureau retenu) ;
 *  - préférence ou pratique de l'artisan (marge, longueur de liteau habituelle) ;
 *  - conditionnement (palette, rouleau, longueur vendue).
 * Les trois premières et la dernière vivent dans le référentiel (sourcées) ;
 * les données du chantier et les préférences viennent du devis ou de l'artisan.
 */
export type KnowledgeKind = "manufacturer_spec" | "installation_condition" | "site_data" | "artisan_preference" | "packaging";

/** Une valeur chiffrée prouvée : « 0,268 m (fiche Edilians, vérifiée le…) ». */
export interface Fact extends Provenance {
  /** Nature de la donnée (contrôlée selon l'endroit où elle est rangée). */
  kind: "manufacturer_spec" | "installation_condition" | "packaging";
  /** Décimal en texte, point décimal (« 0.268 »). */
  value: string;
  /** Unité du référentiel (« m », « m2 », « u/m2 », « % »). */
  unit: string;
  /**
   * Le nom de la règle en un mot, pour « Quantité à confirmer : colle 4 kg/m² » (§47.3) ; « {v} » y place la valeur et
   * son unité (« {v} rails par cloison » → « 2 rails par cloison »).
   */
  label?: string;
}

/** Caractéristique attendue pour les produits d'une famille. */
export interface AttributeDef {
  key: string;
  label: string;
  unit: string;
}

export interface ProductFamily {
  /** Code stable, le même que les profils métier (« roof_tile »). */
  code: string;
  label: string;
  /** Unité dans laquelle s'exprime le besoin (« u », « ml », « m2 »). */
  needUnit: string;
  /** Caractéristiques chiffrées que ses produits peuvent porter (et que les formules citent). */
  attributes: AttributeDef[];
  /** Caractéristiques à comparer entre deux offres (« même besoin, caractéristique différente »). */
  keyAttributes: string[];
  /**
   * Mots qui désignent la famille dans une ligne de devis (« faîtage »,
   * « faîtière »). Du vocabulaire, jamais une quantité : le mot le plus tôt
   * dans la ligne nomme l'ouvrage (« Gouttière… crochets compris » = gouttière).
   */
  keywords?: string[];
  /**
   * Famille plus précise qu'une autre (« tuile canal » précise « tuile ») : si la ligne est rattachée à la
   * famille générale mais nomme quelque part celle-ci (« Tuiles (fourniture et pose de tuiles canal…) »),
   * c'est elle qui compte. Du vocabulaire, jamais un réglage pour un devis.
   */
  refines?: string;
  /**
   * Consommable (pointes, vis, mastic, bande à joint) : rangé en fin de « Fournitures à chiffrer », dans le groupe
   * « consommables » (§45.3 « du gros au petit, consommables en dernier »).
   */
  consumable?: boolean;
  /**
   * Une précision que le fournisseur ne peut pas deviner et que la ligne du devis ne donne pas (le diamètre d'une
   * sortie de toit) : une question à boutons sur la ligne, la réponse part dans la colonne « précision ». `answered` :
   * expression (texte sans accents, en minuscules) qui dit que la ligne la donne déjà.
   */
  ask?: { question: string; hint?: string; choices: { label: string; value: string }[]; answered: string };
  /**
   * Famille qui l'emporte dès qu'un de ses mots est dans la ligne, où qu'il soit (« Désamiantage de plaques
   * fibres-ciment » : du désamiantage, jamais une ardoise fibres-ciment).
   */
  dominant?: true;
  /** Ce que l'artisan doit savoir quand le devis la cite (l'amiante, §18) : dit en haut de la liste, jamais au fournisseur. */
  warning?: string;
}

/** Façon de vendre un produit : à la pièce, à la longueur de 4 m, au rouleau… */
export interface SellingUnit {
  id: string;
  label: { one: string; many: string };
  /** Contenu, dans une unité de même dimension que le besoin (« 4 m », « 75 m2 », « 1 u »). */
  contains: Fact;
  /** Unité de commande principale (une seule par produit) ; les autres donnent un ordre de grandeur. */
  primary?: boolean;
  /**
   * Compte arrondi au multiple supérieur de ce nombre d'unités (crochets d'ardoise
   * comptés en pièces, arrondis à la centaine : le négoce donne sa boîte, Greg,
   * 7 décembre 2026).
   */
  arrondi?: number;
}

export interface Product {
  id: string;
  family: string;
  /** Nom complet (fabricant, gamme). */
  label: string;
  /** Nom court affiché sur téléphone (« Tuiles HP10 »). */
  shortLabel: string;
  manufacturer?: string;
  /** Appellations chantier et fournisseur (normalisées à la lecture). */
  aliases: string[];
  /**
   * Produit entièrement défini par ce que le devis écrit (« liteau 27×40 ») :
   * reconnu, il ne demande pas de confirmation. Un modèle de marque
   * (« HP10 ») se fait toujours confirmer.
   */
  generic?: boolean;
  attributes: Record<string, Fact>;
  sellingUnits: SellingUnit[];
  note?: string;
}

/**
 * HYPOTHÈSE PAR DÉFAUT d'un paramètre, sourcée et validée : utilisée sans
 * question quand le devis ne dit rien, DITE à l'artisan (« Hypothèses :
 * pente 45 % ») et modifiable d'un geste. Une valeur fixe (« 45 % »), ou une
 * formule sur les autres données (« le pureau mini du fabricant »).
 */
export interface ParamDefault extends Provenance {
  value?: string;
  formula?: string;
  /** Pourquoi, en mots d'artisan (« Pente moyenne d'une toiture »). */
  note?: string;
  /**
   * Valeur VALIDÉE par le fondateur (les tubes de 2 m) : dite, modifiable, mais elle ne rend pas la ligne « à vérifier »
   * (Greg, 22 novembre 2026). Sans ce mot, une valeur par défaut est une hypothèse à vérifier.
   */
  sur?: true;
  /**
   * Hypothèse prise faute de choix de l'artisan, toujours « À vérifier » sur sa ligne jusqu'à son « C'est bon », quelle que soit
   * la valeur (la bobine de 500 ou de 650 sur « Je ne sais pas », Greg, 5 décembre 2026).
   */
  aVerifier?: true;
  /** Comme `aVerifier`, mais seulement quand l'artisan a répondu « Je ne sais pas » (la taille des crochets tirée du DTU). */
  aVerifierSiInconnu?: true;
  /**
   * Le devis nomme la chose sans la préciser (« zinc prépatiné » : quartz ou anthra ?) : l'hypothèse ne vaut plus,
   * on demande (règle du comptoir, §47.8). Mots cherchés dans les lignes de l'ouvrage.
   */
  unlessText?: string[];
  /**
   * Quand une autre donnée est DONNÉE (devis, réponse), l'hypothèse se déduit d'elle et non de la règle générale :
   * des crochets de 11 cm écrits au devis fixent le recouvrement (crochet − 1 cm, Cupa), donc le pureau (D-2026-020).
   */
  whenGiven?: { param: string; formula: string; note: string };
}

/** Paramètre d'un ouvrage : lu dans le devis, supposé par défaut, ou demandé à l'artisan. */
export interface ParamDef {
  key: string;
  label: string;
  unit: string;
  /**
   * « site_data » : propre à ce chantier (lu dans le devis ou demandé) ;
   * « artisan_preference » : habitude de l'entreprise, réutilisable d'un chantier à l'autre.
   */
  kind: "site_data" | "artisan_preference";
  /** Question posée s'il manque (courte, mots simples). */
  question: string;
  hint?: string;
  /** Bornes admises, en variables de formule (« tuile.pureau_min »). */
  range?: { min: string; max: string };
  /** La quantité de la ligne de l'ouvrage EST cette donnée (« 120 m² » = la surface ; « 2 ensembles » = 2 descentes). */
  fromLineQuantity?: boolean;
  /**
   * Seulement depuis une ligne de ces emplacements (« 24 m » de la ligne RIVES = la longueur de rives ;
   * « 480 ml » d'une ligne de liteaux n'en est pas une). Sans restriction : toute ligne de l'ouvrage.
   */
  forSlots?: string[];
  /** Mots qui l'annoncent dans le texte d'une ligne de cet ouvrage (« entraxe 90 cm », « hauteur 4 m »). */
  textLabels?: string[];
  /**
   * Un nombre écrit DEVANT ces mots dans une ligne de l'ouvrage est cette donnée (« 2 descentes de 3 m » : 2 descentes).
   * Toujours un nombre entier en chiffres ; jamais deviné d'un mot.
   */
  textCount?: string[];
  /** Mots permis entre le mot qui annonce la donnée et sa valeur (« crochets inox de 11 cm » : 2). Par défaut : aucun. */
  labelGap?: number;
  /** Un nombre écrit sans unité après le mot (« crochets de 11 ») se lit dans l'unité de la donnée (dans `textRange`). */
  bareNumber?: true;
  /**
   * Une valeur ÉCRITE (devis, voix) contrôlée contre celle que le calcul tire d'une donnée dérivée (Greg, 6 décembre 2026 :
   * le crochet découle du pureau) : valeur = arrondi_sup((dérivée + marge) / pas) × pas, dans l'unité de la dérivée ; si
   * elle diffère de l'écrite, UNE question à deux boutons ({calcul}, {ecrit} dans le texte), jamais en silence.
   */
  controleEcrit?: { derivee: string; marge: string; pas: string; question: string; garder: string; changer: string };
  /** Valeurs plausibles d'une lecture dans le texte, dans l'unité de la donnée : hors de là, ce n'est pas elle (« Ø 2,7 mm »). */
  textRange?: { min: string; max: string };
  /** Sans valeur lue ni répondue : cette hypothèse, dite et modifiable. Sans hypothèse : une question. */
  default?: ParamDefault;
  /** Réponses proposées en boutons (l'artisan ne tape rien) : « Faible (30 %) », « Moyenne (45 %) »… */
  /**
   * `dit` : les mots de l'artisan pour ce bouton quand il répond au clavier ou à la voix (« je plie », « tout fait »).
   * Ils vivent ICI, dans la fiche du métier : le lecteur des réponses est le même pour tous les métiers (Greg, 17 novembre
   * 2026 : « le cœur de Mobiiz doit s'adapter à n'importe quel métier »).
   */
  choices?: { label: string; value: string; dit?: string[] }[];
  /**
   * Une donnée qui ne se DEMANDE JAMAIS à l'artisan (Greg, 17 novembre 2026 : « ne me demande jamais le pureau ») : elle
   * se calcule (`default`) d'après d'autres données, qui se demandent, elles. Une question du modèle sur elle est écartée.
   */
  neverAsk?: true;
  /**
   * JAMAIS DÉDUITE PAR LA LECTURE (devis difficiles, P12, 1er janvier 2027) : la valeur que la lecture d'un devis donne à
   * cette donnée n'est gardée que si le devis l'écrit (un de ses mots-clés). « Crochet inox 100 mm » posé sur volige ne dit
   * pas « à pointe » : la valeur par défaut de la fiche reste, avec sa ⓘ modifiable.
   */
  jamaisDeduite?: true;
  /**
   * AVERTIR SANS IMPOSER (Greg, 13 décembre 2026, corrigé le même jour) : quand la valeur par défaut de cette donnée sort
   * des bornes d'une table (pente sous le premier seuil du NF DTU), elle n'arrête plus l'ouvrage et NE SE DEMANDE PAS :
   * elle se déduit d'une autre donnée quand celle-ci est dite (`depuis` : le crochet écrit au devis), sinon de la valeur la
   * plus proche des tables ; une ⓘ la dit (`dit`, « {v} » sa valeur, « {crochet} » la donnée), « Modifier » rouvre
   * `modifier` ; la ligne porte une alerte discrète, non bloquante (`alerte`, « J'ai compris »).
   */
  horsTable?: { alerte?: string; dit?: string; modifier?: string; depuis?: { param: string; formula: string; note: string } };
  /**
   * Valeur approchée faute de table officielle (la région ardoise prise égale à la zone climatique
   * du département) : dite « estimation » à l'artisan, avec cette raison.
   */
  estimate?: string;
  /** Façon de dire une valeur dans l'explication (« 3 » → « III » pour une région ardoise) ; le calcul garde la valeur. */
  display?: Record<string, string>;
  /**
   * Une qualité ou une teinte qui se NOMME (l'ardoise, l'aspect du zinc, une teinte) : ses boutons ne sont que les plus
   * courantes ; « Autre » laisse écrire, et ce qui s'écrit passe tel quel dans la désignation. Seulement pour une donnée qui
   * ne change aucune quantité (retour du fondateur, 2026-10-10).
   */
  named?: boolean;
  /**
   * Pas encore répondue, la donnée est l'une de ses réponses proposées (le développé : 100 à 400 mm), pas n'importe
   * quelle valeur : ce qui ne dépend pas de laquelle (un bobineau de 500 mm) se calcule sans la demander.
   */
  withinChoices?: boolean;
  /** Un mot de la ligne de l'ouvrage donne la valeur (« VMC » → 0, « fumée » → 1) : lu dans le devis, jamais deviné. */
  textValues?: { value: string; keywords: string[] }[];
  /**
   * La valeur se lit sur les AUTRES ouvrages du devis (« embase adaptée à la couverture » : zinc à joint debout → platine
   * zinc ; ardoises ou tuiles → embase plomb). Deux valeurs possibles dans le même devis : rien n'est déduit, on demande.
   */
  fromWorks?: { value: string; workItems: string[] }[];
  /**
   * La question ne se pose qu'une fois une autre donnée répondue avec cette valeur (« Quelle longueur d'égout ? » seulement
   * après « Non » à « Tes m² comprennent déjà l'égout ? ») : jamais avant, jamais dans une liste de questions d'avance.
   */
  askOnlyAfter?: { param: string; value: string };
  /**
   * Éteinte par une autre question (Greg, 13 décembre 2026 : « j'ai donné le nombre de feuilles, on s'en fout de la taille ») :
   * dès que `param` est posée ou répondue, cette donnée n'est plus demandée et prend `valeur` (dite en ⓘ, modifiable).
   */
  parDefautAvec?: { param: string; valeur: string };
  /**
   * La valeur que prend la donnée quand l'artisan répond « Je ne sais pas » (Greg, 23 novembre 2026 : un développé inconnu
   * fait demander « Combien de feuilles ? »). Absente : « Je ne sais pas » laisse la donnée inconnue, comme avant.
   */
  /**
   * Une question dont chaque réponse change la commande (un nombre de feuilles) : toujours posée, sans rejouer le calcul
   * avec chacun de ses boutons pour la règle des 3 % (§41). Absente : la règle des 3 % s'applique.
   */
  toujoursDemandee?: true;
  /**
   * HYPOTHÈSE = QUESTION (Greg, 5 décembre 2026) : le libellé du bouton qui ouvre la saisie libre, à la place de « Autre »
   * (« Non, je donne les dimensions »), quand la question propose une valeur moyenne (« Oui, 1 × 1 m »).
   */
  autre?: string;
  /**
   * Une réponse qui change d'ouvrage (Greg, 5 décembre 2026 : « PVC » au modèle de la gouttière zinc) : la ligne passe à
   * `ouvrage`, qui la calcule avec ses propres règles, et `donnees` y sont posées comme des réponses (la matière).
   */
  basculeVers?: { valeur: string; ouvrage: string; donnees?: Record<string, string> };
  /**
   * Une réponse « 1,2 × 0,8 » (un rectangle, en mètres ou en centimètres) vaut le périmètre (4 m) et règle aussi la largeur et
   * la profondeur ; le bouton dont la valeur est `oui.perimetre` vaut `oui.largeur` × `oui.profondeur`.
   */
  rectangle?: {
    largeur: string;
    profondeur: string;
    oui: { perimetre: string; largeur: string; profondeur: string };
    /** Les tailles courantes en boutons (Greg, 1er janvier 2027, souche de cheminée) : chaque bouton, par son périmètre, vaut sa largeur et sa profondeur. */
    tailles?: { perimetre: string; largeur: string; profondeur: string }[];
    /** « Je ne sais pas » ou question passée : `param` prend la valeur de la constante `regle` (une feuille par cheminée), dite par `dire` sur la ligne. */
    inconnu?: { param: string; regle: string; dire: string };
  };
  /**
   * LE COUVREUR CHOISIT, MOBIIZ CALCULE (Greg, 30 novembre 2026) : ce que l'artisan choisit en achetant (taille des crochets,
   * largeur de bobine, épaisseur) se DEMANDE, avec ses boutons et « Je ne sais pas », même quand une règle sait le déduire ;
   * la valeur par défaut (la règle du DTU) ne sert qu'en secours, sur « Je ne sais pas ». Lue au devis ou dite : jamais
   * redemandée.
   */
  demandee?: true;
  /** Lu dans les mots de toute ligne de son ouvrage (« Gouttière havraise »), comme une donnée jamais demandée . */
  luDansLesMots?: true;
  /** Demandée seulement quand l'un de ces emplacements est dans la liste (l'espacement des crochets : s'il y a des crochets). */
  siEmplacement?: string[];
  /** Demandée seulement quand l'un de ces ouvrages est dans la liste (« Tes arêtiers : en ardoise ou en zinc ? » : s'il y a des arêtiers). */
  siOuvrage?: string[];
  /** Le texte de la question selon la réponse à une autre donnée (« Bobine de 500 ou de 650 ? » si l'artisan façonne). */
  questionSelon?: { param: string; textes: Record<string, string> };
  /**
   * Ce choix remplace l'exposition du chantier pour cet ouvrage (le crochet fait le recouvrement, la bobine fait l'entraxe) :
   * la question de la zone ne se pose pour lui que si l'artisan répond « Je ne sais pas » à ce choix.
   */
  remplaceExposition?: true;
  inconnu?: {
    valeur: string;
    /** Seulement quand une autre donnée de l'ouvrage a cette valeur (« je plie »). */ si?: { param: string; value: string };
    /** La valeur est une hypothèse : la ligne sort « À vérifier » (Greg, 29 novembre 2026, égout et coupes). */
    aVerifier?: true;
  };
  /**
   * L'artisan retire l'article de ce besoin (« enlève les crochets à pointe ») : la donnée prend cette valeur, et le calcul suit
   * (tout à agrafe, aucun à pointe). Le couvreur choisit son matériel (faux couvreur G2-r14, 5 décembre 2026).
   */
  parRetrait?: { besoin: string; valeur: string; /** Ce que Mobiiz redit après le retrait. */ dire?: string; /** Pourquoi l'article était là, dit si l'artisan le demande. */ pourquoi?: string };
  /**
   * Un choix de l'artisan qui décide d'autres questions (« en ardoise ou en zinc ? » avant « bande de 25 ou de 33 ? ») : tant
   * qu'il attend sa réponse, les questions de ces données sur les lignes de ses ouvrages (`siOuvrage`) ne se posent pas.
   */
  retient?: readonly string[];
  /** La valeur par défaut ne dit rien à l'artisan (0 m d'arêtier quand le devis n'en a pas) : jamais listée en hypothèse. */
  silentDefault?: true;
  /** Lue sur un autre ouvrage seulement si c'est un ouvrage principal (l'aspect du zinc de la couverture, pas d'une bande). */
  onlyFromPrincipal?: true;
  /** Jamais prêtée par un autre ouvrage : ce que le devis écrit pour une pièce ne vaut pas pour sa voisine (§48.6). */
  ownOnly?: true;
  /**
   * UNE SEULE RÉPONSE POUR TOUT LE DEVIS (Greg, 17 novembre 2026 : « je plie : une seule réponse pour tout le devis, plus
   * jamais pièce par pièce »). Les ouvrages dont la donnée porte le même groupe partagent UNE question (celle du groupe,
   * avec ses mots) et sa réponse ; l'artisan peut ensuite changer ce choix pour une pièce (la clé de la pièce passe devant).
   * Écrit dans la fiche du métier : le moteur ne connaît aucun groupe.
   */
  groupe?: { id: string; question: string; hint?: string };
}

/**
 * VALEUR INTERMÉDIAIRE d'un ouvrage (le pureau d'une ardoise, déduit du
 * recouvrement) : une formule sourcée, citée par son nom dans les règles.
 */
export interface DerivedRule extends Provenance {
  key: string;
  label: string;
  unit: string;
  formula: string;
  /** Dite dans les hypothèses à l'artisan (« pureau 10 cm »). */
  shown?: boolean;
}

/**
 * TABLE à une ou deux entrées (recouvrement de l'ardoise selon la pente et
 * la zone) : la cellule retenue est celle des plus grands seuils atteints
 * par chaque entrée ; une entrée sous le premier seuil est hors table (le
 * calcul le dit, il ne devine pas). Citée « table.nom » dans les formules.
 */
export interface LookupTable extends Provenance {
  label: string;
  unit: string;
  axes: { param: string; thresholds: string[] }[];
  /** values[i][j] : i = ligne du premier axe, j = colonne du second (une seule colonne sans second axe). */
  values: string[][];
  note?: string;
}

/**
 * TABLE DE POINTS d'un fabricant (Cupa, §34) : une valeur pour une combinaison EXACTE de données
 * (format de l'ardoise et recouvrement). Elle fait foi ; hors table seulement, `otherwise` calcule
 * (interpolation par la formule du fabricant), et c'est dit. Citée « points.nom ».
 */
export interface PointTable extends Provenance {
  label: string;
  unit: string;
  /** Données comparées à l'égalité, dans l'unité où la table les écrit (« ardoise.longueur » en cm). */
  keys: { variable: string; unit: string }[];
  /** Une ligne = les valeurs des clés, puis la valeur. */
  rows: string[][];
  /** Hors table : cette formule, de même unité. */
  otherwise: string;
  /**
   * Bornes du fabricant : pour un produit donné (les premières clés), la dernière clé doit rester entre
   * le plus petit et le plus grand de ses lignes (32×22 : recouvrement 69 à 103 mm). Au-delà, le produit
   * de cet emplacement n'est pas admis : UNE question, avec les produits admis, le plus proche d'abord.
   */
  admissible?: { slot: string };
  note?: string;
}

/** Place d'un produit dans l'ouvrage (« la tuile », « le liteau »). */
export interface Slot {
  key: string;
  family: string;
  label: string;
  /**
   * L'article suit son ouvrage même s'il n'est pas écrit, dans une dictée (Greg, 28 novembre 2026) comme dans un devis (Greg,
   * 4 décembre 2026, sauf pose au clou) : « 1 crochet par ardoise,
   * partout » (règles du fondateur, skill `regles-metier`).
   */
  dicteAvec?: true;
  /** Départage deux emplacements d'une même famille (« contre-lattage » ≠ « lattage »). */
  keywords?: string[];
  /** La question du comptoir quand le devis ne nomme pas le produit (« Parpaings de 20, de 15 ou de 10 ? »). */
  ask?: string;
  /**
   * Produit par défaut quand le devis ne le précise pas (« liteaux 18×40 pour
   * l'ardoise », « faîtière standard ») : une pratique validée et sourcée,
   * utilisée sans question, dite à l'artisan dans les hypothèses et modifiable.
   * Elle s'efface dès que le devis nomme un produit.
   */
  usual?: { text: string; source: string; productShort?: string; productId?: string; /** Article par défaut validé (voir `ParamDefault.sur`). */ sur?: true; /** Le texte se lit sous l'article (ⓘ) quand ce produit est pris faute de modèle reconnu (Greg, 12 décembre 2026). */ surLaLigne?: true };
  /** La ligne du devis donne une MESURE (« 91 m² de joint debout ») ; rien ne se commande sous ce nom. */
  measureOnly?: true;
  /**
   * Avec `measureOnly` : la ligne part AUSSI telle qu'écrite au devis (« Fenêtre PVC 2 vantaux 120×125 » : la menuiserie
   * se commande comme le devis la décrit), et son nombre compte l'ouvrage pour les fournitures de pose (mousse, mastic).
   */
  orderedAsWritten?: true;
  /**
   * Les caractéristiques lues sur un autre emplacement du même ouvrage suivent celui-ci (la naissance prend la matière
   * et la forme de la gouttière : « zinc demi-ronde »).
   */
  charsFrom?: string;
  /**
   * RÈGLE NUMÉRO UN (fondateur, 2026-10-06) : cet emplacement est une autre FORME de l'article écrit dans l'emplacement
   * nommé (les feuilles 2 × 1 m d'une bande que l'artisan façonne, les bobines d'une couverture joint debout) : il existe
   * dès que cet article est écrit au devis.
   */
  formOf?: string;
  /**
   * §49.1 point 3 : accessoire indissociable d'une ligne écrite, liste FERMÉE (une seule entrée aujourd'hui : la naissance
   * d'une gouttière, §48.7). Toute nouvelle entrée est une décision du fondateur, écrite au §49.1.
   */
  indissociable?: true;
  /**
   * Étape « Suggestions » (Greg, 17 novembre 2026, points 13 à 17) : un oubli probable. Quand un autre article de
   * l'ouvrage est écrit et que celui-ci ne l'est pas, il est PROPOSÉ une fois, dans une carte à cases, avec ces mots ;
   * coché, il vaut un article écrit (ses questions se posent alors) ; non coché, il n'existe pas. Jamais ajouté d'office.
   */
  /**
   * Étape « Suggestions » : la case proposée. `vaut` : les données qu'une case cochée tranche (le « oui » d'un dauphin) ;
   * elles ne se demandent plus (skill du fondateur, 18/11/2026 : cochée, la case vaut l'article écrit).
   * `unlessWorks` : pas proposée quand le devis a déjà l'un de ces ouvrages (une sortie de toit écrite).
   * `onlyOnMeasuredWork` : seulement quand l'article principal de l'ouvrage est écrit avec sa surface (une couverture en m²).
   */
  suggested?: { label: string; vaut?: Record<string, string>; unlessWorks?: string[]; onlyOnMeasuredWork?: true; /** Pas proposée quand cette donnée de l'ouvrage a cette valeur (le faîtage d'un toit à un seul pan). */ unlessParam?: { key: string; value: string }; /** Pas proposée quand une pièce du chantier porte l'un de ces mots (une rive zinc déjà dictée). */ unlessPiece?: string[]; /** Seulement quand l'un de ces emplacements de l'ouvrage est écrit (les pointes de liteaux : avec les liteaux). */ onlyWith?: string[]; /** Proposé aussi quand l'ouvrage n'est pas au devis mais que l'un de ceux-ci y est (les tuyaux de descente d'une gouttière écrite) : cochée, la case ajoute l'ouvrage. */ avecOuvrage?: string[] };
  /**
   * La ligne écrite en mètres se commande en pièces : « 2 descentes de 3 m » = 2 tubes de 3 m (D-2026-020, §49.2.3).
   * `piece` : le nom de la pièce au comptoir (« tube »), « longueur » sinon.
   */
  piecesFrom?: { count: string; length: string; piece?: { one: string; many: string } };
  /**
   * Mots d'une ligne de POSE qui citent cet article sans le chiffrer (« fixation » des descentes = les colliers) : il
   * sort, calculé, mais orange (« le devis parle de fixation sans les chiffrer », §49.6).
   */
  citedBy?: string[];
}

/**
 * Ouvrage que le devis COMPTE (« 2 entourages de cheminée », « 6 jouées ») :
 * du vocabulaire, aucune quantité. Une ligne comptée ainsi n'est jamais un
 * nombre d'articles : c'est un nombre d'ouvrages, ou une ambiguïté à lever.
 */
export interface CountedWork {
  key: string;
  label: { one: string; many: string };
  keywords: string[];
}

/** Besoin matériau d'un ouvrage : une formule sourcée. */
export interface NeedRule extends Provenance {
  id: string;
  slot: string;
  /** Le nom de la règle en un mot, quand elle est « à vérifier » (§47.3 : « Quantité à confirmer : montants 1 par 60 cm »). */
  short?: string;
  /**
   * Formule (voir expression.ts) : paramètres, « slot.caracteristique », « regle.constante », et
   * « commande.<besoin> » : la quantité d'un besoin PRÉCÉDENT du même ouvrage, après sa marge et
   * arrondie à l'unité (un crochet par ardoise COMMANDÉE, pas par ardoise posée).
   */
  formula: string;
  /** Unité du résultat (contrôlée contre la formule au chargement). */
  unit: string;
  /**
   * Cœur de l'ouvrage (les tuiles d'une couverture en tuiles) : déduit dès
   * que l'ouvrage est reconnu. Sinon, un besoin absent du devis n'est que
   * suggéré (« À confirmer »), jamais ajouté d'office.
   */
  core: boolean;
  /** Ce que la règle ne compte pas (dit à l'artisan dans « Voir le calcul »). */
  exclusions?: string;
  /**
   * La donnée que le besoin COUVRE, quand il compte plus qu'elle (« 13 ml » de gouttière, plus 30 mm par jonction) : la liste
   * dit ce qui est couvert (« 13 ml à couvrir »), jamais la longueur gonflée des recouvrements.
   */
  covers?: string;
  /**
   * Ce qui sert au comptoir (§45.3, colonne « précision ») : l'usage de la pièce
   * (« pour façonner la bande d'égout »), une position (« zone fixe de chaque bac »).
   * Une ligne dont on ne sait pas à quoi elle sert porte son usage ici (§45.5).
   */
  precision?: string;
  /**
   * LE DÉTAIL DU CALCUL, POSTE PAR POSTE (Greg, 22 novembre 2026 : « Surface 150 m² × 39,5 = 5 925 · Arêtiers 12 m × 26 =
   * 312 · … · Perte 5 % »). Chaque poste : un libellé en mots simples (gabarit comme `precision`), sa formule, et la donnée
   * qui le règle d'un toucher (`cle`). Leur somme est le besoin avant la perte : le moteur le vérifie. Un poste nul ne se dit pas.
   */
  postes?: { id: string; libelle: string; formule: string; cle?: string; /** Dit pour aider, hors du total (« 5 longueurs couvrent 19,88 m »). */ info?: true }[];
  /**
   * L'unité de vente d'une pièce dont la longueur est une donnée du chantier (Greg, 18 novembre 2026 : « 2 tubes de 3 m »,
   * jamais « 2 pièces ») : deux gabarits, au singulier et au pluriel (« tube de {longueur_tube|m} »).
   */
  pieceUnit?: { one: string; many: string };
  /** Comment la quantité se compte, dit seulement quand le devis écrit une autre quantité (« pour 10 ml, un tous les 50 cm »). */
  basis?: string;
  /**
   * Données sans lesquelles la précision ne s'écrit pas et que le fournisseur ne peut pas deviner (le diamètre d'une
   * sortie de toit) : demandées même si elles ne changent aucune quantité — elles changent l'article.
   */
  precisionRequires?: string[];
  /**
   * Désignation calculée de l'article, à la place du nom du produit générique (« Bobineau {largeur|mm#} × {longueur|m},
   * {epaisseur|mm#} » → « Bobineau 500 × 17 m, 0,65 ») : même écriture que la précision.
   */
  designation?: string;
  /**
   * Besoin hors cœur (core: false) proposé dans « On ajoute ? » (§45.8) comme un consommable, Oui / Non d'un tap :
   * l'égout et le faîtage du joint debout (le comptoir ne demande pas « on les ajoute ? », §47.8). Sauf si une ligne
   * du devis cite déjà l'un de ces mots (la bande d'égout est au devis).
   */
  offer?: { unlessQuoteSays?: string[] };
  /**
   * Une règle que le fondateur n'a pas encore validée (Greg, 30 novembre 2026 : les pattes du joint debout) : la quantité
   * se calcule, et la ligne sort « À vérifier » avec cette phrase, jusqu'à son « C'est bon ».
   */
  aVerifier?: string;
  /** Un calcul qui donne zéro (tout à agrafe : aucun crochet à pointe) : pas de ligne « 0 ». */
  absentSiNul?: true;
  /**
   * Besoin qui n'existe que si ces données sont connues (« tuiles de rive »
   * seulement si le devis donne une longueur de rives) : sinon il est omis,
   * sans question ni « inconnu ».
   */
  requires?: string[];
  /**
   * Condition d'existence (« faconnage < 2 ») : le besoin n'existe que si elle est vraie. Tant que
   * ses données ne sont pas connues, le besoin existe et pose sa question (« tu façonnes ? »).
   */
  /**
   * La ligne reste visible, orange, tant que la donnée de sa condition attend sa réponse (les crochets d'ardoise avant
   * « Agrafe ou pointe ? ») : seulement si cette donnée ne fait que l'article (`precisionRequires`).
   */
  ligneEnAttente?: true;
  when?: string;
  /**
   * §49.1 point 4 : consommable de pose (pointes, vis, pattes, étain, silicone). Il ne sort que si l'artisan a dit OUI à
   * la question consommables, et seulement lié à une ligne écrite (`consumableFor` : l'emplacement qui doit être écrit ;
   * sans lui, n'importe quel article écrit de l'ouvrage). Une famille marquée « consumable » l'est d'office.
   */
  consumable?: true;
  consumableFor?: string;
  /**
   * Quantité ESTIMÉE (les feuilles d'un zinc façonné sur place, d'après le développé) : la ligne sort orange avec cette
   * phrase (« ajuste selon ton façonnage », §49.6), jusqu'au « C'est bon » de l'artisan.
   */
  estimate?: string;
  /**
   * HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : la dimension retenue, écrite sous l'article (« Compté pour 2 cheminées de
   * 1 m × 1 m, soit 8 m de solin »), à l'écran, dans le PDF et l'e-mail. Mêmes marques que les postes : « {= formule} » et
   * « {donnée|m} » ; « {donnée|pluriel:cheminée:cheminées} » accorde au nombre. Plusieurs phrases : la première qui s'écrit
   * sans donnée inconnue ni mesure nulle (« de 0 m »). Aucune : rien n'est écrit.
   */
  hypothese?: string | string[];
  /** La donnée que « Modifier » rouvre sous l'hypothèse (« perimetre_cheminee ») ; tout est recalculé à la réponse. */
  hypotheseCle?: string;
  /**
   * La dimension est SUPPOSÉE (la cheminée de 1 × 1 m) : l'hypothèse part aussi chez le négoce (PDF). Sans ce drapeau, elle
   * n'explique qu'un calcul fait sur des mesures connues (la gouttière lue au devis) : à l'écran seulement.
   */
  hypotheseSupposee?: true;
  /**
   * La règle se lit sur la ligne FERMÉE, même verte (Greg, 8 décembre 2026, check UX point 6 : « 1 crochet à pointe pour 5 »,
   * visible sans l'ouvrir). Sans ce drapeau, l'hypothèse d'une ligne prête ne se lit qu'en l'ouvrant.
   */
  hypotheseVisible?: true;
  /**
   * Calculateur de feuilles (Greg, 22 novembre 2026) : le besoin est une PART de feuille (bandes ÷ bandes par feuille), pas
   * encore arrondie. La liste additionne les parts de toutes les pièces du même article et n'arrondit qu'une fois : les
   * pièces de plusieurs ouvrages partagent les mêmes feuilles.
   */
  partage?: true;
}

export interface WorkItemType {
  id: string;
  trade: string;
  label: string;
  /**
   * Rang de l'ouvrage dans la liste des fournitures (retour du fondateur, 2026-10-04) : l'ouvrage principal, puis
   * les points singuliers, puis l'évacuation des eaux ; les consommables ferment la liste. Absent : point singulier.
   */
  section?: "principal" | "singulier" | "evacuation";
  /** Familles du devis qui signalent cet ouvrage. */
  triggers: string[];
  /**
   * §48.6 « une question par pièce de zinguerie écrite au devis » : un ouvrage qui range plusieurs pièces différentes
   * (bandes de solin, de rive, de ventilation…) devient une INSTANCE par ligne écrite dès qu'il en a deux
   * (« bandes-zinc__<ligne> ») : chacune ses données (développé, aspect), son façonnage, sa question.
   */
  perLine?: true;
  params: ParamDef[];
  slots: Slot[];
  /** Constantes de règle (recouvrement minimal…), chacune sourcée. Citées « regle.cle ». */
  constants: Record<string, Fact>;
  /** Valeurs intermédiaires (pureau de l'ardoise), citées par leur clé. */
  derived?: DerivedRule[];
  /** Tables (recouvrement selon pente et zone), citées « table.nom ». */
  tables?: Record<string, LookupTable>;
  /** Tables de points de fabricant (valeur exacte, formule hors table), citées « points.nom ». */
  points?: Record<string, PointTable>;
  needs: NeedRule[];
}

/**
 * Marge de casse ou de coupe recommandée par une source. Jamais
 * universelle : elle vise une famille, et peut se restreindre à un produit
 * ou à un ouvrage (la plus précise l'emporte). Sans règle, c'est le
 * réglage de l'artisan, sinon 0 % affiché.
 */
/** Séparateur d'une instance d'ouvrage par ligne (« bandes-zinc__12 ») ; permis dans une clé de réponse. */
export const INSTANCE_SEP = "__";
/** L'ouvrage du référentiel d'un identifiant, instance par ligne comprise (« bandes-zinc__12 » → « bandes-zinc »). */
export const baseOf = (workItemId: string | undefined): string => (workItemId ?? "").split(INSTANCE_SEP)[0]!;

export interface WasteRule extends Provenance {
  family: string;
  product?: string;
  workItem?: string;
  /** Un seul emplacement de l'ouvrage (les liteaux, pas les contre-liteaux, même s'ils sont de la même famille). */
  slot?: string;
  /** Seulement quand une donnée de l'ouvrage a cette valeur (le toit compliqué : 10 % au lieu de 5 %). */
  when?: { param: string; value: string };
  /** En pourcentage (« 5 » = 5 %). */
  rate: string;
}

/**
 * Deux savoirs distincts :
 *  - DONNÉE PRODUIT (caractéristiques, conditionnements) : prouvée par le
 *    fabricant, une norme ou un distributeur, jamais par l'habitude ;
 *  - RÈGLE DE MISE EN ŒUVRE (formules, constantes, marges) : norme, DTU,
 *    ou règle BatiClair validée par un professionnel.
 */
export const PRODUCT_DATA_SOURCES: readonly SourceKind[] = ["manufacturer", "standard", "retailer", "definition"];
/** Un produit GÉNÉRIQUE (sans marque) peut en plus tenir ses données d'une pratique métier validée. */
export const GENERIC_PRODUCT_DATA_SOURCES: readonly SourceKind[] = [...PRODUCT_DATA_SOURCES, "trade_practice"];

export interface Referential {
  id: string;
  /** Version des données (incrémentée à chaque modification), enregistrée avec chaque calcul. */
  version: string;
  trade: string;
  sources: Source[];
  families: ProductFamily[];
  products: Product[];
  workItems: WorkItemType[];
  wasteRules: WasteRule[];
  /** Ouvrages comptés à l'unité dans les devis (vocabulaire). */
  countedWorks?: CountedWork[];
  /**
   * RÈGLE NUMÉRO UN (§49.1, tous les tiroirs, tous les métiers) : seuls les articles écrits au devis sortent (leur forme
   * d'achat comprise), plus la naissance indissociable et les consommables acceptés. Absent : la règle s'applique.
   * `false` : VALIDATION DU RÉFÉRENTIEL seulement (ses formules sur tous les articles), jamais pour un artisan.
   */
  writtenOnly?: boolean;
  /**
   * §49.9 (2026-10-09) : une ligne du quantitatif nomme une fourniture, jamais la phrase du devis. Les unités qui ne sont
   * jamais une fourniture (heures, jours, forfait) : une telle ligne est hors quantitatif, repliée sous « N lignes sans
   * fourniture », sauf la fourniture que la lecture extrait de la prestation (sous-lignes, puis texte).
   */
  withoutSupplyUnits?: string[];
}
