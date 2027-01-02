/**
 * LES TROIS FORMULES (RÈGLE CHANGÉE, Greg, 15 novembre 2026 ; remplace Découverte, Essentiel et Pro du 30 octobre) :
 *  - GRATUIT : tout l'outil (listes à la main, envoi aux négoces, comparaison, publier et rejoindre des achats groupés),
 *    `ANALYSES_OFFERTES` analyses offertes EN TOUT (devis, photo ou liste), et la première commande groupée offerte ;
 *  - PRO, 29 € HT par mois ou 290 € HT par an : les analyses incluses, voir le négoce retenu et commander dans les
 *    achats groupés ;
 *  - PRO MAX, 49 € HT par mois ou 490 € HT par an : la même chose, avec un plafond bien plus haut.
 * Aucun compteur ni barre à l'écran : le plafond des abonnés est CACHÉ, en euros, par mois d'abonnement et par abonné
 * (`PLAFOND_IA_EUR_DEFAUT`, réglable dans l'admin) ; il ne se dit que lorsqu'il est atteint (`phrasePlafondAtteint`).
 *
 * Avant (30 octobre 2026) : achats groupés gratuits pour tous ; Découverte (1 analyse et 3 scans offerts), Essentiel
 * (19,90 € : 3 et 10 par mois), Pro (39,90 € : 8 et 30 par mois).
 *
 * LIMITE PAR DOCUMENT : `PAGES_MAX_PAR_DEVIS` pages au plus ; pour un compte gratuit, un devis de plus de
 * `LIGNES_PAR_ANALYSE` lignes compte pour deux analyses, et l'artisan le voit avant que l'analyse parte.
 */
export type FormuleOffre = "gratuit" | "pro" | "promax";

export interface Offre {
  formule: FormuleOffre;
  nom: string;
  /** Prix HT par mois, en euros. */
  prixHt: number;
}

export const OFFRES: Readonly<Record<FormuleOffre, Offre>> = {
  gratuit: { formule: "gratuit", nom: "Gratuit", prixHt: 0 },
  // OFFRE DE LANCEMENT (Greg, 28 novembre 2026) : le prix NORMAL de Pro est 29,90 € HT par mois (299 € HT par an).
  pro: { formule: "pro", nom: "Pro", prixHt: 29.9 },
  promax: { formule: "promax", nom: "Pro Max", prixHt: 49 },
};

/**
 * L'OFFRE DE LANCEMENT (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : avant, Pro à 29 € HT par mois ou 290 € HT par an) :
 * Pro à 19,90 € HT par mois ou 199 € HT par an, le prix normal (29,90 € et 299 €) affiché barré avec le badge « Offre de
 * lancement », jamais présenté comme une baisse d'un ancien prix. Le prix est GARANTI tant que l'abonné le reste, sans
 * interruption : l'abonnement garde son prix chez Stripe, même après la fin de l'offre. La fin de l'offre est un
 * interrupteur de l'admin (`offreLancement` des réglages de l'abonnement) : coupée, les nouveaux abonnés paient le prix
 * normal ; les abonnés existants gardent le leur.
 */
export const PRIX_LANCEMENT_PRO_HT = 19.9;
export type TarifPro = "lancement" | "normal";
export const BADGE_OFFRE_LANCEMENT = "Offre de lancement";
/** RÈGLE CHANGÉE (Greg, 19 décembre 2026) : avant, « tant que tu restes abonné » (et « à vie » ailleurs). */
export const PHRASE_PRIX_GARANTI = "Ton prix de lancement est garanti tant que ton abonnement reste actif.";
/** La même garantie, en une étiquette courte (fenêtre « Mobiiz Pro »). */
export const ETIQUETTE_PRIX_GARANTI = "Prix de lancement garanti tant que ton abonnement reste actif";
/** Le prix HT d'un mois de Pro, en euros, selon le tarif. */
export const prixProHt = (t: TarifPro) => (t === "lancement" ? PRIX_LANCEMENT_PRO_HT : OFFRES.pro.prixHt);

/**
 * PRO MAX MASQUÉ AU LANCEMENT (Greg, 28 novembre 2026 : « Pro Max : inchangé, toujours masqué au lancement »). RÈGLE
 * CHANGÉE : avant, Pro Max était proposé sur la page Tarifs et dans « Mon abonnement ». Il reste dans le code et ses
 * abonnés éventuels le gardent ; il n'est plus proposé tant que ce réglage est faux. Le serveur peut le rouvrir sans code
 * (variable `PRO_MAX=on`, coupée par défaut) ; cette constante est la valeur des textes fixes (page Tarifs, FAQ).
 */
