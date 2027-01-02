import { pointElectrique } from "./electricite.js";
import type { ParamDef, Referential, Slot, WorkItemType } from "../referential/model.js";
import { motsDuMetier } from "../referential/mots.js";
import { normalizeText } from "../trades/trade-profile.js";
import { withoutLabour } from "../trust/marchandise.js";
import type { LectureDevis, LectureFourniture, LectureLigne } from "./lecture.js";

/**
 * LE MÊME DEVIS DONNE TOUJOURS LA MÊME LISTE ET LES MÊMES QUESTIONS (Greg, 20 novembre 2026, D-2026-024 lu trois fois,
 * trois listes) : « Les questions sont décidées par le code à partir de la fiche métier (ce que le négoce exige pour chaque
 * ligne), pas par la lecture IA. Toute ligne "à chiffrer" vient obligatoirement avec la question qui la débloque. »
 *
 * Le modèle lit les lignes du devis (repère, texte, quantité, unité) : c'est ce qu'il fait de façon stable. Tout le reste
 * est décidé ici, par le code, à partir des mots de la fiche du métier :
 * - l'ouvrage d'une ligne : la famille de la fiche dont les mots sont dans son titre (avant « : »), sinon dans son texte ;
 * - ses articles : l'emplacement mesuré par la ligne, plus ceux dont les mots sont écrits sur la ligne ;
 * - ses données écrites : « bacs de 4 m », « Ø125 », « pour les 2 côtés », d'après les mots de chaque donnée (`textLabels`,
 *   `textValues`) ;
 * - et les questions : celles que le calcul réclame ; une question du modèle n'est gardée que si elle porte sur une donnée
 *   de la fiche, avec les mots et les boutons de la fiche (voir `ecranDeLecture`).
 * Une ligne dont aucun mot n'est dans la fiche garde la lecture du modèle, telle qu'écrite.
 */
export function lectureParLeCode(ref: Referential, lecture: LectureDevis): LectureDevis {
  if (ref.workItems.length === 0) return lecture;
  // Électricité (multimétier, 22 décembre 2026) : une ligne dite déjà nommée par son point du §3 garde son point.
  if (ref.trade === "electrical" && lecture.lignes.some((l) => l.dite && pointElectrique(l.fournitures[0]?.ouvrage))) {
    const points = lecture.lignes.filter((l) => l.dite && pointElectrique(l.fournitures[0]?.ouvrage));
    const reste = lectureParLeCode(ref, { ...lecture, lignes: lecture.lignes.filter((l) => !points.includes(l)) });
    return { ...reste, lignes: lecture.lignes.map((l) => (points.includes(l) ? l : reste.lignes.find((x) => x.ref === l.ref) ?? null)).filter((l): l is LectureLigne => l !== null) };
  }
  // « Arêtiers ardoise fermés, 2 croupes, 22 ml » rendus sans fourniture par la lecture (P12) : des ardoises en plus, calculées par
  // l'ouvrage de l'arêtier, jamais des mètres envoyés au négoce.
  if (ref.workItems.some((w) => w.id === "aretier") && lecture.lignes.some((l) => l.fournitures.length === 0 && estAretierArdoise(l))) {
    return lectureParLeCode(ref, { ...lecture, lignes: lecture.lignes.map((l) => (l.fournitures.length === 0 && estAretierArdoise(l) ? { ...l, role: "fourniture_et_pose" as const, fournitures: [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: "aretier", emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] } : l)) });
  }
  if (lecture.source !== "dictee") {
    const sans = sansDonneesDeduites(ref, lecture);
    if (sans !== lecture) return lectureParLeCode(ref, sans);
  }
  const rangees = dansLesOuvragesDuDevis(ref, surLOuvrageDeSaLigne(ref, articleAvantPour(ref, lesArticlesDesOuvragesDuDevis(ref, lArticleQuiSeCalculeSurSaMesure(ref, leForfaitDUnArticleCalcule(ref, lesBandesZincEnMetres(ref, lesRangsDEgout(ref, lesRaccordsDesFenetres(ref, lecture.lignes)))))))));
  const lues = rangees.map((l) => motsJamaisDemandes(ref, sansMesureEnPieces(ref, ligneParLeCode(ref, l, rangees, lecture.source === "dictee" || l.dite === true, lecture.metier !== null && lecture.source !== "dictee"))));
  // Une seconde fois, les lignes dictées rangées : ce qu'on dit sans mesure va à l'ouvrage mesuré qui le porte (faux couvreur G2).
  const lignes = lesPiecesDuBac(ref, piecesSurUnArticleMesure(sansRediteDeLaQuantite(ref, donneesDesAutresOuvrages(ref, dansLesOuvragesDuDevis(ref, lesArticlesDesOuvragesDuDevis(ref, lues))))));
  // Une question du modèle qu'attendait une ligne de rang d'égout (« Quelle ardoise ? ») : l'ouvrage demande lui-même son format.
  const avant = new Set(lecture.lignes.flatMap((l) => l.fournitures.flatMap((f) => f.attend)));
  const apres = new Set(lignes.flatMap((l) => l.fournitures.flatMap((f) => f.attend)));
  const rangees2 = new Set(lignes.filter((l) => l.fournitures.some((f) => f.ouvrage === "rang-egout-ardoises")).map((l) => l.ref));
  const questions = lecture.questions.filter((q) => !(avant.has(q.cle) && !apres.has(q.cle) && q.ligne !== null && rangees2.has(q.ligne)));
  return sansTeinteDArdoiseNaturelle({ ...lecture, questions, lignes: leLotSansMesure(ref, lesMotsEcritsDeLaTeinte(ref, laQuantiteDiteEstFinale(ref, lesBandesZincEnMetres(ref, lesCrochetsDesArdoisesDites(ref, lecture.source === "dictee", lesLignesEnMetresSurUneSurface(ref, lesDonneesDuToitEcrites(ref, laMatiereDeLaDescente(ref, lesCoudesDeLaDescente(ref, articlesQuiSuivent(ref, lignes)))))))))) });
}

/**
 * UN LOT N'OUVRE AUCUNE QUESTION DE MESURE (vérificateur, 2 janvier 2027, D09 : « Reprise des solins au mortier sur souche · lot »
 * faisait demander « Longueur de bande porte-solin ? »). Une ligne au lot, au forfait ou à l'ensemble qui ne nomme qu'un article
 * secondaire (le mortier) d'un ouvrage que le devis ne mesure nulle part : l'article reste nommé, sans nombre, comme un « PM », et
 * ne demande rien. Un ouvrage mesuré ailleurs (la gouttière de 14 m) garde son calcul ; un article principal garde sa question.
 */
function leLotSansMesure(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  return lignes.map((l) => {
    if (l.dite || l.alaMain || l.quantite || l.fournitures.length === 0 || !/^(?:ens|ensemble|fft|forfait|lot|lots)$/.test(motsDeLaFiche(l.unite ?? ""))) return l;
    const secondaire = (f: LectureLigne["fournitures"][number]) => {
      if (f.quantite || !f.ouvrage || !f.emplacement) return false;
      const base = baseOuvrage(f.ouvrage);
      const besoins = (ref.workItems.find((w) => w.id === base)?.needs ?? []).filter((n) => n.slot === f.emplacement);
      if (besoins.length === 0 || besoins.some((n) => n.core !== false)) return false;
      return !lignes.some((x) => x !== l && x.fournitures.some((g) => g.ouvrage && baseOuvrage(g.ouvrage) === base));
    };
    if (!l.fournitures.every(secondaire)) return l;
    return { ...l, pourMemoire: true as const, alaMain: true as const, fournitures: l.fournitures.map((f) => ({ ...f, ouvrage: null, emplacement: null, donnees: {}, attend: [] })) };
  });
}

/**
 * LES MOTS DU DEVIS NE SONT PAS TRANSFORMÉS (vérificateur, 2 janvier 2027, D03 : « teinte anthracite » écrit, « noir » sur la ligne).
 * Une donnée qui s'écrit par son nom sur la ligne (`named`, `display` : une teinte) et que la ligne écrit en toutes lettres prend la valeur écrite, même quand la
 * lecture en a rendu une autre. Jamais pour une ligne dite ou écrite à la main.
 */
function lesMotsEcritsDeLaTeinte(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  return lignes.map((l) => {
    if (l.alaMain) return l;
    const fournitures = l.fournitures.map((f) => {
      const params = f.ouvrage ? (ref.workItems.find((w) => w.id === baseOuvrage(f.ouvrage!))?.params ?? []).filter((p) => p.named && p.display && p.textValues?.length && f.donnees[p.key] !== undefined) : [];
      if (params.length === 0) return f;
      const ecrites = donneesEcrites(params, l.designation);
      const changees = params.filter((p) => ecrites[p.key] !== undefined && ecrites[p.key] !== f.donnees[p.key]);
      return changees.length === 0 ? f : { ...f, donnees: { ...f.donnees, ...Object.fromEntries(changees.map((p) => [p.key, ecrites[p.key]!])) } };
    });
    return fournitures.every((f, i) => f === l.fournitures[i]) ? l : { ...l, fournitures };
  });
}

const estAretierArdoise = (l: LectureLigne): boolean =>
  !!l.quantite && l.role !== "hors_quantitatif" && l.role !== "pose" && /^aretiers? (?:\w+ )?ardoises?\b/.test(motsDeLaFiche(l.designation));

/** Après le lexique (qui range « noue », « rive » sur leur ouvrage) : des feuilles dites restent des feuilles, telles quelles. */
export function lesFeuillesDites(ref: Referential, lecture: LectureDevis): LectureDevis {
  return { ...lecture, lignes: lesFeuillesDitesSurLesLignes(ref, lecture.lignes) };
}

