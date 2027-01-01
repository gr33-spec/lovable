import { nombrePourLeMoteur as num, nombresDits } from "../lecture/nombres-dits.js";
import { cotesDeLaGouttiere, reprisesDites } from "../lecture/reprises-dites.js";
import { baseOf, type Referential, type ParamDef, type WorkItemType } from "../referential/model.js";
import { FICHE_PARAMS_CHANTIER } from "../referential/fiche.js";
import { normalizeText } from "../trades/trade-profile.js";
import { applyPurchaseOverrides, type PurchaseItem } from "../trust/purchase-view.js";
import { scopedParam, type EngineAnswer } from "../trust/artisan-view.js";
import { communeDansLaLecture, COMMUNE_KEY, ecranDeLecture, SUGGESTIONS_KEY, SUGGESTIONS_DITES, MOTS_DES_OUBLIS, SUGGESTIONS_AUCUNE, type EcranDeLecture, type LectureDevis, type LectureFourniture, type LectureLigne } from "../lecture/lecture.js";
import { BORDS_DU_TOIT, bordsTiresDuToit, surfaceAuSol, surfaceParSesCotes, toitDitCommeAUnCollegue } from "../lecture/toit-dit.js";
import { neDitQueLaPente, sansPente } from "../lecture/sans-pente.js";
import { dejaLaAPart, ajouterALaLecture, dicteeAuPropre, lectureDeLaDictee, numeroLibre, surfaceDuToitDite, uneLigneUnArticle, leMemeArticleRedit } from "../lecture/dictee.js";
import { tailleDeFenetreDite } from "../referential/tailles-de-fenetre.js";
import { deuxCotesDits } from "../assistant/reponses-libres-numerotees.js";
import { ouvrageNomme } from "../lecture/par-le-code.js";
import { articlesAPart, pieceOuDejaCompte } from "../lecture/mots-du-metier.js";
import { PANS_DITS_KEY } from "../lecture/geometrie-du-toit.js";
import { nombreEnUnMot } from "../lecture/nombres-dits.js";
import { donneesDeLaFiche, ficheDeCalcul, ouvrageDeLaFiche } from "../referential/fiches/index.js";
import { partiesDuMetier, type PartiesDeMetier } from "../referential/parties-d-ouvrage.js";
import { sansAbreviations } from "../referential/abreviations.js";
import { ceQuiSuitLesParties, lireLesParties } from "../lecture/parties-dites.js";
import { cleDePartieLue, douteDesParties, elementDesParties, lireLaModificationDePartie, mesureContraire, oublierLesParties, PARTIES_OUBLIEES, partiesDeduites, partiesDeLaFiche, remplacerLesParties, surfaceDesParties, valeurCommune, type PartieDeFiche, type PartieDite } from "./parties.js";

/**
 * LA FICHE CHANTIER, SEULE SOURCE DE VÉRITÉ (Greg, 29 novembre 2026, après son test à la voix : « pente 30° », puis
 * « finalement, la pente est à 45° », et une liste qui n'avait plus rien de cohérent).
 *
 * La fiche, c'est :
 *  - les ÉLÉMENTS : chaque ouvrage ou article dit par l'artisan ou écrit au devis, avec ses mots et sa mesure (les lignes
 *    de la lecture) ;
 *  - les DONNÉES : une valeur par clé du moteur (pente, zone, rampant, qualité, chaque réponse aux questions, les articles
 *    retirés : `retire:<article>`).
 * La liste se calcule TOUJOURS depuis la fiche, en entier, par le moteur (`calculerLaFiche`) ; jamais une ligne de la liste
 * n'est modifiée par une phrase. Une phrase de l'artisan devient des MODIFICATIONS de la fiche (`Modification`), traduites
 * par l'IA ou par le code (`comprendreEnCode`), toujours relues par le code (`validerModifications`) avant d'être appliquées
 * (`appliquerALaFiche`) ; Mobiiz redit en une phrase ce qu'il a compris (`phraseDeCompris`).
 */
export interface FicheDeChantier {
  lecture: LectureDevis;
  donnees: Record<string, EngineAnswer>;
}

export type Modification =
  /** Une donnée du chantier ou d'un ouvrage (clé du moteur ou nom court : « pente », « param:longueur_rampant »). */
  | {
      type: "donnee";
      cle: string;
      valeur: string;
      unite?: string | null;
      /**
       * La donnée est celle d'UNE PARTIE de l'ouvrage (Greg, 24 décembre 2026 : « le pan nord fait 8 m, pas 10 ») : son nom ou
       * son numéro, « toutes », ou « ? » quand l'artisan n'en nomme aucune ; `cle` dit alors la dimension (« longueur »,
       * « rampant », « surface », « nom »). Relue par le code (`lireLaModificationDePartie`), elle revient à sa clé stable.
       */
      partie?: string | null;
    }
  /** La mesure d'un élément (sa surface, sa longueur, son nombre). */
  | { type: "mesure"; element: string; quantite: string; unite: string | null }
  /** Les mots d'un élément (un autre format, une autre qualité dite dans ses mots). */
  | { type: "mots"; element: string; mots: string }
  /** Un élément de plus, dit comme au comptoir (« un Velux 78x98 », « 12 m de gouttière de 25 »). */
  | { type: "ajouter"; texte: string }
  /** Un élément retiré de la fiche (l'ouvrage et tout ce qu'il calcule). */
  | { type: "retirer"; element: string }
  /**
   * La quantité d'un article calculé dite par l'artisan (« mets 5 boîtes de crochets à pointe ») : un ajustement à la main,
   * comme le + / −, marqué « Dit par toi » ; le moteur garde son calcul derrière.
   */
  | { type: "quantite_article"; article: string; quantite: string; unite: string | null }
  /** Un article calculé retiré de la liste (« enlève les crochets à pointe »), ou remis. */
  | { type: "retirer_article"; article: string }
  | { type: "remettre_article"; article: string }
  /**
   * LE CERVEAU (Greg, 29 novembre 2026) : un élément dit, déjà remis au propre par l'IA avec les mots du comptoir (« couverture
   * zinc joint debout », 17, « ml ») ; le code le range sur son ouvrage, le moteur le calcule. Jamais une phrase.
   */
  | { type: "element"; mots: string; quantite: string | null; unite: string | null }
  /**
   * Un article que le moteur ne sait pas calculer, proposé par l'IA avec ses connaissances du métier : il part tel quel,
   * marqué « À vérifier » avec son calcul expliqué, jusqu'au « C'est bon » de l'artisan.
   */
  | { type: "propose"; libelle: string; quantite: string; unite: string; calcul: string };

/** Ce qu'une phrase veut dire : des modifications, ou UNE question quand il y a un vrai doute (et rien n'est touché). */
export interface Comprehension {
  modifications: Modification[];
  doute: DouteDeFiche | null;
}

/** Un vrai doute : une question, et pour chaque bouton les modifications qu'il vaut. */
export interface DouteDeFiche {
  question: string;
  boutons: { label: string; modifications: Modification[] }[];
}

/** Ce que la fiche montre (à l'IA, et au code qui relit) : les éléments, les données, les articles de la liste. */
export interface VueDeFiche {
  elements: { id: string; mots: string; quantite: string | null; unite: string | null; ouvrage: string | null; nomOuvrage: string | null }[];
  donnees: DonneeDeFiche[];
  /** `element` : l'élément que l'article reprend tel quel (une ligne dite ou écrite sans calcul), quand il y en a un. */
  articles: { cle: string; libelle: string; quantite: string | null; unite: string | null; element?: string; besoins?: string[] }[];
  /** Les parties de l'ouvrage que la fiche tient (les pans d'un toit), quand le métier en déclare et qu'il y en a. */
  parties?: PartieDeFiche[];
  /** Sans partie dite : celles que la fiche laisse déduire (N parties égales), écrites seulement quand l'artisan en corrige une. */
  partiesDeduites?: PartieDite[];
  /** Les mots du métier pour ses parties (« pan », « Rampant »), quand la vue en montre. */
  motsDesParties?: PartiesDeMetier;
}

/** Ce que la vue lit d'un écran calculé : la liste, et le plan quand il est là (sinon les ouvrages des éléments). */
export type EcranDeLaFiche = Pick<EcranDeLecture, "purchase"> & { plan?: EcranDeLecture["plan"] };

export interface DonneeDeFiche {
  /** Le nom court du référentiel (« pente »). */
  nom: string;
  /** La clé de réponse du moteur (« param:pente », « param:type_crochet@crochets-ardoise »). */
  cle: string;
  libelle: string;
  unite: string;
  /** La valeur en cours, telle qu'on la dit : dite ou répondue, sinon l'hypothèse du moteur, sinon rien. */
  valeur: string | null;
  /** La même, en valeur du moteur (« 3 » pour « Bord de mer »). */
  brute: string | null;
  origine: "dite" | "hypothese" | "inconnue";
  choix: { label: string; value: string }[];
  /** Une qualité qui se nomme (« Ardoise d'Angers ») : un texte libre est accepté. */
  libre: boolean;
  def: ParamDef;
}

const n = (t: string) => normalizeText(t);

/**
 * « …, chevrons tous les 45 cm » (banc F01 à la vraie IA, 26 décembre 2026 : « « Chevrons tous les 45… » : je l'ajoute ? ») :
 * l'écartement des chevrons est une donnée du chantier (il compte les pointes), jamais un article à commander.
 */
function entraxeDesChevrons(texte: string): { texte: string; donnees: Record<string, EngineAnswer> } {
  const re = /(?:(?<=^|\n)|,\s*(?:et\s+)?|\s(?:avec|et)\s+)(?:les?\s+|des\s+)?(?:(?:entraxe\s+(?:des?\s+)?)?(?:chevrons?|fermettes?)|entraxe)\s*,?\s+(?:tous\s+les|espac[ée]e?s?\s+(?:de|tous\s+les)|[àa]|de)?\s*(\d+(?:[.,]\d+)?)\s*(cm|centim[eè]tres?|m|m[eè]tres?)?(?=\s*(?:$|[,\n.]|\set\s))/iu;
  const m = re.exec(texte);
  if (!m) return { texte, donnees: {} };
  const dit = Number(m[1]!.replace(",", "."));
  const cm = /^m/i.test(m[2] ?? "") || dit < 3 ? dit * 100 : dit;
  if (cm < 20 || cm > 150) return { texte, donnees: {} };
  return { texte: texte.replace(m[0], "").replace(/^\s*\n|\n\s*(?=\n)/g, ""), donnees: { "param:entraxe_supports": { value: String(Math.round(cm * 10) / 10), unit: "cm" } } };
}

/** La fiche d'une dictée : le texte remis au propre, rangé en éléments ; les données du chantier dites (« pente 30° ») à part. */
export function ficheDeLaDictee(ref: Referential, dictee: string): FicheDeChantier {
  const chevrons = entraxeDesChevrons(dejaLaAPart(dictee));
  const f = ficheDitePar(ref, chevrons.texte);
  return Object.keys(chevrons.donnees).length ? { ...f, donnees: { ...f.donnees, ...chevrons.donnees } } : f;
}

function ficheDitePar(ref: Referential, ditBrut: string): FicheDeChantier {
  // « autant de faîtage », « des deux côtés », « c'est pas 6, c'est 8 », « on recommence » (Greg, 20 décembre 2026).
  // « le rampant fait 10 m, la longueur 25 m, en haut un faîtage, à droite une rive, en bas une gouttière » (Greg, 23 décembre
  // 2026) : la surface et les longueurs des bords se tirent du rampant et de la longueur (`toitDitCommeAUnCollegue`).
  // « deux pans de 10 par 6 », « un pan de 8 par 5 et un de 10 par 5 », « pan nord 10 m de long, rampant 6 » (Greg, 24 décembre
  // 2026) : les parties de l'ouvrage dites par le métier vont à la fiche ; le texte repart dans la forme déjà rangée.
  // « gout zinc 16 dév 25, 2 DEP » (Greg, 24 décembre 2026) : les abréviations du métier d'abord, en mots du comptoir.
  const parties = lireLesParties(ref.trade, nombresDits(sansAbreviations(ref.trade, ditBrut)).split("\n").map(reprisesDites).join("\n"));
  const fiche = ficheDuTexte(ref, parties.texte);
  if (parties.parties.length === 0) return fiche;
  const donnees = { ...fiche.donnees };
  // Les bords que la dictée tire du toit (faîtage, rives, gouttière sans longueur dite) suivront les pans corrigés.
  const bords = bordsTiresDuToit(parties.texte, toitDitCommeAUnCollegue(parties.texte), fiche.lecture.lignes);
  if (bords) donnees[BORDS_DU_TOIT] = bords;
  remplacerLesParties(donnees, parties.parties);
  return accorderAuxParties(ref, { lecture: fiche.lecture, donnees });
}