export const PRO_MAX_PROPOSE = false;

export const FORMULES_PAYANTES = ["pro", "promax"] as const;
export type FormulePayante = (typeof FORMULES_PAYANTES)[number];

/** Les analyses offertes à un compte gratuit, en tout (devis, photo et liste confondus). */
export const ANALYSES_OFFERTES = 3;
/**
 * Le plafond des abonnés, en euros de consommation IA par mois d'abonnement (valeurs de départ, réglables dans l'admin).
 * RÈGLE CHANGÉE (Greg, audit du 18 décembre 2026, paquet 4) : Pro, avant 5 € → 10 €. Pro Max inchangé.
 */
export const PLAFOND_IA_EUR_DEFAUT: Readonly<Record<FormulePayante, number>> = { pro: 10, promax: 20 };
/** Un devis de plus de 20 pages n'est pas analysé (garde-fou). */
export const PAGES_MAX_PAR_DEVIS = 20;

export const LIGNES_PAR_ANALYSE = 150;

/**
 * Ce que l'artisan voit AVANT la lecture d'un gros devis (décision 3) : « Ce devis fait 212 lignes : il compte pour 2
 * analyses. Il t'en reste 3. »
 */
export function phraseGrosDevis(lignes: number, restantes: number | null): string {
  const reste = restantes === null ? "" : restantes >= 2 ? ` Il t'en reste ${restantes}.` : restantes === 1 ? " Il ne t'en reste qu'une : note ta liste à la main, c'est gratuit, ou passe à la formule au-dessus." : " Tu n'en as plus : note ta liste à la main, c'est gratuit, ou passe à la formule au-dessus.";
  return `Ce devis fait ${lignes} lignes : il compte pour 2 analyses.${reste}`;
}

/** Combien d'analyses un devis compte : 1 jusqu'à 150 lignes, 2 au-delà. */
export const poidsAnalyse = (lignes: number): 1 | 2 => (lignes > LIGNES_PAR_ANALYSE ? 2 : 1);

/**
 * La formule d'un compte : sans abonnement en cours, Gratuit ; un abonnement « promax » est Pro Max ; tout autre abonnement
 * en cours est Pro (les anciens « essentiel », « mensuel » et « annuel » de la prévisualisation compris).
 */
export function formuleDuCompte(abonnement: { actif: boolean; formule: string | null }): FormuleOffre {
  if (!abonnement.actif) return "gratuit";
  return abonnement.formule === "promax" ? "promax" : "pro";
}