function lesFeuillesDitesSurLesLignes(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  // Des feuilles dites pour une pièce (noue, rive, porte-solin, cheminée…) : le nombre dit est la réponse à « combien de
  // feuilles ? » de son ouvrage ; sans ouvrage qui compte des feuilles, la ligne est des feuilles telles quelles.
  return lignes.map((l) => {
    const fs = l.fournitures.map((f) => {
      const seule = l.fournitures.length === 1;
      const unite = f.quantite ? f.unite : seule ? l.unite : null;
      const quantite = f.quantite ?? (seule ? l.quantite : null);
      if (!quantite || !/^feuilles?$/.test(motsDeLaFiche(unite ?? ""))) return f;
      // UNE LIGNE PAR RÉFÉRENCE (Greg, 17 novembre et 13 décembre 2026) : la pièce passe par le même calcul que les feuilles de
      // Mobiiz, avec le nombre dit en réponse (développé et longueur à 0) : les feuilles identiques se réunissent sur une ligne,
      // le détail par pièce sous la flèche, chaque pièce modifiable.
      const compteDesFeuilles = (x: Referential["workItems"][number] | undefined) => x?.needs.find((n) => n.slot === "feuille" && x.params.some((p) => p.key.startsWith("feuilles_") && n.formula.includes(p.key)));
      const sien = f.ouvrage ? ref.workItems.find((x) => x.id === baseOuvrage(f.ouvrage!)) : undefined;
      // « Rives zinc façonnées, 2 feuilles », « bande de zinc au faîtage, 1 feuille » (Greg, 27 décembre 2026) : une pièce de zinc que
      // rien ne range compte ses feuilles comme une bande : trois feuilles sur une ligne, jamais deux lignes pareilles.
      const bandes = !compteDesFeuilles(sien) && /\bzinc\b/i.test(l.designation) && !/^\s*feuilles?\b/i.test(l.designation) ? ref.workItems.find((x) => x.id === "bandes-zinc") : undefined;
      const w = compteDesFeuilles(bandes) ? bandes : sien;
      if (w && w === bandes) f = { ...f, ouvrage: w.id };
      const regle = compteDesFeuilles(w);
      const dites = regle && w!.params.find((p) => p.key.startsWith("feuilles_") && regle.formula.includes(p.key))?.key;
      const dev = regle && /si\((\w+) \/ regle\.largeur_feuille/.exec(regle.formula)?.[1];
      const len = regle && /arrondi_sup\((\w+) \/ longueur_pieces\)/.exec(regle.formula)?.[1];
      if (dites) {
        const n = String(quantite).replace(",", ".");
        // Les mesures qui se taisent devant le nombre de feuilles (`parDefautAvec`) prennent leur valeur ; un nombre de pièces
        // lu sur la ligne (cheminées) vaut 1 : le nombre de feuilles dit ne dépend pas de lui.
        const taisees = Object.fromEntries(w!.params.flatMap((p) => (p.parDefautAvec?.param === dites ? [[p.key, p.parDefautAvec.valeur]] : p.fromLineQuantity && p.unit === "u" ? [[p.key, "1"]] : p.unit === "m" && new RegExp(`\\b${p.key}\\b`).test(regle!.when ?? "") ? [[p.key, "0"]] : [])));
        return { ...f, emplacement: "feuille", quantite: null, unite: null, attend: [], donnees: { ...(f.donnees ?? {}), ...taisees, [dites]: n, ...(dev ? { [dev]: "0" } : {}), ...(len ? { [len]: "0" } : {}), faconnage: "1" } };
      }
      const metal = /cuivre/i.test(l.designation) ? "cuivre" : "zinc naturel";
      return { ...f, nom: `Feuilles ${metal} 2 × 1 m${metal === "zinc naturel" ? ", 0,65 mm" : ""}`, quantite, unite, ouvrage: null, emplacement: null, attend: [] };
    });
    return fs.every((f, i) => f === l.fournitures[i]) ? l : { ...l, fournitures: fs };
  });
}

/**
 * LA QUANTITÉ DE L'ARTISAN EST FINALE (Greg, 13 décembre 2026 : « 3 boîtes de crochets » donnait aussi 700 crochets calculés).
 * Tous métiers : un article donné avec sa quantité sur une ligne (« Crochets · 3 boîtes ») remplace le même article cité sans
 * quantité ailleurs (« ardoises posées au crochet ») : rien n'est calculé en plus, la quantité dite part telle quelle.
 */
/** « soudure etain 2 bag » : la quantité écrite en fin de ligne n'est pas le nom de l'article (vérificateur, 2 janvier 2027, D13). */
const quantiteEnFin = (designation: string, quantite: string, unite: string | null): boolean => {
  const fin = new RegExp(`(?:^|\\s)${quantite.replace(".", "[.,]")}\\s*([a-zéèî]{2,12})\\.?\\s*$`, "i").exec(designation.trim())?.[1];
  return !!fin && motsDeLaFiche(unite ?? "").startsWith(motsDeLaFiche(fin));
};

function laQuantiteDiteEstFinale(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  lignes = lesFeuillesDitesSurLesLignes(ref, lignes);
  const cle = (f: LectureLigne["fournitures"][number]) => (f.ouvrage && f.emplacement ? `${baseOuvrage(f.ouvrage)}/${f.emplacement}` : null);
  const dites = new Map<string, string>();
  for (const l of lignes) for (const f of l.fournitures) if (f.quantite && cle(f)) dites.set(cle(f)!, l.ref);
  if (dites.size === 0) return [...lignes];
  return lignes.map((l) => {
    // « Tube descente PVC 80 4 m · 3 tubes » lu « 3 u » : le contenant écrit sur la ligne fait foi (passe du 24 décembre 2026, S06).
    // Dite en contenants (« 3 boîtes ») : elle part telle quelle, jamais reconvertie par le calcul.
    const CONTENANT = /^(?:tubes?|barres?|longueurs?(?: de .+)?|boites?|sacs?|cartons?|paquets?|rouleaux?|bottes?|seaux?|palettes?|bidons?|pots?|cartouches?|kg|baguettes?|bag|flacons?)$/;
    const garde = l.fournitures
      .filter((f) => f.quantite || !cle(f) || !dites.has(cle(f)!) || dites.get(cle(f)!) === l.ref)
      .map((f) => (f.quantite && l.fournitures.length === 1 && f.quantite === l.quantite && /^(?:u|unites?|pieces?)$/.test(motsDeLaFiche(f.unite ?? "")) && CONTENANT.test(motsDeLaFiche(l.unite ?? "")) ? { ...f, unite: l.unite } : f))
      .map((f) => (f.quantite && cle(f) && CONTENANT.test(motsDeLaFiche(f.unite ?? "")) ? { ...f, nom: l.fournitures.length === 1 && !abregeDe(withoutLabour(l.designation), f.nom) && !quantiteEnFin(l.designation, f.quantite, f.unite) ? withoutLabour(l.designation).trim() || f.nom : f.nom, ouvrage: null, emplacement: null, attend: [] } : f));
    return garde.every((f, i) => f === l.fournitures[i]) && garde.length === l.fournitures.length ? l : { ...l, fournitures: garde };
  });
}

/**
 * DANS UNE DICTÉE, LES CROCHETS SUIVENT LES ARDOISES, MÊME COMPTÉES À LA PIÈCE (Greg, 13 décembre 2026, recette V05 :
 * « remplacement de 30 ardoises cassées 30 20 » donnait 30 ardoises sans crochets). Règle du fondateur : 1 crochet par
 * ardoise. Une ligne dite qui compte des ardoises en pièces, sans crochets dans la dictée, reçoit autant de crochets
 * d'ardoise ; un devis écrit garde la règle numéro un.
 */
function lesCrochetsDesArdoisesDites(ref: Referential, dictee: boolean, lignes: readonly LectureLigne[]): LectureLigne[] {
  if (!ref.workItems.some((x) => x.id === "couverture-ardoises-crochet")) return [...lignes];
  const enPieces = (u: string | null | undefined) => /^(?:u|unite|piece|pce|pc)$/.test(motsDeLaFiche(u ?? ""));
  // « Remplacement d'ardoises cassées, 40 u » d'un devis (passe du 24 décembre 2026, P11) : des ardoises comptées, donc un crochet
  // chacune comme à la voix, sauf si le devis parle déjà de crochets ou de clous.
  // Seule une ligne de FOURNITURE qui parle des crochets ou des clous de l'ardoise compte : « Peinture antirouille sur les
  // crochets existants » (un autre métier, repliée) ou des crochets de gouttière ne fixent aucune ardoise (devis difficiles, D17).
  const fixees = lignes.some((l) => l.fournitures.length > 0 && l.role !== "pose" && l.role !== "hors_quantitatif" && /\b(?:crochets?|clous?|clouees?)\b/.test(motsDeLaFiche(l.designation).replace(/\bcrochets? (?:de |pour )?(?:la |les )?(?:gouttieres?|cheneaux?|descentes?)\b/g, " ")));
  return lignes.map((l) => {
    // Greg, 24 décembre 2026 : « les crochets doivent toujours être là » : que la lecture range l'ardoise dans un ouvrage ou non.
    const casse = !fixees && /\b(?:remplacement|remplacer|cassee?s?|reparation|remaniage)\b/.test(motsDeLaFiche(l.designation)) && l.role !== "pose" && l.alaMain !== true ? l.fournitures.find((f) => (f.ouvrage === "remaniage-ardoises" || f.ouvrage === "couverture-ardoises-crochet" || (!f.ouvrage && /^ardoises?\b/.test(motsDeLaFiche(f.nom)) && !/\bfibre|\bfibro/.test(motsDeLaFiche(f.nom)))) && f.quantite && enPieces(f.unite)) : undefined;
    if (casse) return { ...l, fournitures: [{ ...casse, nom: casse.nom.replace(/\s*,?\s*(?:qui sont\s+)?\bcass[ée]e?s?\b/giu, "").replace(/\s+(?:à|a)\s+remplacer\b/giu, "").trim(), ouvrage: null, emplacement: null, donnees: {} }, { nom: "Crochets d'ardoise", quantite: casse.quantite, unite: "u", ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: "1 crochet par ardoise" }, ...l.fournitures.filter((f) => f !== casse && f.quantite !== null)] };
    if (!(dictee || l.dite === true)) return l;
    const ardoise = l.fournitures.find((f) => f.ouvrage === "couverture-ardoises-crochet" && f.emplacement === "ardoise" && f.quantite && enPieces(f.unite));
    const crochet = l.fournitures.find((f) => f.ouvrage === "couverture-ardoises-crochet" && f.emplacement === "crochet" && !f.quantite);
    if (!ardoise || !crochet) return l;
    // SES CROCHETS SONT DITS AILLEURS, AVEC LEUR NOMBRE (banc vocal B15, 1er janvier 2027 : « deux boîtes de crochets et cinquante
    // ardoises » sortait « 1 boîte de 500 » calculée ET « 2 boîtes ») : le nombre dit remplace le calcul, une seule ligne.
    const dits = lignes.some((x) => x !== l && !!x.quantite && x.role !== "pose" && /^crochets?\b(?!.*\bgoutti)/.test(motsDeLaFiche(x.designation)));
    if (dits) return { ...l, fournitures: l.fournitures.filter((f) => f !== crochet) };
    return { ...l, fournitures: l.fournitures.map((f) => (f === crochet ? { ...f, quantite: ardoise.quantite, unite: "u", precision: "1 crochet par ardoise" } : f)) };
  });
}

/** Une unité de longueur (« ml », « m », « mètres linéaires »), jamais une surface (`motsDeLaFiche` retire le « ² » de « m² »). */
const enMetres = (u: string | null | undefined): boolean => !/[²2]/.test(u ?? "") && /^(?:ml|m|metres? lineaires?)$/.test(motsDeLaFiche(u ?? ""));

/**
 * UNE LIGNE EN MÈTRES N'EST JAMAIS LA SURFACE D'UNE COUVERTURE (Greg, 13 décembre 2026, recette R07 « Faîtage ardoise
 * fibres-ciment, 9 ml » rangé sur les ardoises, R16 « Bardelis ardoise en rive, 8 ml » sorti deux fois sans quantité).
 * Une ligne mesurée en mètres dont la fourniture tombe sur l'article d'une couverture qui se mesure en m² (les ardoises, les
 * tuiles) n'est pas cette couverture : elle part telle qu'écrite, sur sa propre ligne, une seule fois, avec sa longueur.
 */
function lesLignesEnMetresSurUneSurface(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  return lignes.map((l) => {
    if (!l.quantite || !enMetres(l.unite) || l.role === "hors_quantitatif" || l.role === "pose") return l;
    const surSurface = l.fournitures.some((f) => {
      const w = ref.workItems.find((x) => x.id === (f.ouvrage ? baseOuvrage(f.ouvrage) : ""));
      const sl = w?.slots.find((x) => x.key === f.emplacement);
      if (!w || !sl || !w.triggers.includes(sl.family)) return false;
      const mesures = w.params.filter((p) => p.fromLineQuantity && (!p.forSlots || p.forSlots.includes(sl.key)));
      return mesures.length > 0 && mesures.every((p) => /^m2$|^m²$/.test(p.unit));
    });
    if (!surSurface) return l;
    const nom = withoutLabour(titreDe(l.designation)).trim() || l.designation;
    return { ...l, fournitures: [{ nom, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
  });
}

/**
 * LA TEINTE D'UNE ARDOISE NATURELLE NE SE DEMANDE JAMAIS (Greg, 13 décembre 2026, recette R03 : « Quelle ardoise ? » posée
 * alors que « ardoise naturelle 32x22 identique » est écrit). Une question du modèle sur le modèle ou la teinte d'une ardoise
 * naturelle dont le format est écrit tombe, et la fourniture ne l'attend plus ; la ligne garde ses mots.
 */
function sansTeinteDArdoiseNaturelle(lecture: LectureDevis): LectureDevis {
  const naturelle = (t: string) => /\bardoises?\b/.test(motsDeLaFiche(t)) && !/fibr|synthet|composite/.test(motsDeLaFiche(t));
  const format = (t: string) => /\d{2}\s?[x×]\s?\d{2}/i.test(t);
  const tombe = new Set<string>();
  for (const q of lecture.questions ?? []) {
    // Le SUJET de la question (sa clé, sa donnée), jamais son texte : « Pente du toit : 40° (devis : « Ardoises 30x22… ») ? »
    // cite l'ardoise sans porter sur elle, et cette question d'un doute écrit doit rester.
    const sujet = motsDeLaFiche(`${q.cle} ${q.donnee ?? ""}`);
    if (!/teinte|couleur|modele/.test(sujet) || /pente|rampant|surface|longueur|crochet|pureau|format|qualite/.test(sujet)) continue;
    const lignes = lecture.lignes.filter((l) => (q.ligne ? l.ref === q.ligne : true) && l.fournitures.some((f) => f.attend.includes(q.cle)));
    if (lignes.length && lignes.every((l) => l.fournitures.filter((f) => f.attend.includes(q.cle)).every((f) => naturelle(`${f.nom} ${l.designation}`) && format(`${f.nom} ${l.designation}`)))) tombe.add(q.cle);
  }
  if (tombe.size === 0) return lecture;
  return {
    ...lecture,
    questions: lecture.questions.filter((q) => !tombe.has(q.cle)),
    lignes: lecture.lignes.map((l) => ({ ...l, fournitures: l.fournitures.map((f) => (f.attend.some((k) => tombe.has(k)) ? { ...f, attend: f.attend.filter((k) => !tombe.has(k)) } : f)) })),
  };
}

/**
 * LA FAÎTIÈRE ET LES RIVES D'UN TOIT EN BAC ACIER (passe du 24 décembre 2026, T11 : « Faîtière, 20 m » partait en 60 faîtières de
 * tuile) : sur un chantier dont la seule couverture est le bac acier, la faîtière et les rives mesurées sans autre matière sont
 * celles du bac, en longueurs de 2 m.
 */
function lesPiecesDuBac(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const bac = ref.workItems.find((w) => w.id === "couverture-bac-acier");
  const texte = lignes.filter((l) => l.role !== "hors_quantitatif" && l.role !== "pose").map((l) => motsDeLaFiche(l.designation));
  const estBac = (t: string) => /\bbacs? (?:en )?aciers?\b|\btoles? (?:bac|nervuree)/.test(t);
  if (!bac || !texte.some(estBac) || texte.some((t) => /\b(?:tuiles?|ardoises?|joint debout|tasseaux|fibres? ciment|fibrociment)\b/.test(t))) return [...lignes];
  return lignes.map((l) => {
    const t = motsDeLaFiche(l.designation);
    const slot = /^(?:\w+ )?faiti?(?:ere|age)s?\b/.test(t) ? "faitiere" : /^(?:\w+ )?rives?\b/.test(t) ? "rive" : null;
    if (!slot || l.role === "hors_quantitatif" || l.role === "pose" || l.fournitures.length !== 1 || /\b(?:zinc|terre cuite|cuivre|plomb|alu)\b/.test(t)) return l;
    if (l.quantite && !enMetres(l.unite)) return l;
    const mesure = bac.params.find((p) => p.fromLineQuantity && p.forSlots?.includes(slot))!.key;
    return { ...l, fournitures: [{ ...l.fournitures[0]!, ouvrage: bac.id, emplacement: slot, quantite: l.quantite, unite: l.unite, attend: [], donnees: l.quantite ? { [mesure]: String(l.quantite) } : {} }] };
  });
}

/**
 * UNE BANDE DE ZINC ÉCRITE EN MÈTRES EST UNE BANDE ZINC (Greg, 13 décembre 2026, recette R05 : « Rive zinc 12 ml » et « Bande
 * d'égout zinc 10 ml », rangées par la lecture sur la couverture à joint debout, partaient « à chiffrer » : du métal au mètre
 * sans dimension). Une rive, un égout ou une bande de zinc (ou de cuivre) écrite avec sa longueur et rangée sur un autre ouvrage
 * que les bandes zinc repart sans ouvrage : le code la range en bandes zinc, pièce par pièce (feuilles si l'artisan plie,
 * longueurs de 2 m sinon ; développé 33 cm par défaut, ⓘ).
 */
function lesBandesZincEnMetres(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const bandes = ref.workItems.find((w) => w.id === "bandes-zinc");
  const faitage = ref.workItems.find((w) => w.id === "faitage-zinc");
  if (!bandes) return [...lignes];
  return lignes.map((l) => {
    if (l.role === "hors_quantitatif" || l.role === "pose" || !l.quantite || !enMetres(l.unite)) return l;
    const t = motsDeLaFiche(l.designation);
    if (!/\b(?:zinc|zing)\b/.test(t) || /\b(?:noue|aretier|gouttiere|cheneau|descente|solin|porte solin|abergement|cuivre)\b/.test(t)) return l;
    // Le faîtage zinc écrit en mètres (recette R05, deuxième lecture) : son propre ouvrage, la bande de faîtage.
    const auFaitage = /\bfaitage\b/.test(t);
    if (!auFaitage && !/\b(?:rive|egout)\b/.test(t)) return l;
    const cible = auFaitage ? faitage : bandes;
    if (!cible) return l;
    const autre = l.fournitures.filter((f) => !f.ouvrage || (baseOuvrage(f.ouvrage) !== cible.id && baseOuvrage(f.ouvrage) === "couverture-zinc-joint-debout") || (f.ouvrage && baseOuvrage(f.ouvrage) !== cible.id && !auFaitage));
    if (autre.length === 0 || l.fournitures.length !== 1) return l;
    const mesure = cible.params.find((p) => p.fromLineQuantity)?.key ?? "longueur_bande";
    const emplacement = cible.slots.find((sl) => !sl.formOf && !sl.measureOnly)?.key ?? cible.slots[0]!.key;
    return { ...l, fournitures: [{ ...l.fournitures[0]!, ouvrage: cible.id, emplacement, quantite: l.quantite, unite: l.unite, donnees: { ...donneesEcrites(cible.params.filter((p) => !p.fromLineQuantity), l.designation), [mesure]: String(l.quantite) } }] };
  });
}

/**
 * LE RANG D'ÉGOUT EN ARDOISES (Greg, 13 décembre 2026, recette R14 : « Ardoises pour reprise du rang d'égout · 10 ml »
 * partait en mètres). Une ligne en mètres qui nomme un rang d'égout (ou un doublis) en ardoise va à l'ouvrage
 * « rang-egout-ardoises » : 2 rangs par défaut (doublis + premier rang), ardoises = arrondi_sup(ml × rangs ÷ largeur), un
 * crochet par ardoise. Le format est celui de la ligne, sinon celui d'une autre ligne d'ardoises du devis, sinon il se demande.
 */
function lesRangsDEgout(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const rang = ref.workItems.find((w) => w.id === "rang-egout-ardoises");
  if (!rang) return [...lignes];
  const format = (t: string) => /\b(\d{2})\s*[x×*]\s*(\d{2})\b/.exec(t)?.[0];
  const formatDuDevis = lignes
    .filter((l) => !/\b(?:fibre|fibro)\b/.test(motsDeLaFiche(l.designation)))
    .map((l) => (/\bardoises?\b/.test(motsDeLaFiche(l.designation)) ? format(l.designation) : undefined))
    .find(Boolean);
  return lignes.map((l) => {
    if (l.role === "hors_quantitatif" || l.role === "pose" || !l.quantite || !enMetres(l.unite) || l.fournitures.length > 1) return l;
    const t = motsDeLaFiche(`${l.designation} ${l.fournitures.map((f) => f.nom).join(" ")}`);
    // `motsDeLaFiche` retire le pluriel : « doublis » s'y lit « doubli », « rangs » « rang ».
    if (!/\b(?:rang d egout|doubli)\b/.test(t) || !/\bardoise\b/.test(t) || /\b(?:fibre|fibro|zinc|bande)\b/.test(t)) return l;
    if (l.fournitures.some((f) => f.ouvrage && baseOuvrage(f.ouvrage) === rang.id)) return l;
    const f0 = l.fournitures[0];
    const leFormat = format(l.designation) ?? formatDuDevis;
    const nom = `${f0?.nom ?? l.designation}${leFormat && !format(f0?.nom ?? "") ? ` ${leFormat}` : ""}`;
    return { ...l, fournitures: [{ ...(f0 ?? { attend: [], aPreciser: [], precision: null }), nom, ouvrage: rang.id, emplacement: "ardoise", quantite: null, unite: null, attend: [], donnees: { longueur_egout_ardoise: String(l.quantite) } }] };
  });
}

/**
 * UN « FORFAIT » QUI NOMME UN ARTICLE CALCULÉ (Greg, 13 décembre 2026, recette R08 « Mortier solin · 1 forfait », R12
 * « Visserie · 1 forfait » : partis « à chiffrer », « forfait » n'est pas une unité de commande). Tous métiers : une ligne en
 * forfait, lot ou ensemble, que la lecture n'a rangée nulle part, dont le titre nomme l'article d'UN SEUL ouvrage déjà au
 * devis (« Visserie » = les vis du bac acier, « Mortier solin » = le mortier de la bande porte-solin) devient cet article,
 * sans quantité à elle : le calcul le compte sur la mesure de l'ouvrage (vis au m², sacs de mortier au mètre de solin). Deux
 * possibles : rien (jamais deviner).
 */
function leForfaitDUnArticleCalcule(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const auDevis = new Set(lignes.flatMap((l) => l.fournitures.map((f) => (f.ouvrage ? baseOuvrage(f.ouvrage) : null)).filter((x): x is string => !!x)));
  if (auDevis.size === 0) return [...lignes];
  return lignes.map((l) => {
    // « Joint de solin au mortier, 1 forfait » lu comme de la pose (P05) : le mortier nommé est une fourniture.
    if (l.role === "pose" && l.fournitures.length === 0 && /\bau mortier\b/.test(motsDeLaFiche(l.designation)) && !/\bdepose|\bpose seule\b/.test(motsDeLaFiche(l.designation))) l = { ...l, role: "fourniture_et_pose", fournitures: [{ nom: "Mortier", quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    if (!/^(?:ens|ensemble|fft|forfait|lot|lots)$/.test(motsDeLaFiche(l.unite ?? "")) || l.role === "hors_quantitatif" || l.role === "pose" || l.fournitures.some((f) => f.ouvrage) || l.fournitures.length > 1) return l;
    const mots = motsDeLaFiche(withoutLabour(titreDe(l.designation))).split(" ").filter((m) => m.length > 2);
    const prend = (k: string) => k.length >= 3 && mots.some((m) => m === k || m === `${k}s` || (k.length >= 3 && m.startsWith(k) && m.length <= k.length + 5));
    const trouves = ref.workItems
      .filter((w) => auDevis.has(w.id))
      .flatMap((w) => w.slots.filter((sl) => !sl.formOf && !sl.measureOnly && (w.needs ?? []).some((n) => n.slot === sl.key) && [...motsDEmplacement(ref, w, sl), ...motsDeLaFiche(sl.label).split(" ")].some(prend)).map((sl) => ({ w, sl })));
    // Le premier mot du titre est l'article (« Mortier solin » : du mortier, pas la bande porte-solin).
    const parTete = (tete: string) => trouves.filter((t) => [...motsDEmplacement(ref, t.w, t.sl), ...motsDeLaFiche(t.sl.label).split(" ")].some((k) => k.length >= 3 && (tete === k || tete === `${k}s` || (tete.startsWith(k) && tete.length <= k.length + 5))));
    const parLeTitre = parTete(mots[0] ?? "");
    // « Joint de solin au mortier » : le titre dit le travail, la fourniture lue nomme l'article (« Mortier pour joint… », P05).
    const parLaTete = parLeTitre.length > 0 ? parLeTitre : parTete(motsDeLaFiche(l.fournitures[0]?.nom ?? "").split(" ")[0] ?? "");
    let uniques = [...new Map((parLaTete.length > 0 ? parLaTete : trouves).map((t) => [`${t.w.id}/${t.sl.key}`, t])).values()];
    // Le même article dans deux ouvrages du devis (le mortier de l'abergement et de la bande porte-solin) : l'ouvrage dont le nom
    // partage le plus de mots avec la ligne (« solin »), puis le plus simple.
    if (uniques.length > 1 && new Set(uniques.map((t) => t.sl.family)).size === 1) {
      const score = (w: WorkItemType) => motsDeLaFiche(w.label).split(" ").filter((m) => m.length > 3 && mots.some((x) => x.startsWith(m.slice(0, 5)))).length;
      const meilleur = Math.max(...uniques.map((t) => score(t.w)));
      uniques = [[...uniques.filter((t) => score(t.w) === meilleur)].sort((a, b) => a.w.slots.length - b.w.slots.length)[0]!];
    }
    if (uniques.length !== 1) return l;
    const { w, sl } = uniques[0]!;
    const f0 = l.fournitures[0];
    return { ...l, fournitures: [{ nom: f0?.nom || sl.label, quantite: null, unite: null, ouvrage: w.id, emplacement: sl.key, donnees: {}, attend: [], aPreciser: f0?.aPreciser ?? [], precision: null }] };
  });
}

/** Une couverture (elle se mesure en surface) : ses crochets passent devant ceux d'un accessoire (la gouttière). */
const estUnToit = (w: WorkItemType) => w.section === "principal" && w.params.some((p) => p.key === "surface");

/**
 * UN ARTICLE ÉCRIT SEUL VA À L'OUVRAGE DU DEVIS QUI LE PORTE (recette de lancement, Greg, 12 décembre 2026, R25 :
 * « Naissances Ø100, 3 U » rendue sans fourniture par la lecture, partie « à chiffrer » à côté de la gouttière zinc).
 * Une ligne achetée, avec sa quantité, que la lecture n'a rangée nulle part et dont le titre nomme un article d'UN SEUL
 * ouvrage déjà au devis, devient cet article, avec sa quantité écrite (§49.2) et ce que la ligne écrit (Ø). Plusieurs
 * ouvrages possibles : rien (jamais deviner).
 */
function lesArticlesDesOuvragesDuDevis(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const auDevis = new Set(lignes.flatMap((l) => l.fournitures.map((f) => (f.ouvrage ? baseOuvrage(f.ouvrage) : null)).filter((x): x is string => !!x)));
  if (auDevis.size === 0) return [...lignes];
  return lignes.map((l) => {
    // Une fourniture que ni la lecture ni le code n'ont rangée (« Liteaux 27x40 », 40 m², sous des tuiles plates) compte comme rien.
    // (Pas une ligne « 1 ens » : un ensemble ne mesure aucun article, ses fournitures lues restent pour la suite.)
    if (l.fournitures.some((f) => f.ouvrage) || (l.fournitures.length > 0 && /^(?:ens|ensemble|fft|forfait|lot)$/.test(motsDeLaFiche(l.unite ?? ""))) || l.role === "hors_quantitatif" || l.role === "pose" || (!l.quantite && !l.dite)) return l;
    // Une ligne DITE sans quantité (« Crochets cosinus inox 15 cm », dictée de Greg, 13 décembre 2026) : l'article de l'ouvrage
    // qu'elle nomme, compté par le calcul (1 crochet par ardoise), jamais une quantité demandée (point 8).
    const titre = motsDeLaFiche(withoutLabour(titreDe(l.designation)).split(/ pour | avec /)[0]!);
    const trouves = ref.workItems
      .filter((w) => auDevis.has(w.id))
      .flatMap((w) => w.slots.filter((sl) => !sl.formOf && motsDEmplacement(ref, w, sl).some((k) => k.length > 3 && contient(titre, k))).map((sl) => ({ w, sl })));
    // Deux emplacements possibles d'un même ouvrage (liteaux et contre-liteaux) : celui dont le nom est écrit l'emporte.
    // L'emplacement de la couverture d'abord (« crochets » sans « gouttière » : ceux de l'ardoise ; dictée losange de Greg,
    // 13 décembre 2026), sauf quand la ligne nomme l'autre ouvrage (« crochets de gouttière »).
    const nommeAutre = (w: WorkItemType) => w.triggers.some((f) => motsDeFamille(ref, f).some((k) => contient(titre, k)));
    const auToit = trouves.length > 1 && !trouves.some((t) => !estUnToit(t.w) && nommeAutre(t.w)) ? trouves.filter((t) => estUnToit(t.w)) : [];
    // Un emplacement qui cède sa place à un autre ouvrage du devis (`suggested.unlessWorks` : les naissances d'une descente
    // cèdent à la gouttière, Greg, 14 décembre 2026) ne le lui dispute pas.
    const candidats = (auToit.length > 0 ? auToit : trouves).filter((t, _, all) => !(t.sl.suggested?.unlessWorks ?? []).some((id) => all.some((o) => o.w.id === id)));
    const nommes = candidats.length > 1 ? candidats.filter((t) => contient(titre, motsDeLaFiche(t.sl.label))) : candidats;
    if (nommes.length !== 1) return l;
    const { w, sl } = nommes[0]!;
    // Le titre de la ligne (« Chatières de ventilation - tuiles chatières… » : « Chatières de ventilation »).
    const nom = withoutLabour(l.designation.split(/\s+-\s+|\s*[:—–]\s*/)[0] ?? "").trim() || withoutLabour(l.designation).trim() || sl.label;
    return { ...l, fournitures: [{ nom, quantite: l.quantite, unite: l.unite, ouvrage: w.id, emplacement: sl.key, donnees: donneesEcrites(w.params.filter((p) => !p.fromLineQuantity), l.designation), attend: [], aPreciser: [], precision: null }] };
  });
}

/**
 * UN ARTICLE QUI SE CALCULE SUR LA MESURE DE SA LIGNE (recette de lancement, Greg, 13 décembre 2026, R03 : « Reprise du solin
 * de cheminée au mortier, 3 ml » partait au négoce en « Mortier · 3 ml » ; un comptoir vend le mortier en sacs). Tous métiers :
 * une ligne mesurée (ml, m²) dont la lecture n'a rangé l'article nulle part, et dont la désignation écrit TOUS les mots d'un
 * emplacement de la fiche (« Mortier de solin ») porté par UN SEUL ouvrage qui lit cette mesure (longueur, surface) : l'article
 * est cet emplacement, la mesure de la ligne est celle de l'ouvrage, et le calcul fait les unités de vente (2 kg par mètre de
 * solin, sacs de 25 kg, §49.7). Rien n'est ajouté (seul l'emplacement écrit sort, règle numéro un) ; deux possibles : rien.
 */
function lArticleQuiSeCalculeSurSaMesure(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const dimDe = (u: string | null | undefined) => (/^\s*m\s*[²2]\s*$/i.test(u ?? "") ? "m2" : /^(?:ml|m|metres? lineaires?|metres?)$/.test(motsDeLaFiche(u ?? "")) ? "m" : /^(?:m2|m²|metres? carres?)$/.test(motsDeLaFiche(u ?? "").replace("²", "2")) ? "m2" : null);
  const vides = new Set(["de", "du", "des", "la", "le", "les", "pour", "en", "et", "a", "au", "aux"]);
  return lignes.map((l) => {
    const dim = dimDe(l.unite);
    // Une ligne d'UN SEUL article : « tuiles HP10, écran, liteaux » en nomme trois, chacun se range ailleurs.
    if (!dim || !l.quantite || l.role === "hors_quantitatif" || l.role === "pose" || l.fournitures.length !== 1 || l.fournitures.some((f) => f.ouvrage)) return l;
    const texte = motsDeLaFiche(l.designation);
    const trouves = ref.workItems.flatMap((w) => {
      if (!w.params.some((p) => p.fromLineQuantity && motsDeLaFiche(p.unit).replace("²", "2") === dim)) return [];
      return w.slots
        .filter((sl) => !sl.formOf && !w.triggers.includes(sl.family))
        .filter((sl) => {
          const mots = motsDeLaFiche(sl.label).split(" ").filter((m) => m.length > 2 && !vides.has(m));
          return mots.length >= 2 && mots.every((m) => contient(texte, m) || contient(texte, `${m}s`));
        })
        .map((sl) => ({ w, sl }));
    });
    // Le même article dans deux ouvrages (le mortier de solin des bandes zinc et de la bande porte-solin) : l'ouvrage dont le
    // nom partage le plus de mots avec la ligne, s'il est seul.
    const score = (w: WorkItemType) => motsDeLaFiche(w.label).split(" ").filter((m) => m.length > 2 && !vides.has(m) && contient(texte, m)).length;
    const meilleur = Math.max(0, ...trouves.map((t) => score(t.w)));
    let retenus = trouves.length > 1 && new Set(trouves.map((t) => t.sl.family)).size === 1 ? trouves.filter((t) => score(t.w) === meilleur) : trouves;
    // Encore à égalité, et la même formule pour cet article : le résultat ne dépend pas du choix ; l'ouvrage le plus simple.
    const formule = (t: (typeof trouves)[number]) => JSON.stringify((t.w.needs ?? []).filter((n) => n.slot === t.sl.key).map((n) => n.formula));
    if (retenus.length > 1 && new Set(retenus.map(formule)).size === 1) retenus = [[...retenus].sort((a, b) => a.w.slots.length - b.w.slots.length)[0]!];
    if (retenus.length !== 1) return l;
    const { w, sl } = retenus[0]!;
    // Une ligne qui nomme plusieurs articles de cet ouvrage (« tuiles HP10 rouge, écran, liteaux ») n'est pas celle d'un seul
    // article : la lecture la range telle qu'elle est.
    const nommes = w.slots.filter((s2) => {
      if (s2.formOf) return false;
      const mots = motsDeLaFiche(s2.label).split(" ").filter((m) => m.length > 2 && !vides.has(m));
      return mots.length >= 1 && mots.every((m) => contient(texte, m) || contient(texte, `${m}s`) || contient(texte, m.replace(/s$/, "")));
    });
    if (new Set(nommes.map((s2) => s2.key)).size > 1) return l;
    const f = l.fournitures[0]!;
    return { ...l, fournitures: [{ ...f, nom: f.nom || sl.label, quantite: null, unite: null, ouvrage: w.id, emplacement: sl.key, attend: [], aPreciser: [] }] };
  });
}

/**
 * LE RACCORD D'UNE FENÊTRE DE TOIT N'EST PAS UN ARTICLE DE PLUS (recette de lancement, Greg, 12 décembre 2026, R26, R27,
 * R29 : « Raccord ardoise CK02 » écrit au devis ET « Raccords d'étanchéité pour ardoises (type EDL), CK02 » calculé, le
 * négoce recevait deux raccords ; « Raccord ardoise » était même rangé sur les ardoises, avec des crochets). Avec une fenêtre
 * de toit au devis, une ligne qui ne nomme qu'un raccord (ni Velux, ni fenêtre) est le raccord de cette fenêtre : le calcul
 * le compte déjà, un par fenêtre, à sa taille et selon la couverture (EDL, EDW, combiné). La ligne reste dans « lignes sans
 * fourniture » ; ses mots (« ardoise », « combiné ») servent encore aux données de la fenêtre.
 */
function lesRaccordsDesFenetres(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const fenetre = ref.workItems.find((w) => w.id === "fenetre-de-toit");
  if (!fenetre) return [...lignes];
  // « velux » se lit « velu » une fois mis au singulier par `motsDeLaFiche` : « 2 velux 78x98 + raccords » (notes manuscrites,
  // devis difficiles D14) était pris pour une ligne de raccord seul, et la fenêtre disparaissait de la liste.
  const nommeFenetre = (t: string) => /\b(?:velux?|fenetre|fenetres|integra|roto|fakro|ggl|ggu|gpl|gpu)\b|\b[a-z]{1,2}k?\d{2}\b.*\bfenetre/.test(t);
  const estFenetre = (l: LectureLigne) => nommeFenetre(motsDeLaFiche(l.designation)) || l.fournitures.some((f) => f.ouvrage && baseOuvrage(f.ouvrage) === fenetre.id && f.emplacement !== "raccord");
  if (!lignes.some(estFenetre)) return [...lignes];
  const estRaccord = (l: LectureLigne) => {
    const t = motsDeLaFiche(l.designation);
    // « Raccord ardoises autour des fenêtres, 4 m² » (recette R06) est de la couverture autour des fenêtres, pas leur raccord.
    if (/^\s*m(?:2|²)\s*$/i.test(l.unite ?? "")) return false;
    return /\braccord\b/.test(t) && !nommeFenetre(t) && !/\b(?:gouttiere|descente|naissance|ventilation|sortie|tuyau|conduit|eau|gaz)\b/.test(t);
  };
  // La couverture dite par la ligne du raccord (« Raccord ardoise ») va aux fenêtres : le raccord calculé la prend.
  const pRaccord = fenetre.params.filter((p) => p.key === "raccord_couverture");
  const dite = lignes.filter(estRaccord).map((l) => donneesEcrites(pRaccord, l.designation).raccord_couverture).find(Boolean);
  return lignes.map((l) => {
    if (estRaccord(l)) return { ...l, role: "pose" as const, fournitures: [] };
    // « Raccord ardoises autour des fenêtres, 4 m² » rendu en pose par la lecture (recette R06) : de la couverture à fournir.
    if (l.role === "pose" && l.fournitures.length === 0 && l.quantite && /^\s*m(?:2|²)\s*$/i.test(l.unite ?? "") && /\b(?:ardoise|tuile)\b/.test(motsDeLaFiche(l.designation)) && /\braccord\b/.test(motsDeLaFiche(l.designation))) {
      return { ...l, role: "fourniture_et_pose" as const, fournitures: [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    }
    if (!estFenetre(l)) return l;
    // « Velux GGL SK06 + raccord pour tuiles » (recette R19) : la fenêtre, et son raccord se calcule (un par fenêtre, à sa
    // taille) ; jamais un raccord écrit ET un raccord calculé.
    const avecRaccord = /^(.*?)\s*(?:\+|\bavec\b|\bet\b)\s*(?:son |le |un )?raccords?\b(.*)$/i.exec(l.designation);
    // Un raccord nommé que le calcul ne fait pas (bac acier : ZWC, Pratikal ; zinc) reste tel qu'écrit (DE00000071).
    if (avecRaccord && avecRaccord[1]!.trim() && !/\b(?:bac|zwc|pratikal|zinc|edl|edw|edp|ekw|ekl)\b/i.test(avecRaccord[2] ?? "")) {
      const couverture = donneesEcrites(pRaccord, avecRaccord[2] ?? "").raccord_couverture;
      const lues = { ...donneesEcrites(fenetre.params.filter((p) => !p.named && !p.fromLineQuantity), avecRaccord[1]!), ...(couverture ? { raccord_couverture: couverture } : {}), ...(dite ? { raccord_couverture: dite } : {}) };
      const nom = avecRaccord[1]!.trim();
      return { ...l, designation: nom, fournitures: [{ nom, quantite: l.quantite, unite: l.unite, ouvrage: fenetre.id, emplacement: "fenetre", donnees: { nb_fenetres: String(l.quantite ?? "1"), ...lues }, attend: [], aPreciser: [], precision: null }] };
    }
    // Ce que la ligne de la fenêtre écrit (« Velux GGL M04 » = MK04, même dans « Remplacement … ») va à la fenêtre, sans
    // rien remplacer (recette R29 : la fenêtre restait « M04 » et son raccord « à la taille de la fenêtre »).
    const lues = { ...donneesEcrites(fenetre.params.filter((p) => !p.named && !p.fromLineQuantity), l.designation), ...(dite ? { raccord_couverture: dite } : {}) };
    return { ...l, fournitures: l.fournitures.map((f) => (f.ouvrage && baseOuvrage(f.ouvrage) === fenetre.id ? { ...f, donnees: { ...lues, ...(f.donnees ?? {}) } } : f)) };
  });
}

/**
 * LES COUDES SONT CEUX DE LA DESCENTE, UNE SEULE LIGNE (Greg, 12 décembre 2026, D-2026-015 « comprenant 2 jeux de coudes » :
 * « Coudes de descente PVC Ø80 » (4) ET « Jeux de coudes » (2) dans la liste). Avec une descente au devis, toute fourniture
 * qui nomme des coudes (« jeux de coudes », « coudes de dévoiement ») est l'emplacement « coudes » de la descente, sans
 * quantité à elle : le calcul les compte, coudes par descente × descentes, et la question se pose une fois. Un nombre de
 * coudes écrit (« 6 coudes » pour 3 descentes, « 3 coudes par descente ») règle la donnée : jamais demandée. Un « jeu »
 * (combien de coudes ?) ne règle rien. Dans une ligne, deux fournitures de coudes n'en font qu'une.
 */
function lesCoudesDeLaDescente(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const descente = ref.workItems.find((w) => w.id === "descente");
  if (!descente?.slots.some((s) => s.key === "coude")) return [...lignes];
  const deLaDescente = (f: LectureFourniture) => !!f.ouvrage && baseOuvrage(f.ouvrage) === "descente";
  const ouvrageDe = (l: LectureLigne) => l.fournitures.find(deLaDescente)?.ouvrage ?? lignes.flatMap((x) => x.fournitures).find(deLaDescente)?.ouvrage;
  if (!lignes.some((l) => ouvrageDe(l))) return [...lignes];
  // « Descente avec un jeu de coudes », puis « 3 coudes » (test réel de Greg, 26 décembre 2026) : les coudes ont leur ligne et
  // leur compte ; le « jeu » dit avant n'en ajoute pas, et rien n'est redemandé.
  if (lignes.some((l) => l.dite && /^(?:\w+ )?coudes?\b/.test(motsDeLaFiche(l.designation)) && Number(String(l.quantite ?? "").replace(",", ".")) > 0)) {
    const jeu = (t: string) => t.replace(/\s*,?\s*(?:avec\s+)?(?:un|des|\d+)?\s*jeux?\s+de\s+coudes?/giu, "").trim();
    lignes = lignes.map((l) => (l.dite && /\bjeux? de coudes?\b/.test(motsDeLaFiche(l.designation)) && jeu(l.designation) ? { ...l, designation: jeu(l.designation), fournitures: l.fournitures.filter((f) => !(deLaDescente(f) && f.emplacement === "coude") && !/^\s*(?:jeux?\s+de\s+)?coudes?\b/i.test(f.nom ?? "")).map((f) => ({ ...f, nom: jeu(f.nom ?? "") || f.nom })) } : l));
  }
  const coudes = (t: string) => /\bcoudes?\b|\bdevoiements?\b/.test(motsDeLaFiche(t)) && !/\bgouttiere\b/.test(motsDeLaFiche(t));
  // Le nombre de descentes du devis (la ligne de tubes, ou « 2 descentes »), pour lire « 6 coudes » par descente.
  const nbDescentes = (() => {
    for (const l of lignes)
      for (const f of l.fournitures) {
        if (!deLaDescente(f)) continue;
        const n = Number(String(f.donnees?.nb_descentes ?? "").replace(/[^\d.]/g, "")) || (f.emplacement === "tube" && /^(?:u|unites?|pieces?|ens|ensembles?)$/i.test(normalizeText(f.unite ?? "")) ? Number(String(f.quantite ?? "").replace(",", ".")) : 0);
        if (n > 0) return n;
      }
    return 0;
  })();
  return lignes.map((l) => {
    const ouvrage = ouvrageDe(l);
    if (!ouvrage || !l.fournitures.some((f) => coudes(f.nom ?? "") && !(deLaDescente(f) && f.emplacement === "coude" && !f.quantite))) {
      if (!ouvrage || l.fournitures.filter((f) => deLaDescente(f) && f.emplacement === "coude").length < 2) return l;
    }
    // La fourniture gardée : celle que la lecture a déjà rangée sur les coudes de la descente (son nom du comptoir), sinon la première.
    const estCoude = (f: LectureFourniture) => (deLaDescente(f) && f.emplacement === "coude") || coudes(f.nom ?? "");
    const gardee = l.fournitures.find((f) => deLaDescente(f) && f.emplacement === "coude") ?? l.fournitures.find(estCoude);
    const fournitures = l.fournitures.flatMap((f) => {
      if (!estCoude(f)) return [f];
      if (f !== gardee) return [];
      // Son nom du comptoir (« Coudes zinc Ø 80 »), sauf un « jeu » ou un « dévoiement », qui ne nomment pas l'article.
      const nom = (deLaDescente(f) && f.emplacement === "coude") || !/\bjeux?\b|\bdevoiements?\b/.test(motsDeLaFiche(f.nom ?? "")) ? f.nom : "Coudes de descente";
      const texte = motsDeLaFiche(`${f.nom ?? ""} ${l.designation}`);
      const parDescente = /(\d+)\s*coudes?\s+par\s+descente/.exec(texte)?.[1];
      const n = Number(String(f.quantite ?? "").replace(",", "."));
      const enPieces = !/\bjeux?\b/.test(motsDeLaFiche(`${f.nom ?? ""} ${f.unite ?? ""}`)) && n > 0;
      const ecrit = parDescente ?? (enPieces && nbDescentes > 0 && Number.isInteger(n / nbDescentes) ? String(n / nbDescentes) : undefined);
      // « 6 coudes » écrits sans qu'on connaisse le nombre de descentes : ils partent tels quels, rien n'est demandé (passe du
      // 24 décembre 2026, S06 : « Combien de descentes ? », puis « Combien de coudes par descente ? »).
      if (enPieces && !ecrit && nbDescentes === 0) return [{ ...f, nom, ouvrage: null, emplacement: null, attend: [], quantite: f.quantite, unite: f.unite }];
      return [{ ...f, nom, ouvrage, emplacement: "coude", quantite: enPieces && !ecrit ? f.quantite : null, unite: enPieces && !ecrit ? f.unite : null, donnees: { ...(f.donnees ?? {}), ...(ecrit ? { coudes_par_descente: ecrit } : {}) } }];
    });
    return { ...l, fournitures };
  });
}

/**
 * LA MATIÈRE DE LA DESCENTE SE LIT DANS LE NOM (banc vraie IA du 12 décembre 2026, D-2026-015 : le modèle nomme « Coudes »,
 * « Tubes de descente », « Colliers » sur la ligne « Descente d'eau pluviale PVC Ø80 … » ; la matière lue au devis ne
 * s'écrit que par les mots du devis, la liste disait « Coudes descente Ø80 », sans PVC). Une fourniture de la descente
 * dont le nom ne dit aucune matière prend celle que sa ligne écrit, quand la ligne n'en écrit qu'une (jamais deviner).
 */
function laMatiereDeLaDescente(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const p = ref.workItems.find((w) => w.id === "descente")?.params.find((x) => x.key === "matiere_descente");
  if (!p?.textValues?.length) return [...lignes];
  const matieres = (t: string) => {
    const mots = motsDeLaFiche(t);
    return p.textValues!.filter((v) => v.keywords.some((k) => new RegExp(`\\b${motsDeLaFiche(k)}\\b`).test(mots)));
  };
  return lignes.map((l) => {
    const dansLaLigne = matieres(l.designation);
    // Sans matière sur la ligne : « Coudes de descente », jamais « Coudes descente ».
    if (dansLaLigne.length === 0 && l.dite && l.fournitures.some((f) => f.emplacement === "coude" && /^coudes?$/i.test(f.nom ?? ""))) return { ...l, fournitures: l.fournitures.map((f) => (f.emplacement === "coude" && /^coudes?$/i.test(f.nom ?? "") ? { ...f, nom: "Coudes de descente" } : f)) };
    if (dansLaLigne.length !== 1) return l;
    const mot = p.display?.[dansLaLigne[0]!.value];
    if (!mot) return l;
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      if (!f.ouvrage || baseOuvrage(f.ouvrage) !== "descente" || !["tube", "coude", "collier"].includes(f.emplacement ?? "") || matieres(f.nom ?? "").length > 0 || !f.nom) return f;
      change = true;
      // « Coudes » → « Coudes de descente PVC », comme la désignation de la fiche (jamais « Coudes PVC descente »).
      const nom = /\bdescentes?\b/i.test(f.nom) ? f.nom.replace(/\b(descentes?)\b/i, `$1 ${mot}`) : f.nom.replace(/^(\S+)(.*)$/, `$1 de descente$2 ${mot}`).replace(/\s+/g, " ");
      return { ...f, nom };
    });
    return change ? { ...l, fournitures } : l;
  });
}

/** Les données du toit que le code lit lui-même dans le texte du devis, pour tout le chantier. */
const DONNEES_DU_TOIT_ECRITES = ["entraxe_supports"] as const;

/**
 * UN MÊME DEVIS, UNE MÊME LISTE (Greg, 12 décembre 2026 : deux passages du même devis tuiles donnaient liteaux 562 puis
 * 500 m, tuiles de rive 32 puis 33). L'entraxe (« sur fermettes d'entraxe 90 cm ») et la longueur des rives (« 4 rives de
 * 6 m ») étaient notés par le modèle une fois sur deux. Le code les lit dans le texte du devis, une seule valeur écrite sur
 * tout le devis, et les donne à chaque fourniture dont l'ouvrage les connaît ; ce que la lecture a noté n'est jamais remplacé
 * par autre chose que ce texte. Deux valeurs écrites : rien (la question tranche).
 */
function lesDonneesDuToitEcrites(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const ecrites: Record<string, string> = {};
  for (const cle of DONNEES_DU_TOIT_ECRITES) {
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === cle);
    if (!def) continue;
    const lues = new Set(lignes.map((l) => donneesEcrites([def], l.designation)[cle]).filter((v): v is string => !!v));
    if (lues.size === 1) ecrites[cle] = [...lues][0]!.replace(/\s*(?:cm|mm|m)$/, "");
  }
  // « 4 rives de 6 m » : la longueur totale des rives (4 × 6 = 24 m), sur la ligne qui le dit.
  const rives = (t: string) => {
    const m = /\b(\d+) rives? (?:laterales? )?(?:de |d )(\d+(?:[.,]\d+)?) ?m\b/.exec(motsDeLaFiche(t));
    return m ? String(Number(m[1]) * Number(m[2]!.replace(",", "."))) : undefined;
  };
  return lignes.map((l) => {
    const r = rives(l.designation);
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      const w = ref.workItems.find((x) => x.id === baseOuvrage(f.ouvrage ?? ""));
      if (!w) return f;
      const ajout: Record<string, string> = {};
      for (const [k, v] of Object.entries(ecrites)) if (w.params.some((p) => p.key === k)) ajout[k] = v;
      if (r && w.params.some((p) => p.key === "longueur_rives")) ajout.longueur_rives = r;
      if (Object.entries(ajout).every(([k, v]) => f.donnees?.[k] === v)) return f;
      change = true;
      return { ...f, donnees: { ...(f.donnees ?? {}), ...ajout } };
    });
    return change ? { ...l, fournitures } : l;
  });
}

const baseOuvrage = (id: string) => id.split("__")[0]!;

/**
 * L'ARTICLE EST CE QUI PRÉCÈDE « POUR » (banc vraie IA du 11 décembre 2026, D46 : « Liteaux bois pour ardoises,
 * 200 m² » lue comme des ardoises : deux surfaces d'ardoises, 16 795 ardoises et les liteaux comptés deux fois). Une
 * fourniture rangée sur un emplacement que la ligne ne nomme qu'après « pour » va à l'emplacement du même
 * ouvrage que la ligne nomme avant (les liteaux) ; sans un tel emplacement, rien ne change (jamais deviner). Seulement « pour »
 * et une ligne lue comme UNE fourniture : « faîtières posées sur closoir ventilé » cite deux articles (banc couverture C02).
 */
function articleAvantPour(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  return lignes.map((l) => {
    if (l.fournitures.length !== 1) return l;
    const coupe = /^(.*?)\bpour\b(.*)$/.exec(motsDeLaFiche(l.designation));
    const article = coupe?.[1]?.trim();
    const destination = coupe?.[2]?.trim();
    if (!article || !destination) return l;
    const ecrit = (fam: string) => motsDeFamille(ref, fam).some((k) => contient(article, k));
    const enDestination = (fam: string) => motsDeFamille(ref, fam).some((k) => contient(destination, k));
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      const w = ref.workItems.find((x) => x.id === f.ouvrage);
      const s = w?.slots.find((x) => x.key === f.emplacement);
      if (!w || !s || ecrit(s.family) || !enDestination(s.family)) return f;
      const autre = w.slots.find((x) => x.key !== s.key && ecrit(x.family));
      if (!autre) return f;
      change = true;
      return { ...f, emplacement: autre.key, nom: autre.label };
    });
    return change ? { ...l, fournitures } : l;
  });
}

/**
 * UN ARTICLE DE LA LIGNE VA À L'OUVRAGE DE SA LIGNE (banc vraie IA du 11 décembre 2026, D46 : « Entourage de cheminée zinc
 * et solin » lue en deux fournitures, l'abergement et un « Solin » sans ouvrage ni quantité, qui partait « sans quantité »).
 * Une fourniture sans ouvrage ni quantité dont le nom est un emplacement de l'ouvrage d'une autre fourniture de la même
 * ligne (ses mots ou sa famille) y va : le calcul la compte avec l'ouvrage. Sinon, rien ne change.
 */
function surLOuvrageDeSaLigne(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  return lignes.map((l) => {
    const ouvrages = [...new Set(l.fournitures.map((f) => f.ouvrage).filter((x): x is string => !!x))].map((id) => ref.workItems.find((w) => w.id === id)).filter((w) => !!w);
    if (ouvrages.length === 0 || l.fournitures.length < 2) return l;
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      if (f.ouvrage || f.quantite) return f;
      const nom = motsDeLaFiche(f.nom);
      for (const w of ouvrages) {
        const s = w.slots.find((x) => [...(x.keywords ?? []), ...motsDeFamille(ref, x.family)].some((k) => contient(nom, motsDeLaFiche(k))));
        if (s && !l.fournitures.some((g) => g.ouvrage === w.id && g.emplacement === s.key)) {
          change = true;
          return { ...f, nom: s.label, ouvrage: w.id, emplacement: s.key };
        }
      }
      return f;
    });
    return change ? { ...l, fournitures } : l;
  });
}

