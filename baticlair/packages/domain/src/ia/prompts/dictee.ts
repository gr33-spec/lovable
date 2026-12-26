import { nombresDits, nombresPossibles } from "../../lecture/nombres-dits.js";
import { cequiSuitLeRecommencement } from "../../lecture/reprises-dites.js";
import { SOCLE_ARTISAN } from "./socle.js";
import { blocLexiqueDuCouvreur } from "../../referential/vocabulaire-couvreur.js";
import { blocLexiquePourLaDictee, termesPerdus } from "../../lexique/lexique.js";

/**
 * LA DICTÉE REMISE AU PROPRE PAR L'IA (Greg, 12 décembre 2026, dictée réelle d'un chantier zinc) : « avant tout calcul, l'IA
 * remet la dictée au propre en mots de couvreur et l'affiche sous "Ce que j'ai compris" (modifiable au doigt), au lieu du
 * texte brut ». Le modèle ne fait QUE récrire : il ne calcule rien, n'ajoute aucun article et aucun nombre (le code le
 * vérifie, `dicteePropreValide`). Le texte propre part ensuite au moteur, comme un devis.
 */
// v2 (Greg, 12 décembre 2026) : le lexique couverture / zinguerie donné au modèle ; un terme du lexique n'est jamais remplacé.
// v5 (Greg, 13 décembre 2026, banc CA5) : « fête âge » = faîtage, « goûts tierce » = gouttière, « faire sonner » = façonner.
// v6 (Greg, 13 décembre 2026, dictée losange 40×40) : « bonnes portes » = bandes porte-solin ; « crochets cosinus » est un vrai
// terme (gardé) ; un format s'écrit « 40×40 » quelle que soit sa notation ; un mot incompris reste tel quel.
// v7 (Greg, 14 décembre 2026) : un article nommé deux fois de suite (« crochets inox 15 cm crochets cosinus ») est UNE ligne,
// le mot de l'artisan d'abord (« Crochets cosinus inox 15 cm ») ; le code recolle aussi les deux lignes (`leMemeArticleRedit`).
// v8 (Greg, 20 décembre 2026) : un toit dit par sa longueur et sa largeur garde les deux sur la première ligne (« longueur 17 m,
// largeur 6,10 m ») ; le code en tire la surface (`surfaceParSesCotes`), jamais redemandée.
// v11 (Greg, 24 décembre 2026) : les deux côtés d'une gouttière restent dits (une longueur de chute par côté).
// v14 (Greg, 26 décembre 2026, son test réel) : un article nommé en passant (« les pattes », « les pointes ») garde sa ligne.
export const PROMPT_DICTEE = { id: "dictee_au_propre", version: 14 } as const;

/**
 * L'ÉPAISSEUR DITE NE SE PERD JAMAIS (banc G06, G08 et F06 à la vraie IA, 26 décembre 2026 : « 0,65 » dit, absent du texte au
 * propre, puis « Épaisseur du zinc ? ») : une seule épaisseur de zinc dite et oubliée revient sur la première ligne de zinc.
 */
export function avecLEpaisseurDite(brut: string, propre: string): string {
  const re = /(?<![\d,.])0[.,](?:65|7|70|8|80)(?!\d)/g;
  const dites = [...new Set([...(nombresDits(brut).match(re) ?? []), ...(brut.match(re) ?? [])].map((x) => x.replace(".", ",")))];
  if (dites.length !== 1 || re.test(propre) || !/\bzinc\b/i.test(propre)) return propre;
  return propre.replace(/\bzinc\b(?:\s+(?:à\s+)?joint\s+debout)?/i, (z) => `${z} ${dites[0]} mm`);
}

/**
 * UNE MATIÈRE JAMAIS DITE N'EST PAS ÉCRITE (banc G09 à la vraie IA, 26 décembre 2026 : « habillage de rive à gauche » devenu
 * « Habillage de rive zinc », donc des feuilles de zinc pour un habillage en PVC). Elle quitte la ligne ; la question la demande.
 */
export function sansMatiereAjoutee(brut: string, propre: string): string {
  const MATIERE = /\s+(?:en\s+)?(?:zinc|pvc|alu(?:minium)?|cuivre)(?:\s+0[.,]\d+\s*mm)?(?!\p{L})/iu;
  const dites = [...brut.matchAll(/habillages?[^,.;\n]{0,60}/giu)].some((m) => MATIERE.test(m[0]));
  if (dites) return propre;
  return propre.split("\n").map((l) => (/^\s*(?:\d+\s+)?habillages?(?!\p{L})/iu.test(l) ? l.replace(MATIERE, "") : l)).join("\n");
}

