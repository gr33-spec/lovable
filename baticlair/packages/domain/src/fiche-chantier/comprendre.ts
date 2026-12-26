import { neDitQueLaPente, sansPente } from "../lecture/sans-pente.js";
import { nombrePourLeMoteur as num, nombresDits } from "../lecture/nombres-dits.js";
import { reprisesDites, sujetAnnonce } from "../lecture/reprises-dites.js";
import type { Referential } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import { dicteeAuPropre } from "../lecture/dictee.js";
import { donneesEcrites, ouvrageNomme } from "../lecture/par-le-code.js";
import { ligneVisee } from "../assistant/assistant.js";
import { toitDitCommeAUnCollegue } from "../lecture/toit-dit.js";
import { donneesDuChantierDites, type Comprehension, type DouteDeFiche, type Modification, type VueDeFiche } from "./fiche-de-chantier.js";
import { lireLaModificationDePartie } from "./parties.js";
import { partiesDuMetier } from "../referential/parties-d-ouvrage.js";

/**
 * LE LECTEUR EN CODE (Greg, 29 novembre 2026) : sans IA (coupée, en panne, au-delà du budget) ou pour relire ce qu'elle
 * rend, une phrase courante de l'artisan devient des modifications de la fiche, jamais des lignes de liste :
 *  - « finalement, la pente est à 45° », « c'est en bord de mer », « crochets à pointe » : une DONNÉE ;
 *  - « la gouttière fait 15 m », « je me suis trompé, 7 m pas 5 m » : la MESURE d'un élément (ou une donnée qui valait 5) ;
 *  - « finalement du 40x22 », « garde l'ardoise mais en 2e choix » : les MOTS d'un élément, ou sa qualité ;
 *  - « ajoute un Velux 78x98 », « il me faut aussi 2 chatières » : un ÉLÉMENT de plus ;
 *  - « enlève les chatières », « enlève les crochets à pointe » : un élément, ou un article calculé, retiré.
 * Un vrai doute (deux articles possibles, une surface « en plus ou à la place ») : UNE question à boutons, jamais une
 * supposition. Ce qui n'est pas compris n'est jamais ajouté tel quel.
 */