/**
 * CROCHETS D'ARDOISE D'OFFICE (Greg, 4 décembre 2026 : « crochets d'ardoise non écrits dans un devis au crochet : ajoutés
 * d'office, pas en suggestion, avec les questions habituelles »). Règle changée : avant, seulement dans une dictée ; un devis
 * les proposait en case « Suggestions ». L'article qui suit toujours son ouvrage (`dicteAvec` : 1 crochet par ardoise) est
 * cité sur la ligne de l'article principal, sauf une pose au clou ou un devis qui l'écrit déjà sur une ligne.
 */
const POSE_AU_CLOU = /\bau clou|\bclou(?:e|ee|es|ees)\b/;

function articlesQuiSuivent(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const out = [...lignes];
  for (const w of ref.workItems) {
    const principal = w.slots[0];
    if (!principal) continue;
    for (const s of w.slots.filter((x) => x.dicteAvec === true && x.key !== principal.key)) {
      if (out.some((l) => l.fournitures.some((f) => f.ouvrage === w.id && f.emplacement === s.key))) continue;
      // Écrits sur une ligne gardée telle quelle (« Crochet ardoise inox 90 mm, 1250 pièces ») : déjà là, jamais deux fois.
      const singulier = (t: string) => t.split(" ").map((m) => m.replace(/[sx]$/, "")).join(" ");
      if (out.some((l) => l.fournitures.every((f) => f.ouvrage === null || f.ouvrage === w.id) && motsDeFamille(ref, s.family).some((k) => contient(singulier(motsDeLaFiche(l.designation)), singulier(k))))) continue;
      const i = out.findIndex((l) => l.fournitures.some((f) => f.ouvrage === w.id && f.emplacement === principal.key));
      if (i < 0 || POSE_AU_CLOU.test(motsDeLaFiche(out[i]!.designation))) continue;
      const l = out[i]!;
      out[i] = { ...l, fournitures: [...l.fournitures, { nom: s.label, quantite: null, unite: null, ouvrage: w.id, emplacement: s.key, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    }
    // FAUX COUVREUR G2 (4 décembre 2026, « et les clous ? ») : un article de la case « Suggestions » que la ligne de l'ouvrage
    // NOMME (« ardoise 32x22 avec les clous ») vaut la case cochée, donc un article écrit ; jamais la façon de poser
    // (« pose au clou »).
    for (const s of w.slots.filter((x) => x.suggested && x.key !== principal.key && !x.dicteAvec)) {
      if (out.some((l) => l.fournitures.some((f) => f.ouvrage === w.id && f.emplacement === s.key))) continue;
      const mot = motsDeLaFiche(s.label).split(" ")[0]!.replace(/[sx]$/, "");
      if (mot.length < 4) continue;
      // « Tuiles de rive » ne se nomme pas par « tuiles », le mot de l'article principal (recette R27 : « Tuiles HP10 vieilli »
      // ajoutait des tuiles de rive sans quantité).
      if (motsDeLaFiche(principal.label).split(" ")[0]!.replace(/[sx]$/, "") === mot) continue;
      // Nommé comme un article de plus : en tête d'un morceau de la ligne, ou après « avec », « et », « plus » (« , clous
      // d'ardoise », « avec les clous ») ; jamais un mot pris dans une description (« y compris retour d'angle »).
      const nomme = new RegExp(`(?:^|[,;+]|\\b(?:avec|et|plus))\\s*(?:(?:les|des|ses|mes|leurs?)\\s+)?${mot}[sx]?\\b`);
      const i = out.findIndex((l) => l.fournitures.some((f) => f.ouvrage === w.id && f.emplacement === principal.key) && nomme.test(normalizeText(l.designation)));
      if (i < 0) continue;
      const l = out[i]!;
      out[i] = { ...l, fournitures: [...l.fournitures, { nom: s.label, quantite: null, unite: null, ouvrage: w.id, emplacement: s.key, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    }
  }
  return out;
}

/**
 * FAUX COUVREUR D46 (30 novembre 2026) : « Ardoises pour jouées de lucarnes, 6 u » rangée sur les ardoises d'une couverture
 * déjà mesurée par une autre ligne (« Ardoises naturelles 30x22, 200 m² ») : le calcul ne savait plus quelle mesure prendre
 * et les 200 m² restaient « à chiffrer ». Une ligne en pièces sur le même article qu'une ligne mesurée en m² n'est pas la
 * mesure de cet ouvrage : elle part telle qu'écrite (ses 6 pièces), la couverture se calcule sur sa surface.
 */
function piecesSurUnArticleMesure(lignes: readonly LectureLigne[]): LectureLigne[] {
  const enM2 = (u: string | null | undefined) => /^m ?(?:2|²)$/.test(motsDeLaFiche((u ?? "").replace(/²/g, "2")));
  const mesures = new Set(lignes.flatMap((l) => l.fournitures.filter((f) => f.ouvrage && enM2(f.unite ?? l.unite) && (f.quantite ?? l.quantite)).map((f) => `${f.ouvrage}/${f.emplacement}`)));
  if (mesures.size === 0) return [...lignes];
  return lignes.map((l) => {
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      // Des pièces comptées (« 6 u »), jamais un ensemble (« 1 ens » d'habillage de jouées, que le calcul sait compter).
      if (!f.ouvrage || !mesures.has(`${f.ouvrage}/${f.emplacement}`) || !/^(?:u|unite|piece|pce|pc)$/.test(motsDeLaFiche(f.unite ?? l.unite ?? ""))) return f;
      change = true;
      return { ...f, ouvrage: null, emplacement: null };
    });
    return change ? { ...l, fournitures } : l;
  });
}

/**
 * UN ARTICLE NE VA JAMAIS DANS UN OUVRAGE ABSENT DU DEVIS (couvreur testeur, 28 novembre 2026 ; Greg, 29 novembre 2026 :
 * « liteaux 18×38 → 27×40 interdit », « un faîtage zinc qui devient bac acier ») : sur un devis d'ardoises, « Liteaux sapin
 * traité 18x38 » rangé dans la couverture en tuiles, ou « Faîtage zinc » rangé dans le bac acier, faisait poser « Quel
 * produit pour : tuiles ? », « Bac acier : quelle teinte ? » et sortir des « Liteaux 27×40 » ou des « Faîtières bac
 * acier ». Un ouvrage est au devis quand une ligne en écrit l'article principal (la famille qui le déclenche), par les mots
 * de la fiche ou par la lecture. Une fourniture rangée dans un ouvrage qui n'y est pas va :
 * - à l'ouvrage que sa ligne nomme (« Faîtage zinc » : le faîtage zinc ; « Faîtage à sec » : le faîtage), s'il y en a un ;
 * - sinon au seul ouvrage du devis qui porte cet article (les liteaux d'un devis d'ardoises : la couverture en ardoises) ;
 * - sinon elle reste où la lecture l'a mise (jamais deviner).
 */
function dansLesOuvragesDuDevis(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const work = (id: string | null | undefined) => (id ? ref.workItems.find((w) => w.id === id) : undefined);
  // Un emplacement qui cède sa place à un autre ouvrage (`suggested.unlessWorks` : les naissances d'une descente cèdent à la
  // gouttière, Greg, 14 décembre 2026) ne le dispute jamais à cet ouvrage.
  const cede = (porteurs: readonly WorkItemType[], famille: string | undefined) =>
    porteurs.filter((x) => !(x.slots.find((s) => s.family === famille)?.suggested?.unlessWorks ?? []).some((id) => porteurs.some((o) => o.id === id)));
  const nommeParLaLigne = (l: LectureLigne) => ouvrageNomme(ref, titreDe(l.designation)) ?? ouvrageNomme(ref, l.designation);
  const auDevis = new Set<string>();
  for (const l of lignes) {
    if (l.role === "hors_quantitatif" || l.role === "pose") continue;
    // Une ligne qui écrit un mot de la famille qui déclenche l'ouvrage (« Arêtiers en bande zinc » : l'arêtier).
    const t = motsDeLaFiche(l.designation);
    for (const w of ref.workItems) if (w.triggers.some((fam) => motsDeFamille(ref, fam).some((k) => contient(t, k)))) auDevis.add(w.id);
    for (const f of l.fournitures) {
      const w = work(f.ouvrage);
      const s = w?.slots.find((x) => x.key === f.emplacement);
      if (w && s && w.triggers.includes(s.family)) auDevis.add(w.id);
    }
  }
  if (auDevis.size === 0) return [...lignes];
  // Faux couvreur G2 (30 novembre 2026) : « écran sous toiture » et « liteaux » dits SANS mesure sur un chantier d'ardoises
  // mesuré devenaient leur propre ouvrage (l'écran posé seul attend sa surface) et restaient « à chiffrer ». Sans mesure, un
  // article qu'un ouvrage MESURÉ du chantier porte (l'écran et les liteaux de la couverture en ardoises) va à cet ouvrage.
  const mesure = (l: LectureLigne) => !!l.quantite || l.fournitures.some((f) => !!f.quantite);
  const auDevisMesure = new Set(
    lignes.filter((l) => mesure(l) && l.role !== "hors_quantitatif" && l.role !== "pose").flatMap((l) => l.fournitures.map((f) => f.ouvrage).filter((x): x is string => !!x && auDevis.has(x))),
  );
  return lignes.map((l) => {
    if (l.role === "hors_quantitatif" || l.role === "pose") return l;
    let change = false;
    const nomme = nommeParLaLigne(l);
    const fournitures = l.fournitures.map((f) => {
      const w = work(f.ouvrage);
      // Sans ouvrage du tout (« liteaux », « écran sous toiture » dits seuls) : la place d'un ouvrage mesuré que ses mots nomment.
      if (!w && !mesure(l)) {
        const t = motsDeLaFiche(l.designation);
        const candidates = (parMots: boolean) =>
          [...auDevisMesure].flatMap((id) => {
            const x = work(id)!;
            return x.slots.filter((sl) => !x.triggers.includes(sl.family) && (parMots ? (sl.keywords ?? []).some((k) => contient(t, motsDeLaFiche(k))) : motsDeFamille(ref, sl.family).some((k) => contient(t, k)))).map((sl) => ({ x, sl }));
          });
        // Les mots propres d'une place d'abord (« liteau » : les liteaux, pas les contre-liteaux de la même famille).
        const parMots = candidates(true).filter((c, _, all) => !all.some((o) => o !== c && (o.sl.keywords ?? []).some((k) => contient(t, motsDeLaFiche(k)) && motsDeLaFiche(k).length > Math.max(...(c.sl.keywords ?? []).filter((kk) => contient(t, motsDeLaFiche(kk))).map((kk) => motsDeLaFiche(kk).length)))));
        const places0 = parMots.length > 0 ? parMots : candidates(false);
        // Deux places possibles (« crochets » : ceux de l'ardoise ou de la gouttière) : celle de la couverture, quand la ligne ne
        // nomme pas l'autre ouvrage (dictée losange de Greg, 13 décembre 2026 : les crochets cosinus partaient en gouttière).
        const principales = places0.filter((c) => estUnToit(c.x));
        const places = places0.length > 1 && principales.length === 1 && !places0.some((c) => !estUnToit(c.x) && ouvrageNomme(ref, l.designation)?.id === c.x.id) ? principales : places0;
        if (places.length === 1) {
          const { x, sl } = places[0]!;
          change = true;
          return { ...f, ouvrage: x.id, emplacement: sl.key };
        }
        return f;
      }
      const seulSansMesure = !!w && auDevis.has(w.id) && !mesure(l) && !auDevisMesure.has(w.id);
      if (seulSansMesure) {
        const famille = w!.slots.find((x) => x.key === f.emplacement)?.family;
        const porteurs = cede([...auDevisMesure].map((id) => work(id)!).filter((x) => x.id !== w!.id && x.slots.some((s) => s.family === famille)), famille);
        if (porteurs.length === 1) {
          const cible = porteurs[0]!;
          const slot = cible.slots.find((s) => s.family === famille)!;
          change = true;
          const params = new Set(cible.params.map((p) => p.key));
          return { ...f, ouvrage: cible.id, emplacement: slot.key, donnees: Object.fromEntries(Object.entries(f.donnees).filter(([k]) => params.has(k))) };
        }
      }
      if (!w || auDevis.has(w.id)) return f;
      const famille = w.slots.find((x) => x.key === f.emplacement)?.family;
      const cible =
        nomme && nomme.id !== w.id
          ? nomme
          : (() => {
              const porteurs = cede([...auDevis].map((id) => work(id)!).filter((x) => x.slots.some((s) => s.family === famille)), famille);
              return porteurs.length === 1 ? porteurs[0]! : null;
            })();
      if (!cible) return f;
      const slot = cible.slots.find((s) => s.family === famille) ?? (cible === nomme ? cible.slots.find((s) => cible.triggers.includes(s.family)) : undefined);
      if (!slot) return f;
      change = true;
      const params = new Set(cible.params.map((p) => p.key));
      return { ...f, ouvrage: cible.id, emplacement: slot.key, donnees: Object.fromEntries(Object.entries(f.donnees).filter(([k]) => params.has(k))) };
    });
    return change ? { ...l, fournitures } : l;
  });
}

/** Une donnée qui est une quantité (une longueur, une surface, un nombre) : l'app ne la demande jamais à l'artisan. */
export const QUANTITE_DEMANDEE = /^(?:longueur|surface|nombre|nb|quantite|metrage|lineaire)(?:_|$)/;
/** Les mots, sans accent ni pluriel (« Chéneaux » = « cheneau », « bacs » = « bac »), pour chercher un mot de la fiche. */
export function motsDeLaFiche(raw: string): string {
  return normalizeText(raw)
    .replace(/[^a-z0-9.,/ ]/g, " ")
    // Une virgule ou un point de ponctuation (« couvre-joints, bacs ») ; « 0,65 » et « 2.5 » restent.
    .replace(/(?<!\d)[.,]|[.,](?!\d)/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && /[sx]$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w))
    .join(" ");
}

const contient = (texte: string, mot: string) => mot.length > 0 && ` ${texte} `.includes(` ${mot} `);

/** Le titre d'une ligne : ce qui précède « : » ou « — » (« Fourniture et pose chéneau zinc anthracite »). */
function titreDe(designation: string): string {
  return designation.split(/\s*[:—–]\s*/)[0] ?? designation;
}

const motsDeFamille = (ref: Referential, code: string) => (ref.families.find((f) => f.code === code)?.keywords ?? []).map(motsDeLaFiche).filter(Boolean);

/**
 * L'ouvrage que nomme un texte : celui dont la fiche trouve le plus de mots (puis le plus long) ; deux ouvrages à égalité,
 * aucun (jamais deviner).
 */
export function ouvrageNomme(ref: Referential, texte: string, lu?: string | null, dim?: "m2" | "m" | "u"): WorkItemType | null {
  // « Pattes de gouttière », « planche de rive » (26 décembre 2026) : une pièce à part, jamais la gouttière ni la rive qu'elle nomme.
  if (!lu && motsDuMetier(ref.trade)?.articles.some((a) => a.pieceAPart && a.mots.test(normalizeText(texte).replace(/[^a-z0-9]+/g, " ").trim()))) return null;
  // « Velux 78x98 sur ardoise » : ce qui suit « sur » dit le support, pas l'ouvrage (couvreur testeur, 28 novembre 2026) ;
  // quand le début nomme à lui seul un ouvrage, c'est lui.
  const avantSur = /^(.+?)\s+sur\s+(?!tasseaux?\b|chevrons?\b|liteaux?\b|voliges?\b)/iu.exec(texte)?.[1];
  if (avantSur && !lu) {
    const seul = ouvrageNommeSansSupport(ref, avantSur, lu, dim);
    if (seul) return seul;
  }
  return ouvrageNommeSansSupport(ref, texte, lu, dim);
}

function ouvrageNommeSansSupport(ref: Referential, texte: string, lu?: string | null, dim?: "m2" | "m" | "u"): WorkItemType | null {
  // Un mot qui finit par « é » dit une façon ou une teinte, jamais le nom d'un ouvrage : « tuiles HP10 ardoisé » est une
  // tuile de teinte ardoisée, pas une ardoise (banc du calcul, C12, 21 novembre 2026). Il est retiré avant de chercher.
  // Un nom en « ée » que la fiche connaît (« jouée », « cheminée ») reste : c'est un ouvrage, pas une façon.
  const connus = new Set([...ref.families.flatMap((f) => f.keywords ?? []), ...ref.workItems.flatMap((x) => x.slots.flatMap((sl) => sl.keywords ?? []))].map(motsDeLaFiche));
  const t = motsDeLaFiche(texte.replace(/[\p{L}]+é(?:e|s|es)?(?![\p{L}])/gu, (m) => (/ées?$/u.test(m) && connus.has(motsDeLaFiche(m)) ? m : " ")));
  let best: { w: WorkItemType; n: number; len: number }[] = [];
  for (const w of ref.workItems) {
    // L'ouvrage rangé par la lecture compte aussi un mot de sa famille dont tous les mots sont écrits, même séparés :
    // « Faîtage de lucarne zinc » est le faîtage en zinc que la lecture a lu, jamais des faîtières (recette de lancement,
    // R20, 13 décembre 2026). Seulement pour lui : un autre ouvrage garde ses mots tels quels.
    const tousLesMots = (k: string) => k.split(" ").every((m) => contient(t, m));
    const propres = [...new Set(w.triggers.flatMap((f) => motsDeFamille(ref, f)))].filter((k) => contient(t, k) || (w.id === lu && tousLesMots(k)));
    if (propres.length === 0) continue;
    // Une famille qui en affine une autre (l'ardoise fibres-ciment affine l'ardoise) compte aussi les mots de la famille
    // affinée quand ses propres mots sont là : « ardoise fibro 40x24 » est l'ardoise fibres-ciment (recette de lancement, V07).
    const parents = w.triggers.map((f) => ref.families.find((x) => x.code === f)?.refines).filter((x): x is string => !!x);
    const hits = [...new Set([...propres, ...parents.flatMap((f) => motsDeFamille(ref, f)).filter((k) => contient(t, k))])];
    const score = { w, n: hits.length, len: Math.max(...hits.map((h) => h.length)) };
    const top = best[0];
    if (!top || score.n > top.n) best = [score];
    else if (score.n === top.n) best.push(score);
  }
  if (best.length === 0) return null;
  // Plusieurs ouvrages nommés par autant de mots (« gouttières PVC » : la gouttière zinc par « gouttière », la gouttière PVC
  // par « PVC ») : celui que la lecture a rangé départage, s'il est l'un d'eux (banc du calcul, C10, 21 novembre 2026) ; sinon
  // le mot le plus long, et à égalité aucun (jamais deviner). Un ouvrage que la ligne ne nomme pas n'est jamais retenu.
  const choisi = lu ? best.find((b) => b.w.id === lu) : undefined;
  if (choisi) return choisi.w;
  const len = Math.max(...best.map((b) => b.len));
  const longs = best.filter((b) => b.len === len);
  if (longs.length === 1) return longs[0]!.w;
  // Faux couvreur G1 (30 novembre 2026) : « faîtage zinc joint debout, 17 ml » nomme autant le faîtage zinc que le joint
  // debout ; seul le faîtage se mesure en mètres, comme la ligne : c'est lui.
  if (dim && dim !== "u" && longs.length > 1) {
    const memeMesure = longs.filter((b) => b.w.params.some((p) => p.fromLineQuantity && (/^m ?(?:2|²)$|^m2$/.test(p.unit) ? "m2" : /^(?:ml|m)$/.test(p.unit) ? "m" : "u") === dim));
    if (memeMesure.length === 1) return memeMesure[0]!.w;
  }
  return null;
}

/** Un ouvrage porte-t-il un article que nomme ce texte (« avec les crochets » : la gouttière a ses crochets) ? */
export function ouvragePorte(ref: Referential, w: WorkItemType, texte: string): boolean {
  const t = motsDeLaFiche(texte);
  return w.slots.some((s) => [...(s.keywords ?? []).map(motsDeLaFiche), ...motsDeFamille(ref, s.family)].some((k) => contient(t, k)));
}

const motsDEmplacement = (ref: Referential, w: WorkItemType, s: Slot) =>
  [...(s.keywords ?? []).map(motsDeLaFiche), ...(w.triggers.includes(s.family) ? [] : motsDeFamille(ref, s.family))].filter(Boolean);

/** Les données d'un ouvrage écrites dans un texte, par le code : « bacs de 4 m », « Ø125 », « pour les 2 côtés ». */
export function donneesEcrites(params: readonly ParamDef[], texte: string): Record<string, string> {
  // Un diamètre (« Ø 100 ») se lit à part ; il ne sépare jamais un mot de sa valeur (recette de lancement, V10 : « 3 descentes
  // PVC Ø 100 de 5 m » : la hauteur de 5 m redemandée).
  // La nuance d'un inox (« inox 316 », « inox A4 ») n'est jamais une mesure : elle ne sépare pas un mot de sa valeur.
  const t = motsDeLaFiche(texte.replace(/[øØ]\s*\d{2,3}\b/g, " ").replace(/\b(inox)\s+(?:3(?:04|16)\s?l?|a[24])\b/gi, "$1"));
  const out: Record<string, string> = {};
  for (const p of params) {
    // Un diamètre écrit en chiffres (« Ø125 ») passe devant un mot (« pour VMC ») : c'est le plus précis.
    if (/^diametre_/.test(p.key)) {
      const d = [...new Set([...texte.matchAll(/[øØ]\s*(\d{2,3})\b/g)].map((m) => m[1]!))];
      if (d.length === 1) {
        out[p.key] = d[0]!;
        continue;
      }
    }
    // Les mots écrits de chaque valeur ; un mot contenu dans un mot plus long d'une autre valeur ne compte pas (« gris »
    // dans « gris anthracite » : la teinte est anthracite ; banc du calcul, C15, 21 novembre 2026).
    const dits = (p.textValues ?? []).flatMap((x) => x.keywords.map(motsDeLaFiche).filter((k) => contient(t, k)).map((k) => ({ value: x.value, k })));
    const v = dits.filter((d) => !dits.some((o) => o.value !== d.value && o.k !== d.k && ` ${o.k} `.includes(` ${d.k} `)));
    if (v.length > 0 && new Set(v.map((x) => x.value)).size === 1) {
      out[p.key] = v[0]!.value;
      continue;
    }
    if (!/^(?:m|cm|mm)$/.test(p.unit) || !p.textLabels?.length) continue;
    const labels = p.textLabels.map(motsDeLaFiche).filter((x) => x.length > 1); // « ht 4,00 m » : deux lettres suffisent à un couvreur (banc du calcul, C07)
    const lus = new Set<string>();
    // « Crochet ardoise inox 90 mm » : des mots permis entre le mot et sa valeur (`labelGap`), jamais un nombre.
    const ecart = p.labelGap ? `(?: [a-z]+){0,${p.labelGap}}` : "";
    for (const label of labels) {
      const re = new RegExp(`(?:^| )${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${ecart} (?:de |d |: |= )?(\\d+(?:[.,]\\d+)?) ?(ml|m|cm|mm)(?= |$|[,.;)])`, "g");
      // Hors des bornes de la donnée (« crochet inox, rampant 6 m » : 600 cm), ce n'est pas sa valeur (Greg, 25 décembre 2026).
      const enMm: Record<string, number> = { mm: 1, cm: 10, m: 1000, ml: 1000 };
      for (const m of t.matchAll(re)) {
        const n = (Number(m[1]!.replace(",", ".")) * enMm[m[2]!]!) / enMm[p.unit]!;
        if (p.textRange && (n < Number(p.textRange.min) || n > Number(p.textRange.max))) continue;
        lus.add(`${m[1]!.replace(",", ".")} ${m[2] === "ml" ? "m" : m[2]}`);
      }
      // « crochets de 11 » : une donnée qui se dit sans son unité au comptoir (`bareNumber`), dans ses bornes (`textRange`).
      if (p.bareNumber && p.textRange) {
        // « crochet inox 10 » sans « de » (vérificateur, 2 janvier 2027, D11 : 10 écrit, 11 pris) ; la nuance de l'inox (« inox 316 de
        // 10 cm », D01) n'est pas la taille ; jamais un nombre de boîtes ou de pièces.
        const nu = new RegExp(`(?:^| )${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${ecart} (?:de |d )?(\\d+(?:[.,]\\d+)?)(?![.,]?\\d)(?! ?(?:x|boites?|pieces?|pcs?|u|unites?|cartons?|sacs?|kg|m2|m)(?: |$))(?= |$|[,.;)])`, "g");
        for (const m of t.matchAll(nu)) {
          const n = Number(m[1]!.replace(",", "."));
          if (n >= Number(p.textRange.min) && n <= Number(p.textRange.max)) lus.add(`${m[1]!.replace(",", ".")} ${p.unit}`);
        }
      }
    }
    if (lus.size === 1) out[p.key] = [...lus][0]!;
  }
  return out;
}

// Seule une ligne d'OUVRAGE (« Fourniture et pose chéneau zinc… ») se décompose par le code ; une ligne qui écrit déjà
// son article (« Ardoises naturelles 32×22, 1 940 pièces ») garde la lecture telle quelle.
const ACHAT = new Set(["fourniture_et_pose"]);
const PIECES = /^(?:u|unite|piece|pce|pc|ens|tole|plaque)?$/;

/**
 * Des pièces rangées sur l'emplacement qui MESURE un ouvrage compté en surface ou en longueur (« tôles bacs acier, 10 u »
 * sur la couverture bac acier, D-2022-071) : ce n'est pas la mesure de l'ouvrage, c'est l'article tel qu'écrit. Il part
 * tel quel, sans « Surface du toit ? » derrière (§49.2).
 */
/**
 * DEUX LIGNES D'UN MÊME OUVRAGE QUI NE DISENT PAS LA MÊME MESURE (« Liteaux, 100 m² » et « Ardoises, 110 m² ») : la lecture
 * recopie la quantité de chaque ligne dans ses données, et la première recopiée passait devant les autres : 100 m² partout,
 * sans rien demander (banc du calcul, C10, 22 novembre 2026). Dans ce cas seulement, la redite est retirée : il reste les
 * quantités des lignes, qui ne concordent pas, et la question se pose (« en cas de doute, on demande », Greg). Une seule
 * ligne, ou des lignes d'accord : rien ne change.
 */
function sansRediteDeLaQuantite(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  const nombre = (x: string | null | undefined) => (x ? Number(x.replace(/\s/g, "").replace(",", ".")) : NaN);
  // Par ouvrage et par donnée : les mesures que les lignes redisent.
  const redites = new Map<string, Set<number>>();
  const redite = (l: LectureLigne, f: LectureLigne["fournitures"][number], cle: string) => {
    const q = nombre(f.quantite ?? l.quantite);
    return Number.isFinite(q) && f.donnees[cle] !== undefined && nombre(f.donnees[cle]) === q ? q : null;
  };
  for (const l of lignes) for (const f of l.fournitures) {
    const w = ref.workItems.find((x) => x.id === f.ouvrage);
    for (const p of w?.params ?? []) {
      const q = p.fromLineQuantity ? redite(l, f, p.key) : null;
      if (q === null) continue;
      const k = `${w!.id}/${p.key}`;
      redites.set(k, (redites.get(k) ?? new Set()).add(q));
    }
  }
  return lignes.map((l) => {
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      const w = ref.workItems.find((x) => x.id === f.ouvrage);
      if (!w) return f;
      const donnees = { ...f.donnees };
      let ici = false;
      for (const p of w.params) {
        if (!p.fromLineQuantity || (redites.get(`${w.id}/${p.key}`)?.size ?? 0) < 2 || redite(l, f, p.key) === null) continue;
        delete donnees[p.key];
        ici = true;
      }
      if (!ici) return f;
      change = true;
      return { ...f, donnees };
    });
    return change ? { ...l, fournitures } : l;
  });
}
/**
 * Une donnée qui se lit sur les AUTRES ouvrages du devis (`fromWorks` : la couverture autour d'une sortie de toit) est posée
 * par le code, d'après les ouvrages rangés : une seule valeur possible, elle est prise (elle passe avant ce que la lecture a
 * noté) ; deux valeurs possibles dans le même devis, rien n'est déduit, la question se pose. Un mot de la ligne elle-même
 * (« sur zinc ») passe avant.
 */
function donneesDesAutresOuvrages(ref: Referential, lignes: readonly LectureLigne[]): LectureLigne[] {
  // Les mots de la ligne de l'autre ouvrage passent avant son nom : « tuiles plates 17x27 » dit un raccord pour tuiles plates,
  // même rangées avec les tuiles à emboîtement (passe du 24 décembre 2026, P13 : EDW au lieu d'EDP).
  const ditPar = (p: Referential["workItems"][number]["params"][number]): string[] =>
    lignes.flatMap((l2) => l2.fournitures.flatMap((f2) => {
      const parOuvrage = (p.fromWorks ?? []).find((x) => f2.ouvrage && x.workItems.includes(f2.ouvrage));
      if (!parOuvrage) return [];
      // Seule la ligne de la couverture elle-même (ses tuiles, ses ardoises) dit sa sorte, jamais un accessoire.
      const w2 = ref.workItems.find((x) => x.id === f2.ouvrage);
      const famille = w2?.slots.find((sl) => sl.key === f2.emplacement)?.family;
      // Un accessoire (contre-liteaux, écran) suit la sorte dite par la ligne de sa couverture : « tuiles plates » dit une fois,
      // jamais « Raccord pour quelle couverture ? » (examen final, 27 décembre 2026).
      if (!w2 || !famille || !w2.triggers.includes(famille)) {
        const sorte = lignes
          .filter((l3) => l3.fournitures.some((f3) => f3.ouvrage === f2.ouvrage && w2?.triggers.includes(w2.slots.find((sl) => sl.key === f3.emplacement)?.family ?? "")))
          .map((l3) => (p.textValues ?? []).find((v) => !p.fromWorks!.some((x) => x.value === v.value) && v.keywords.some((k) => contient(motsDeLaFiche(l3.designation), motsDeLaFiche(k)))))
          .find(Boolean);
        return [sorte?.value ?? parOuvrage.value];
      }
      const t2 = motsDeLaFiche(l2.designation);
      // Une sorte que nul ouvrage ne donne (« tuiles plates ») ; jamais une teinte (« HP10 ardoisé ») prise pour une matière.
      const precise = (p.textValues ?? []).find((v) => !p.fromWorks!.some((x) => x.value === v.value) && v.keywords.some((k) => contient(t2, motsDeLaFiche(k))));
      return [precise?.value ?? parOuvrage.value];
    }));
  return lignes.map((l) => {
    const t = motsDeLaFiche(l.designation);
    let change = false;
    const fournitures = l.fournitures.map((f) => {
      const w = ref.workItems.find((x) => x.id === f.ouvrage);
      if (!w) return f;
      const donnees = { ...f.donnees };
      for (const p of w.params) {
        if (!p.fromWorks?.length) continue;
        if ((p.textValues ?? []).some((v) => v.keywords.some((k) => contient(t, motsDeLaFiche(k))))) continue;
        const valeurs = [...new Set(ditPar(p))];
        if (valeurs.length === 1 && donnees[p.key] !== valeurs[0]) {
          donnees[p.key] = valeurs[0]!;
          change = true;
        } else if (valeurs.length > 1 && donnees[p.key] !== undefined) {
          delete donnees[p.key];
          change = true;
        }
      }
      return { ...f, donnees };
    });
    return change ? { ...l, fournitures } : l;
  });
}
/**
 * Une donnée que l'app ne demande jamais et qu'un mot du devis dit (« HP 10 » sur la ligne des tuiles) est lue par le code
 * sur toute ligne rangée dans son ouvrage, même une ligne de fourniture seule que le code ne décompose pas : elle ne
 * dépend pas de ce que la lecture a pensé à noter. Un seul mot trouvé, sinon rien.
 */
export function motsJamaisDemandes(ref: Referential, l: LectureLigne): LectureLigne {
  const t = motsDeLaFiche(l.designation);
  let change = false;
  const fournitures = l.fournitures.map((f) => {
    const w = ref.workItems.find((x) => x.id === f.ouvrage);
    if (!w) return f;
    const donnees = { ...f.donnees };
    for (const p of w.params) {
      // Faux couvreur G2-r21 : un choix de l'artisan écrit au devis (« Gouttière havraise », `luDansLesMots`) n'est jamais demandé.
      if (!(p.neverAsk || p.luDansLesMots) || !p.textValues?.length || donnees[p.key] !== undefined) continue;
      const dits = p.textValues.filter((v) => v.keywords.some((k) => contient(t, motsDeLaFiche(k))));
      if (dits.length !== 1) continue;
      donnees[p.key] = dits[0]!.value;
      change = true;
    }
    return change ? { ...f, donnees } : f;
  });
  return change ? { ...l, fournitures } : l;
}
function sansMesureEnPieces(ref: Referential, l: LectureLigne): LectureLigne {
  let change = false;
  const fournitures = l.fournitures.map((f) => {
    const w = ref.workItems.find((x) => x.id === f.ouvrage);
    const s = w?.slots.find((x) => x.key === f.emplacement) ?? (f.emplacement === null ? w?.slots[0] : undefined);
    const unite = motsDeLaFiche(f.unite ?? l.unite ?? "");
    if (!w || !s?.measureOnly || !(f.quantite ?? l.quantite) || !PIECES.test(unite) || !(f.unite ?? l.unite)) return f;
    if (w.params.some((x) => x.fromLineQuantity && x.unit === "u")) return f;
    change = true;
    return { ...f, ouvrage: null, emplacement: null };
  });
  return change ? { ...l, fournitures } : l;
}
// Les mêmes gestes que `SANS_ACHAT` de la lecture (une ligne qui commence ainsi n'achète rien d'elle-même).
const GESTE = /^(?:pose|repose|depose|desamiantage|demontage|main d ?oeuvre|installation|location|evacuation|nettoyage|echafaudage|transport|deplacement|mise en oeuvre|refection|reprise|remplacement)\b/;

/**
 * UNE LIGNE « 1 ens » DONT LA MESURE EST DANS LE TEXTE (Greg, 21 novembre 2026, banc du calcul C05 et C12 : « 4 noues de
 * 1,80 m », « 2 rives de 6 m », « 4 ml en tout ») : la mesure écrite est celle de la ligne. De l'arithmétique seulement,
 * aucun métier : un produit « N × L m » ou « N <mot> de L m », sinon une seule longueur ou une seule surface écrite avec son
 * unité. Deux mesures différentes dans le texte : rien n'est choisi, la ligne reste telle qu'écrite.
 */
const AU_FORFAIT = /^(?:en|ens|ensemble|forfait|ft|fft|f)$/;
export function mesureDansLeTexte(l: LectureLigne): LectureLigne {
  if (!AU_FORFAIT.test(motsDeLaFiche(l.unite ?? ""))) return l;
  const t = l.designation.replace(/(\d),(\d)/g, "$1.$2");
  const produits = [...t.matchAll(/(\d+)\s*(?:x|×|\*|\p{L}+ de)\s*(\d+(?:\.\d+)?)\s*(?:ml|m)(?![²2\p{L}])/giu)];
  const dans = (i: number) => produits.some((p) => p.index! <= i && i < p.index! + p[0].length);
  const simples = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(m²|m2|ml|m)(?![\p{L}\d])/giu)].filter((m) => !dans(m.index!));
  const mesure = (quantite: string, unite: string) => ({ ...l, quantite, unite, fournitures: l.fournitures.map((f) => (f.quantite === l.quantite && f.unite === l.unite ? { ...f, quantite, unite } : f)) });
  if (produits.length === 1 && simples.length === 0) return mesure(String(+(Number(produits[0]![1]) * Number(produits[0]![2])).toFixed(2)), "ml");
  if (produits.length === 0 && simples.length === 1) return mesure(simples[0]![1]!, /m[²2]/i.test(simples[0]![2]!) ? "m²" : "ml");
  return l;
}