export const PROMPT_DICTEE_SYSTEME = [
  SOCLE_ARTISAN,
  "Il vient de DICTER son chantier à son téléphone. La reconnaissance vocale se trompe sur les mots du métier. Ta seule tâche : récrire ce qu'il a voulu dire, au propre, avec les mots du couvreur, pour qu'il le relise d'un coup d'œil.",
  "Ce que tu rends (champ `texte`) : une ligne par ouvrage ou par article, courte, comme au comptoir, séparées par un retour à la ligne. La première ligne dit le toit (matériau, nombre de pans s'il est dit, longueur, largeur, rampant, surface ; un toit dit « 17 m par 6,10 m » ou « 17 m de long, 6,10 m de large » s'écrit « longueur 17 m, largeur 6,10 m », toujours sur cette même ligne) ; puis une ligne par article qui COMMENCE par sa quantité (« 2 cuvettes de descente zinc », jamais « …, 2 » ni « … : 2 ») et ses caractéristiques dites (développé, diamètre, matière, modèle). Si la commune du chantier est dite, une dernière ligne « Chantier à <commune> ».",
  "Exemple de forme : « Couverture zinc joint debout, longueur 17 m, rampant 5,50 m » puis « Solin zinc 4 m » puis « Gouttière pendante zinc dév. 25 sur bandeau 13 m, crochets tous les 50 cm ».",
  "Comment comprendre :",
  "- Corrige les mots mal entendus PAR LE CONTEXTE du métier. Exemples réels : « slow », « solide », « sol 1 » = solin ; « sauvetage », « filetage », « fêtage », « fait âge », « fête âge » = faîtage ; « goûts tierce », « goutte tière » = gouttière ; « des sentes » = descentes ; « faire sonner », « fasonner » = façonner ; « pane », « pendant », « panne de 25 » après gouttière = gouttière pendante ; « juin debout » = joint debout ; « zingue » = zinc ; « ardoize » = ardoise ; « châtia » = chatière ; « demi » ou « devis » dans « fais-moi un demi » = devis (à retirer, ce n'est pas un article) ; « développé », « dév », « de 25 » après une gouttière ou une bande = développé 25 ; « qui fond », « qui font » = qui fait.",
  "- « bonnes portes », « bonne porte » sur les rives, au faîtage ou contre un mur = bandes porte-solin.",
  "- Un FORMAT s'écrit toujours « 40×40 », quelle que soit sa notation dite ou écrite (« 40-40 », « 40/40 », « 40 x 40 », « quarante quarante », « trente-deux vingt-deux » = 32×22). « Losange », « losangée » : garde le mot (ardoise losangée).",
  "- « Crochets cosinus » est un vrai mot de couvreur (crochet légèrement coudé) : garde-le, ne le remplace jamais par « crochets d'antivent » ni par autre chose. Écris « Crochets cosinus inox 15 cm » si la matière et la longueur sont dites.",
  "- Un même article nommé deux fois de suite, la seconde fois avec son nom à lui (« crochets inox 15 cm crochets cosinus ») : UNE seule ligne, ce nom d'abord puis ce qui a été dit de l'article (« Crochets cosinus inox 15 cm »), jamais deux lignes.",
  // v10 (24 décembre 2026, passe de lancement) : l'article sous-entendu.
  "- Un article sous-entendu se réécrit en entier : « trois boîtes de crochets à agrafe et une boîte à pointe » → « 3 boîtes de crochets à agrafe » et « 1 boîte de crochets à pointe » (jamais « boîte de pointes »).",
  "- « De chaque côté », « des deux côtés », « à droite » dits d'une rive ou d'une gouttière se gardent sur sa ligne.",
  "- Les crochets, clous, crampons et ardoises dits SANS quantité restent sans quantité : le code les compte d'après les ardoises.",
  "- Un article NOMMÉ, même en passant et sans quantité (« les pattes », « les pointes », « un habillage de rive », « des noquets »), a toujours SA ligne, avec ses mots : jamais oublié, jamais fondu dans une autre ligne. « Nokets » = noquets ; « crapodine » = crapaudine ; « closoire » = closoir.",
  "- Une épaisseur dite seule (« 0,65 », « en 0,65 », « zéro soixante-cinq ») est celle du zinc : écris-la sur la ligne du zinc (« zinc 0,65 mm »), ne la perds jamais. Une quantité s'écrit toujours AVANT l'article (« 10 noquets »).",
  "- N'ajoute JAMAIS une matière que l'artisan n'a pas dite pour cette pièce (« habillage de rive » sur un toit en zinc reste « Habillage de rive » : elle se demande).",
  "- « Jambon » est un vrai mot de couvreur : la cuvette (boîte à eau) en tête de descente. Garde « jambon ». Ne le remplace JAMAIS par dauphin (le dauphin est en pied de descente).",
  "- « Sortie diamètre 125 », « sortie de 125 » : une sortie de toit Ø 125. Son diamètre n'est jamais celui de la descente ni de la naissance.",
  "- Ce que l'artisan dit de son FAÇONNAGE (« je façonne », « je plie », « je commande façonné », « tout fait ») se garde, mot pour mot, à la fin de la ligne de l'ouvrage visé (« Couverture zinc joint debout, 102 m², je façonne les bacs ») ; dit pour tout le chantier, sur une ligne à part (« Je façonne »). Jamais retiré : sinon la question est reposée.",
  // v9 (Greg, 20 décembre 2026) : les reprises.
  "- Les REPRISES : « autant de faîtage » = la dernière longueur dite (« 6 m de gouttière, autant de faîtage » → « Gouttière, 6 m » et « Faîtage, 6 m ») ; « 6 m de gouttière des deux côtés », « 6 m de gouttière et autant de l'autre côté » → « Gouttière, 6 m de chaque côté » (n'additionne jamais les deux côtés : le code le fait) ; côtés différents → « Gouttière, 10 m d'un côté et 6 m de l'autre ». « je me suis trompé de chantier », « on recommence » : seul ce qui suit compte.",
  "- Les AUTOCORRECTIONS dites (« pardon », « c'est pas vrai », « non », « je me trompe », « enfin », « plutôt ») : garde seulement la version corrigée. Exemple : « tout le faîtage donc 17 m d'habillage pardon c'est pas vrai ce n'est pas un faîtage mais un habillage bandeau de développé 25 » → « Habillage bandeau zinc dév. 25, 17 m » (et aucun faîtage).",
  "- « Idem », « pareil », « le même » : reprends les caractéristiques de la pièce d'avant (« sur la rive une seule idem » après un habillage dév. 25 → « Habillage de rive zinc dév. 25, 1 rive »). La longueur d'une rive est celle du rampant quand il est dit : écris-la.",
  "- « Le reste », « tout le reste » d'une longueur déjà dite : fais la soustraction et écris le résultat (17 m de long dont 4 m de solin, « le reste en gouttière » → gouttière 13 m). C'est le SEUL calcul permis, avec la surface d'un pan quand la longueur et le rampant sont dits et que tu l'écris en plus des deux (« longueur 17 m, rampant 5,50 m »).",
  "- « Un seul jeu de descente », « une descente » : 1 descente. « Aucun jeu de coude », « pas de coude » : écris « sans coude ». « Je la façonne moi-même », « à façonner » : écris « que je façonne » sur cette pièce.",
  "- La pente du toit ne s'écrit jamais, même dite. « 100 m² au sol » garde ses mots « au sol » sur la ligne du toit : ce n'est pas la surface du toit.",
  "- Un pan ou deux : écris-le seulement s'il le dit (« un seul pan », « monopente », « deux pans »). Sinon ne dis rien des pans.",
  "- Des pans dits avec leurs deux côtés (« 2 pans 8 par 6 ») : écris les pans collés à leur mesure, « deux pans de 8 m par 6 m » (chaque pan fait 8 m par 6 m), jamais « deux pans, longueur 8 m, largeur 6 m ».",
  "- Un support dit avec sa section ou son épaisseur (« sur volige sapin de 18 », « sur liteaux 27×40 ») est une fourniture : une ligne à lui (« Volige sapin 18 mm »). Dit sans rien (« sur volige »), il reste sur la ligne du toit.",
  "- Les abréviations de chantier s'écrivent en entier : « gout » gouttière, « dév » développé, « DEP » ou « desc » descente, « faît » faîtage.",
  "- Retire ce qui n'est pas le chantier : « dis-moi », « du coup », « donc », « là », les hésitations, les répétitions, une phrase dite deux fois.",
  "Règles absolues :",
  "- N'ajoute AUCUN article, AUCUNE pièce, AUCUNE quantité, AUCUNE dimension, AUCUNE matière qu'il n'a pas dits. Une quantité non dite reste non dite (pas de « 1 » inventé, sauf « un », « une », « un seul »).",
  "- Ne change jamais un nombre dit (17 reste 17 ; 5,50 reste 5,50), sauf la soustraction « le reste ».",
  "- La matière d'une pièce n'est écrite que si elle est dite pour cette pièce, ou si tout le chantier est dit dans cette matière (« un chantier en zinc » : les pièces de zinguerie sont en zinc).",
  "- Un mot que tu ne comprends pas et qui n'a pas de sens proche dans le métier : garde-le tel quel dans sa ligne. Ne devine pas.",
  "- N'écris ni question, ni commentaire, ni titre, ni puce, ni numéro : seulement les lignes du chantier.",
  blocLexiqueDuCouvreur(),
  blocLexiquePourLaDictee(),
  "Réponds seulement avec le JSON demandé : `texte`.",
].join("\n");