/** La fiche du texte dicté, ses parties déjà lues (`ficheDeLaDictee`). */
function ficheDuTexte(ref: Referential, dit0: string): FicheDeChantier {
  const ditAvecCotes = toitDitCommeAUnCollegue(dit0);
  // Les côtés d'une gouttière (« 12 m de chaque côté ») vont aux données du chantier : une longueur de chute par côté.
  const cotes = cotesDeLaGouttiere(ditAvecCotes);
  const dit = cotes?.texte ?? ditAvecCotes;
  const desCotes: Record<string, EngineAnswer> = cotes ? { "param:nb_lignes": { value: String(cotes.cotes), unit: "u" }, ...(cotes.premier ? { "param:premier_cote_gouttiere": { value: cotes.premier, unit: "m" } } : {}) } : {};
  // Une ligne qui ne dit que les côtés du toit (« longueur 17 m, largeur 6,10 m », remise au propre sur sa propre ligne) rejoint
  // la ligne du toit qui la précède.
  const recollees: string[] = [];
  for (const l of dit.split("\n")) {
    const seule = /^[\s,]*(?:(?:la\s+|une\s+)?(?:longueur|largeur|long|large|de|et|par|sur|x|×|environ)\b|\d+(?:[.,]\d+)?\s*(?:m(?:[eè]tres?)?)?\b|[\s,.])+$/iu.test(l) && deuxCotesDits(l) !== null;
    if (seule && recollees.length) recollees[recollees.length - 1] = `${recollees[recollees.length - 1]!.replace(/[\s,.]*$/, "")}, ${l.trim()}`;
    else recollees.push(l);
  }
  const brut = recollees.map(surfaceParSesCotes).join("\n");
  // Le texte remis au propre par l'IA (« Ce que j'ai compris », une ligne par article) : chaque ligne passe seule, dans la forme
  // du comptoir (`uneLigneUnArticle` : « longueur 17 m, rampant 5,50 m » donne la surface du toit avant que le rampant parte aux
  // données) ; les lignes ne se recollent jamais (rejeu de Z-Greg-1 à la vraie IA, 12 décembre 2026).
  // « Réparation ardoise » en tête de la remise au propre (revue du 22 décembre 2026, Q2) : l'ampleur du travail, jamais un
  // article (avant : « c'est quoi ? » et une ligne de plus), quand d'autres lignes disent ce qu'il faut.
  const toutes = brut.split(/\n+/).map((l) => l.trim()).filter((l) => /\p{L}{3,}/u.test(l));
  const titre = (l: string) => !/\d/.test(l) && /^(?:petite?s?\s+|grosse?s?\s+)?(?:r[ée]paration|r[ée]fection|r[ée]novation|reprise|travaux|entretien|d[ée]pannage)s?\b/iu.test(l);
  // « Réparation, 18 ardoises 32×22 à remplacer » : le titre devant un article part aussi (passe du 24 décembre 2026, T07 :
  // « Surface du toit ? », puis 2 169 ardoises au lieu de 18).
  const sansTitre = (toutes.filter((l) => !titre(l)).length >= 1 ? toutes.filter((l) => !titre(l)) : toutes)
    .map((l) => l.replace(/^(?:petite?s?\s+|grosse?s?\s+)?(?:r[ée]paration|r[ée]fection|r[ée]novation|reprise|travaux|entretien|d[ée]pannage)s?\s*[,:]\s*(?=\d|\p{L})/iu, ""));
  const physiques = leMemeArticleRedit(ref, sansTitre.flatMap((l) => deuxArticlesSansQuantite(ref, l)).flatMap((l) => articleAvecSaSection(ref, l)));
  if (physiques.length >= 2) {
    // « …, les pointes et 6 m de bandes porte-solin » : chaque article du métier a sa ligne (Greg, 26 décembre 2026).
    physiques.splice(0, physiques.length, ...physiques.flatMap((l) => articlesAPart(ref.trade, l)));
    const donnees: Record<string, EngineAnswer> = {};
    let ligneDesPans: string | null = null;
    const lignes = physiques.map((l) => {
      const dite = donneesDuChantierDites(ref, uneLigneUnArticle(dicteeAuPropre(ref, l).texte));
      if (ligneDesPans === null && (dite.donnees["param:nb_pans"] || /\b(?:deux|2|trois|3|quatre|4)\s+pans\b/i.test(l))) ligneDesPans = dite.texte;
      Object.assign(donnees, dite.donnees);
      return dite.texte;
    });
    const lecture = lectureDeLaDictee(ref, lesMentionsAbsorbees(lesRivesDuRampant(lignes, donnees).filter((l) => /\p{L}{3,}/u.test(l)), (l) => pieceOuDejaCompte(ref.trade, l)).join("\n"));
    return communeDeLaDictee({ lecture, donnees: { ...lesPansDeSonToit(ref, lecture, ligneDesPans, donnees), ...desCotes } });
  }
  const propre = surfaceDuToitDite(dicteeAuPropre(ref, brut).texte);
  const { texte, donnees } = donneesDuChantierDites(ref, propre);
  const lecture = lectureDeLaDictee(ref, texte);
  // Deux toits dits d'un souffle (banc T09 à la vraie IA) : « les deux pans » de l'ardoise, jamais ceux de la terrasse.
  const desPans = lecture.lignes.find((l) => /\b(?:deux|2|trois|3|quatre|4)\s+pans\b/i.test(l.designation))?.designation ?? null;
  return communeDeLaDictee({ lecture, donnees: { ...lesPansDeSonToit(ref, lecture, desPans, donnees), ...desCotes } });
}

/**
 * LES RIVES DÉDUITES DU RAMPANT (Greg, 26 décembre 2026 : « ne jamais redemander ce qui est déjà dit ou déductible ») : une rive
 * suit le rampant. « Rives zinc des deux côtés » sur un toit dont le rampant est dit devient « 10 m de rives zinc… » (2 rives
 * par pan × 5 m) ; « 2 rives » : 2 × le rampant ; « une rive », « un côté » : une par pan. Rien sans rampant, sans nombre de
 * rives dit, ou quand la ligne porte déjà sa longueur : la question se pose comme avant. Les pans : dits, sinon tirés de la
 * surface, de la longueur et du rampant quand le compte tombe juste (50 ÷ 10 ÷ 5 = 1), sinon un.
 */
function lesRivesDuRampant(lignes: readonly string[], donnees: Readonly<Record<string, EngineAnswer>>): string[] {
  const val = (k: string): number | null => {
    const v = donnees[k];
    const x = v && typeof v !== "string" ? Number(v.value) : NaN;
    return Number.isFinite(x) && x > 0 ? x : null;
  };
  const rampant = val("param:longueur_rampant");
  if (!rampant) return [...lignes];
  const longueur = val("param:longueur_toit");
  const surface = lignes.map((l) => /(\d+(?:[.,]\d+)?)\s*(?:m²|m2)/i.exec(l)?.[1]).find(Boolean);
  const ratio = surface && longueur ? Number(surface.replace(",", ".")) / (longueur * rampant) : NaN;
  const pans = val(PANS_DITS_KEY) ?? (Number.isFinite(ratio) ? ([1, 2].find((k) => Math.abs(ratio - k) <= 0.05 * k) ?? null) : null) ?? 1;
  return lignes.map((l) => {
    if (!/\brives?\b/i.test(l) || /\b(?:tuiles?|ardoises?)\s+de\s+rive/i.test(l) || /\d+(?:[.,]\d+)?\s*(?:m|ml|mètres?)(?![\p{L}\d²])/iu.test(l)) return l;
    const compte = /\b(\d+|deux|trois|quatre)\s+rives\b/i.exec(l)?.[1];
    const parCompte = compte ? nombreEnUnMot(compte) : null;
    const parCote = /\b(?:des\s+deux\s+c[oô]t[ée]s|deux\s+c[oô]t[ée]s|2\s+c[oô]t[ée]s|chaque\s+c[oô]t[ée]|de\s+chaque\s+c[oô]t[ée])\b/i.test(l) ? 2 * pans : /\b(?:une?\s+rive|un\s+(?:seul\s+)?c[oô]t[ée]|1\s+c[oô]t[ée])\b/i.test(l) ? pans : null;
    const n = parCompte ?? parCote;
    if (!n) return l;
    const m = Math.round(n * rampant * 100) / 100;
    return `${String(m).replace(".", ",")} m de ${l.charAt(0).toLowerCase()}${l.slice(1)}`;
  });
}

/**
 * « Couverture ardoise 32×22, 80 m², liteaux 18×38 » (passe du 24 décembre 2026, T24) : un second article dit avec SA section
 * est une ligne à lui (avant : « Liteaux 18×40 » et des contre-liteaux jamais dits). Seulement un article de la fiche qui n'est
 * pas celui de la couverture, écrit après une virgule avec sa section (« 18×38 »).
 */
function articleAvecSaSection(ref: Referential, ligne: string): string[] {
  const morceaux = ligne.split(/,\s+/);
  if (morceaux.length < 2) return [ligne];
  const cle = (t: string) => n(t).replace(/(?:s|x)\b/g, "");
  const seconds = new Set(ref.workItems.flatMap((w) => w.slots.filter((sl) => !w.triggers.includes(sl.family)).map((sl) => cle(sl.label).split(" ")[0]!)).filter((x) => x.length >= 5));
  const gardes: string[] = [];
  const apart: string[] = [];
  morceaux.forEach((m, i) => (i > 0 && /\d\s*[x×]\s*\d/.test(m) && seconds.has(cle(m).split(" ")[0]!) && !/^ardoise|^tuile/.test(cle(m)) ? apart : gardes).push(m.trim()));
  return [gardes.join(", "), ...apart.map((m) => m.charAt(0).toUpperCase() + m.slice(1))];
}

/**
 * DEUX TOITS, DES PANS DITS POUR UN SEUL (passe du 24 décembre 2026, T09 : « toiture ardoise, deux pans, 120 m² ; petite
 * terrasse zinc, rampant 3 m, largeur 4 m ») : les « deux pans » de l'ardoise coupaient la terrasse en deux (8 bacs au lieu de
 * 7). Les pans restent à la couverture qui les dit ; une autre couverture garde un pan, comme sans rien dire.
 */
