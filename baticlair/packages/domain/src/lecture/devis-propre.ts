import { zoneDeLaCommune } from "../referential/base/base.js";
import { baseDuMetier } from "../referential/base/index.js";
import { tradeIdOf } from "../referential/registry.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { LectureDevis, LectureFourniture, LectureLigne } from "./lecture.js";

/**
 * UN DEVIS LU N'EST JAMAIS PRIS AU MOT (passe avant lancement, 1er janvier 2027, banc « devis difficiles » D01 à D20).
 * Le lecteur (le modèle) lit ; le CODE garde quatre règles, quelle que soit la lecture rendue :
 *  1. un titre (« 2. COUVERTURE TUILES »), un numéro de page, un report, un sous-total, un montant seul ou une lettre de
 *     lot ne sont JAMAIS des articles ;
 *  2. « 1 forfait », « 1 ens », « 1 lot » et « PM » ne sont JAMAIS une quantité : l'article nommé reste, sans nombre ;
 *  3. seules la couverture, la zinguerie et l'étanchéité sortent dans la liste : une ligne d'un autre métier (maçonnerie,
 *     peinture, électricité, plomberie, menuiserie, charpente lourde) reste repliée, jamais chiffrée, jamais demandée ;
 *  4. ce qui n'a pas été lu en entier (« ??? », un code à trous) n'est jamais deviné : « à vérifier sur ton devis ».
 * Code pur, sans IA : la même lecture donne toujours la même liste.
 */

const nu = (t: string) => normalizeText(t).replace(/[^a-z0-9%€]+/g, " ").trim();

/** « Page 2/3 », « Page 1 sur 2 », « - 2 - », « 2/3 ». */
const PAGE = /^(?:page|p|pg|folio|feuille)\s*(?:n\s*)?\d+(?:\s*(?:\/|sur|de)\s*\d+)?$|^-\s*\d+\s*-$|^\d+\s*\/\s*\d+$/i;
/** « Report page 1 », « Montant à reporter : 5 412,00 € », « À reporter ». */
const REPORT = /^(?:report\b|a reporter\b|montant a reporter\b|montant reporte\b|reporte\b|suite (?:de la )?page\b|suite du devis\b)/;
/** « Sous-total 2 : 19 870,50 € HT », « TOTAL HT », « TVA 10 % », « NET À PAYER TTC », « Acompte ». */
const TOTAL = /^(?:sous total|total|tva|t v a|net a payer|montant (?:ht|ttc|total|tva|general|du devis)|acompte|remise|solde|arrete le present|devis valable|conditions? de (?:paiement|reglement)|bon pour accord)\b/;
/** Un montant seul (« 14 208,00 », « 20 245,00 € HT »). */
const MONTANT = /^[\d\s\u00a0\u202f.,]+(?:€|eur(?:os?)?)?\s*(?:h\.?t\.?|t\.?t\.?c\.?)?$/i;

/** Une ligne qui n'est jamais un article, même avec une quantité lue à côté : page, report, total, montant seul. */
export function ligneDeMiseEnPage(designation: string): boolean {
  const brut = designation.trim();
  if (!brut) return true;
  const t = nu(brut);
  return PAGE.test(brut) || PAGE.test(t) || REPORT.test(t) || TOTAL.test(t) || MONTANT.test(brut);
}

/**
 * Un titre de partie : tout en capitales (« MAÇONNERIE », « A - MAISON D'HABITATION », « 2. COUVERTURE TUILES », « LOT 1 -
 * INSTALLATION DE CHANTIER »), ou une lettre de lot seule (« A »). Seulement sans quantité : « ZINC 12 ml » reste un article.
 */
export function titreDePartie(designation: string): boolean {
  const brut = designation.trim();
  if (/^(?:[A-Z]|[IVX]{1,4}|\d{1,2})\s*[-.)]?$/.test(brut)) return true;
  const lettres = brut.replace(/[^\p{L}]/gu, "");
  if (lettres.length < 3) return false;
  // Une cote écrite (« 32x22 », « Ø80 », « 18 mm ») : un article écrit en capitales, pas un titre.
  if (/\d\s*[x×]\s*\d|[Øø]\s*\d|\d\s*(?:mm|cm|ml|m2|m²|kg)\b/i.test(brut)) return false;
  return lettres === lettres.toLocaleUpperCase("fr") && lettres !== lettres.toLocaleLowerCase("fr");
}