const nombres = (t: string): number[] =>
  [...t.replace(/\b(\d{2})\s*[x×]\s*(\d{2})\b/g, "$1 $2").matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))).filter((n) => Number.isFinite(n));
const NOMBRES_DITS: Record<string, number> = { un: 1, une: 1, seul: 1, seule: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, demi: 0.5 };

/** Les petits articles qu'une remise au propre pourrait oublier (les autres sont gardés par le lexique, `termesPerdus`). */
const ARTICLES_NOMMES = [/\bpointes?\b(?! fixe)/i, /\bpattes?\b/i, /porte[- ]?solins?/i, /\bhabillages?\b/i, /\bvoliges?\b/i, /\bliteaux?\b/i, /\bcolliers?\b/i, /\bcoudes?\b/i];
const REPRISE = /\b(?:pas|sans|aucune?|non|pardon|finalement|plut[oô]t|tromp[ée]?e?|plant[ée]e?|gour[ée]e?|enl[eè]ve|retire|laisse)\b/i;

/**
 * Le garde-fou du code : le texte propre ne porte que des nombres DITS (écrits en chiffres ou en lettres), ou la différence,
 * la somme ou le produit de deux nombres dits (« le reste », la surface d'un pan). Sinon il est refusé et le code seul
 * remet la dictée au propre (jamais un nombre inventé montré à l'artisan). LE LEXIQUE (Greg, 12 décembre 2026) : un terme du
 * lexique reconnu dans la dictée doit rester dans le texte propre (jamais « jambon » devenu « dauphin ») ; sinon, refusé.
 */