/** À l'année, dix mois facturés pour douze (Greg, 13 novembre 2026) : la même règle que `abonnement.ts`. */
export const MOIS_FACTURES_A_L_ANNEE = 10;
const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} €`;
/** « 290 € HT par an » : le prix d'une offre payée à l'année. */
export function prixAnnuelDeLOffre(o: Offre): string {
  return `${euros(o.prixHt * MOIS_FACTURES_A_L_ANNEE)} HT par an`;
}

/** « 29 € HT par mois » ; « Gratuit » pour la formule gratuite. */
export function prixDeLOffre(o: Offre): string {
  if (o.prixHt === 0) return "Gratuit";
  return `${euros(o.prixHt)} HT par mois`;
}

/** La formule au-dessus (Pro Max n'en a pas). */
export const formuleAuDessus = (f: FormuleOffre): FormulePayante | null => (f === "gratuit" ? "pro" : f === "pro" ? "promax" : null);

/**
 * LE MOIS D'UN ABONNÉ, pour son plafond : il commence au jour anniversaire du début de sa période payée (le 12 de chaque
 * mois pour un abonnement pris un 12, à l'année comme au mois) et finit au suivant, le « renouvellement » dit à l'écran.
 * Sans date de début connue : le mois civil (UTC).
 */
export function moisDAbonnement(periodeDebut: Date | null, maintenant: Date): { debut: Date; fin: Date } {
  if (!periodeDebut || periodeDebut > maintenant) {
    const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1));
    return { debut, fin: new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1)) };
  }
  // Le n-ième anniversaire mensuel : le même jour, ramené au dernier jour du mois quand il n'existe pas (le 31).
  const anniversaire = (n: number) => {
    const d = new Date(periodeDebut);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(periodeDebut.getUTCDate(), dernier));
    return d;
  };
  let n = (maintenant.getUTCFullYear() - periodeDebut.getUTCFullYear()) * 12 + (maintenant.getUTCMonth() - periodeDebut.getUTCMonth());
  if (anniversaire(n) > maintenant) n -= 1;
  return { debut: anniversaire(n), fin: anniversaire(n + 1) };
}

const jourEtMois = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(d);

/**
 * Le SEUL message du plafond, dit quand il est atteint (Greg, 15 novembre 2026) : « Passe au Pro Max ou attends le
 * renouvellement le [date]. » ; en Pro Max, il n'y a rien au-dessus.
 */
/**
 * JAMAIS DE DÉGRADATION SILENCIEUSE (Greg, 13 décembre 2026, en test comme en prod) : quand l'IA ne peut pas lire une dictée
 * ou un message libre (limite du compte, budget du jour, panne, crédit vide), Mobiiz le dit AVANT de traiter, en une phrase,
 * et propose la saisie à la main ; il ne fait jamais semblant de comprendre avec le code seul.
 */
/** `offertes` : un compte gratuit a commencé ses 3 chantiers ; seul un NOUVEAU chantier est refusé (Greg, 28 décembre 2026). */
export type CauseIaIndisponible = "offertes" | "compte" | "email" | "budget" | "credit" | "panne";
export const SAISIE_A_LA_MAIN = "Ta liste commencée est gardée : complète-la à la main.";
/** Le crédit d'IA de Mobiiz est vide (Greg, 27 décembre 2026) : ni panne, ni faute de l'artisan. Les mots de Greg. */
export const PHRASE_MOMENTANEMENT_INDISPONIBLE = "Mobiiz est momentanément indisponible, réessaie plus tard.";
export function phraseIaIndisponible(cause: CauseIaIndisponible): string {
  if (cause === "offertes") return PHRASE_ANALYSES_OFFERTES_UTILISEES;
  const pourquoi = {
    compte: "Tu as utilisé toutes tes analyses IA du mois.",
    // Greg, 24 décembre 2026 : un compte neuf dont l'e-mail n'est pas confirmé lisait « toutes tes analyses du mois ».
    email: "Confirme ton adresse e-mail pour continuer : le lien est dans ta boîte de réception.",
    credit: PHRASE_MOMENTANEMENT_INDISPONIBLE,
    budget: "L'IA de Mobiiz est en pause jusqu'à minuit.",
    panne: "L'IA de Mobiiz ne répond pas pour l'instant.",
  }[cause];
  return `${pourquoi} ${SAISIE_A_LA_MAIN}`;
}
export const estCauseIaIndisponible = (x: unknown): x is CauseIaIndisponible => x === "offertes" || x === "compte" || x === "email" || x === "budget" || x === "credit" || x === "panne";

/** LE PLAFOND VISIBLE (Greg, 13 décembre 2026, comme chez Claude) : la barre du quantitatif n'apparaît qu'à partir de 80 %. */
export const SEUIL_BARRE_ANALYSES = 80;
export const phraseAnalysesDuMois = (pourcent: number, renouvellement: Date) => `Analyses IA du mois : ${pourcent} % utilisées · renouvellement le ${jourEtMois(renouvellement)}`;
export const PHRASE_ANALYSES_80 = "Tu as utilisé 80 % de tes analyses du mois";


export function phrasePlafondAtteint(formule: FormulePayante, renouvellement: Date, proMaxPropose: boolean = PRO_MAX_PROPOSE): string {
  const le = jourEtMois(renouvellement);
  return formule === "pro" && proMaxPropose
    ? `Tu as atteint la limite d'analyses de ton mois. Passe au Pro Max ou attends le renouvellement le ${le}.`
    : `Tu as atteint la limite d'analyses de ton mois. Attends le renouvellement le ${le} ; d'ici là, note ta liste à la main.`;
}

/**
 * Un compte gratuit démarre un 4e chantier avec l'IA (RÈGLE CHANGÉE, Greg, 28 décembre 2026 ; avant, l'IA s'arrêtait dès la 3e analyse prise,
 * même au milieu d'un chantier) : une analyse offerte = un chantier commencé, et un chantier commencé se finit toujours.
 */
export const PHRASE_ANALYSES_OFFERTES_UTILISEES = `Tes ${ANALYSES_OFFERTES} analyses offertes sont utilisées. Tes chantiers commencés vont jusqu'au bout. Pour en démarrer un autre avec Mobiiz, passe à ${OFFRES.pro.nom}, ou note ta liste à la main : c'est gratuit.`;