function ligneParLeCode(ref: Referential, l0: LectureLigne, toutes: readonly LectureLigne[], dictee = false, devisLu = false): LectureLigne {
  // Le titre et sa description, séparés par « : » (le modèle écrit parfois « — ») : une seule écriture.
  const l = mesureDansLeTexte({ ...l0, designation: l0.designation.replace(/\s+[—–]\s+/, " : ") });
  // Une ligne sans unité (« 10 » tôles, DE00000071) ne dit pas ce qu'elle mesure : elle garde la lecture, et son unité se
  // demande sur la ligne (§51.6).
  // Une ligne qui commence par un geste (« Pose de gouttière Havraise sur chevrons », D-2026-020) est la pose d'un article
  // qu'une autre ligne fournit : elle ne fait que citer (l'étain, les colliers), la lecture reste.
  // Une ligne « fourniture » que la lecture n'a rangée nulle part (recette R16 : « Tuyaux de descente zinc Ø80, 6 ml » partait
  // en « 6 ml ») se range comme une ligne de fourniture et pose ; rangée par la lecture, elle garde son rangement.
  const nonRangee = devisLu && l0.role === "fourniture" && l0.fournitures.length > 0 && !l0.fournitures.some((f) => f.ouvrage) && !/amiant/.test(normalizeText(l0.designation));
  if ((!ACHAT.has(l.role) && !nonRangee) || !l.unite?.trim() || GESTE.test(normalizeText(l.designation))) return l;
  const titre = titreDe(l.designation);
  // L'ouvrage rangé par la lecture ne départage que s'il se mesure comme la ligne : des « jouées de lucarnes en zinc », 2 m²,
  // ne sont pas une bande de zinc, qui se mesure au mètre (test de l'API `demande-de-devis-45`, 21 novembre 2026).
  const dimension = (u: string) => (/^m ?(?:2|²)$|^m2$/.test(u) ? "m2" : /^(?:ml|m)$/.test(u) ? "m" : "u");
  const dimLigne = dimension(motsDeLaFiche(l.unite ?? "").replace("²", "2"));
  const ouvrageLu = ref.workItems.find((x) => x.id === l.fournitures[0]?.ouvrage);
  const lu = ouvrageLu && (dimLigne === "u" || ouvrageLu.params.some((p) => p.fromLineQuantity && dimension(p.unit) === dimLigne)) ? ouvrageLu.id : null;
  // Seulement pour une ligne que la lecture n'a rangée dans aucun ouvrage (une ligne dite) : sinon, la lecture départage.
  const dimNette = l.fournitures.some((f) => f.ouvrage) ? undefined : (dimension(motsDeLaFiche((l.unite ?? "").replace(/²/g, "2"))) as "m2" | "m" | "u");
  const w = ouvrageNomme(ref, titre, lu, dimNette) ?? ouvrageNomme(ref, l.designation, lu, dimNette);
  if (!w || w.slots.length === 0) return l;
  const texte = motsDeLaFiche(l.designation);
  // « Faîtage terre cuite sur closoir ventilé » (Greg, 22 décembre 2026, chantier de Paimpol) : ce qui suit « sur » est ici un
  // AUTRE article du même ouvrage (le closoir du faîtage), pas le support : l'ouvrage mesure son article principal (les
  // faîtières) et cite le closoir (avant : le closoir seul, plus aucune faîtière). Un support d'un autre ouvrage (« gouttière
  // sur bac acier ») reste un support.
  const [avantSur, apresSur] = motsDeLaFiche(titre).split(/ sur (.+)/);
  const surUnArticle = !!apresSur && w.slots.some((s) => !s.formOf && motsDEmplacement(ref, w, s).some((k) => contient(apresSur, k))) && !w.slots.some((s) => !s.formOf && motsDEmplacement(ref, w, s).some((k) => contient(avantSur ?? "", k)));
  const titreMots = motsDeLaFiche(titre);
  // Une ligne « fourniture » non rangée ne va à un ouvrage que si son PREMIER mot nomme un de ses emplacements (« Tuyaux de
  // descente zinc ») : un « Profil de serrage aluminium » n'est pas une gouttière parce qu'il dit « alu ».
  const tete = titreMots.split(" ")[0] ?? "";
  if (nonRangee && !ACHAT.has(l.role) && !w.slots.some((s) => !s.formOf && [...motsDEmplacement(ref, w, s), ...motsDeFamille(ref, s.family), motsDeLaFiche(s.label)].some((k) => k.split(" ")[0] === tete))) return l;
  // L'article mesuré : l'emplacement que le titre nomme (« crochets de gouttière »), sinon le premier de l'ouvrage.
  // « Sans dauphin », « hors crochets » : l'article est écarté par le devis, il n'est ni nommé ni cité (banc du calcul, C15).
  const sansLesExclus = (mots: string) => mots.replace(/(?:^| )(?:sans?|hors?|non compris?) (?:les? |le |la |l )?[a-z0-9]+/g, " ");
  // Une forme d'achat (les feuilles d'une bande, les rives gauches et droites) n'est jamais l'article écrit : elle ne se nomme pas.
  // Ce qui suit « avec », « y compris » est cité, jamais mesuré par la ligne : « fenêtres de toit GGL MK04, avec raccords
  // d'étanchéité », 2 u, compte les fenêtres ; les raccords sont cités (banc du calcul, C05 et C12, 21 novembre 2026).
  const avantAvec = (mots: string) => mots.split(/ (?:avec|y compri|y compris|compri|compris|dont|incluant|inclu|inclus|au|aux) /)[0]!;
  // Ce qui suit « pour » est la destination, jamais l'article (banc vraie IA du 11 décembre 2026, D46 : « Liteaux bois
  // pour ardoises », 200 m², en fourniture et pose, rangée sur les ardoises : une seconde surface d'ardoises, 16 795
  // ardoises). L'article est ce qui précède (`articleParts`, CLAUDE.md) ; sans rien avant, la ligne garde son texte.
  const avantPour = (mots: string) => mots.split(/ pour /)[0]!.trim() || mots;
  const nommeAuTitre = w.slots.filter((s) => !s.formOf && motsDEmplacement(ref, w, s).some((k) => contient(avantPour(avantAvec(sansLesExclus(titreMots))), k)));
  // Une ligne qui MESURE l'ouvrage (32 m², 8 m) se range sur son emplacement mesuré, même si son titre cite un article
  // (« couverture zinc à tasseaux ») ; une ligne en pièces (« 40 crochets de gouttière ») sur l'article qu'elle nomme.
  // Un contenant (« 2 boîtes de crochets de gouttière ») compte des pièces, jamais une mesure de l'ouvrage (Greg, 12 décembre 2026).
  const mesure = !/^(?:u|unite|unites|piece|pieces|pce|pcs|ens|boites?|sacs?|rouleaux?|rouleau|cartons?|paquets?|bottes?|seaux?|seau|palettes?|cartouches?|bidons?|pots?|kg)?$/.test(motsDeLaFiche(l.unite ?? ""));
  const premier = w.slots[0]!;
  // Une ligne mesurée en mètres ne mesure jamais un article qui se compte en pièces : « gouttière de 25 sur le pourtour, y
  // compris 4 angles », 44 ml, mesure la gouttière ; les angles sont cités (banc du calcul, C11, 21 novembre 2026).
  // (Sauf l'article dont la fiche lit la longueur dans la ligne : « tuiles de rive, 12 ml » mesure bien les rives.)
  const mesureEnMetres = (s: Slot) => w.params.some((p) => p.fromLineQuantity && p.forSlots?.includes(s.key) && /^(?:m|cm|mm|m2)$/.test(p.unit));
  const formes = (s: Slot) => w.slots.filter((x) => x.key === s.key || x.formOf === s.key).map((x) => x.key);
  const enPieces = (s: Slot) => !mesureEnMetres(s) && w.needs.some((n) => formes(s).includes(n.slot)) && w.needs.filter((n) => formes(s).includes(n.slot)).every((n) => n.unit === "u");
  // Un article que la lecture a déjà rangé sur l'emplacement que le titre nomme, autre que celui qui mesure l'ouvrage
  // (« Liteaux bois pour ardoises », 200 m², sur les liteaux) : la lecture reste, comme pour une ligne « fourniture ».
  // Avant : la ligne passait sur l'emplacement mesuré, les ardoises, et le toit comptait deux surfaces (D46, 11 décembre).
  const dejaRange = l.fournitures.length === 1 && l.fournitures[0]!.ouvrage === w.id && nommeAuTitre.some((x) => x.key === l.fournitures[0]!.emplacement) && l.fournitures[0]!.emplacement !== premier.key;
  if (dejaRange) return l;
  // « Couverture tuiles HP10, écran sous-toiture », 100 m² (revue du 22 décembre 2026, remise au propre à la vraie IA) : la
  // ligne mesurée qui nomme la couverture elle-même (sa famille, « tuile », « ardoise ») la mesure ; l'écran n'en est que cité.
  // Avant : rangée sur l'écran, et les tuiles disparaissaient de la liste.
  const motsDuPremier = [...(ref.families.find((f) => f.code === premier.family)?.keywords ?? []), ...motsDEmplacement(ref, w, premier)];
  const couvertureNommee = mesure && w.triggers.includes(premier.family) && !nommeAuTitre.includes(premier) && motsDuPremier.some((k) => contient(avantPour(avantAvec(sansLesExclus(titreMots))), k));
  const principal = !surUnArticle && !couvertureNommee && nommeAuTitre.length === 1 && !(mesure && (premier.measureOnly || enPieces(nommeAuTitre[0]!))) ? nommeAuTitre[0]! : premier;
  // Des pièces (« 10 tôles bac acier », D-2022-071) ne mesurent pas un ouvrage qui se compte en surface ou en longueur :
  // la lecture reste, jamais une question « Surface du toit ? » derrière.
  const compteEnPieces = w.params.some((x) => x.fromLineQuantity && x.unit === "u");
  if (!mesure && principal.measureOnly && !compteEnPieces) return l;
  // Faux couvreur r3-G1 (30 novembre 2026) : « rive zinc joint debout, 24 ml » rangée sur la COUVERTURE à joint debout, qui
  // se mesure en m² : une seconde couverture, et la bobine comptée deux fois (984 ml pour 204 m²). Une ligne mesurée dans
  // une autre dimension que l'article qu'elle mesurerait (des mètres pour une surface) n'est pas cet article : la ligne
  // reste telle qu'écrite, à chiffrer avec ses mots.
  const mesuresDuPrincipal = w.params.filter((p) => p.fromLineQuantity && (!p.forSlots || p.forSlots.includes(principal.key)));
  const dimDe = (u: string) => dimension(motsDeLaFiche(u.replace(/²/g, "2")));
  const dimEcrite = dimDe(l.unite ?? "");
  // Seulement une ligne dite, que la lecture n'a rangée nulle part : une ligne du devis garde le rangement de sa lecture.
  if (!l.fournitures.some((f) => f.ouvrage) && mesure && principal.measureOnly && dimEcrite !== "u" && mesuresDuPrincipal.length > 0 && !mesuresDuPrincipal.some((p) => dimDe(p.unit) === dimEcrite)) {
    // Un autre ouvrage que la ligne nomme aussi (« faîtage zinc joint debout » : le faîtage en bande zinc ; « rive zinc » :
    // les bandes zinc), qui pose ses propres questions (pliage, développé) au lieu d'une ligne sans quantité.
    const sansLui = { ...ref, workItems: ref.workItems.filter((x) => x.id !== w.id) };
    const autre = sansLui.workItems.length < ref.workItems.length ? ligneParLeCode(sansLui, l0, toutes, dictee, devisLu) : l;
    return autre.fournitures.some((f) => f.ouvrage) ? autre : l;
  }
  // Les autres articles écrits sur la ligne (« sur tasseaux bois et couvre-joints ») : cités, le calcul les compte.
  // Une dictée : l'article qui suit toujours son ouvrage (`dicteAvec` : 1 crochet par ardoise) est cité même s'il n'est pas dit.
  const citesParFamille = w.slots.filter((s) => s.key !== principal.key && !s.formOf && (motsDEmplacement(ref, w, s).some((k) => contient(avantPour(sansLesExclus(texte)), k)) || (dictee && s.dicteAvec === true && principal.key !== s.key)));
  // UN ARTICLE CITÉ NE CITE QUE LUI (Greg, 24 décembre 2026 : « retire les contre-liteaux non demandés ») : « avec les liteaux »
  // nommait aussi les contre-liteaux, de la même famille. Entre places d'une même famille, les mots les plus longs d'abord
  // (« contre-liteaux »), puis ce qui reste de la ligne ; une place que rien n'écrit à elle seule ne sort pas.
  const cites = citesParFamille.filter((s) => {
    const memes = w.slots.filter((x) => x.family === s.family && !x.formOf && x.key !== principal.key);
    if (memes.length < 2 || !memes.some((x) => (x.keywords ?? []).length > 0)) return true;
    let reste = ` ${avantPour(sansLesExclus(texte))} `;
    const gagnes = new Set<string>();
    const propres = memes.flatMap((x) => (x.keywords ?? []).map((k) => ({ x, k: motsDeLaFiche(k) }))).sort((p, q) => q.k.length - p.k.length);
    for (const { x, k } of propres) if (contient(reste, k)) { gagnes.add(x.key); reste = reste.split(k).join(" "); }
    const nus = memes.filter((x) => !(x.keywords ?? []).length);
    if (motsDeFamille(ref, s.family).some((k) => contient(reste, k))) for (const x of nus) gagnes.add(x.key);
    return gagnes.size === 0 || gagnes.has(s.key);
  });
  // Une donnée dite sur une autre ligne par ses mots exacts (« bandes de rive pour les 2 côtés ») vaut pour l'ouvrage,
  // quand une seule ligne la dit ; un nombre lu sur la ligne (« bacs de 4 m ») ne vaut que pour elle.
  const donnees: Record<string, string> = {};
  // Jamais une qualité qui se nomme (l'aspect du zinc d'une bande n'est pas celui de la couverture).
  // Ni une donnée propre à sa ligne (`ownOnly` : l'égout d'une jouée n'est pas celui du toit).
  // Ni le développé d'une autre pièce (`onlyFromPrincipal` : « habillage dév. 25 » ne fait pas le développé du solin).
  for (const p of w.params.filter((x) => x.textValues?.length && !x.named && !x.ownOnly && !x.onlyFromPrincipal)) {
    // Un diamètre écrit sur la ligne d'un AUTRE ouvrage qui a le sien (« sortie de toit Ø 125 ») n'est jamais celui de la
    // descente ni de la naissance (Greg, 12 décembre 2026, dictée zinc : « Tubes de descente Ø125 », « Naissances Ø125 »).
    // De même la « Sortie de ventilation Ø 125 » posée par le cerveau (passe du 31 décembre 2026, G01) : elle n'est l'ouvrage de personne.
    const preteuse = (o: LectureLigne) => {
      if (!/^diametre_/.test(p.key)) return true;
      if (/^sorties? de (?:toit|ventilation)\b/i.test(o.designation.trim())) return false;
      const nomme = ouvrageNomme(ref, o.designation);
      return !nomme || nomme.params.some((x) => x.key === p.key);
    };
    const ailleurs = toutes.filter((o) => o.ref !== l.ref && preteuse(o)).map((o) => donneesEcrites([p], o.designation)[p.key]).filter((v): v is string => v !== undefined);
    if (new Set(ailleurs).size === 1) donnees[p.key] = ailleurs[0]!;
  }
  // Une donnée DE GROUPE déjà réglée par le code sur cette ligne (« Velux SK06 + raccord pour tuiles » : la couverture des
  // fenêtres, lue avant que la ligne ne garde que le nom de la fenêtre) n'est jamais perdue (14 décembre 2026, R7 : la
  // couverture se redemandait). Seulement les données de groupe : la lecture du modèle ne décide toujours pas du reste.
  for (const f of l.fournitures) if (f.ouvrage && baseOuvrage(f.ouvrage) === w.id) for (const [k, v] of Object.entries(f.donnees ?? {})) if (w.params.some((p) => p.key === k && p.groupe)) donnees[k] = v;
  Object.assign(donnees, donneesEcrites(w.params, l.designation));
  // La quantité de la ligne mesure déjà l'ouvrage (30 ml d'arêtier) : un détail du texte (« 4 arêtiers de 7,50 m ») ne la
  // remplace jamais (banc du calcul, C11, 21 novembre 2026).
  if (mesure) for (const p of w.params) if (p.fromLineQuantity && /^(?:m|cm|mm|m2)$/.test(p.unit)) delete donnees[p.key];
  const description = l.designation.slice(titre.length).replace(/^\s*[:—–]\s*/, "").trim() || l.designation.trim();
  // Une ligne qui compte l'ouvrage (« descente, 1 unité ») : l'article se calcule et prend le nom de la fiche (« Tubes de
  // descente »), que le calcul complète (Ø, longueur) ; un article écrit tel quel garde les mots du devis.
  const compte = principal.measureOnly || mesure || w.params.some((x) => x.fromLineQuantity && x.unit === "u" && (x.forSlots?.includes(principal.key) || principal.piecesFrom?.count === x.key || (!x.forSlots && principal.key === premier.key)));
  const propre = withoutLabour(description).replace(/\s*[–—-]\s*$/, "").trim() || description;
  const ecrit = propre.charAt(0).toUpperCase() + propre.slice(1);
  // Une pièce prise ligne par ligne (une bande de rive, une bande de ventilation) se nomme comme le devis l'écrit, sans la
  // pose : « Habillages de rive » ; c'est le nom de sa question (« Habillages de rive : développé ? »).
  const piece = withoutLabour(titre).trim();
  // Un diamètre écrit (« Tuyaux de descente zinc Ø80 ») reste sur la ligne renommée par la fiche : le négoce sait quoi charger.
  const diametre = /(?:Ø|diam\.?\s*)\s?(\d{2,3})\b/iu.exec(l.designation)?.[1];
  const nomFiche = compte && !principal.measureOnly ? `${principal.label}${diametre ? ` Ø${diametre}` : ""}` : null;
  const nom = w.perLine && piece ? piece.charAt(0).toUpperCase() + piece.slice(1) : nomFiche ?? ecrit;
  const article = (s: Slot, f: Partial<LectureFourniture>): LectureFourniture => ({ nom: s.label, quantite: null, unite: null, ouvrage: w.id, emplacement: s.key, donnees: {}, attend: [], aPreciser: [], precision: null, ...f });
  // Une ligne d'ouvrage comptée en pièces quand l'ouvrage se mesure autrement (« 20 tuiles », « bandes porte-solin, 2
  // unités ») : le nombre écrit se commande tel quel (§49.2) ; la ligne garde le nom de l'article et ce qu'il attend
  // (« Quelle tuile ? », D.2026.105), jamais une question de surface derrière.
  const premiere = l.fournitures[0];
  // Ce que l'article attend d'une question que la fiche ne sait pas poser (une contradiction du devis, la matière d'une
  // descente) reste : la question de la lecture est gardée, la ligne l'attend. Le reste (les « à préciser », les précisions
  // libres) varie d'une lecture à l'autre : le code le décide.
  const connues = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  // Jamais une quantité demandée (« longueur totale du porte-solin ? » pour « 2 unités ») : la ligne ne l'attend pas.
  const attend = [...new Set(l.fournitures.flatMap((f) => f.attend))].filter((k) => !connues.has(k) && !QUANTITE_DEMANDEE.test(k));
  // Des pièces comptées par nombre × longueur (« Tuyaux de descente Ø80 », 6 ml : 2 descentes de 3 m) : quand la lecture a
  // lu les deux et que leur produit redonne la longueur de la ligne, ils restent ; sans eux, les tubes partaient en « 6 ml »
  // de métal sans dimension (recette de lancement, R16, 13 décembre 2026).
  const pf = principal.piecesFrom;
  const dl = premiere?.ouvrage && baseOuvrage(premiere.ouvrage) === w.id ? premiere.donnees : {};
  const nb = pf ? Number(String(dl[pf.count] ?? "").replace(",", ".")) : NaN;
  const lg = pf ? Number(String(dl[pf.length] ?? "").replace(",", ".")) : NaN;
  const total = Number(String(l.quantite ?? "").replace(",", "."));
  if (pf && dimLigne === "m" && nb > 0 && lg > 0 && total > 0 && Math.abs(nb * lg - total) <= 0.01 * total) {
    donnees[pf.count] ??= String(nb);
    donnees[pf.length] ??= String(lg);
  }
  const telQuel = !compte && !mesure && premiere ? { attend: [...new Set([...premiere.attend, ...attend])], aPreciser: premiere.aPreciser } : { attend };
  return {
    ...l,
    fournitures: [article(principal, { nom, quantite: l.quantite, unite: l.unite, donnees, ...telQuel }), ...cites.map((s) => article(s, {}))],
  };
}