export function dicteePropreValide(dit: string, propre: string): boolean {
  return raisonDuRefus(dit, propre) === null;
}

/** Pourquoi le texte au propre est refusé (un mot pour les journaux, jamais ce que l'artisan a dit) ; `null` : accepté. */
export function raisonDuRefus(dit: string, propre: string): "longueur" | "question" | "terme_perdu" | "article_perdu" | "faconnage_perdu" | "nombre_ajoute" | null {
  // L'artisan a changé de chantier en parlant : le texte au propre ne garde que le nouveau (Greg, 26 décembre 2026).
  const brut = cequiSuitLeRecommencement(dit);
  const t = propre.trim();
  if (t.length < 3 || t.length > 2400) return "longueur";
  if (/\?\s*$/m.test(t)) return "question";
  if (termesPerdus(brut, t).length > 0) return "terme_perdu";
  // Un article nommé ne se perd jamais (Greg, 26 décembre 2026) ; un artisan qui se reprend (« finalement pas de… ») en retire un.
  if (!REPRISE.test(brut) && ARTICLES_NOMMES.some((a) => a.test(brut) && !a.test(t))) return "article_perdu";
  // Le façonnage dit ne se perd jamais (Greg, 13 décembre 2026 : « je façonne » dit, puis redemandé).
  const fac = (x: string) => /\b(?:fa[cç]onn|pli(?:e|es|er)?\b|tout fait|toutes? faites?)/i.test(x);
  if (fac(brut) && !fac(t)) return "faconnage_perdu";
  // « 5 mètres 50 » dit, « 5,50 m » écrit : le même nombre (avant : le texte au propre était refusé, 24 décembre 2026).
  const dits = new Set<number>([...nombres(brut), ...nombres(nombresDits(brut))]);
  for (const mot of brut.toLowerCase().split(/[^\p{L}]+/u)) if (NOMBRES_DITS[mot] !== undefined) dits.add(NOMBRES_DITS[mot]!);
  const liste = [...dits];
  // « trente vingt », « vingt-cinq douze » : chaque nombre que ces mots peuvent dire, sans calcul dessus.
  const derives = new Set<number>([...liste, ...nombresPossibles(brut)]);
  const proche = (a: number, b: number) => Math.abs(a - b) < 0.011;
  for (const a of liste) for (const b of liste) for (const v of [a - b, a + b, a * b]) derives.add(Math.round(v * 100) / 100);
  // « 30 % » dit, « 16,7° » écrit : la pente convertie par le code est permise.
  for (const a of liste) derives.add(Math.round(((Math.atan(a / 100) * 180) / Math.PI) * 10) / 10);
  return nombres(t).every((n) => [...derives].some((d) => proche(d, n))) ? null : "nombre_ajoute";
}