/** Jamais un article : la mise en page toujours, un titre seulement quand la ligne n'a pas de quantité. */
export function jamaisUnArticle(designation: string, quantite: string | null | undefined): boolean {
  if (ligneDeMiseEnPage(designation)) return true;
  return !aUneQuantite(quantite) && titreDePartie(designation);
}

const aUneQuantite = (q: string | null | undefined): boolean => /\d/.test(q ?? "");

/** « forfait », « ens », « lot », « PM » : l'unité (ou la quantité) dit qu'il n'y a PAS de mesure. */
const SANS_MESURE = /^(?:forfaits?|fft?|ft|f|ens|ensembles?|lots?|global|pm|p m|pour memoire|memoire|selon besoin|sur devis)$/;
const POUR_MEMOIRE = /^(?:pm|p m|pour memoire|memoire)$/;
export function sansMesure(quantite: string | null | undefined, unite: string | null | undefined): boolean {
  return SANS_MESURE.test(nu(unite ?? "")) || SANS_MESURE.test(nu(quantite ?? ""));
}
/** « PM » dans la quantité, l'unité, ou écrit dans la désignation (« - PM, selon état »). */
export function pourMemoire(l: { designation: string; quantite: string | null; unite: string | null }): boolean {
  return POUR_MEMOIRE.test(nu(l.quantite ?? "")) || POUR_MEMOIRE.test(nu(l.unite ?? "")) || /(?:^|[\s(,;:-])(?:P\.?M\.?|pour mémoire)(?=$|[\s),;:.-])/.test(l.designation);
}