function lesPansDeSonToit(ref: Referential, lecture: LectureDevis, ligneDesPans: string | null, donnees: Record<string, EngineAnswer>): Record<string, EngineAnswer> {
  const dits = donnees["param:nb_pans"];
  if (!ligneDesPans || (dits && typeof dits !== "string" && dits.value === "1")) return donnees;
  const toits = lecture.lignes.flatMap((l) => {
    const w = l.quantite && /m²|m2/.test(l.unite ?? "") ? ouvrageNomme(ref, l.designation) : null;
    return w?.section === "principal" && w.params.some((p) => p.key === "nb_pans") ? [{ w, l }] : [];
  });
  const mesurees = lecture.lignes.filter((l) => l.quantite && /m²|m2/.test(l.unite ?? "") && ouvrageNomme(ref, l.designation)?.section === "principal");
  if (mesurees.length < 2) return donnees;
  const premiersMots = n(ligneDesPans).replace(/^[\d\s,.]*(?:m²|m2)?\s*(?:de |d')?/, "").slice(0, 14);
  const out = { ...donnees };
  for (const { w, l } of toits) if (!n(l.designation).startsWith(premiersMots)) out[`param:nb_pans@${w.id}`] = { value: "1", unit: "u" };
  return out;
}

/**
 * « Contre-lattes et liteaux neufs » (Greg, 22 décembre 2026, chantier de Paimpol à la vraie IA : les contre-liteaux
 * perdus) : une ligne SANS NOMBRE qui nomme deux articles reliés par « et » fait deux lignes, une par article. Seulement quand
 * chaque morceau commence par un article connu de la fiche du métier (emplacement ou famille) ; sinon la ligne reste entière.
 */
export function deuxArticlesSansQuantite(ref: Referential, ligne: string): string[] {
  // « Liteaux, contre-liteaux, écran » sur une ligne (Greg, 27 décembre 2026) : trois articles ; avant, seul le deuxième sortait.
  const bois = ligne.split(/\s*,\s*|\s+et\s+/i).map((m) => m.trim()).filter(Boolean);
  if (bois.length >= 2 && bois.every((m) => /^(?:(?:les?|des?|l['’])\s*)?(?:contre[- ]?(?:liteaux?|lattes?)|liteaux?|voliges?|[ée]cran(?:\s+(?:de\s+)?sous[- ]?toiture)?)$/iu.test(m))) return bois.map((m) => m.charAt(0).toUpperCase() + m.slice(1));
  if (/\d/.test(ligne) || !/\s+et\s+/i.test(ligne)) return [ligne];
  const morceaux = ligne.split(/\s+et\s+/i).map((m) => m.trim()).filter(Boolean);
  if (morceaux.length < 2) return [ligne];
  const cle = (t: string) => n(t).replace(/-/g, " ").replace(/s\b/g, "");
  const articles = new Set<string>();
  for (const w of ref.workItems) for (const sl of w.slots) for (const k of [sl.label, ...(sl.keywords ?? [])]) articles.add(cle(k));
  for (const f of ref.families) for (const k of f.keywords ?? []) articles.add(cle(k));
  const commence = (m: string) => [...articles].some((a) => a.length >= 4 && (cle(m) === a || cle(m).startsWith(`${a} `)));
  if (!morceaux.every(commence)) return [ligne];
  // Ce qui qualifie le dernier (« rives et égout EN ZINC ») vaut pour tous : il passe sur chaque morceau qui n'est qu'un article.
  const dernier = morceaux[morceaux.length - 1]!;
  const tete = [...articles].filter((a) => cle(dernier) === a || cle(dernier).startsWith(`${a} `)).sort((a, b) => b.length - a.length)[0] ?? "";
  const qualif = dernier.split(/\s+/).slice(tete.split(" ").length).join(" ");
  const seul = (m: string) => articles.has(cle(m));
  return morceaux.map((m, i) => {
    const t = i < morceaux.length - 1 && qualif && seul(m) ? `${m} ${qualif}` : m;
    return t.charAt(0).toUpperCase() + t.slice(1);
  });
}

/**
 * UNE MENTION DE LA DICTÉE EST ABSORBÉE PAR SON ARTICLE (Greg, 19 décembre 2026, dictée d'ardoise de 120 m² : « Ardoises · m² »
 * et « Crochets d'ardoise » deux fois dans « À valider », alors que les ardoises et les crochets étaient déjà calculés). Une
 * ligne dite SANS QUANTITÉ dont le nom (« Ardoises naturelles Espagne 1er choix ») ou le complément (« Crochets d'ardoise
 * inox ») redit un mot d'une ligne mesurée (« Couverture ardoise 32×22, 120 m² ») précise cette ligne : ses mots la
 * rejoignent (« …, crochets d'ardoise inox »), jamais une ligne à part, jamais une question « doublon ». Une mention déjà
 * dite en entier ne s'ajoute pas ; une mention plus complète remplace la plus courte. Une ligne qui ne partage ni son nom
 * ni son complément (« Écran sous-toiture », « Faîtage zinc ») reste la sienne.
 */
export function lesMentionsAbsorbees(lignes: readonly string[], aPart: (ligne: string) => boolean = () => false): string[] {
  const cle = (w: string) => n(w).replace(/^(?:d|l)['’]/, "").replace(/(?:s|x)$/, "");
  const mots = (t: string) => t.split(/[^\p{L}\d'’]+/u).filter((w) => w.length >= 2).map(cle).filter((w) => !/^(?:de|du|des|la|le|les|en|et|un|une|a|au|aux|pour|avec|sur)$/.test(w));
  const mesuree = (t: string) => {
    const sans = t.replace(/\d+(?:[.,]\d+)?\s*[x×*]\s*\d+(?:[.,]\d+)?/gi, " ").replace(/\b\d+\s*(?:er|e|ère|eme|ème)\b/gi, " ").replace(/Ø\s*\d+/g, " ");
    return /^\s*\d/.test(sans) || /\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|m\b|mètres?|metres?|pièces?|pieces?|boîtes?|boites?|longueurs?|feuilles?|sacs?|rouleaux?|tubes?|kg|u\b)/i.test(sans);
  };
  // Le nom d'une mention et son complément (« crochets d'ardoise » → crochet, ardoise).
  const tete = (t: string) => {
    const m = mots(t.replace(/\b(?:m²|m2)\b/gi, " "));
    const premier = m[0];
    const complement = /^\s*\p{L}+\s+(?:de|d['’]|du|des)\s*(\p{L}+)/iu.exec(t)?.[1];
    return [premier, complement ? cle(complement) : undefined].filter((w): w is string => !!w && w.length >= 4);
  };
  const out = lignes.map((l) => ({ texte: l, fragments: [] as string[] }));
  const absorbees = new Set<number>();
  lignes.forEach((l, i) => {
    // « Pattes de gouttière », « habillage de rive » (26 décembre 2026) : un article à lui, jamais des mots de la gouttière.
    if (mesuree(l) || aPart(l)) return;
    const siens = tete(l);
    if (siens.length === 0) return;
    const cible = out.findIndex((o, j) => j !== i && !absorbees.has(j) && mesuree(o.texte) && mots(o.texte).some((w) => siens.includes(w)));
    if (cible < 0) return;
    absorbees.add(i);
    const o = out[cible]!;
    const fragment = l.replace(/\s*\b(?:m²|m2)\b\s*/gi, " ").replace(/\s{2,}/g, " ").trim();
    const leurs = new Set(mots(fragment));
    const deja = new Set([...mots(o.texte), ...o.fragments.flatMap(mots)]);
    if ([...leurs].every((w) => deja.has(w))) return;
    // Une mention plus complète remplace la plus courte (« crochets d'ardoise » puis « crochets d'ardoise inox »).
    o.fragments = o.fragments.filter((f) => !mots(f).every((w) => leurs.has(w)));
    o.fragments.push(fragment.charAt(0).toLowerCase() + fragment.slice(1));
  });
  return out.filter((_, i) => !absorbees.has(i)).map((o) => (o.fragments.length ? `${o.texte.replace(/[\s,.;]+$/, "")}, ${o.fragments.join(", ")}` : o.texte));
}

/**
 * LA COMMUNE DITE VA À LA FICHE (Greg, 5 décembre 2026 : « Ardoise 32x22 à Paimpol » sur une ligne, puis l'adresse redemandée
 * après une correction) : « à Paimpol » quitte les mots de la ligne et devient la commune du chantier, avec son code postal
 * (« Paimpol (22500) », carte des communes de la fiche) ; une ligne qui ne disait que le lieu (« Chantier à Paimpol ») part.
 * Les corrections suivantes gardent les données de la fiche : la commune n'est jamais redemandée.
 */
export function communeDeLaDictee(fiche: FicheDeChantier): FicheDeChantier {
  if (typeof fiche.donnees[COMMUNE_KEY] === "string") return fiche;
  const z = communeDansLaLecture(fiche.lecture);
  if (!z) return fiche;
  const sansAcc = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-’']/g, " ").replace(/\s+/g, " ").trim();
  let nom: string | null = null;
  const lignes = fiche.lecture.lignes.flatMap((l) => {
    const designation = l.designation.replace(/(^|[\s,(])(?:(?:le|mon)\s+)?(?:chantier\s+)?(?:est\s+)?(?:à|a|au|sur la commune de|commune de|chantier de)\s+((?:Saint|Sainte|St|Ste|Le|La|Les|L')?[-\s]?\p{Lu}[\p{L}'’]+(?:[-\s](?:sur|sous|en|le|la|les|de|du|des|aux|et|\p{Lu}[\p{L}'’]+))*)/gu, (tout, avant: string, ville: string) => {
      if (sansAcc(ville).replace(/^st\b/, "saint") !== sansAcc(z.nom)) return tout;
      nom ??= ville.trim();
      return avant;
    }).replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    if (designation === l.designation) return [l];
    if (!designation || /^(?:le |mon |un )?chantier$/i.test(designation)) return [];
    return [{ ...l, designation, fournitures: l.fournitures.map((f) => (f.nom === l.designation ? { ...f, nom: designation } : f)) }];
  });
  // La dictée a déjà sorti la commune de ses lignes (« … a paimpol rampant 5 m », `communeDiteDansLaDictee`) : le lieu du
  // chantier lu (« à Paimpol ») la donne.
  const dite = /^(?:à|au|aux|a)\s+(.+)$/iu.exec(fiche.lecture.contexte?.chantier ?? "")?.[1]?.trim();
  if (!nom && dite && sansAcc(dite).replace(/^st\b/, "saint") === sansAcc(z.nom)) nom = dite;
  if (!nom) return fiche;
  const commune = `${nom}${z.codePostal ? ` (${z.codePostal})` : ""}`;
  return { lecture: { ...fiche.lecture, lignes }, donnees: { ...fiche.donnees, [COMMUNE_KEY]: commune } };
}

/** La fiche d'un quantitatif déjà enregistré (un devis lu, une dictée) : sa lecture et ses réponses. */
export function ficheDe(lecture: LectureDevis, answers: Readonly<Record<string, EngineAnswer>>): FicheDeChantier {
  return { lecture, donnees: { ...answers } };
}

/**
 * La liste, calculée en entier par le moteur depuis la fiche. `extra` : ce que le serveur sait sans rien demander (zone par
 * la commune, lignes enregistrées) ; le banc conversationnel le laisse vide.
 */
export function calculerLaFiche(ref: Referential, fiche: FicheDeChantier, extra: Partial<Parameters<typeof ecranDeLecture>[0]> = {}): EcranDeLecture {
  const e = ecranDeLecture({ preferences: {}, ...extra, ref, lecture: fiche.lecture, answers: fiche.donnees });
  return { ...e, purchase: marquerLesPropositions(applyPurchaseOverrides(e.purchase, fiche.donnees), fiche.donnees) };
}

/** Les params du chantier entier, dits dans une phrase, retirés des mots (ils ne sont jamais un article ni une précision). */
const CHANTIER_DIT: readonly { nom: string; re: RegExp; unite: string }[] = [
  { nom: "longueur_rampant", re: /(?:,\s*|\s+|^)(?:(?:avec\s+)?(?:un|le)\s+)?rampant\s+(?:(?:est|fait|de|à|a|d['’]environ|environ|c['’]est|c\s+est|ça\s+fait|ca\s+fait|plutôt|plutot|:|=)\s*)*(\d{1,2}(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)?(?![\p{L}\d²])/iu, unite: "m" },
];

/** Le nombre de pans dit (« un pan », « deux pans ») : noté sur la fiche, avec « un seul pan » quand l'ouvrage le connaît. */
function noterLesPans(ref: Referential, donnees: Record<string, EngineAnswer>, valeur: string): void {
  const connus = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  if (connus.has("nb_pans") && donnees["param:nb_pans"] === undefined) donnees["param:nb_pans"] = { value: valeur === "1" ? "1" : "2", unit: "u" };
  // Le vrai nombre dit (« quatre pans ») : la géométrie du toit ne compte jamais un toit à croupes comme deux pans.
  donnees[PANS_DITS_KEY] = { value: valeur, unit: "u" };
  if (connus.has("pans_du_toit")) donnees["param:pans_du_toit"] = { value: valeur, unit: "u" };
  if (connus.has("monopente")) donnees["param:monopente"] = { value: valeur === "1" ? "1" : "0", unit: "u" };
}

/** Les données du chantier dites dans une phrase (« pente 30° », « rampant de 6 m »), et le texte sans elles. */
export function donneesDuChantierDites(ref: Referential, texte: string): { texte: string; donnees: Record<string, EngineAnswer> } {
  const donnees: Record<string, EngineAnswer> = {};
  // Une pente dite est avalée en silence (Greg, 25 décembre 2026) : ni donnée, ni ligne.
  let reste = ref.trade === "roofing" ? sansPente(texte) : texte;
  // LA SURFACE AU SOL (Greg, 25 décembre 2026) : elle n'est pas celle du toit ; gardée à part, Mobiiz demande le rampant.
  if (ref.trade === "roofing") {
    const sol = surfaceAuSol(reste);
    if (sol) {
      donnees["param:surface_au_sol"] = { value: sol.m2, unit: "m2" };
      reste = sol.reste;
    }
  }
  const connus = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  for (const c of CHANTIER_DIT) {
    if (!connus.has(c.nom)) continue;
    const m = c.re.exec(reste);
    if (!m) continue;
    donnees[`param:${c.nom}`] = { value: num(m[1]!), unit: c.unite };
    // Une virgule à la place : ce qui suivait n'est jamais recollé à l'article d'avant (« 50 m² d'ardoise 32x22 rampant de
    // 6 m j'ai une gouttière » : la gouttière n'est pas une précision de l'ardoise).
    reste = (reste.slice(0, m.index) + ", " + reste.slice(m.index + m[0].length)).replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
  }
  // LA LONGUEUR DU PAN DITE AVEC LA SURFACE (Greg, 26 décembre 2026 : « Couverture ardoise 32×22, 50 m², longueur 10 m, rampant
  // 5 m », puis « Longueur de gouttière ? ») : sur la ligne de la couverture, « longueur 10 m » est la longueur du toit à l'égout,
  // une donnée du chantier (jamais des mots de l'ardoise). Seulement quand la surface est dite (sinon la longueur fait la surface,
  // `uneLigneUnArticle`) et que rien avant ne nomme un autre ouvrage (« gouttière longueur 10 m » est la mesure de la gouttière).
  if (connus.has("longueur_toit") && donnees["param:longueur_toit"] === undefined && /\d\s*(?:m²|m2)/i.test(reste)) {
    const lg = /(?:^|[\s,])(?:une\s+|la\s+)?(?:longueur|long)\s+(?:du\s+(?:toit|pan)\s+|à\s+l['’]égout\s+|a\s+l['’]egout\s+)?(?:de\s+|fait\s+|:\s*)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)(?![\p{L}\d²])/iu.exec(reste);
    const avant = lg ? reste.slice(0, lg.index) : "";
    if (lg && /\b(?:couvertures?|toitures?|toits?|ardoises?|tuiles?|pans?|joint\s+debout|bacs?)\b/i.test(avant) && !/\b(?:goutti[eè]res?|rives?|fa[iî]tages?|noues?|ar[eê]tiers?|solins?|bandes?|ch[eé]neaux?|descentes?|tubes?|liteaux?|voliges?|chevrons?)\b/i.test(avant)) {
      donnees["param:longueur_toit"] = { value: num(lg[1]!), unit: "m" };
      reste = (reste.slice(0, lg.index) + " " + reste.slice(lg.index + lg[0].length)).replace(/\s{2,}/g, " ").replace(/\s+,/g, ",").trim();
    }
  }
  // « 2 pans », « les deux pans », « un seul pan » dits SEULS (Greg, 22 décembre 2026, chantier de Paimpol) : une donnée du
  // chantier, jamais un article (avant : « Pans · 2 pièces » chez le négoce).
  // Aussi en fin de nom (« Couverture tuiles HP10 deux pans », remise au propre du 22 décembre 2026 : les tuiles perdues).
  const pans = /(?:^|,|\s)(?<!\bsur\s)\s*(?:on\s+refait\s+)?(?:les\s+)?(un\s+seul|un|1|deux|2|trois|3|quatre|4)\s+pans?\s*(?=,|$)/iu.exec(reste);
  if (pans) {
    const v = /^(?:un|1)/i.test(pans[1]!) ? "1" : /^(?:trois|3)/i.test(pans[1]!) ? "3" : /^(?:quatre|4)/i.test(pans[1]!) ? "4" : "2";
    noterLesPans(ref, donnees, v);
    reste = (reste.slice(0, pans.index) + reste.slice(pans.index + pans[0].length)).replace(/,\s*,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "");
  }
  return { texte: reste, donnees };
}

/** La vue de la fiche : ce qui se modifie, avec les valeurs en cours (celles que le moteur utilise). */
export function vueDeLaFiche(ref: Referential, fiche: FicheDeChantier, ecran: EcranDeLaFiche = calculerLaFiche(ref, fiche), ids?: ReadonlyMap<string, string>): VueDeFiche {
  const elements = fiche.lecture.lignes.map((l) => {
    const w = ouvrageDeLigne(ref, l);
    return { id: l.ref, mots: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: w?.id ?? null, nomOuvrage: w?.label ?? null };
  });
  const enJeu = new Set(ecran.plan ? ecran.plan.inputs.map((i) => baseOf(i.workItemId)) : elements.flatMap((e) => (e.ouvrage ? [e.ouvrage] : [])));
  const params = new Map<string, { def: ParamDef; w: WorkItemType }>();
  for (const w of ref.workItems.filter((x) => enJeu.has(x.id))) for (const p of w.params) if (!params.has(p.key)) params.set(p.key, { def: p, w });
  // Les données du chantier entier comptent même quand aucun ouvrage n'en dépend encore.
  for (const k of FICHE_PARAMS_CHANTIER) {
    const w = ref.workItems.find((x) => x.params.some((p) => p.key === k));
    if (w && !params.has(k)) params.set(k, { def: w.params.find((p) => p.key === k)!, w });
  }
  const questions = ecran.purchase.questions.flatMap((q) => (q.question ? [q.question] : []));
  // La longueur du toit et ses pans ne servent qu'à une surface dite au sol : sans elle, la fiche ne les montre pas.
  if (fiche.donnees["param:surface_au_sol"] === undefined) for (const k of ["longueur_toit", "pans_du_toit"]) params.delete(k);
  const donnees: DonneeDeFiche[] = [...params.values()].map(({ def }) => {
    const scopee = questions.find((q) => scopedParam(q.key)?.name === def.key)?.key ?? Object.keys(fiche.donnees).find((k) => scopedParam(k)?.name === def.key);
    const cle = fiche.donnees[`param:${def.key}`] !== undefined || !scopee ? `param:${def.key}` : scopee;
    const dite = fiche.donnees[cle];
    const hyp = ecran.purchase.assumptions.find((a) => a.key === `param:${def.key}`);
    const choix = (def.choices ?? []).map((c) => ({ label: c.label, value: c.value }));
    const valeur =
      dite == null ? (hyp ? String(hyp.value) : null) : typeof dite === "string" ? dite : (choix.find((c) => c.value === dite.value)?.label ?? `${dite.value.replace(".", ",")}${def.unit === "u" ? "" : ` ${def.unit}`}`);
    const affichee = hyp ? String(hyp.value) : null;
    const brute = dite == null ? (affichee === null ? null : (Object.entries(def.display ?? {}).find(([, x]) => x === affichee)?.[0] ?? affichee.replace(",", "."))) : typeof dite === "string" ? dite : dite.value;
    return { nom: def.key, cle, libelle: def.label, unite: def.unit, valeur, brute, origine: dite != null ? "dite" : hyp ? "hypothese" : "inconnue", choix, libre: !!def.named, def };
  });
  // Une ligne reprise telle quelle porte le repère de son élément (l'identifiant de la ligne enregistrée, côté serveur).
  const repere = (lineId: string) => elements.find((e) => (ids?.get(e.id) ?? e.id) === lineId || (ids && [...ids].some(([r, id]) => id === lineId && r.split(".")[0] === e.id)))?.id;
  const articles = [...ecran.purchase.toBuy, ...ecran.purchase.toQuote].map((b) => {
    // Une ligne reprise (`direct`), ou une ligne à chiffrer dont l'élément ne nomme aucun ouvrage : l'article EST l'élément.
    const e = b.lineIds.length === 1 ? repere(b.lineIds[0]!) : undefined;
    const direct = e && (("kind" in b && (b as PurchaseItem).kind === "direct") || (!("kind" in b) && !elements.find((x) => x.id === e)?.ouvrage)) ? e : undefined;
    const commande = "order" in b ? (b as PurchaseItem).order : null;
    return { cle: b.key, libelle: b.label, quantite: "quantity" in b ? (b as PurchaseItem).quantity : null, unite: commande?.unit ?? null, ...(direct ? { element: direct } : {}), ...("needIds" in b && b.needIds.length ? { besoins: [...b.needIds] } : {}) };
  });
  return { elements, donnees, articles, ...partiesDeLaVue(ref, fiche, elements, donnees) };
}

/** Les parties de la fiche pour la vue : celles qui sont dites, sinon celles que le nombre dit, la mesure et la largeur laissent déduire. */
function partiesDeLaVue(ref: Referential, fiche: FicheDeChantier, elements: VueDeFiche["elements"], donnees: readonly DonneeDeFiche[]): Pick<VueDeFiche, "parties" | "partiesDeduites" | "motsDesParties"> {
  const decl = partiesDuMetier(ref.trade);
  if (!decl) return {};
  const parties = partiesDeLaFiche(fiche.donnees);
  if (parties.length) return { parties, motsDesParties: decl };
  const nb = (v: EngineAnswer | undefined) => (v && typeof v !== "string" ? Number(v.value) : NaN);
  const dite = (nom: string | undefined) => (nom ? donnees.find((d) => d.nom === nom && d.origine === "dite")?.brute : null) ?? null;
  const nombre = [nb(decl.nombreDit ? fiche.donnees[decl.nombreDit] : undefined), Number(dite(decl.donneeDuNombre) ?? NaN)].find((x) => Number.isFinite(x) && x > 0) ?? null;
  const e = elementDesParties(ref, decl, elements);
  const mesure = e?.quantite ? Number(e.quantite.replace(",", ".")) : NaN;
  const largeur = Number(dite(decl.donneeDeLaLargeur) ?? NaN);
  const deduites = partiesDeduites(nombre, Number.isFinite(mesure) && mesure > 0 ? mesure : null, Number.isFinite(largeur) && largeur > 0 ? largeur : null);
  return deduites ? { partiesDeduites: deduites, motsDesParties: decl } : {};
}

/** L'ouvrage qu'une ligne nomme (lu par le modèle sur un devis, rangé par le code sur une dictée). */
function ouvrageDeLigne(ref: Referential, l: LectureLigne): WorkItemType | null {
  const lu = l.fournitures.find((f) => f.ouvrage)?.ouvrage;
  return (lu ? ref.workItems.find((w) => w.id === baseOf(lu)) : undefined) ?? ouvrageNomme(ref, l.designation);
}

/** Une modification relue par le code : la clé existe, la valeur est permise, l'élément ou l'article est dans la fiche. */
export function validerModifications(ref: Referential, vue: VueDeFiche, mods: readonly Modification[]): { valides: Modification[]; refusees: Modification[] } {
  const valides: Modification[] = [];
  const refusees: Modification[] = [];
  // Une mesure dite pour tout l'ouvrage qui contredit la somme de ses parties n'est jamais appliquée en silence : c'est une
  // question (`douteDesParties`), posée par qui conduit le tour.
  const contraire = mesureContraire(ref, vue, mods)?.mesure;
  for (const m of mods) {
    if (m === contraire) {
      refusees.push(m);
      continue;
    }
    // Une donnée d'une partie (le pan nord, tous les pans) : relue à part, elle revient à ses clés stables.
    const partie = lireLaModificationDePartie(ref, vue, m);
    if (partie.genre !== "autre") {
      if (partie.genre === "valides") valides.push(...partie.modifications);
      else refusees.push(m);
      continue;
    }
    const v = validerUne(ref, vue, m);
    if (v) valides.push(v);
    else refusees.push(m);
    // L'article retiré dit un choix de l'artisan (`parRetrait`) : la donnée suit, et le calcul avec elle.
    if (v?.type === "retirer_article") {
      const besoins = vue.articles.find((a) => a.cle === v.article)?.besoins ?? [];
      for (const d of vue.donnees) if (d.def.parRetrait && besoins.includes(d.def.parRetrait.besoin)) valides.push({ type: "donnee", cle: d.cle, valeur: d.def.parRetrait.valeur, unite: d.unite });
    }
  }
  return { valides, refusees };
}

function validerUne(ref: Referential, vue: VueDeFiche, m: Modification): Modification | null {
  const element = (id: string) => vue.elements.some((e) => e.id === id);
  switch (m.type) {
    case "donnee": {
      // Un bouton du contrôle final (« Non, les deux ») : la liste garde ce que l'artisan a confirmé.
      if (/^controle:[a-z]+:/.test(m.cle)) return m.valeur === "garder" ? { type: "donnee", cle: m.cle, valeur: "garder", unite: null } : null;
      const d = vue.donnees.find((x) => x.cle === m.cle || x.nom === m.cle || `param:${x.nom}` === m.cle || scopedParam(m.cle)?.name === x.nom);
      if (!d) return null;
      const cle = m.cle.startsWith("param:") && (m.cle === d.cle || scopedParam(m.cle)?.name === d.nom) ? m.cle : d.cle;
      const valeur = m.valeur.trim();
      if (!valeur) return null;
      // « Autre taille » d'une fenêtre de toit (« 80 par 120 », « MK08 ») : le code, sinon les dimensions dites.
      if (d.nom === "taille_fenetre") {
        const t = tailleDeFenetreDite(valeur);
        return t ? { type: "donnee", cle, valeur: t.valeur ?? t.mots, unite: t.valeur ? d.unite : null } : null;
      }
      if (d.choix.length > 0) {
        // Une qualité qui se nomme garde ses mots dès qu'ils ne sont pas un bouton (« Espagne 2e choix » n'est pas « Espagne »).
        const parMots = d.libre ? undefined : (d.def.textValues ?? []).flatMap((t) => (t.keywords.some((k) => ` ${n(valeur)} `.includes(` ${n(k)} `)) ? [{ value: t.value, label: "" }] : []))[0];
        const choisi = d.choix.find((c) => c.value === valeur) ?? d.choix.find((c) => n(c.label) === n(valeur)) ?? parMots;
        if (choisi) return { type: "donnee", cle, valeur: choisi.value, unite: d.unite };
        // Un nombre hors des boutons d'une donnée chiffrée (« pente 40° ») passe : les boutons ne sont que les cas courants.
        if (d.unite !== "u" && /^\d+(?:[.,]\d+)?$/.test(valeur)) return { type: "donnee", cle, valeur: num(valeur), unite: d.unite };
        return d.libre && valeur.length <= 80 ? { type: "donnee", cle, valeur, unite: null } : null;
      }
      if (/^\d+(?:[.,]\d+)?$/.test(valeur)) {
        const x = Number(num(valeur));
        if (!Number.isFinite(x) || x <= 0) return null;
        return { type: "donnee", cle, valeur: num(valeur), unite: d.unite };
      }
      return d.libre && valeur.length <= 80 ? { type: "donnee", cle, valeur, unite: null } : null;
    }
    case "mesure": {
      if (!element(m.element) || !/^\d+(?:[.,]\d+)?$/.test(m.quantite.trim()) || Number(num(m.quantite)) <= 0) return null;
      const unite = m.unite ? uniteNette(m.unite) : (vue.elements.find((e) => e.id === m.element)!.unite ?? null);
      return { type: "mesure", element: m.element, quantite: num(m.quantite), unite };
    }
    case "mots": {
      // Faux couvreur G2-r13 (5 décembre 2026, « Clous à liteaux au kg » envoyé au négoce) : l'unité de vente dite (« au kg »,
      // « en kilos ») est l'unité de la ligne, jamais ses mots. Sans autre changement, rien n'est modifié.
      const mots = m.mots.trim().replace(/\s+(?:au|en|par)\s+(?:kg|kilos?|kilogrammes?|m[eè]tres?|ml|m²|m2|pi[eè]ces?|unit[eé]s?|bo[iî]tes?|rouleaux?|sacs?)\s*$/iu, "").trim();
      const e = vue.elements.find((x) => x.id === m.element);
      if (!element(m.element) || !mots || mots.length > 200 || (e?.mots && normalizeText(e.mots) === normalizeText(mots))) return null;
      return { type: "mots", element: m.element, mots };
    }
    case "ajouter":
      return m.texte.trim().length > 0 && m.texte.length <= 6000 ? { type: "ajouter", texte: m.texte.trim() } : null;
    case "retirer":
      return element(m.element) ? m : null;
    case "quantite_article": {
      const a = vue.articles.find((x) => x.cle === m.article);
      if (!a || !/^\d+(?:[.,]\d+)?$/.test(m.quantite.trim()) || Number(num(m.quantite)) <= 0) return null;
      // Banc vraie IA P3 (« -5 ardoises » : « 2440 u au lieu de 2 445 pièces ») : « u » dit sur un article en pièces garde le mot de l'article.
      const enPieces = /^(?:u|unites?|unités?|pieces?|pièces?|pces?|pcs?)$/i;
      const dite = m.unite?.trim();
      const unite = dite && !(enPieces.test(dite) && a.unite && enPieces.test(a.unite)) ? dite : a.unite || dite || "u";
      return { type: "quantite_article", article: a.cle, quantite: num(m.quantite), unite: accorder(unite, Number(num(m.quantite))) };
    }
    case "retirer_article":
    case "remettre_article":
      return vue.articles.some((a) => a.cle === m.article) || m.type === "remettre_article" ? m : null;
    case "element": {
      const mots = m.mots.trim();
      if (!mots || mots.length > 120 || estUnePhrase(mots) || !/\p{L}{3,}/u.test(mots)) return null;
      const quantite = m.quantite?.trim() ? m.quantite.trim() : null;
      if (quantite !== null && (!/^\d+(?:[.,]\d+)?$/.test(quantite) || Number(num(quantite)) <= 0)) return null;
      // Faux couvreur G2 (4 décembre 2026, « crochets de rive · 11 ml ») : des pièces ne se commandent jamais au mètre ni au
      // m² (§40) ; le modèle demande le nombre de pièces.
      if (quantite !== null && m.unite && /^(?:ml|m²)$/.test(uniteNette(m.unite)) && PIECES_SEULES.test(n(mots))) return null;
      return { type: "element", mots, quantite: quantite === null ? null : num(quantite), unite: quantite === null ? (m.unite ? uniteNette(m.unite) : null) : m.unite ? uniteNette(m.unite) : "u" };
    }
    case "propose": {
      const libelle = m.libelle.trim();
      const calcul = m.calcul.trim();
      if (!libelle || libelle.length > 120 || estUnePhrase(libelle) || !/\p{L}{3,}/u.test(libelle)) return null;
      if (!/^\d+(?:[.,]\d+)?$/.test(m.quantite.trim()) || Number(num(m.quantite)) <= 0) return null;
      const unite = m.unite.trim();
      // Le test du fournisseur (§40) : des pièces ne se commandent jamais en m², rien ne part en « lot » ou « forfait ».
      if (!unite || unite.length > 30 || /^(?:lot|forfait|ensemble|ens|fft)$/i.test(unite)) return null;
      if (/^(?:m2|m²)$/i.test(unite) && /^(?:ardoise|tuile|crochet|chatiere|faitiere|closoir|velux|fenetre)/.test(n(libelle))) return null;
      if (!calcul || calcul.length > 300) return null;
      return { type: "propose", libelle, quantite: num(m.quantite.trim()), unite: unite === "m2" ? "m²" : unite, calcul };
    }
  }
  void ref;
}

/**
 * Une PHRASE de l'artisan, jamais une ligne de liste (Greg, 29 novembre 2026 : « Coup j'ai un chantier à faire un chantier en
 * juin debout… » était devenu une ligne de 17 m) : un mot qui parle à quelqu'un, une hésitation, ou trop de mots pour un
 * comptoir.
 */
export function estUnePhrase(texte: string): boolean {
  const t = n(texte);
  if (t.split(" ").filter(Boolean).length > 12) return true;
  return /\b(?:je|j|tu|il me faut|il faut|finalement|en fait|enleve|enlever|ajoute|ajouter|retire|retirer|mets|mettre|pas besoin|svp|merci|comme d habitude|est a|c est|ca fait|on a|j ai|euh|heu|pardon|voila|bon ben|coup|chantier a faire|environ au total)\b/.test(t);
}

/** Ce qui ne se commande qu'en pièces (§40) : jamais un élément au mètre ni au m². */
export const PIECES_SEULES = /^(?:crochets?|chatieres?|velux|fenetres? de toit|naissances?|talons?)\b/;

function uniteNette(u: string): string {
  const x = n(u);
  if (/^(?:m2|m²|metres? carres?)$/.test(x) || u === "m²") return "m²";
  if (/^(?:m|ml|metres?( lineaires?)?)$/.test(x)) return "ml";
  if (/^(?:u|pieces?|unites?)$/.test(x)) return "u";
  return u;
}

/**
 * Faux couvreur G2-r14 (5 décembre 2026, « rajoute moi les liteaux, les contre-liteaux, l'écran sous toiture, le faîtage et les
 * clous » devenu « Liteaux contre-liteaux écran sous toiture » sur une seule ligne) : un morceau de la phrase, sans chiffre, qui
 * nomme une case « Suggestions » de la fiche (la même que l'écran, cochée ou non) vaut la case cochée, avec ses questions.
 * Rend ce qui reste de la phrase (les morceaux qui ne nomment aucune case), pour la lecture habituelle.
 */
function cocherLesSuggestionsDites(ref: Referential, fiche: FicheDeChantier, texte: string, donnees: Record<string, EngineAnswer>): string {
  const sans = { ...fiche.donnees };
  delete sans[SUGGESTIONS_KEY];
  delete sans[SUGGESTIONS_DITES];
  let cases: { key: string; label: string }[];
  try {
    cases = calculerLaFiche(ref, { lecture: fiche.lecture, donnees: sans }).suggestions ?? [];
  } catch {
    return texte;
  }
  if (cases.length === 0) return texte;
  const mots = (t: string) => n(t.replace(/\(.*$/, "")).replace(/-/g, " ").split(/\s+/).filter((m) => m && !/^(?:les?|la|l|des?|du|d|mes?|moi|aussi)$/.test(m)).map((m) => m.replace(/(?:x|s)$/, ""));
  const debut = (a: string[], b: string[]) => a.length > 0 && a.length <= b.length && a.every((m, i) => m === b[i]);
  const ancien = donnees[SUGGESTIONS_DITES];
  const choisies = new Set(typeof ancien === "string" && ancien !== SUGGESTIONS_AUCUNE ? ancien.split(",") : []);
  const reste: string[] = [];
  for (const morceau of texte.split(/\s*(?:,|;|\bet\b|\bplus\b)\s*/i).map((x) => x.trim()).filter(Boolean)) {
    // « clous pour la couverture ardoise », « l'écran sous les liteaux » : le complément ne nomme pas la case.
    const m = mots(morceau.replace(/\s+(?:pour|sur|sous|avec|de la|du|des)\s.*$/i, ""));
    const c = /\d/.test(morceau) || m.length === 0 || m.length > 4 ? undefined : cases.find((x) => debut(m, mots(x.label)) || debut(mots(x.label), m));
    if (c) {
      choisies.add(c.key);
      // « Tuiles de rive à rabat » : ce que l'artisan précise reste écrit sur la ligne (Greg, 27 décembre 2026).
      const nomDuCas = c.label.replace(/\s*\(.*$/, "").replace(/,.*$/, "");
      const connus = new Set([...mots(nomDuCas), "chaque", "neuf", "neuve", "bon", "bonne", "avec", "tout", "toute"]);
      const plus = morceau.split(/\s+/).filter((w, i, tous) => !connus.has(mots(w)[0] ?? "") && (mots(w).length > 0 || (i + 1 < tous.length && !connus.has(mots(tous[i + 1]!)[0] ?? "")))).join(" ").replace(/^(?:les?|la|des?|du|mes?|moi|aussi|et|\s)+/i, "").trim();
      if (plus && mots(plus).length) {
        const deja = typeof donnees[MOTS_DES_OUBLIS] === "string" ? (JSON.parse(donnees[MOTS_DES_OUBLIS] as string) as Record<string, string>) : {};
        donnees[MOTS_DES_OUBLIS] = JSON.stringify({ ...deja, [c.key]: plus });
      }
    } else reste.push(morceau);
  }
  if (choisies.size > 0) donnees[SUGGESTIONS_DITES] = [...choisies].join(",");
  return reste.join(", ");
}

/** Les modifications appliquées à la fiche (déjà validées) : une NOUVELLE fiche, l'ancienne ne bouge pas. */
export function appliquerALaFiche(ref: Referential, fiche: FicheDeChantier, mods: readonly Modification[]): FicheDeChantier {
  let lecture: LectureDevis = { ...fiche.lecture, lignes: fiche.lecture.lignes.map((l) => ({ ...l, fournitures: l.fournitures.map((f) => ({ ...f })) })) };
  const donnees: Record<string, EngineAnswer> = { ...fiche.donnees };
  const largeurAvant = valeurCommune(partiesDeLaFiche(donnees), "largeur");
  let partiesTouchees = false;
  for (const dite of mods) {
    // Une ligne reprise telle quelle du devis (« line:4 ») n'a pas la même clé une fois la fiche enregistrée : sa quantité ou son
    // retrait se dit sur la LIGNE, jamais sur cette clé (rejeu du 25 décembre 2026, P13 : « finalement deux Velux », 1 en liste).
    const deLaLigne = (dite.type === "quantite_article" || dite.type === "retirer_article") && dite.article.startsWith("line:") ? lecture.lignes.find((l) => l.ref === dite.article.slice("line:".length)) : undefined;
    const m: Modification = !deLaLigne ? dite : dite.type === "quantite_article" ? { type: "mesure", element: deLaLigne.ref, quantite: dite.quantite, unite: dite.unite } : { type: "retirer", element: deLaLigne.ref };
    switch (m.type) {
      case "donnee":
        if (m.cle === PARTIES_OUBLIEES) {
          oublierLesParties(donnees);
          break;
        }
        if (cleDePartieLue(m.cle)) {
          poserLaDonneeDePartie(donnees, m.cle, m.valeur, m.unite ?? null);
          partiesTouchees = true;
          break;
        }
        donnees[m.cle] = m.unite ? { value: m.valeur, unit: m.unite } : m.valeur;
        // Greg, 12 décembre 2026 : « un seul pan → aucun faîtage ». Un pan DIT se note aussi comme tel (`monopente`).
        if (scopedParam(m.cle)?.name === "nb_pans" || m.cle === "param:nb_pans") noterLesPans(ref, donnees, m.valeur);
        break;
      case "mesure":
        lecture = {
          ...lecture,
          lignes: lecture.lignes.map((l) =>
            l.ref !== m.element
              ? l
              : {
                  ...l,
                  quantite: m.quantite,
                  unite: m.unite ?? l.unite,
                  // LA DONNÉE SUIT LA MESURE (devis difficiles, D20 : le devis écrit « Gouttière · 22 ml », l'artisan dit « j'ai mesuré
                  // 30 mètres »). Avant : la quantité de la ligne passait à 30, mais la donnée lue au devis (`longueur_gouttiere` : 22)
                  // restait, et la liste gardait ses 6 longueurs en silence. La donnée qui portait l'ancienne mesure prend la nouvelle.
                  fournitures: l.fournitures.map((f) => {
                    const ancienne = l.quantite !== null && /^\d+(?:[.,]\d+)?$/.test(l.quantite.trim()) ? Number(num(l.quantite)) : null;
                    const params = f.ouvrage ? (ref.workItems.find((w) => w.id === f.ouvrage!.split("#")[0]!.split("@")[0])?.params ?? []) : [];
                    const mesure = (k: string) => params.some((x) => x.key === k && !x.choices?.length && !x.textValues?.length && (x.fromLineQuantity || /^(?:m|ml|m2|m²|u)$/.test(x.unit)));
                    const donnees = ancienne === null ? f.donnees : Object.fromEntries(Object.entries(f.donnees).map(([k, v]) => [k, mesure(k) && /^\d+(?:[.,]\d+)?$/.test(v.trim()) && Number(num(v)) === ancienne ? m.quantite : v]));
                    const suit = f.quantite !== null && (f.ouvrage || l.fournitures.length === 1 || normalizeText(f.nom) === normalizeText(l.designation));
                    return suit ? { ...f, quantite: m.quantite, unite: m.unite ?? f.unite, donnees } : JSON.stringify(donnees) === JSON.stringify(f.donnees) ? f : { ...f, donnees };
                  }),
                },
          ),
        };
        break;
      case "mots": {
        // Un format dit dans les nouveaux mots (« ardoise 32x22 ») remplace le produit choisi avant pour cet ouvrage (Greg,
        // 22 décembre 2026, chantier de Paimpol : « Ardoises 40×25 » répondu, puis « de l'ardoise 32 22 » dit, et la liste
        // gardait le 40×25).
        const ligne = lecture.lignes.find((l) => l.ref === m.element);
        const w = ligne ? ouvrageDeLigne(ref, ligne) : undefined;
        if (w && /\d{2}\s*[x×*]\s*\d{2}/.test(m.mots)) {
          const slots = new Set(w.slots.map((x) => x.key));
          for (const k of Object.keys(donnees)) {
            const pm = /^(?:engine:)?product:([a-z0-9_]+)(?:@.*)?$/.exec(k);
            if (pm && slots.has(pm[1]!)) delete donnees[k];
          }
        }
        // Multimétier (22 décembre 2026) : un métier à fiche range les nouveaux mots sur l'ouvrage de sa fiche.
        const fm = ref.workItems.length === 0 ? ficheDeCalcul(ref.trade) : null;
        const om = fm ? ouvrageDeLaFiche(fm, m.mots) : null;
        const surLaFiche = (f: LectureFourniture): LectureFourniture => (fm && om ? { ...f, ouvrage: om.id, donnees: { ...f.donnees, ...donneesDeLaFiche(fm, om.id, m.mots) } } : f);
        lecture = { ...lecture, lignes: lecture.lignes.map((l) => (l.ref !== m.element ? l : { ...l, designation: m.mots, fournitures: (l.dite ? l.fournitures.map((f) => ({ ...f, nom: m.mots })) : avecLaNouvelleDimension(l.designation, m.mots, l.fournitures)).map(surLaFiche) })) };
        break;
      }
      case "ajouter": {
        // « gouttière zinc 14 m de chaque côté » dit dans la discussion (rejeu à la vraie IA du 25 décembre 2026, T01 : 14 m au
        // lieu de 28) : les mêmes reprises que dans une dictée, et les côtés vont aux données (une longueur de chute par côté).
        const repris = m.texte.split("\n").map(reprisesDites).join("\n");
        const cotes = /c[oô]t[ée]s/iu.test(repris) ? cotesDeLaGouttiere(repris) : null;
        if (cotes) {
          donnees["param:nb_lignes"] = { value: String(cotes.cotes), unit: "u" };
          if (cotes.premier) donnees["param:premier_cote_gouttiere"] = { value: cotes.premier, unit: "m" };
        }
        // « deux pans de 10 par 5 », « pan nord 10 m de long, rampant 6 » dits dans la discussion : les parties vont à la fiche.
        const lu = lireLesParties(ref.trade, cotes?.texte ?? repris);
        if (lu.parties.length) {
          remplacerLesParties(donnees, lu.parties);
          partiesTouchees = true;
        }
        const { texte: sansDonnees, donnees: dites } = donneesDuChantierDites(ref, dicteeAuPropre(ref, lu.texte).texte);
        Object.assign(donnees, dites);
        // « un pan », « deux pans » dits avec le chantier : notés (jamais redemandés).
        const pans = /\b(?:un\s+seul\s+pan|un\s+pan|1\s+(?:seul\s+)?pan|monopente|mono[\s-]pente)\b/i.test(sansDonnees) ? "1" : /\b(?:deux|2)\s+pans\b/i.test(sansDonnees) ? "2" : null;
        if (pans) noterLesPans(ref, donnees, pans);
        // « longueur 17 m, rampant 5,50 m, un pan » (dictée zinc de Greg, 12 décembre 2026) : la longueur du toit n'est pas une
        // quantité de couverture ; avec le rampant et les pans dits, elle donne la surface (17 × 5,5 × 1 = 93,5 m²).
        const large = /(?:,\s*|\s+)(?:(?:de\s+|d['’]une\s+|une\s+)?(?:longueur|largeur|long|large)\s+(?:de\s+|d['’]environ\s+|environ\s+)*(\d+(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)(?![\p{L}\d²])|(\d+(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)\s+de\s+(?:long|large|longueur|largeur)(?![\p{L}]))/iu.exec(sansDonnees);
        const texte = large ? (sansDonnees.slice(0, large.index) + sansDonnees.slice(large.index + large[0].length)).replace(/\s{2,}/g, " ") : sansDonnees;
        const reste = cocherLesSuggestionsDites(ref, { lecture, donnees }, texte, donnees);
        if (reste.trim()) {
          const ajout = ajouterALaLecture(ref, lecture, reste);
          lecture = ajout.lecture;
          const rampant = donnees["param:longueur_rampant"];
          const nbPans = donnees["param:nb_pans"];
          const toit = large ? ajout.nouvelles.find((l) => l.quantite === null && ref.workItems.find((w) => w.id === ouvrageNomme(ref, l.designation)?.id)?.params.some((x) => x.fromLineQuantity && x.unit === "m2")) : undefined;
          if (large && toit && rampant && typeof rampant !== "string" && nbPans && typeof nbPans !== "string") {
            const surface = Math.round(Number(num(large[1] ?? large[2]!)) * Number(rampant.value) * Number(nbPans.value) * 100) / 100;
            lecture = { ...lecture, lignes: lecture.lignes.map((l) => (l.ref !== toit.ref ? l : { ...l, quantite: String(surface), unite: "m²" })) };
          }
        }
        break;
      }
      case "retirer":
        lecture = { ...lecture, lignes: lecture.lignes.filter((l) => l.ref !== m.element) };
        break;
      case "quantite_article":
        donnees[`quantite:${m.article}`] = { value: m.quantite, unit: m.unite ?? "u" };
        break;
      case "retirer_article":
        donnees[`retire:${m.article}`] = "oui";
        break;
      case "remettre_article":
        delete donnees[`retire:${m.article}`];
        break;
      case "element": {
        // « clous d'ardoise », sans quantité : une case « Suggestions » de la fiche (la même que l'écran), cochée, avec ses
        // questions ; jamais une ligne « à chiffrer » rangée sur la couverture (faux couvreur D46-r12, 5 décembre 2026).
        if (!m.quantite && !cocherLesSuggestionsDites(ref, { lecture, donnees }, m.mots, donnees).trim()) break;
        const numero = numeroLibre(lecture.lignes, "ia");
        const ligne: LectureLigne = {
          ref: `ia${numero}:1`,
          dite: true,
          role: "fourniture_et_pose",
          designation: m.mots,
          quantite: m.quantite,
          // « couverture ardoise 32x22 », sa mesure pas encore dite : elle se compte en m² (avant : « c'est quoi ? », alors que
          // l'ouvrage est connu et que seule sa mesure manque ; 25 décembre 2026).
          unite: m.unite ?? (!m.quantite && /^couvertures?\b|^toitures?\b/i.test(m.mots) && ouvrageNomme(ref, m.mots)?.params.some((p) => p.key === "surface") ? "m²" : null),
          fournitures: [elementSurLaFiche(ref, m.mots)],
        };
        lecture = { ...lecture, lignes: [...lecture.lignes, ligne] };
        break;
      }
      case "propose": {
        const numero = numeroLibre(lecture.lignes, "propose");
        const ref = `propose${numero}`;
        // Une FOURNITURE (pas « fourniture et pose ») : le code ne la range sur aucun ouvrage, elle part telle quelle.
        const ligne: LectureLigne = {
          ref,
          role: "fourniture",
          designation: m.libelle,
          quantite: m.quantite,
          unite: m.unite,
          fournitures: [{ nom: m.libelle, quantite: m.quantite, unite: m.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }],
        };
        lecture = { ...lecture, lignes: [...lecture.lignes, ligne] };
        donnees[`${PROPOSE}${ref}`] = m.calcul;
        break;
      }
    }
  }
  // Une fiche qui change rouvre l'étape « Suggestions » seulement si rien n'y avait été répondu : la réponse reste.
  void SUGGESTIONS_KEY;
  return partiesTouchees ? accorderAuxParties(ref, { lecture, donnees }, largeurAvant) : { lecture, donnees };
}

/** Une donnée d'une partie posée à sa clé : la longueur ou la largeur dite fait oublier la surface dite, et l'inverse. */
function poserLaDonneeDePartie(donnees: Record<string, EngineAnswer>, cle: string, valeur: string, unite: string | null): void {
  const { dimension, id } = cleDePartieLue(cle)!;
  donnees[cle] = unite ? { value: valeur, unit: unite } : valeur;
  const autre = (d: string) => `param:partie_${d}@${id}`;
  if (dimension === "surface") delete donnees[autre("longueur")];
  if ((dimension === "longueur" || dimension === "largeur") && donnees[autre("longueur")] !== undefined && donnees[autre("largeur")] !== undefined) delete donnees[autre("surface")];
}

/**
 * LA FICHE ACCORDÉE À SES PARTIES (Greg, 24 décembre 2026 : « le pan nord fait 8 m, pas 10 », et la liste suit) : quand chaque
 * partie a sa surface, la mesure de l'ouvrage EST leur somme (elle la remplace, jamais en plus) ; le nombre de parties et la
 * largeur commune vont aux données du moteur que le métier déclare. Des parties incomplètes ne changent rien à la mesure.
 */
export function accorderAuxParties(ref: Referential, ficheDite: FicheDeChantier, largeurAvant: string | null = null): FicheDeChantier {
  let fiche = ficheDite;
  const decl = partiesDuMetier(ref.trade);
  const parties = partiesDeLaFiche(fiche.donnees);
  if (!decl || parties.length === 0) return fiche;
  const donnees = { ...fiche.donnees };
  // Le nombre de parties : seulement à partir de deux (un seul pan nommé ne dit pas que le toit n'en a qu'un).
  if (parties.length >= 2 && decl.donneeDuNombre) {
    const dit = decl.nombreDit ? donnees[decl.nombreDit] : undefined;
    if (!dit || typeof dit === "string" || dit.value !== String(parties.length)) {
      delete donnees[`param:${decl.donneeDuNombre}`];
      noterLesPans(ref, donnees, String(parties.length));
    }
  }
  if (decl.donneeDeLaLargeur) {
    const commune = valeurCommune(parties, "largeur");
    const cle = `param:${decl.donneeDeLaLargeur}`;
    const actuelle = donnees[cle];
    if (commune) donnees[cle] = { value: commune, unit: "m" };
    else if (largeurAvant && actuelle && typeof actuelle !== "string" && Number(actuelle.value) === Number(largeurAvant) && parties.every((p) => p.largeur)) delete donnees[cle];
  }
  const somme = surfaceDesParties(parties);
  // Ce que le métier a tiré des parties à la dictée (faîtage, rives, gouttière) suit la correction.
  const lecture0 = fiche.lecture;
  const suites = ceQuiSuitLesParties(ref.trade, donnees, parties).filter((x) => lecture0.lignes.some((l) => l.ref === x.element && l.quantite !== null && Number(l.quantite.replace(",", ".")) !== Number(x.quantite)));
  if (suites.length) fiche = appliquerALaFiche(ref, { lecture: fiche.lecture, donnees }, suites.map((x) => ({ type: "mesure" as const, element: x.element, quantite: x.quantite, unite: null })));
  const element = elementDesParties(ref, decl, fiche.lecture.lignes.map((l) => ({ id: l.ref, quantite: l.quantite, unite: l.unite, ouvrage: ouvrageDeLigne(ref, l)?.id ?? null })));
  if (somme === null || !element || (element.quantite !== null && Math.abs(Number(element.quantite.replace(",", ".")) - somme) < 0.005)) return { lecture: fiche.lecture, donnees };
  return appliquerALaFiche(ref, { lecture: fiche.lecture, donnees }, [{ type: "mesure", element: element.id, quantite: String(somme), unite: "m²" }]);
}

/** Ce que Mobiiz a compris, en une phrase, écrite par le code d'après les modifications validées (jamais le texte du modèle). */
export function phraseDeCompris(vue: VueDeFiche, mods: readonly Modification[]): string {
  if (mods.length === 0) return "";
  // Un changement d'avis sur le façonnage (Greg, 13 décembre 2026) : une phrase humaine, jamais « façonnage Je commande
  // façonné au lieu de Je façonne (feuilles ou bobineau) ».
  const faconnage = mods.filter((m): m is Extract<Modification, { type: "donnee" }> => m.type === "donnee" && /(?:^|:)faconnage(?:@|$)/.test(m.cle));
  if (faconnage.length === mods.length && new Set(faconnage.map((m) => m.valeur)).size === 1) {
    return faconnage[0]!.valeur === "2" ? "C'est noté : tu commandes les pièces façonnées. J'ai mis la liste à jour." : "C'est noté : tu façonnes toi-même. J'ai mis la liste à jour.";
  }
  // Faux couvreur G2 (4 décembre 2026, « « faîtage » au lieu de «  » ») : un élément ajouté puis renommé dans le même tour se
  // dit une fois, sous son nom final ; jamais l'ancien texte, jamais des guillemets vides.
  const renommesNeufs = mods.flatMap((m) => (m.type === "mots" && !vue.elements.some((x) => x.id === m.element) ? [m.mots] : []));
  let ajoutDit = false;
  const morceaux = mods.flatMap((m): string[] => {
    if (renommesNeufs.length > 0 && (m.type === "ajouter" || (m.type === "mots" && renommesNeufs.includes(m.mots) && !vue.elements.some((x) => x.id === m.element)))) {
      if (ajoutDit) return [];
      ajoutDit = true;
      return [`j'ajoute ${renommesNeufs.map((x) => `« ${x} »`).join(", ")}`];
    }
    // Une partie corrigée (« pan nord : longueur 8 m au lieu de 10 m ») : seulement ce qui change, les parties égales dites ensemble.
    if (m.type === "donnee" && m.cle === PARTIES_OUBLIEES) return [];
    if (m.type === "donnee" && cleDePartieLue(m.cle)) return partieDite(m);
    // Greg, 23 décembre 2026 (« deux pans, toit à un seul pan Non ») : le « un seul pan : non » qui suit « deux pans » ne se redit pas.
    if (m.type === "donnee" && /(?:^|:)monopente(?:@|$)/.test(m.cle) && mods.some((x) => x.type === "donnee" && /(?:^|:)nb_pans(?:@|$)/.test(x.cle))) return [];
    // Faux couvreur G1-r9 : une surface dite en même temps que la mesure de la couverture, à la même valeur, ne se redit pas.
    if (m.type === "donnee" && /(?:^|:)surface$/.test(m.cle) && mods.some((x) => x.type === "mesure" && /^m(?:²|2)$/.test(x.unite ?? "") && Number(x.quantite.replace(",", ".")) === Number(m.valeur.replace(",", ".")))) return [];
    return [morceau(m)];
  });
  return `Compris : ${morceaux.join(", ")}. Je recalcule.`;

  function partieDite(m: Extract<Modification, { type: "donnee" }>): string[] {
    const decl = vue.motsDesParties;
    const { dimension, id } = cleDePartieLue(m.cle)!;
    if (!decl || dimension === "nom") return [];
    const rang = Number(id.slice(1)) - 1;
    const avantDe = (i: string): string | null => {
      const p = vue.parties?.find((x) => x.id === i);
      if (p) return dimension === "surface" ? (p.surface === null ? null : String(p.surface)) : p[dimension as "longueur" | "largeur"];
      const d = vue.partiesDeduites?.[Number(i.slice(1)) - 1]?.[dimension as "longueur" | "largeur" | "surface"];
      return d ? String(d) : null;
    };
    const avant = avantDe(id);
    if (avant !== null && Number(avant) === Number(m.valeur)) return [];
    // Les mêmes parties corrigées pareil (« les pans font 8 m, pas 10 ») : dites une fois, ensemble.
    const memes = mods.filter((x) => x.type === "donnee" && cleDePartieLue(x.cle)?.dimension === dimension && x.valeur === m.valeur && avantDe(cleDePartieLue(x.cle)!.id) === avant);
    if (memes.length > 1 && memes[0] !== m) return [];
    const nomDit = mods.find((x) => x.type === "donnee" && x.cle === `param:partie_nom@${id}`);
    const nom = (nomDit?.type === "donnee" ? nomDit.valeur : null) ?? vue.parties?.find((x) => x.id === id)?.nom ?? null;
    const qui = memes.length > 1 ? `les ${decl.pluriel}` : `${decl.mot} ${nom ?? rang + 1}`;
    const u = dimension === "surface" ? "m²" : "m";
    const fr = (x: string) => String(Math.round(Number(x) * 100) / 100).replace(".", ",");
    return [`${qui} : ${decl.libelles[dimension as "longueur" | "largeur" | "surface"].toLowerCase()} ${fr(m.valeur)} ${u}${avant !== null ? ` au lieu de ${fr(avant)} ${u}` : ""}`];
  }

  function morceau(m: Modification): string {
    switch (m.type) {
      case "donnee": {
        const d = vue.donnees.find((x) => x.cle === m.cle || scopedParam(m.cle)?.name === x.nom || `param:${x.nom}` === m.cle);
        const unite = d?.unite ?? m.unite ?? "u";
        // La valeur dite avec son unité, sauf quand le bouton la porte déjà (« 45° »).
        const dire = (v: string) => {
          const mots = d ? enMots(d, v) : v;
          return mots !== v.replace(".", ",") || !/^\d/.test(v) || unite === "u" ? mots : `${mots}${unite === "°" ? "°" : ` ${unite === "m2" ? "m²" : unite}`}`;
        };
        const valeur = dire(m.valeur);
        const avant = d?.brute && Number.isNaN(Number(d.brute)) ? (n(d.brute) !== n(m.valeur) ? ` au lieu de ${dire(d.brute)}` : "") : d?.brute && Number(d.brute) !== Number(m.valeur) ? ` au lieu de ${dire(d.brute)}` : "";
        if (d && d.choix.length === 0 && d.def.textValues?.some((t) => t.value === m.valeur)) return minuscule(d.libelle);
        // Faux couvreur G2-r15 (5 décembre 2026, « type de crochet 1,5 au lieu de à agrafe ») : le choix qui suit un article
        // retiré (`parRetrait`) se dit en mots, comme la suite du retrait.
        if (d?.def.parRetrait && m.valeur === d.def.parRetrait.valeur && mods.some((x) => x.type === "retirer_article")) return `donc ${d.def.parRetrait.dire ?? valeur}`;
        if (d?.nom === "zone") return `chantier ${dire(m.valeur)}${avant ? ` (et non ${dire(d.brute!)})` : ""}`;
        // « pans Deux pans » (faux couvreur G1-r9) : un bouton qui nomme déjà sa donnée se dit seul, « deux pans ».
        const nom = minuscule(nomCourt(d?.libelle ?? m.cle));
        // G1-r12 : « deux pans au lieu de Un pan (monopente) » → « deux pans au lieu d'un pan ».
        if (n(valeur).includes(n(nom))) {
          const ancien = d?.brute && avant ? minuscule(dire(d.brute).replace(/\s*\([^)]*\)/g, "").trim()) : "";
          const lieu = ancien ? (/^[aeiouyhéèêàâîôû]/i.test(ancien) ? ` au lieu d'${ancien}` : ` au lieu de ${ancien}`) : "";
          return `${minuscule(valeur).replace(/\s*\([^)]*\)/g, "").trim()}${lieu}`;
        }
        return `${nom} ${valeur}${avant}`;
      }
      case "mesure": {
        const e = vue.elements.find((x) => x.id === m.element);
        const u = (x: string | null) => (x === "ml" ? "m" : x === "u" ? "" : (x ?? ""));
        // La surface donnée à l'écran (« 200 m² ») que la mesure remplace se dit ici, une fois : « 204 m² au lieu de 200 m² ».
        const surfaceAvant = !e?.quantite && /^m(?:²|2)$/.test(m.unite ?? "") ? vue.donnees.find((d) => d.nom === "surface" && d.brute && Number(d.brute) !== Number(m.quantite.replace(",", "."))) : undefined;
        const avant = e?.quantite ? ` au lieu de ${e.quantite.replace(".", ",")} ${u(e.unite)}` : surfaceAvant ? ` au lieu de ${surfaceAvant.brute!.replace(".", ",")} m²` : "";
        return `${minuscule(e?.mots ?? "l'article")} : ${m.quantite.replace(".", ",")} ${u(m.unite)}${avant}`.replace(/\s+/g, " ").trim();
      }
      case "mots": {
        const e = vue.elements.find((x) => x.id === m.element);
        if (!e?.mots) return `« ${m.mots} »`;
        // Faux couvreur D46-r9 (4 décembre 2026, juge : « reprend le texte interne de la fiche ») : les mots communs ne se
        // redisent pas : « ardoises naturelles 32x22 au lieu de 30x22 », sans guillemets.
        const neufs = m.mots.trim().split(/\s+/);
        const vieux = e.mots.trim().split(/\s+/);
        // « clous à liteaux » → « clous à liteaux galva » : ce qui s'ajoute se dit, jamais « galva au lieu de liteaux ».
        if (neufs.length > vieux.length && vieux.every((v, i) => n(v) === n(neufs[i]!))) return `${e.mots.trim()} ${neufs.slice(vieux.length).join(" ")}`;
        let k = 0;
        while (k < neufs.length - 1 && k < vieux.length - 1 && n(neufs[k]!) === n(vieux[k]!)) k++;
        return k > 0 ? `${m.mots.trim().replace(/^./, (c) => c.toLowerCase())} au lieu de ${vieux.slice(k).join(" ")}` : `« ${m.mots} » au lieu de « ${e.mots} »`;
      }
      case "ajouter":
        return `j'ajoute « ${m.texte} »`;
      case "retirer":
        return `je retire « ${vue.elements.find((x) => x.id === m.element)?.mots ?? "l'article"} »`;
      case "quantite_article": {
        const a = vue.articles.find((x) => x.cle === m.article);
        return `« ${a?.libelle ?? "l'article"} » : ${/^\d+$/.test(m.quantite) ? Number(m.quantite).toLocaleString("fr-FR") : m.quantite.replace(".", ",")} ${m.unite ?? ""}${a?.quantite ? ` au lieu de ${a.quantite}` : ""} (dit par toi)`.replace(/\s+\(/, " (");
      }
      case "retirer_article":
        return `je retire « ${vue.articles.find((x) => x.cle === m.article)?.libelle ?? "l'article"} »`;
      case "remettre_article":
        return `je remets « ${vue.articles.find((x) => x.cle === m.article)?.libelle ?? "l'article"} »`;
      case "element":
        return `${m.mots}${m.quantite ? `, ${m.quantite.replace(".", ",")} ${m.unite === "ml" ? "m" : (m.unite ?? "")}` : ""}`.trim();
      case "propose":
        return `je propose ${m.quantite.replace(".", ",")} ${m.unite} de « ${m.libelle} » (à vérifier)`;
    }
  }
}

const minuscule = (t: string) => (t && !/^[A-Z0-9]{2,}/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** L'explication d'un article proposé par l'IA (`propose:<repère de sa ligne>`), gardée dans la fiche. */
export const PROPOSE = "propose:";

/**
 * Les articles proposés par l'IA restent « À vérifier », avec leur calcul, tant que l'artisan n'a pas dit « C'est bon » sur
 * la ligne (la ligne est alors vérifiée, l'article prêt).
 */
export function marquerLesPropositions<P extends { toBuy: readonly PurchaseItem[] }>(purchase: P, donnees: Readonly<Record<string, EngineAnswer>>, ids?: ReadonlyMap<string, string>): P {
  const calculs = new Map<string, string>();
  for (const [k, v] of Object.entries(donnees)) if (k.startsWith(PROPOSE) && typeof v === "string") calculs.set(ids?.get(k.slice(PROPOSE.length)) ?? k.slice(PROPOSE.length), v);
  if (calculs.size === 0) return purchase;
  return {
    ...purchase,
    toBuy: purchase.toBuy.map((b) => {
      const calcul = b.kind === "direct" && b.lineIds.length === 1 ? calculs.get(b.lineIds[0]!) : undefined;
      if (calcul === undefined || b.state !== "to_confirm") return b;
      return { ...b, rules: [...(b.rules ?? []), { key: `propose:${b.key}`, text: `Proposé par Mobiiz, à vérifier : ${calcul}`, local: true, said: true }] };
    }),
  };
}

/** La question en attente d'une réponse (un doute), gardée dans la fiche le temps d'un tour. */
export const DOUTE_EN_ATTENTE = "conversation:doute";

/**
 * UNE SURFACE DITE N'EST JAMAIS PERDUE (Greg, 23 décembre 2026, iPhone : « les deux pans font environ 140 m² et la petite
 * terrasse en zinc fait 3 m de rampant par 5 m de largeur », puis la même question reposée). Après la compréhension (l'IA ou
 * le code), le code relit la phrase : chaque morceau qui dit une surface (« 140 m² », « 3 m de rampant par 5 m de largeur »)
 * la donne à l'élément mesuré en m² qu'il nomme (sa matière ou son nom : « zinc », « terrasse » ; « toiture », « pans »
 * pour le toit qui reste), quand la compréhension ne l'a pas déjà fait. Un doute (deux éléments possibles) : rien.
 */
export function lesSurfacesOubliees(vue: VueDeFiche, phraseBrute: string, faites: readonly Modification[]): Modification[] {
  const phraseDite = nombresDits(phraseBrute);
  // « ajoute 20 m² », « 10 m² de plus » : un ajout, jamais une surface à remplacer (la compréhension en décide, avec son doute).
  if (/\b(?:ajoute|rajoute|ajouter|rajouter|en plus|de plus|enl[eè]ve|retire|supprime|moins)\b/i.test(phraseDite)) return [];
  // « le rampant fait 10 m, la longueur 25 m, en haut un faîtage… » (Greg, 23 décembre 2026) : la surface et les bords se tirent
  // du rampant et de la longueur, comme dans une dictée (`toitDitCommeAUnCollegue`).
  // Des m² au sol ne sont jamais ceux du toit (Greg, 25 décembre 2026).
  if (surfaceAuSol(phraseDite)) return [];
  const toit = toitDitCommeAUnCollegue(phraseDite);
  const tete = toit === phraseDite ? null : /([\d,]+) m².*?(rampant [\d,]+ m)/u.exec(toit.split("\n")[0]!);
  const phrase = tete ? `toiture ${tete[1]} m² ; ${tete[2]}` : phraseDite;
  const bords = toit === phraseDite ? [] : lesBordsDuToit(vue, toit, faites);
  const mesures = vue.elements.filter((e) => /^m(?:²|2)$/.test(e.unite ?? ""));
  const deja = new Set(faites.flatMap((m) => (m.type === "mesure" ? [m.element] : [])));
  const VIDES = new Set(["toiture", "toit", "total", "environ", "petite", "petit", "font", "fait", "faire", "pans", "couverture", "avec", "pour", "dans", "rampant", "largeur", "longueur", "metres", "carres", "chantier"]);
  const motsDe = (t: string) => normalizeText(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !VIDES.has(w)).map((w) => w.replace(/s$/, ""));
  const lus = phrase.split(/,\s+|;|\.\s|\s+et\s+(?=(?:la|le|les|l'|un|une|mon|ma|mes|sa|son)\b)/i).flatMap((morceau) => {
    const m2 = /(\d+(?:[.,]\d+)?)\s*(?:m²|m2|mètres?\s+carrés?)/i.exec(morceau);
    const cotes = m2 || /\bpans?\b/i.test(morceau) ? null : deuxCotesDits(morceau, { dicte: true });
    const valeur = m2 ? Number(m2[1]!.replace(",", ".")) : cotes?.produit;
    return valeur && valeur > 0 ? [{ morceau, valeur }] : [];
  });
  const pris = new Set<string>();
  const choix: { id: string; valeur: number }[] = [];
  // D'abord les morceaux qui nomment leur élément (matière, nom), puis le toit qui reste.
  const nommes = lus.map((l) => {
    const mots = motsDe(l.morceau);
    const c = mesures.filter((e) => motsDe(e.mots).some((w) => mots.includes(w)));
    return { ...l, candidats: c };
  });
  for (const l of nommes) {
    if (l.candidats.length === 1) {
      choix.push({ id: l.candidats[0]!.id, valeur: l.valeur });
      pris.add(l.candidats[0]!.id);
    }
  }
  for (const l of nommes) {
    if (l.candidats.length === 1 || !/\b(?:toit|toiture|couverture|pans?)\b/i.test(l.morceau)) continue;
    const restants = (l.candidats.length > 1 ? l.candidats : mesures).filter((e) => !pris.has(e.id));
    if (restants.length !== 1) continue;
    choix.push({ id: restants[0]!.id, valeur: l.valeur });
    pris.add(restants[0]!.id);
  }
  const fr = (x: number) => String(Math.round(x * 100) / 100);
  // « 3 m de rampant » dit une seule fois, la longueur du rampant encore inconnue : elle est notée (jamais redemandée).
  const rampants = [...phrase.matchAll(/(\d+(?:[.,]\d+)?)\s*m(?:[eè]tres?)?\s+de\s+rampants?\b|\brampants?\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*m\b/giu)].map((m) => (m[1] ?? m[2])!.replace(",", "."));
  const rampant = vue.donnees.find((d) => d.nom === "longueur_rampant" && d.origine !== "dite");
  const dejaRampant = faites.some((m) => m.type === "donnee" && /longueur_rampant/.test(m.cle));
  const rampantDit: Modification[] = rampants.length === 1 && rampant && !dejaRampant ? [{ type: "donnee", cle: rampant.cle, valeur: rampants[0]!, unite: "m" }] : [];
  return [...rampantDit, ...choix.flatMap(({ id, valeur }) => {
    const e = mesures.find((x) => x.id === id)!;
    if (deja.has(id) || (e.quantite && Number(e.quantite.replace(",", ".")) === valeur)) return [];
    return [{ type: "mesure" as const, element: id, quantite: fr(valeur), unite: "m²" }];
  }), ...bords];
}

/**
 * Les bords tirés du toit (« 25 m de faîtage », « 10 m de rive ») : la mesure d'un élément de la fiche qui n'en a pas encore,
 * sinon un élément de plus ; jamais deux fois ce que la compréhension a déjà fait.
 */
function lesBordsDuToit(vue: VueDeFiche, toit: string, faites: readonly Modification[]): Modification[] {
  const BORD: Record<string, RegExp> = { faîtage: /\bfa[iî]tages?\b/i, rive: /\brives?\b/i, rives: /\brives?\b/i, gouttière: /\bgoutti[eè]res?\b/i };
  const dejaFait = (re: RegExp) => faites.some((m) => (m.type === "ajouter" && re.test(m.texte)) || (m.type === "element" && re.test(m.mots)) || (m.type === "mesure" && re.test(vue.elements.find((e) => e.id === m.element)?.mots ?? "")));
  return toit.split("\n").slice(1).flatMap((l): Modification[] => {
    const m = /^([\d,]+) m de (faîtage|rives?|gouttière)$/u.exec(l.trim());
    if (!m) return [];
    const re = BORD[m[2]!]!;
    if (dejaFait(re)) return [];
    const siens = vue.elements.filter((e) => re.test(e.mots));
    if (siens.some((e) => e.quantite)) return [];
    if (siens.length === 1) return [{ type: "mesure", element: siens[0]!.id, quantite: m[1]!.replace(",", "."), unite: "m" }];
    return siens.length ? [] : [{ type: "ajouter", texte: l.trim() }];
  });
}

/**
 * UN TOUR DE CONVERSATION : ce que la phrase veut dire (de l'IA ou du code), relu par le code, appliqué à la fiche ; un
 * bouton touché d'un doute en attente vaut ses modifications. Rend la nouvelle fiche et la phrase de Mobiiz.
 */
/**
 * « 100 m² AU SOL » N'EST PAS LA SURFACE DU TOIT (Greg, 25 décembre 2026) : si la compréhension (le modèle) écrit ces m² comme la
 * mesure du toit, le code en fait la donnée « surface au sol » ; le moteur demande alors le rampant, jamais la pente.
 */
export function leSolNEstPasLeToit(ref: Referential, mods: readonly Modification[], phrase: string): Modification[] {
  const sol = ref.trade === "roofing" ? surfaceAuSol(phrase) : null;
  if (!sol) return [...mods];
  const cest = (q: string | null | undefined, unite: string | null | undefined) => Number((q ?? "").replace(/\s/g, "").replace(",", ".")) === Number(sol.m2) && /^m(?:²|2)$/.test(unite ?? "");
  let dite = mods.some((m) => (m.type === "donnee" && /surface_au_sol/.test(m.cle)) || (m.type === "ajouter" && surfaceAuSol(m.texte) !== null));
  const donnee: Modification = { type: "donnee", cle: "param:surface_au_sol", valeur: sol.m2, unite: "m²" };
  return mods.flatMap((m): Modification[] => {
    const nouvelle = dite ? [] : [donnee];
    if (m.type === "mesure" && cest(m.quantite, m.unite)) return ((dite = true), nouvelle);
    if (m.type === "element" && cest(m.quantite, m.unite)) return ((dite = true), [{ ...m, quantite: null, unite: null }, ...nouvelle]);
    if (m.type === "ajouter" && !dite && new RegExp(`(?<![\\d,.])${sol.m2.replace(".", "[.,]")}\\s*m(?:²|2)`).test(m.texte)) return ((dite = true), [{ ...m, texte: m.texte.replace(new RegExp(`(${sol.m2.replace(".", "[.,]")}\\s*m(?:²|2))`), "$1 au sol") }]);
    return [m];
  });
}

export function unTour(ref: Referential, fiche: FicheDeChantier, phrase: string, comprendre: (vue: VueDeFiche) => Comprehension, vueDonnee?: VueDeFiche): { fiche: FicheDeChantier; modifications: Modification[]; refusees: Modification[]; doute: DouteDeFiche | null; message: string } {
  const vue = vueDonnee ?? vueDeLaFiche(ref, fiche);
  const bouton = boutonChoisi(douteEnAttente(fiche), phrase);
  const compris: Comprehension = bouton ? { modifications: bouton.modifications, doute: null } : comprendre(vue);
  // Une surface dite que la compréhension a laissée passer (Greg, 23 décembre 2026) : le code la note.
  const oubliees0 = bouton || compris.doute ? [] : lesSurfacesOubliees(vue, phrase, compris.modifications);
  // Une partie visée sans qu'on sache laquelle, ou une surface qui contredit la somme des parties : UNE question, rien n'est touché.
  const douteParties = bouton || compris.doute ? null : douteDesParties(ref, vue, [...compris.modifications, ...oubliees0]);
  const c: Comprehension = douteParties ? { modifications: [], doute: douteParties } : compris;
  const oubliees = douteParties ? [] : oubliees0;
  const { valides, refusees } = validerModifications(ref, vue, leSolNEstPasLeToit(ref, [...c.modifications, ...oubliees], phrase));
  const suite = appliquerALaFiche(ref, fiche, valides);
  const donnees = { ...suite.donnees };
  if (c.doute) donnees[DOUTE_EN_ATTENTE] = JSON.stringify(c.doute);
  else delete donnees[DOUTE_EN_ATTENTE];
  const comprisDit = phraseDeCompris(vue, valides);
  const message = [comprisDit, c.doute?.question ?? ""].filter(Boolean).join(" ") || (ref.trade === "roofing" && neDitQueLaPente(phrase) ? "Pas besoin de ça pour ta liste, on continue." : "Je n'ai rien changé : dis-le-moi autrement.");
  return { fiche: { ...suite, donnees }, modifications: valides, refusees, doute: c.doute, message };
}

/** Le doute en attente (posé au tour d'avant), relu : seules ses modifications de boutons comptent. */
export function douteEnAttente(fiche: FicheDeChantier): DouteDeFiche | null {
  const brut = fiche.donnees[DOUTE_EN_ATTENTE];
  if (typeof brut !== "string") return null;
  try {
    const d = JSON.parse(brut) as DouteDeFiche;
    return typeof d?.question === "string" && Array.isArray(d.boutons) ? d : null;
  } catch {
    return null;
  }
}

/** Une valeur du moteur dite avec les mots de l'artisan (« 3 » de la zone : « en bord de mer »). */
function enMots(d: DonneeDeFiche, v: string): string {
  if (d.nom === "zone") return v === "1" ? "à l'intérieur des terres" : v === "2" ? "entre la mer et l'intérieur" : "en bord de mer (ou en montagne)";
  return d.choix.find((c) => c.value === v)?.label.replace(/^À /, "à ") ?? d.def.display?.[v] ?? v.replace(".", ",");
}

const nomCourt = (libelle: string) => libelle.replace(/^Longueur du rampant$/, "rampant");

/** Le bouton d'un doute que la phrase désigne : son libellé, ou son début (« en plus » pour « En plus (70 m² en tout) »). */
export function boutonChoisi(doute: DouteDeFiche | null, phrase: string): DouteDeFiche["boutons"][number] | undefined {
  if (!doute) return undefined;
  const p = n(phrase);
  const exact = doute.boutons.find((b) => n(b.label) === p);
  if (exact || p.length < 3) return exact;
  const debut = doute.boutons.filter((b) => n(b.label).startsWith(p));
  return debut.length === 1 ? debut[0] : undefined;
}

/** L'unité de vente accordée au nombre (« 2 boîtes de 700 », « 1 boîte de 700 ») : le premier mot seulement. */
function accorder(unite: string, nombre: number): string {
  const [tete, ...reste] = unite.split(" ");
  if (!tete || tete.length < 3 || /^(?:u|ml|m|m²|kg|l)$/i.test(tete)) return unite;
  const pluriel = /[sx]$/.test(tete);
  const mot = nombre > 1 ? (pluriel ? tete : `${tete}s`) : pluriel ? tete.replace(/s$/, "") : tete;
  return [mot, ...reste].join(" ");
}

/**
 * FAUX COUVREUR D46 (30 novembre 2026) : « finalement les ardoises c'est du 32x22 pas du 30x22 » changeait les mots de la
 * ligne du devis, mais l'article lu (« Ardoises … 30×22 », produit « ardoise-30x22 ») restait : quatre fois « c'est
 * corrigé » et la commande partait en 30×22. Quand l'artisan change UNE dimension de la ligne (« 30x22 » → « 32x22 »), la
 * même dimension change sur l'article, et ce que la lecture en avait tiré (le produit) se relit sur les nouveaux mots.
 */
function avecLaNouvelleDimension(avant: string, apres: string, fournitures: readonly LectureFourniture[]): LectureFourniture[] {
  const dims = (t: string) => [...new Set([...t.matchAll(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/gi)].map((x) => `${x[1]}x${x[2]}`))];
  const [vieille, ...autresV] = dims(avant);
  const [nouvelle, ...autresN] = dims(apres);
  if (!vieille || !nouvelle || autresV.length > 0 || autresN.length > 0 || vieille === nouvelle) return [...fournitures];
  const [a, b] = vieille.split("x") as [string, string];
  const [c, d] = nouvelle.split("x") as [string, string];
  const motif = new RegExp(`${a.replace(/[.,]/g, "[.,]")}\\s*[x×*]\\s*${b.replace(/[.,]/g, "[.,]")}`, "gi");
  return fournitures.map((f) => {
    if (!motif.test(f.nom)) return f;
    motif.lastIndex = 0;
    const ancienne = new RegExp(`${a}\\s*[x×*-]?\\s*${b}`, "i");
    const donnees = Object.fromEntries(Object.entries(f.donnees).filter(([, v]) => !ancienne.test(String(v))));
    return { ...f, nom: f.nom.replace(motif, `${c}×${d}`), donnees };
  });
}


/** Un élément ajouté par la conversation : dans un métier à fiche, rangé sur l'ouvrage de sa fiche (multimétier, 22 décembre 2026). */
function elementSurLaFiche(ref: Referential, mots: string): LectureFourniture {
  const vide: LectureFourniture = { nom: mots, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null };
  const fiche = ref.workItems.length === 0 ? ficheDeCalcul(ref.trade) : null;
  const o = fiche ? ouvrageDeLaFiche(fiche, mots) : null;
  return fiche && o ? { ...vide, ouvrage: o.id, donnees: donneesDeLaFiche(fiche, o.id, mots) } : vide;
}