/**
 * ACHATS GROUPÉS 100 % GRATUITS (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : avant, la première commande groupée était
 * offerte, puis voir le négoce retenu et commander demandait Pro). Participer et voir le négoce retenu : gratuit pour tous.
 * La phrase reste pour les anciens appels ; elle ne dit plus jamais qu'il faut payer.
 */
export const PHRASE_ACHAT_GROUPE_PRO = `Les achats groupés sont gratuits : tu participes et tu vois le négoce retenu sans abonnement. ${OFFRES.pro.nom} ajoute l'analyse de tes devis, photos et listes.`;

/** Un compte peut-il voir le négoce retenu et commander ? Toujours (achats groupés gratuits depuis le 28 novembre 2026). */
export function droitCommandeGroupee(_a: { abonne: boolean; commandesPassees: number }): { ok: boolean; offerte: boolean; phrase: string | null } {
  return { ok: true, offerte: false, phrase: null };
}

/**
 * CE QUI EST GRATUIT, CE QUI EST PAYANT : UNE SEULE FAÇON DE LE DIRE (Greg, 29 octobre 2026 : « on dit que c'est gratuit
 * alors qu'il y a une partie payante »). La landing, la page Tarifs, « Mon abonnement » et les paywalls prennent leurs mots
 * ici, et ils disent ce que le code applique (`OFFRES`, `AnalysisMeter`, `droitAchatGroupe`).
 *
 * RÈGLE CHANGÉE (Greg, 15 novembre 2026) : Gratuit, Pro et Pro Max (voir en tête de fichier). Ce qui suit est l'historique.
 * RÈGLE CHANGÉE (Greg, 30 octobre 2026, réponses aux six décisions) : les ACHATS GROUPÉS SONT GRATUITS pour tous ; seuls
 * les outils IA (analyses de devis, scans de liste) ont des quotas : Découverte (gratuit, 1 analyse et 3 scans offerts,
 * une fois), Essentiel (19,90 € HT par mois : 3 et 10 par mois), Pro (39,90 € HT par mois : 8 et 30 par mois). Avant : un
 * seul abonnement (49 € par mois ou 348 € par an) pour rejoindre les achats groupés, le premier offert, et 3 listes
 * préparées offertes. L'engagement de l'artisan dans un achat groupé ne change pas.
 */
const G = OFFRES.gratuit;
const P = OFFRES.pro;
const M = OFFRES.promax;

/** « Et si je paie à l'année ? », selon que l'offre de lancement est en cours ou non. */
export function reponseAnnee(offreLancement: boolean): string {
  const pro = offreLancement
    ? `${P.nom} : ${prixAnnuelDeLOffre({ ...P, prixHt: PRIX_LANCEMENT_PRO_HT })} avec l'offre de lancement (prix normal : ${prixAnnuelDeLOffre(P)})`
    : `${P.nom} : ${prixAnnuelDeLOffre(P)}`;
  return `Deux mois offerts : tu paies dix mois pour douze. ${pro}${PRO_MAX_PROPOSE ? ` ; ${M.nom} : ${prixAnnuelDeLOffre(M)}` : ""}. Payé en une fois, renouvelé chaque année ; tu peux arrêter le renouvellement quand tu veux, l'année payée reste acquise.`;
}

/** Gardé pour les anciens appels : les analyses offertes à un compte gratuit. */
export const LISTES_PREPAREES_OFFERTES = ANALYSES_OFFERTES;

/**
 * TOUT CE QUE COMPREND PRO (Greg, 12 décembre 2026 : « mettre un maximum de choses, même ce qui est dans le gratuit,
 * accès complet à Mobiiz, 100 % » ; RÈGLE CHANGÉE : avant, trois lignes, « Mobiiz lit tes devis et ta voix », « Ton site
 * en ligne », « Toutes les fonctions à venir »). Une seule liste pour le panneau « Mobiiz Pro » de l'appli, la carte Pro
 * de la landing et la page Tarifs. Rien que ce que l'appli fait vraiment ; jamais « illimité », jamais « IA » (la landing
 * la lit), aucun chiffre qui vieillit (nombre de modèles, fréquence des sessions). Mission n'y est pas : elle s'ajoute dans
 * l'appli seulement quand elle est ouverte (`groupeMission`).
 */