/** Ce qui n'est pas une caractéristique de l'article : « selon existant », « à l'identique ». */
const SELON = /\s*[,(-]?\s*\b(?:selon|suivant|idem|comme)\s+(?:l[’'])?existant(?:e|s|es)?\)?|\s*[,(-]?\s*\bà l[’']identique\)?/giu;
const sansSelon = (nom: string): string => nom.replace(SELON, "").replace(/\s{2,}/g, " ").trim() || nom;

/**
 * LES AUTRES MÉTIERS (Greg : « seule la couverture, avec la zinguerie et l'étanchéité, est calculée »). `titre` : les mots
 * d'un titre de partie ; `mots` : ce qui, sur une ligne que le référentiel de couverture ne sait pas ranger, nomme ce métier.
 * La charpente n'a pas de titre fermé : le bois du couvreur (voliges, liteaux, tasseaux) reste chez lui ; seule la
 * charpente lourde (chevrons, pannes, fermes, traitement du bois) sort.
 */
const AUTRES_METIERS: readonly { id: string; libelle: string; titre: RegExp | null; mots: RegExp }[] = [
  { id: "masonry", libelle: "Maçonnerie", titre: /\b(?:maconnerie|gros oeuvre|demolition|terrassement|ravalement)\b/, mots: /\b(?:parpaings?|agglos?|moellons?|chape|demolition|dalle beton|beton arme)\b|\benduits?\s+(?:ciment|de facade|monocouche|a la chaux|platre|sur)\b/ },
  { id: "carpentry", libelle: "Charpente", titre: null, mots: /\b(?:pannes?|fermes?|fermettes?|entraits?|arbaletriers?|poutres?|solives?|solivage|madriers?|bastaings?|insecticide|fongicide|xylophene)\b|\btraitement\b.*\b(?:charpente|bois)\b|\bcharpente\b.*\btraitement\b|(?<!\b(?:sur|entre|aux|sous|par)\s(?:les?\s)?)\bchevrons?\b/ },
  { id: "painting", libelle: "Peinture", titre: /\bpeintures?\b/, mots: /\b(?:peintures?|lasures?|vernis|acrylique|glycero|antirouille)\b/ },
  { id: "electrical", libelle: "Électricité", titre: /\b(?:electricite|courants? (?:forts?|faibles?))\b/, mots: /\b(?:cables?|spots?|interrupteurs?|disjoncteurs?|parafoudres?|antennes?|luminaires?|tableau electrique|prises? (?:de courant|electriques?))\b/ },
  { id: "plumbing", libelle: "Plomberie", titre: /\b(?:plomberie|sanitaires?|chauffage)\b/, mots: /\b(?:plomberie|robinets?|robinetterie|lavabos?|wc|chauffe eau|radiateurs?|siphons?|multicouche)\b|\b(?:tubes?|tuyaux?)\s+(?:en\s+)?(?:cuivre|per)\b(?!.*\bdescente)/ },
  { id: "joinery", libelle: "Menuiserie", titre: /\bmenuiseries?\b/, mots: /\bportes?\b(?! solin)|\b(?:portails?|vitrages?|baies? vitrees?|parquets?|plinthes?)\b|\bfenetres?\s+(?:en\s+)?(?:pvc|alu|aluminium|bois)\b|\bvolets?\b(?! roulant)/ },
  { id: "drywall", libelle: "Plâtrerie", titre: /\b(?:platrerie|cloisons?|doublages?)\b/, mots: /\b(?:placo|placoplatre|plaques? de platre|ba ?13)\b/ },
  { id: "tiling", libelle: "Carrelage", titre: /\b(?:carrelages?|faiences?)\b/, mots: /\b(?:carrelages?|faiences?)\b/ },
];
/** Un titre qui nomme la couverture (« COUVERTURE - ÉTANCHÉITÉ », « CHARPENTE - COUVERTURE ») : la partie reste au couvreur. */
const TITRE_DU_COUVREUR = /\b(?:couvertures?|toitures?|toits?|zinguerie|etancheite|ardoises?|tuiles?|zinc|gouttieres?|eaux pluviales|fenetres? de toit|velux|bardages?)\b/;
/** Le bois du couvreur : jamais de la charpente lourde. */
const BOIS_DU_COUVREUR = /\b(?:voliges?|voligeage|liteaux?|lattes?|lattage|contre ?lattes?|contre ?liteaux?|tasseaux?|chanlattes?|bandeaux?|planches? de rive)\b/;

const ferme = (id: string, ouverts: readonly string[]): boolean => !ouverts.includes("other") && !ouverts.includes(id);

/** Le métier fermé que nomme un titre de partie, ou null (partie du couvreur, ou titre neutre : « DIVERS », « GARAGE »). */
export function metierDuTitre(titre: string, ouverts: readonly string[]): { id: string; libelle: string } | null {
  const t = nu(titre);
  if (TITRE_DU_COUVREUR.test(t)) return null;
  const m = AUTRES_METIERS.find((x) => x.titre?.test(t) && ferme(x.id, ouverts));
  return m ? { id: m.id, libelle: m.libelle } : null;
}

/** Le métier fermé que nomme une ligne que le référentiel de couverture n'a pas su ranger, ou null. */
export function metierDeLaLigne(designation: string, noms: readonly string[], ouverts: readonly string[], enParties = true): { id: string; libelle: string } | null {
  const textes = [nu(designation), ...noms.map(nu)];
  for (const m of AUTRES_METIERS) {
    if (!ferme(m.id, ouverts)) continue;
    // La charpente lourde ne sort que d'un devis découpé en parties (D15, D02) ou d'une ligne sans mesure (« chevrons si
    // nécessaire | PM », D09). Sur une simple liste de couvreur, ses chevrons mesurés
    // restent dans sa liste (règle du 25 décembre 2026 : la charpente écrite par un couvreur reste chez lui).
    if (m.id === "carpentry" && !enParties) continue;
    if (!textes.some((t) => m.mots.test(t))) continue;
    if (m.id === "carpentry" && noms.length > 0 && noms.every((n) => BOIS_DU_COUVREUR.test(nu(n)))) continue;
    return { id: m.id, libelle: m.libelle };
  }
  return null;
}

/**
 * CE QUI EST ILLISIBLE EST SIGNALÉ, JAMAIS DEVINÉ (devis difficiles, D11 : une photo de travers). Une désignation à trous
 * (« Goutt??re z?nc », « Velux GGL ?K0? », « ??? zinc dév ?? ») : un mot à moitié lu reprend le mot entier que la lecture en
 * a tiré quand il tient dans les lettres lues ; un mot ou un code perdu tombe, sans rien à sa place ; la ligne dit
 * « à vérifier sur ton devis ». Jamais un « ? » dans un nom qui part au négoce.
 */
export const MENTION_A_VERIFIER = "à vérifier sur ton devis";
const A_TROUS = /\?{2,}|[\p{L}\d]\?|\?[\p{L}\d]|\[illisibles?\]/iu;
export const nomIllisible = (nom: string): boolean => A_TROUS.test(nom);
const POSE_EN_TETE = /^(?:f\.?|p\.?|et|fourn\.?|fourniture|pose|de|d')$/i;
/** La désignation sans ses trous : `texte` (mention comprise), et `inconnu` quand son premier mot (l'article) n'a pas été lu. */
export function designationSansTrous(designation: string, noms: readonly string[]): { texte: string; inconnu: boolean } {
  const sansAcc = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mots = noms.flatMap((n) => n.split(/[\s,;()]+/)).filter((m) => m && !m.includes("?"));
  let inconnu = false;
  let premier = true;
  const gardes: string[] = [];
  for (const t of designation.replace(/\[illisibles?\]/gi, "???").split(/\s+/).filter(Boolean)) {
    if (!t.includes("?")) {
      gardes.push(t);
      if (!POSE_EN_TETE.test(t)) premier = false;
      continue;
    }
    const lu = t.replace(/[?.,;:]/g, "");
    const forme = new RegExp(`^${sansAcc(t.replace(/[,;:]+$/, "")).replace(/[.*+^${}()|[\]\\]/g, "\\$&").replace(/\?+/g, "\\p{L}{1,3}")}$`, "u");
    const entier = lu.length >= 2 && !/\d/.test(lu) ? mots.find((m) => forme.test(sansAcc(m))) : undefined;
    if (entier) gardes.push(entier);
    else if (premier) inconnu = true;
    premier = false;
  }
  const propre = gardes.join(" ").replace(/\s+([,;:])/g, "$1").replace(/[\s,;:+-]+$/g, "").trim();
  // « Velux GGL ?K0? + raccord » : la mention va à la fenêtre, avant son raccord (que le calcul compte à part).
  const queue = /\s*(?:\+|\bavec\b)\s*(?:(?:son|leur|le|un|ses|leurs)\s+)?raccords?\b.*$/i.exec(propre);
  const tete = queue ? propre.slice(0, queue.index) : propre;
  return { texte: `${tete} (${MENTION_A_VERIFIER})${queue ? queue[0] : ""}`.trim(), inconnu };
}

/** La quantité écrite en tête de la désignation (notes manuscrites : « 2 velux 78x98 », « 1 boite crochets gout »). */
function sansLeCompteEnTete(l: LectureLigne): LectureLigne {
  const m = /^(\d+(?:[.,]\d+)?)\s+(?=\p{L})/u.exec(l.designation);
  if (!m || !l.quantite || Number(m[1]!.replace(",", ".")) !== Number(l.quantite.replace(",", "."))) return l;
  let reste = l.designation.slice(m[0].length);
  const unite = nu(l.unite ?? "");
  if (unite && !/^(?:u|unite|unites|pieces?|pce|pc)$/.test(unite)) {
    // « 1 boite crochets gout », unité « boite » : le contenant tombe avec le nombre, l'article est ce qui suit.
    const contenant = new RegExp(`^${unite.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\s+(?:de\\s+|d['’])?`, "i").exec(nu(reste));
    if (!contenant) return l;
    reste = reste.slice(contenant[0].length);
  }
  reste = reste.trim();
  if (reste.length < 3) return l;
  return { ...l, designation: reste.charAt(0).toUpperCase() + reste.slice(1), unite: l.unite?.trim() ? l.unite : "u" };
}

/** Une ligne qui n'est que le lieu du chantier (« Paimpol », « chantier Tréguier », « 22500 Paimpol ») : le nom de la commune. */
function communeSeule(designation: string): string | null {
  const m = /^(?:chantier\s*:?\s*(?:de\s+|à\s+|a\s+)?)?(?:\d{5}\s+)?(\p{Lu}[\p{L}'’]+(?:[-\s][\p{L}'’]+){0,4}?)(?:\s+\(?\d{5}\)?)?$/iu.exec(designation.trim());
  if (!m) return null;
  return zoneDeLaCommune(baseDuMetier("couverture")?.carte ?? null, m[1]!) ? m[1]! : null;
}

const COUVREUR = new Set(["roofing", "waterproofing", "zinguerie", "cladding", "carpentry", ""]);

/**
 * La lecture d'un devis, remise au propre par le code (règles 1 à 3 de l'en-tête). `ouverts` : les métiers de ce compte.
 * Ne touche ni à une dictée ni à une ligne écrite à la main ; ne retire aucune ligne (l'ordre et le compte du devis ne
 * changent pas) : une ligne écartée reste repliée, sans fourniture.
 */
export function lectureDeDevisPropre(lecture: LectureDevis, ouverts: readonly string[] = ["roofing"]): LectureDevis {
  if (lecture.source === "dictee") return lecture;
  const duCouvreur = COUVREUR.has(tradeIdOf(lecture.metier ?? "")) || tradeIdOf(lecture.metier ?? "") === "roofing";
  const dansUnLot = new Set(lecture.lots.length > 1 ? lecture.lots.filter((l) => tradeIdOf(l.metier) !== tradeIdOf(lecture.metier ?? "roofing")).flatMap((l) => l.lignes) : []);
  const sorties = new Set<string>();
  const metiersSortis = new Map<string, string>();
  const enParties = lecture.lots.length > 1 || lecture.lignes.some((x) => titreDePartie(x.designation) && !ligneDeMiseEnPage(x.designation));
  let partie: { id: string; libelle: string } | null = null;
  let commune: string | null = null;
  const lignes = lecture.lignes.map((l): LectureLigne => {
    if (l.dite || (l.alaMain && !l.pourMemoire)) return l;
    if (l.pourMemoire) return l;
    const replie = (): LectureLigne => ({ ...l, role: "hors_quantitatif", fournitures: [] });
    if (l.illisible) return l;
    // Le lieu du chantier écrit seul sur sa ligne (« Paimpol » en tête de notes) : jamais un article ; la commune est notée.
    if (!l.quantite?.trim() && l.fournitures.every((f) => !f.ouvrage)) {
      const ville = communeSeule(l.designation);
      if (ville) {
        commune ??= ville;
        sorties.add(l.ref);
        return replie();
      }
    }
    l = sansLeCompteEnTete(l);
    if (nomIllisible(l.designation)) {
      const { texte, inconnu } = designationSansTrous(l.designation, l.fournitures.map((f) => f.nom));
      // L'article lui-même n'a pas été lu, ou la lecture ne l'a rangé nulle part : la ligne reste, signalée, sans article deviné.
      if (inconnu || l.fournitures.every((f) => !f.ouvrage)) {
        sorties.add(l.ref);
        const nom = withoutPose(texte);
        return { ...l, designation: nom.charAt(0).toUpperCase() + nom.slice(1), role: "fourniture", illisible: true as const, fournitures: [] };
      }
      l = { ...l, designation: texte, fournitures: l.fournitures.map((f) => (f.nom.includes("?") ? { ...f, nom: f.nom.split(/\s+/).filter((t) => !t.includes("?")).join(" ") || f.nom.replace(/\?/g, "") } : f)) };
    }
    if (jamaisUnArticle(l.designation, l.quantite)) {
      if (titreDePartie(l.designation) && !ligneDeMiseEnPage(l.designation)) partie = metierDuTitre(l.designation, ouverts);
      sorties.add(l.ref);
      return replie();
    }
    if (duCouvreur && !dansUnLot.has(l.ref) && !dansUnLot.has(l.ref.split(/[.:]/)[0]!)) {
      // Dans une partie d'un autre métier, ou une ligne que la couverture ne sait pas ranger et qui nomme un autre métier.
      const sansOuvrage = l.fournitures.filter((f) => !f.ouvrage);
      const aucunOuvrage = sansOuvrage.length === l.fournitures.length;
      const metier = aucunOuvrage ? (partie ?? metierDeLaLigne(l.designation, l.fournitures.map((f) => f.nom), ouverts, enParties || !/^\d/.test(l.quantite?.trim() ?? "") || sansMesure(l.quantite, l.unite) || pourMemoire(l))) : null;
      if (metier) {
        metiersSortis.set(metier.id, metier.libelle);
        sorties.add(l.ref);
        return replie();
      }
      // Une ligne du couvreur qui cite AUSSI un article d'un autre métier : seul cet article sort.
      if (!aucunOuvrage && sansOuvrage.some((f) => metierDeLaLigne("", [f.nom], ouverts, enParties))) {
        l = { ...l, fournitures: l.fournitures.filter((f) => f.ouvrage || !metierDeLaLigne("", [f.nom], ouverts, enParties)) };
      }
    }
    if (l.fournitures.length === 0) return l;
    const pm = pourMemoire(l);
    const vide = sansMesure(l.quantite, l.unite) || pm;
    const fournitures = l.fournitures.map((f): LectureFourniture => {
      const nom = sansSelon(f.nom);
      // « 1 forfait » n'est jamais « 1 ardoise » : un nombre ne reste que s'il est écrit en chiffres dans la désignation.
      const ecrit = f.quantite !== null && !sansMesure(f.quantite, f.unite) && new RegExp(`(?<![\\d,.])${f.quantite.replace(/[.,]/g, "[.,]")}(?![\\d,.])`).test(l.designation.replace(/\s/g, " "));
      if (pm) return { ...f, nom, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [] };
      // Un « jeu » ou un « kit » nommé par la lecture pour un forfait (§49.9, D.2026.105 : « 1 jeu » de fixations) reste le sien.
      if (vide && !pm && f.quantite !== null && /^(?:jeux?|kits?)$/i.test(f.unite ?? "")) return { ...f, nom };
      if (vide) return { ...f, nom, quantite: ecrit ? f.quantite : null, unite: ecrit ? f.unite : sansMesure(null, f.unite) ? null : f.unite };
      return nom === f.nom ? f : { ...f, nom };
    });
    // Sans mesure : chaque article nommé est une ligne à son nom, sans nombre (jamais la quantité « 1 » du forfait).
    // « PM » : l'article reste nommé, sans nombre, et le code ne le range dans aucun ouvrage (jamais « 4 chatières » comptées
    // sur la surface du toit, ni « 1 sortie de ventilation » pour « Ventilation : chatières | PM »).
    if (pm) return { ...l, quantite: null, unite: null, role: "fourniture", pourMemoire: true as const, alaMain: true as const, fournitures };
    return vide ? { ...l, quantite: null, role: "fourniture", fournitures } : { ...l, fournitures };
  });
  const attendues = new Set(lignes.flatMap((l) => l.fournitures.flatMap((f) => f.attend)));
  const avant = new Set(lecture.lignes.flatMap((l) => l.fournitures.flatMap((f) => f.attend)));
  const horsListe = (ref: string | null) => ref !== null && (sorties.has(ref) || sorties.has(ref.replace(/^L/i, "")) || sorties.has(`L${ref}`));
  // Une question posée pour une ligne écartée, ou que seule une ligne écartée attendait, ne se pose plus.
  const questions = lecture.questions.filter((q) => !horsListe(q.ligne) && !(avant.has(q.cle) && !attendues.has(q.cle)));
  const dits = new Set((lecture.lotsNonLus ?? []).map((x) => x.libelle));
  const nonLus = [...(lecture.lotsNonLus ?? []), ...[...metiersSortis].filter(([id, libelle]) => id !== "carpentry" && !dits.has(libelle)).map(([id, libelle]) => ({ metier: id, libelle, ferme: true as const }))];
  // La commune écrite seule sur une ligne du devis : notée dans le contexte de la lecture (elle ne se redemande pas).
  const villeNotee = Object.keys(lecture.contexte ?? {}).some((k) => /ville|commune/i.test(k));
  const contexte = commune && !villeNotee ? { ...(lecture.contexte ?? {}), "ville du chantier": commune } : lecture.contexte;
  return { ...lecture, lignes, questions, ...(contexte ? { contexte } : {}), ...(nonLus.length > 0 ? { lotsNonLus: nonLus } : {}) };
}

/** « F. et P. zinc dév » : sans les mots de la pose en tête. */
function withoutPose(texte: string): string {
  return texte.replace(/^(?:(?:f\.?|p\.?|fourn\.?|fourniture|pose)\s+(?:et\s+|de\s+|d['’])?)+/i, "").trim() || texte;
}