export function comprendreEnCode(ref: Referential, vue: VueDeFiche, phraseBrute: string): Comprehension {
  // Une pente dite ne sert à rien (Greg, 25 décembre 2026) : avalée, le reste de la phrase se comprend seul.
  if (ref.trade === "roofing" && neDitQueLaPente(phraseBrute)) return { modifications: [], doute: null };
  const phraseDite = nombresDits(ref.trade === "roofing" ? sansPente(phraseBrute) || phraseBrute : phraseBrute);
  // « -5 ardoises » (grand test du 9 décembre 2026) : le signe moins se perdait et la phrase ajoutait 5 ardoises. Une
  // quantité négative ne veut rien dire : Mobiiz demande ce que l'artisan veut, rien n'est touché.
  if (/(?:^|[\s(:,])[-−–]\s*\d/.test(phraseDite)) {
    return { modifications: [], doute: { question: "Une quantité ne peut pas être négative. Tu veux en retirer, ou dire la bonne quantité (par exemple « mets 300 ardoises ») ?", boutons: [] } };
  }
  // « le pan nord fait 8 m, pas 10 », « les pans font 8 m, pas 10 » (Greg, 24 décembre 2026) : une partie de l'ouvrage corrigée.
  const partie = partieCorrigee(ref, vue, phraseDite);
  if (partie) return { modifications: partie, doute: null };
  // « c'est pas 6 m, c'est 8 m », « de chaque côté » (Greg, 20 décembre 2026) : réécrits avant le rangement.
  // « attends, on va plutôt parler de l'entourage de cheminée » : un élément à ajouter (Greg, 20 décembre 2026).
  // « le rampant fait 10 m, la longueur 25 m, en haut un faîtage… » (Greg, 23 décembre 2026) : la surface et le rampant sont
  // notés par la relecture (`lesSurfacesOubliees`) ; ici, seuls les bords tirés du toit (« 25 m de faîtage ») se comprennent.
  const toit = toitDitCommeAUnCollegue(phraseDite);
  if (toit !== phraseDite) {
    // Chaque bord à part : « 25 m de faîtage » puis « 10 m de rive », jamais lus ensemble (le 10 prêté au faîtage).
    // Un bord que le code ne range pas (une rive sans type sur un toit d'ardoises) entre tel quel : c'est le code qui l'a écrit
    // (« 10 m de rive »), jamais une phrase de l'artisan ; son type se règle sur sa ligne.
    const parBord = toit.split("\n").slice(1).map((l): Modification[] => {
      const c = comprendreEnCode(ref, vue, l);
      return c.modifications.length ? c.modifications : [{ type: "ajouter", texte: l }];
    });
    return { modifications: sansDoublon(parBord.flat()), doute: null };
  }
  const phrase = phraseDite;
  const sujet = sujetAnnonce(phrase);
  const texte = dicteeAuPropre(ref, reprisesDites(unFormatPourUnAutre(sujet ? `ajoute ${sujet}` : phrase))).texte;
  // Un bouton touché (« 20 m² en plus ») revient comme une phrase : il se comprend comme les autres.
  const modifications: Modification[] = [];
  let doute: DouteDeFiche | null = null;
  for (const morceau of morceaux(texte)) {
    // « finalement, » seul, « dans le devis je me suis trompé » : rien à comprendre, ce n'est pas un doute.
    if (sansPreambule(morceau) === "") continue;
    const r = unMorceau(ref, vue, morceau);
    if ("doute" in r) doute ??= r.doute;
    else modifications.push(...r.modifications);
  }
  return { modifications: sansDoublon(modifications), doute };
}

const n = (t: string) => normalizeText(t);

/**
 * UNE PARTIE DE L'OUVRAGE CORRIGÉE, LUE PAR LE CODE (Greg, 24 décembre 2026 ; cas A03 : « le pan nord fait 8 mètres de long, pas
 * 10 » ne changeait rien). Avec les mots du métier (`partiesDuMetier` : « pan », « rampant ») : la partie nommée, toutes
 * (« tous les pans », « chaque pan »), ou aucune de nommée (« les pans font 8 m ») ; la dimension (la longueur, la largeur du
 * métier, ou la surface d'UNE partie) ; la valeur. « pas 10 » désigne les parties qui valaient 10. Le code qui relit
 * (`lireLaModificationDePartie`, `douteDesParties`) trouve la partie, ou pose la question. Une surface dite pour toutes
 * (« les deux pans font 140 m² ») est la mesure de l'ouvrage, jamais lue ici.
 */
function partieCorrigee(ref: Referential, vue: VueDeFiche, phrase: string): Modification[] | null {
  const decl = partiesDuMetier(ref.trade);
  if (!decl) return null;
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const largeurs = [...new Set([decl.libelles.largeur.toLowerCase(), ...(decl.synonymes?.largeur ?? [])])].filter((x) => !x.includes("_")).map(esc).join("|");
  const VERBE = String.raw`(?:fait|font|mesurent?|est|sont|c['’]est|passe|passent)`;
  const re = new RegExp(
    String.raw`(?<![\p{L}\d])(?:(tous\s+les|toutes\s+les|chaque|les|mes)\s+(?:(?:deux|2|trois|3|quatre|4)\s+)?)?(${esc(decl.pluriel)}|${esc(decl.mot)})(?![\p{L}])(?:\s+(?!${VERBE}(?![\p{L}]))((?:c[ôo]t[ée]\s+|sur\s+)?[\p{L}\d]+))?\s*,?\s*(?:il\s+|ils\s+|ça\s+|ca\s+)?${VERBE}\s+(?:de\s+|à\s+|a\s+|plut[oô]t\s+|en\s+fait\s+)*(\d+(?:[.,]\d+)?)\s*(m²|m2|m[eè]tres?\s+carr[ée]s?|m[eè]tres?|ml|m)?(?![\p{L}\d])(?:\s+de\s+(\p{L}+))?(\s+chacun)?`,
    "iu",
  );
  const m = re.exec(phrase);
  if (!m) return null;
  const [, quantite, mot, nom, valeur, unite, precision, chacun] = m;
  const avant = phrase.slice(0, m.index);
  const enM2 = /^m(?:²|2)|carr/i.test(unite ?? "");
  const largeurDite = new RegExp(String.raw`^(?:${largeurs})$`, "i").test(n(precision ?? "")) || new RegExp(String.raw`(?:^|[^\p{L}])(?:${largeurs})\s+(?:du|des|de|d['’]un)\s*$`, "iu").test(avant);
  const dimension = enM2 ? "surface" : largeurDite ? decl.libelles.largeur.toLowerCase() : "longueur";
  const toutes = /^(?:tous|toutes|chaque)/i.test(quantite ?? "") || !!chacun;
  const pluriel = n(mot!) === n(decl.pluriel) && n(decl.pluriel) !== n(decl.mot);
  // « les deux pans font 140 m² » : la surface de tout l'ouvrage, pas celle d'une partie.
  if (enM2 && !nom && !toutes && (pluriel || quantite)) return null;
  let cibles: string[] = [nom ? nom.toLowerCase() : toutes ? "tous" : "?"];
  // « pas 10 » : sans nom, les parties qui valaient 10 sont celles qu'il corrige.
  const ancienne = /(?:\bpas|au lieu de|et non(?:\s+pas)?|plus)\s+(\d+(?:[.,]\d+)?)/iu.exec(phrase.slice(m.index + m[0].length))?.[1];
  const connues = vue.parties ?? [];
  if (!nom && !toutes && ancienne && connues.length > 1 && dimension !== "surface") {
    const d = dimension === "longueur" ? "longueur" : "largeur";
    const visees = connues.filter((p) => p[d] !== null && Number(p[d]) === Number(num(ancienne)));
    if (visees.length > 0 && visees.length < connues.length) cibles = visees.map((p) => p.id.slice(1));
  }
  const mods: Modification[] = cibles.map((partie) => ({ type: "donnee", cle: dimension, valeur: num(valeur!), unite: enM2 ? "m2" : "m", partie }));
  return mods.every((x) => lireLaModificationDePartie(ref, vue, x).genre !== "refus") ? mods : null;
}

/**
 * CE QUI ANNONCE UNE CORRECTION, SANS LA DIRE (Greg, 21 décembre 2026 : « finalement, dans le devis je me suis trompé, c'est
 * pas de l'ardoise 32-22, c'est de la 30-20 » ; « il y a une erreur, te fie pas à ça ») : un morceau fait seulement de ces mots
 * ne demande rien, il ne reçoit jamais « Je n'ai pas compris ».
 */
const PREAMBULES = [
  /\b(?:dans|sur|pour)\s+(?:le|mon|ton|ce|la|ma|ta|cette)\s+(?:devis|quantitatif|liste|chantier)\b/g,
  /\bje me suis (?:trompe|plante|goure)e?s?\b/g,
  /\b(?:il y a|y a|j ai fait)\s+(?:une|des)\s+erreurs?\b/g,
  /\b(?:ne\s+)?te fie (?:pas\s+)?a (?:ca|ce qui est ecrit)\b/g,
  /\b(?:attention|ecoute|regarde|bon|alors|finalement|en fait|du coup|voila)\b/g,
];
const VIDES_PREAMBULE = new Set(["et", "mais", "la", "le", "les", "l", "du", "de", "des", "en", "y", "a", "pas", "ca", "il"]);
function sansPreambule(morceau: string): string {
  let t = n(morceau).replace(AVANT, " ");
  for (const r of PREAMBULES) t = t.replace(r, " ");
  return t
    .split(/\s+/)
    .filter((w) => w && !VIDES_PREAMBULE.has(w))
    .join(" ")
    .trim();
}

/** Un format d'ardoise, de tuile, de liteau (« 32x22 », « 32-22 », « 32 sur 22 », « 32/22 »). */
const FORMAT = String.raw`\d{2,3}\s*(?:x|×|\*|-|\/|sur|par)\s*\d{2,3}`;
const leFormat = (f: string) => f.replace(/\s*(?:x|×|\*|-|\/|sur|par)\s*/i, "x");
/**
 * UN FORMAT POUR UN AUTRE (Greg, 21 décembre 2026) : « c'est pas 32x22 c'est 30x20 », « remplace l'ardoise 32x22 par de la
 * 30x20 », « du 30x20 au lieu du 32x22 » deviennent « c'est du 30x20 », que la suite range sur l'élément qui a ce format.
 */
function unFormatPourUnAutre(phrase: string): string {
  const article = String.raw`(?:de\s+l['’]\s*|de\s+la\s+|du\s+|des\s+|d['’]\s*|le\s+|la\s+|les\s+|l['’]\s*|en\s+)?`;
  const mots = String.raw`(?:[\p{L}'’]+\s+){0,3}?`;
  const pas = new RegExp(String.raw`(?:c['’]?\s*est\s+)?pas\s+${article}${mots}(${FORMAT})\s*,?\s*(?:mais|c['’]?\s*est|plut[oô]t)\s+${article}${mots}(${FORMAT})`, "giu");
  const remplace = new RegExp(String.raw`(?:remplace|change|passe)\s+${article}${mots}(${FORMAT})\s+(?:par|en|pour)\s+${article}${mots}(${FORMAT})`, "giu");
  const auLieu = new RegExp(String.raw`${article}${mots}(${FORMAT})\s+(?:au lieu|a la place|à la place)\s+(?:de\s+l['’]\s*|de\s+la\s+|du\s+|des\s+|de\s+|d['’]\s*)?${mots}(${FORMAT})`, "giu");
  return phrase
    .replace(pas, (_, a: string, b: string) => `c'est du ${leFormat(b)} au lieu du ${leFormat(a)}`)
    .replace(remplace, (_, a: string, b: string) => `c'est du ${leFormat(b)} au lieu du ${leFormat(a)}`)
    .replace(auLieu, (m: string, b: string, a: string) => (/^c'est du/.test(m) ? m : `c'est du ${leFormat(b)} au lieu du ${leFormat(a)}`));
}

/** Ce qui s'entend avant ce que l'artisan veut dire, et ne dit rien (« bon », « finalement », « en fait »). */
const AVANT = /^(?:(?:et|puis|alors|bon|ok|okay|ah|euh|non|oui|si|attends|pardon|oups|bref|enfin|donc|par contre|finalement|en fait|en realite|plutot|au final|mais|tiens)\b[\s,]*)+/i;
const TROMPE = /^(?:je me suis (?:trompe|plante|goure)e?s?|j ai fait une erreur|erreur|correction|je corrige|c est pas ca)\b[\s,:]*(?:sur\s+|pour\s+)?/i;
const RETRAIT = /^(?:tu peux\s+)?(?:retire|retirer|retires|enleve|enlever|enleves|supprime|supprimer|supprimes|vire|virer|oublie|enleve moi|retire moi|pas besoin d(?:e|es|u)?|pas de|plus de|on enleve|on retire|j ai pas besoin d(?:e|es|u)?|je n ai pas besoin d(?:e|es|u)?)\s+/i;
const AJOUT = /^(?:tu peux\s+)?(?:ajoute|ajouter|ajoutes|rajoute|rajouter|rajoutes|ajoute moi|rajoute moi|mets aussi|mets moi aussi|mets en plus|ajoute aussi|il (?:me|nous) faut aussi|il faut aussi|il (?:me|nous) faut en plus|prevois|prevoir|je veux aussi|j ai aussi|il y a aussi|y a aussi|plus)\s+/i;

/** La phrase coupée en morceaux qui disent chacun une chose (« enlève les chatières, et la pente est à 45° »). */
function morceaux(texte: string): string[] {
  return texte
    .split(/[.;!?\n]+|,\s*(?=(?:et\s+)?(?:enl|retir|suppr|vire|ajout|rajout|mets|met\b|finalement|en fait|par contre|garde|je me suis|la pente|le rampant|c'est|il me faut|il faut|plus de|pas de|pas besoin))|\s+et\s+(?=(?:enl|retir|suppr|vire|ajout|rajout|mets|la pente|le rampant))/i)
    .map((s) => s.trim())
    .filter((s) => /\p{L}{2,}|\d/u.test(s));
}

type Resultat = { modifications: Modification[] } | { doute: DouteDeFiche };

function unMorceau(ref: Referential, vue: VueDeFiche, brut: string): Resultat {
  const propre = brut.replace(/^[\s,]+/, "");
  const sans = n(propre).replace(AVANT, "").trim();
  const trompe = TROMPE.test(sans);
  const t = sans.replace(TROMPE, "").replace(AVANT, "").trim();
  // Les mots d'origine (accents, chiffres) du même morceau, sans ce qui s'entend avant.
  const brutSans = apresLettres(propre, lettres(n(propre)) - lettres(t));

  const retrait = RETRAIT.exec(t);
  if (retrait) return retirer(vue, brutSans.slice(longueurBrute(brutSans, retrait[0])));
  const ajout = AJOUT.exec(t);
  if (ajout) return ajouter(ref, vue, brutSans.slice(longueurBrute(brutSans, ajout[0])));

  // « 7 m pas 5 m », « pas 5 m mais 7 m » : la valeur qui valait l'ancienne.
  const remplace = /(\d+(?:[.,]\d+)?)\s*(m2|m²|ml|m|metres?|°|degres?)?\s*(?:,\s*)?(?:et\s+)?pas\s+(\d+(?:[.,]\d+)?)/.exec(t) ?? inverse(/pas\s+(\d+(?:[.,]\d+)?)\s*(m2|m²|ml|m|metres?|°|degres?)?\s*(?:,\s*)?mais\s+(\d+(?:[.,]\d+)?)/.exec(t));
  if (remplace) {
    const r = remplacerUneValeur(vue, num(remplace[1]!), num(remplace[3]!), remplace[2] ?? null);
    if (r) return r;
  }

  // « mets 2 boîtes de crochets à pointe », « mets 3 chatières » : une quantité dite pour ce qui est nommé ; jamais un
  // changement de donnée (« à pointe » nomme l'article, il ne change pas le type de crochet).
  if (/^(?:mets|met|mettre|mets moi|passe|passe a|change|corrige|il en faut|il m en faut)\s+\d/.test(t)) {
    const q = quantiteNommee(ref, vue, t);
    if (q) return q;
  }
  const mods: Modification[] = [];
  // UN CHANGEMENT D'AVIS SUR LE FAÇONNAGE (Greg, 13 décembre 2026, iPhone : « je vais pas faire sonner moi-même, je vais le
  // déléguer… compte des choses toutes façonnées ») : une réponse générale vaut pour toutes les pièces du chantier. La dictée
  // entend « faire sonner » pour « façonner » : le contexte (une question de façonnage au chantier) la corrige.
  const faconnage = changementDeFaconnage(t);
  const pieces = faconnage ? vue.donnees.filter((d) => d.nom === "faconnage") : [];
  for (const d of pieces) mods.push({ type: "donnee", cle: d.cle, valeur: faconnage!, unite: d.unite });
  // Les données du chantier dites (« la pente est à 45° », « rampant de 7 m »).
  const chantier = donneesDuChantierDites(ref, propre).donnees;
  for (const [cle, v] of Object.entries(chantier)) if (v && typeof v !== "string" && vue.donnees.some((d) => d.cle === cle || `param:${d.nom}` === cle)) mods.push({ type: "donnee", cle: vue.donnees.find((d) => `param:${d.nom}` === cle)?.cle ?? cle, valeur: v.value, unite: v.unit });
  // « Ton chantier est où ? » dit en mots simples.
  const zone = /bord de (?:la )?mer|littoral|cote|montagne|interieur des terres|dans les terres|entre les deux/.exec(t)?.[0];
  const dZone = vue.donnees.find((d) => d.nom === "zone");
  if (zone && dZone) mods.push({ type: "donnee", cle: dZone.cle, valeur: /interieur|dans les terres/.test(zone) ? "1" : zone === "entre les deux" ? "2" : "3", unite: "u" });
  // Les autres données nommées par leurs mots (« à pointe », « Ø 100 », « je plie moi-même »).
  for (const d of vue.donnees) {
    if (mods.some((m) => m.type === "donnee" && (m.cle === d.cle || m.cle === `param:${d.nom}`)) || d.nom === "zone" || (faconnage && d.nom === "faconnage")) continue;
    const lu = donneesEcrites([d.def], propre)[d.nom];
    if (lu !== undefined) {
      const [v, u] = lu.split(" ");
      mods.push({ type: "donnee", cle: d.cle, valeur: v!, unite: u ?? d.unite });
      continue;
    }
    // Greg, 23 décembre 2026 (« la petite terrasse en zinc » devenait « arêtier En zinc ») : un choix qui ne nomme qu'une
    // matière vaut pour sa donnée seulement quand la phrase nomme aussi ce dont elle parle (l'arêtier, la descente…).
    const sujet = n(d.libelle).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(?:type|nombre|longueur|largeur|quelle?|matiere|ferme|fermes|choix|tes|ton|ta)$/.test(w)).map((w) => w.replace(/s$/, ""));
    const sujetDit = sujet.some((w) => new RegExp(`\\b${w}`).test(t));
    const choix = d.choix.find((c) => c.label.length >= 4 && ` ${t} `.includes(` ${n(c.label)} `) && (sujetDit || !/\b(?:zinc|cuivre|ardoises?|tuiles?|alu|aluminium|pvc|acier|plomb|bois)\b/.test(n(c.label))));
    if (choix) mods.push({ type: "donnee", cle: d.cle, valeur: choix.value, unite: d.unite });
  }
  // « en 2e choix », « en premier choix » : la qualité nommée, le reste de son nom gardé (« Espagne 2e choix »).
  const rang = /\b(?:en\s+)?(1er|premier|2e|2eme|deuxieme|second|3e|troisieme)\s+choix\b/.exec(t);
  const qualite = vue.donnees.find((d) => d.libre && /qualite/.test(d.nom));
  if (rang && qualite && !mods.some((m) => m.type === "donnee" && m.cle === qualite.cle)) {
    const dit = /^(?:1er|premier)$/.test(rang[1]!) ? "1er choix" : /^(?:3e|troisieme)$/.test(rang[1]!) ? "3e choix" : "2e choix";
    const actuelle = qualite.valeur ?? "";
    const valeur = /\b(?:1er|2e|3e|premier|deuxieme|second) choix\b/i.test(actuelle) ? actuelle.replace(/\b(?:1er|2e|3e|premier|deuxième|deuxieme|second) choix\b/i, dit) : dit;
    const bouton = qualite.choix.find((c) => n(c.label) === n(valeur));
    mods.push({ type: "donnee", cle: qualite.cle, valeur: bouton?.value ?? valeur, unite: bouton ? qualite.unite : null });
  }
  // « finalement du 40x22 » : le format d'un élément qui en dit un.
  const format = /\b(\d{2})\s*(?:x|×|par|sur)\s*(\d{2})\b(?!\s*(?:m|cm|mm))/.exec(t);
  if (format) {
    const visant = elementVise(ref, vue, t);
    const avecFormat = vue.elements.filter((e) => /\b\d{2}\s*[x×]\s*\d{2}\b/.test(e.mots));
    const e = visant && /\b\d{2}\s*[x×]\s*\d{2}\b/.test(visant.mots) ? visant : avecFormat.length === 1 ? avecFormat[0] : undefined;
    if (e && !new RegExp(`\\b${format[1]}\\s*[x×]\\s*${format[2]}\\b`).test(e.mots)) mods.push({ type: "mots", element: e.id, mots: e.mots.replace(/\b\d{2}\s*[x×]\s*\d{2}\b/, `${format[1]}x${format[2]}`) });
  }
  // « la gouttière fait 15 m », « 60 m² d'ardoise » : la mesure d'un élément déjà dit.
  const mesure = mesureDite(t);
  if (mesure && !mods.some((m) => m.type === "donnee" && m.unite && m.valeur === mesure.quantite)) {
    const q = quantiteNommee(ref, vue, t);
    if (q && "doute" in q && mods.length === 0) return q;
    if (q && "modifications" in q) mods.push(...q.modifications);
  }
  if (mods.length > 0) return { modifications: mods };
  // Un ouvrage dit qui n'est pas encore dans la fiche (« un Velux 78x98 ») : un élément de plus.
  const w = ouvrageNomme(ref, propre);
  if (w && !vue.elements.some((e) => e.ouvrage === w.id) && !trompe) return { modifications: [{ type: "ajouter", texte: brutSans }] };
  return { doute: { question: `Je n'ai pas compris « ${propre} ». Tu peux me le dire autrement ?`, boutons: [] } };
}


/** La quantité dite pour ce qui est nommé : la mesure d'un élément, ou la quantité d'un article calculé (« Dit par toi »). */
function quantiteNommee(ref: Referential, vue: VueDeFiche, t: string): Resultat | null {
  const mesure = mesureDite(t);
  if (!mesure) return null;
  const e = elementVise(ref, vue, t);
  const cible = t.replace(/^(?:mets|met|mettre|mets moi|passe|passe a|change|corrige|plutot|il en faut|il m en faut)\s+/, "").replace(/\d+(?:[.,]\d+)?\s*/g, " ");
  const calcules = vue.articles.filter((a) => !a.element);
  const vise = mesure.unite === "u" ? ligneVisee(cible, calcules.map((a) => ({ cle: a.cle, libelle: a.libelle }))) : null;
  const article = vise && "ligne" in vise ? calcules.find((a) => a.cle === vise.ligne.cle) : undefined;
  const tete = (x: string) => n(x).split(" ").find((w) => w.length >= 3)?.replace(/s$/, "");
  const parTete = e && tete(e.mots) === tete(cible);
  if (e && uniteCompatible(e.unite, mesure.unite) && (parTete || !article)) return { modifications: [{ type: "mesure", element: e.id, quantite: mesure.quantite, unite: mesure.unite }] };
  if (article) {
    // « mets 600 crochets » sur un article vendu en boîtes : 600 crochets, jamais 600 boîtes (Greg, 14 décembre 2026).
    const contenant = /^(?:bo[iî]tes?|sacs?|rouleaux?|cartons?|paquets?|bottes?|palettes?)\b/i.test(article.unite ?? "") && !/\b(?:boites?|sacs?|rouleaux?|cartons?|paquets?|bottes?|palettes?)\b/.test(t);
    const unite = contenant ? (n(article.libelle).split(" ")[0] ?? article.unite) : article.unite;
    return { modifications: [{ type: "quantite_article", article: article.cle, quantite: mesure.quantite, unite }] };
  }
  // « mets 3 joints mousse » sur une ligne comptée en mètres : jamais 3 m à la place de 20 m ; on redemande avec l'unité.
  if (e) {
    const u = e.unite === "ml" ? "m" : (e.unite ?? "");
    return { doute: { question: `« ${e.mots} » se compte en ${u} : dis la longueur (« mets 12 ${u} de ${e.mots.toLowerCase()} »).`, boutons: [] } };
  }
  return null;
}

const inverse = (m: RegExpExecArray | null): RegExpExecArray | null => (m ? (Object.assign([m[0], m[3], m[2], m[1]], { index: m.index, input: m.input }) as unknown as RegExpExecArray) : null);

const lettres = (x: string) => x.replace(/[^\p{L}\d]/gu, "").length;
/** Le texte d'origine après ses `k` premières lettres et chiffres (sa forme sans accents en garde le même nombre). */
function apresLettres(brut: string, k: number): string {
  let i = 0;
  let vus = 0;
  while (i < brut.length && vus < k) {
    if (/[\p{L}\d]/u.test(brut[i]!)) vus++;
    i++;
  }
  return brut.slice(i).replace(/^[^\p{L}\d]+/u, "");
}
const longueurBrute = (brut: string, debutNormalise: string) => brut.length - apresLettres(brut, lettres(debutNormalise)).length;

/** Une quantité dite avec son unité (« 15 m », « 60 m² », « 3 descentes »). */
function mesureDite(t: string): { quantite: string; unite: string } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(m2|m²|metres? carres?|ml|metres? lineaires?|metres?|m)(?![\p{L}\d])/iu.exec(t);
  if (m) return { quantite: num(m[1]!), unite: /2|²|carre/.test(m[2]!) ? "m²" : "ml" };
  const p = /^(?:(?:il y a|j ai|c est|ca fait|y a|en tout|mets|met|mettre|mets moi|passe|passe a|change|corrige|il en faut|il m en faut|plutot)\s+)?(\d{1,3})\s+(?=\p{L}{3,})/u.exec(t);
  return p ? { quantite: p[1]!, unite: "u" } : null;
}

const uniteCompatible = (a: string | null, b: string) => a === null || (a === "m²" ? b === "m²" : a === "ml" || a === "m" ? b === "ml" : b === "u");

/** L'élément que les mots visent : par l'ouvrage nommé, sinon par ses mots (le nom de tête compte double). */
function elementVise(ref: Referential, vue: VueDeFiche, t: string): VueDeFiche["elements"][number] | null {
  const w = ouvrageNomme(ref, t);
  const parOuvrage = w ? vue.elements.filter((e) => e.ouvrage === w.id) : [];
  if (parOuvrage.length === 1) return parOuvrage[0]!;
  const v = ligneVisee(t.replace(/\d+(?:[.,]\d+)?\s*(?:m2|m²|ml|m|metres?)?/g, " "), (parOuvrage.length > 1 ? parOuvrage : vue.elements).map((e) => ({ cle: e.id, libelle: e.mots })));
  return v && "ligne" in v ? vue.elements.find((e) => e.id === v.ligne.cle)! : null;
}

/** « 7 m pas 5 m » : l'élément ou la donnée qui valait l'ancienne valeur prend la nouvelle. */
function remplacerUneValeur(vue: VueDeFiche, nouvelle: string, ancienne: string, unite: string | null): Resultat | null {
  const u = unite ? (/2|²/.test(unite) ? "m²" : /°|degre/.test(unite) ? "°" : "ml") : null;
  const egal = (x: string | null) => x !== null && Number(num(x)) === Number(ancienne);
  const elements = vue.elements.filter((e) => egal(e.quantite) && (u === null || uniteCompatible(e.unite, u === "°" ? "x" : u)));
  const donnees = vue.donnees.filter((d) => d.unite !== "u" && d.valeur !== null && egal(d.valeur.split(" ")[0]!) && (u === null || (u === "°" ? d.unite === "°" : d.unite === "m" || d.unite === "m2")));
  const mods: Modification[] = [
    ...elements.map((e): Modification => ({ type: "mesure", element: e.id, quantite: nouvelle, unite: e.unite })),
    ...donnees.map((d): Modification => ({ type: "donnee", cle: d.cle, valeur: nouvelle, unite: d.unite })),
  ];
  if (mods.length === 1) return { modifications: mods };
  if (mods.length === 0) return null;
  return {
    doute: {
      question: `${nouvelle.replace(".", ",")} au lieu de ${ancienne.replace(".", ",")} : pour quoi ?`,
      boutons: mods.map((m) => ({ label: m.type === "mesure" ? (vue.elements.find((e) => e.id === m.element)?.mots ?? "") : (vue.donnees.find((d) => d.cle === (m as { cle: string }).cle)?.libelle ?? ""), modifications: [m] })),
    },
  };
}

function retirer(vue: VueDeFiche, cible: string): Resultat {
  const c = cible.replace(/^(?:les?|la|l['’]|des|du|de la|de l['’]|d['’]|de|mes|ma|mon|tes|ta|ton)\s*/i, "").trim();
  const tete = (x: string) => n(x).split(" ").find((w) => w.length >= 3)?.replace(/(?:s|x)$/, "") ?? "";
  const t = tete(c);
  // Le nom de tête d'un élément (« les chatières », « la gouttière ») : l'élément et tout ce qu'il calcule.
  const parTete = vue.elements.filter((e) => tete(e.mots) === t);
  if (parTete.length === 1 && n(c).split(" ").filter((w) => w.length >= 3).length <= 2) return { modifications: [{ type: "retirer", element: parTete[0]!.id }] };
  const v = ligneVisee(c, vue.articles.map((a) => ({ cle: a.cle, libelle: a.libelle })));
  if (v && "ligne" in v) {
    // Une ligne reprise telle quelle (l'élément lui-même) : c'est l'élément qui part.
    const element = vue.articles.find((a) => a.cle === v.ligne.cle)?.element;
    return { modifications: [element ? { type: "retirer", element } : { type: "retirer_article", article: v.ligne.cle }] };
  }
  if (v && "candidats" in v) {
    return { doute: { question: `Je retire lequel ?`, boutons: v.candidats.slice(0, 4).map((a) => ({ label: a.libelle, modifications: [{ type: "retirer_article", article: a.cle }] })) } };
  }
  if (parTete.length === 1) return { modifications: [{ type: "retirer", element: parTete[0]!.id }] };
  return { doute: { question: `Je ne trouve pas « ${c} » dans ta liste. Tu peux me dire quelle ligne ?`, boutons: [] } };
}

function ajouter(ref: Referential, vue: VueDeFiche, texte: string): Resultat {
  const t = texte.replace(/^(?:aussi|en plus)\s+/i, "").trim();
  if (!t) return { doute: { question: "Tu veux ajouter quoi ?", boutons: [] } };
  const w = ouvrageNomme(ref, t);
  const m = mesureDite(n(t));
  const deja = w && !w.perLine ? vue.elements.find((e) => e.ouvrage === w.id) : undefined;
  // Une surface ou une longueur de plus sur un ouvrage déjà dit : en plus, ou à la place ? On demande (jamais deux surfaces).
  if (deja && m && deja.quantite && m.unite !== "u" && uniteCompatible(deja.unite, m.unite)) {
    const total = String(Math.round((Number(num(deja.quantite)) + Number(m.quantite)) * 100) / 100);
    const u = m.unite === "ml" ? "m" : m.unite;
    return {
      doute: {
        question: `Tu as déjà ${deja.quantite.replace(".", ",")} ${deja.unite === "ml" ? "m" : (deja.unite ?? "")} pour « ${deja.mots} » : c'est ${m.quantite.replace(".", ",")} ${u} en plus, ou à la place ?`,
        boutons: [
          { label: `En plus (${total.replace(".", ",")} ${u} en tout)`, modifications: [{ type: "mesure", element: deja.id, quantite: total, unite: m.unite }] },
          { label: `À la place (${m.quantite.replace(".", ",")} ${u})`, modifications: [{ type: "mesure", element: deja.id, quantite: m.quantite, unite: m.unite }] },
        ],
      },
    };
  }
  return { modifications: [{ type: "ajouter", texte: t }] };
}

function sansDoublon(mods: Modification[]): Modification[] {
  const vus = new Set<string>();
  return mods.filter((m) => {
    const k = JSON.stringify(m.type === "donnee" ? { t: m.type, c: m.cle } : m);
    if (vus.has(k)) return false;
    vus.add(k);
    return true;
  });
}

/**
 * « Je commande façonné » (2) ou « je façonne » (1) dit comme une réponse générale, négation comprise ; `null` sinon. La dictée
 * entend « faire sonner », « fasonner » pour « façonner ».
 */
export function changementDeFaconnage(texte: string): "1" | "2" | null {
  const t = normalizeText(texte).replace(/\bfaire? (?:sonner|sonne)\b/g, "faconner").replace(/\bfais sonner\b/g, "faconne").replace(/\bfa ?sonn?(e|er|es)\b/g, "facon$1").replace(/\bflacon\b/g, "facon");
  const verbe = "(?:faconn\\w*|pli\\w*)";
  if (new RegExp(`\\b(?:ne |n )?(?:vais |veux |peux |sais )?(?:pas|plus|jamais) (?:\\w+ ){0,2}${verbe}|\\bdelegu\\w*|\\b(?:tout|toutes?|tous)(?: \\w+){0,2} faconne\\w*|\\b(?:commande\\w*|achete\\w*|prend\\w*)(?: \\w+){0,3} (?:faconne\\w*|tout fait\\w*|toutes? faite?s?)|\\btout(?:es)? (?:fait|faite)s?\\b|\\bdeja faconne`).test(t)) return "2";
  if (new RegExp(`\\bje (?:vais |veux |les |le |la |l )?(?:les |le |la )?${verbe}(?: (?:moi meme|tout|toutes?|tous))?\\b|\\bfinalement je ${verbe}|\\bje (?:vais |veux )?(?:les |le |la )?(?:faire|fais) moi meme\\b`).test(t)) return "1";
  return null;
}