/**
 * Des notes en abrégé (« crochets gout », devis difficiles D13) : chaque mot écrit est le début d'un mot du nom entier que la
 * lecture en a tiré (« Crochets de gouttière ») ; le nom entier part au négoce, jamais l'abréviation.
 */
function abregeDe(ecrit: string, nom: string): boolean {
  const mots = (t: string) => motsDeLaFiche(t).split(/\s+/).filter((m) => m.length > 1 && !/^(?:de|du|des|la|le|les|en|pour)$/.test(m));
  const a = mots(ecrit);
  const b = mots(nom);
  return a.length > 0 && a.some((m) => !b.includes(m)) && a.every((m) => b.some((x) => x === m || (m.length >= 3 && x.startsWith(m))));
}

/**
 * UNE DONNÉE QUE LA LECTURE N'A PAS LE DROIT DE DÉDUIRE (`jamaisDeduite` dans la fiche du métier) n'est gardée que si le devis
 * l'écrit, sur sa ligne ou ailleurs : « rien n'est inventé, l'IA ne fait que remplir ». Jamais pour une ligne dite par l'artisan.
 */
function sansDonneesDeduites(ref: Referential, lecture: LectureDevis): LectureDevis {
  const texte = lecture.lignes.filter((l) => !l.dite).map((l) => l.designation).join(" \n ");
  let change = false;
  const lignes = lecture.lignes.map((l) => {
    if (l.dite || l.alaMain) return l;
    const fournitures = l.fournitures.map((f) => {
      const params = f.ouvrage ? (ref.workItems.find((w) => w.id === baseOuvrage(f.ouvrage!))?.params ?? []) : [];
      const deduites = Object.keys(f.donnees).filter((k) => {
        const p = params.find((x) => x.key === k && x.jamaisDeduite);
        return !!p && donneesEcrites([p], texte)[k] !== f.donnees[k];
      });
      if (deduites.length === 0) return f;
      change = true;
      return { ...f, donnees: Object.fromEntries(Object.entries(f.donnees).filter(([k]) => !deduites.includes(k))) };
    });
    return fournitures.some((f, i) => f !== l.fournitures[i]) ? { ...l, fournitures } : l;
  });
  return change ? { ...lecture, lignes } : lecture;
}