export const CONTENU_PRO = {
  titre: "Accès complet à Mobiiz",
  pourcent: "100 %",
  sousTitre: "Toutes les fonctions, sans exception. Celles d'aujourd'hui et celles qui arrivent.",
  groupes: [
    {
      cle: "quantitatif",
      titre: "Ton quantitatif",
      points: [
        "Mobiiz lit tes devis, en PDF ou en photo",
        "Ton chantier dit à la voix, transformé en liste",
        "Tes corrections dites ou écrites, comprises tout de suite",
        "Les analyses incluses, rien à compter",
        "Ta liste saisie à la main, sans limite",
      ],
    },
    {
      cle: "achats",
      titre: "Tes achats",
      points: [
        "Ta demande de prix jusqu'à 5 négoces en un envoi",
        "Un PDF clair pour chaque négoce",
        "Leurs réponses rangées par chantier",
        "Les achats groupés de ton métier et de ton département",
        "Tout l'historique de «\u00a0Mes prix\u00a0»",
      ],
    },
    {
      cle: "site",
      titre: "Ton site pro",
      points: [
        "Ton site en ligne, à ton adresse",
        "Des modèles au choix, à tes couleurs",
        "Tes chantiers en photos, avant et après",
        "Les demandes de tes clients dans tes messages",
      ],
    },
    {
      cle: "plus",
      titre: "Et toujours",
      points: ["Chaque nouvelle fonction, dès sa sortie", "Sans engagement, résiliable à tout moment"],
    },
  ],
  groupeMission: { cle: "mission", titre: "Mission", points: ["Publier une mission ou tes disponibilités", "Échanger avec les entreprises vérifiées"] },
} as const;

export const TARIFS = {
  /** Sous le bouton d'inscription, et en tête de la page Tarifs. */
  enUneLigne: `Gratuit : tes listes, tes négoces et les achats groupés. ${P.nom} ajoute l'analyse de tes devis, photos et listes.`,
  gratuit: {
    titre: G.nom,
    sous: "sans limite de temps",
    points: [
      "Tes listes notées à la main, sans limite",
      "L'envoi jusqu'à 5 négoces par demande, et leurs réponses au même endroit",
      "Les achats groupés : participer et voir le négoce retenu",
      `${ANALYSES_OFFERTES} analyses offertes (devis, photo ou liste)`,
    ],
  },
  pro: {
    titre: P.nom,
    sous: prixDeLOffre(P),
    points: ["Tout le Gratuit", "L'analyse de tes devis, photos et listes incluse", "Sans engagement"],
  },
  promax: {
    titre: M.nom,
    sous: prixDeLOffre(M),
    points: [`Tout le ${P.nom}`, "Pour ceux qui font analyser beaucoup de documents : une limite d'usage bien plus haute", "Sans engagement"],
  },
  /** L'année se dit sur la page Tarifs comme dans « Mon abonnement ». */
  annee: {
    q: "Et si je paie à l'année ?",
    r: reponseAnnee(false),
  },
  /** L'usage normal : dit sans chiffre, et honnêtement (il y a bien une limite). */
  limite: {
    q: "Y a-t-il une limite d'analyses ?",
    r: `Oui : ${P.nom} couvre l'usage normal d'une entreprise du bâtiment, avec une limite par mois${PRO_MAX_PROPOSE ? `, bien plus haute en ${M.nom}` : ""}. Tu vois où tu en es dans « Mon abonnement », et Mobiiz te prévient avant d'y arriver. Si tu l'atteins, ta saisie à la main continue jusqu'au renouvellement.`,
  },
  /** « C'est gratuit ? » : la réponse de la landing (aucun montant sur la landing : les prix sont sur la page Tarifs). */
  question: {
    q: "C'est gratuit ?",
    r: `Oui : tes listes, l'envoi à tes négoces et les achats groupés sont gratuits, sans limite de temps. On t'offre aussi ${ANALYSES_OFFERTES} analyses de documents. Ensuite, l'abonnement ${P.nom} inclut les analyses ; sinon, tu notes ta liste à la main.`,
  },
  /** Les achats groupés sont gratuits (28 novembre 2026). */
  paywallAchatGroupe: PHRASE_ACHAT_GROUPE_PRO,
  /** Le paywall d'un compte gratuit quand ses analyses offertes sont utilisées. */
  paywallListes: PHRASE_ANALYSES_OFFERTES_UTILISEES,
} as const;
