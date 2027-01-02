/**
 * EST-CE À MOBIIZ QU'IL PARLE ? (Greg, 27 décembre 2026, un dessin animé derrière lui : « Oh merde ! », « j'ai besoin de », « Voici
 * le contexte. » écrits comme ses messages, avec une réponse à côté.) RÈGLE CHANGÉE : avant, toute phrase française transcrite était
 * la sienne → seul ce qui parle du chantier, répond à la question posée ou s'adresse à Mobiiz passe. Le reste est ignoré sans un mot,
 * jamais affiché ; un vrai doute (une phrase entière, dite aussi fort que lui) : « C'est à moi que tu parles ? », une fois.
 * Code seul, sans dépendance. `niveau` : la force de cette voix par rapport à la sienne (1 = pareil), `null` quand on ne sait pas.
 */
export type Verdict = "oui" | "non" | "doute";
export interface Contexte {
  /** La dernière chose que Mobiiz a dite (sa question, avec ses choix). */
  question: string;
  niveau?: number | null;
  /** La même sorte de réponse courte vient déjà d'être écartée : il répète, c'est lui. */
  insiste?: boolean;
  /** Dit pendant que Mobiiz parle : seules une vraie phrase de chantier ou une réponse nette l'interrompent. */
  parDessus?: boolean;
  /** La télé (ou une autre voix) vient d'être écartée : bien plus faible que la sienne, une voix n'est pas la sienne, chantier compris. */
  fond?: boolean;
}

const plat = (x: string) =>
  x
    .toLowerCase()
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/m²/g, "m2")
    .replace(/×/g, "x")
    .replace(/[’']/g, " ")
    .replace(/[^\p{L}\p{N}%°,.]+/gu, " ")
    .replace(/[,.](?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Les mots qu'on ne dit que d'un chantier. */
const METIER =
  /(?:^| )(?:ardois\w*|tuiles?|zinc\w*|cuivre|gouttier\w*|cheneaux?|descentes?|faitag\w*|faitier\w*|aretier\w*|noues?|rives|liteaux?|contre ?liteaux?|contre ?lattes?|voliges?|(?:une|la|seule|deux) rives?|rives? (?:a|de|des) (?:gauche|droite|deux|chaque)|chevrons?|velux|abergement\w*|solins?|porte ?solins?|closoirs?|chatieres?|naissances?|dauphins?|colliers?|coudes?|cuvettes?|jambon(?:neau)?s?|crochets?|rampants?|toitures?|toits?|bac acier|joint debout|tasseaux?|bardelis|croupes?|lucarnes?|couverture en|sous ?toiture|pureau|pannes?|bandeaux?|nantaise|havraise|demi ?rondes?|developpe|dev|faconn\w*|prepatine\w*|anthra\w*|quartz|fibro\w*|fibres? ciment|placo\w*|parpaings?|carrelage|enduit|mortier|ciment|chantiers?|devis|quantitatif|negoces?|m2|metres? carres?|metres? lineaires?|ml|quantites?|materiaux?|dev)(?= |$)/;
/** Des mots du chantier qui se disent aussi ailleurs : il leur faut un nombre, un ordre, ou la question qui les attend. */
const METIER_FAIBLE =
  /(?:^| )(?:rive|bandes?|feuilles?|fenetres?|ecrans?|cheminees?|pointes?|clous?|vis|pattes?|bac|pans?|surface|longueurs?|largeur|hauteur|epaisseur|boites?|sacs?|rouleaux?|bobines?|tubes?|tuyaux?|pli\w*|bois|inox|galva\w*|plomb|alu|pvc|peinture|couleur|teinte|modele|format|choix|couverture|liste|lignes?|pieces?|cotes?|egout|pignons?|commune|pente|angles?|mastic|silicone|talons?|etain|baguettes?)(?= |$)/;
const NOMBRE = /\d|(?:^| )(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|zero|demi|une? (?:seule?|metre|cote|pan))(?= |$)/;
const UNITE = /(?:\d|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|trente|quarante|cinquante|soixante|cent) ?(?:m|metres?|cm|centimetres?|mm|millimetres?|m2|degres?|°)(?= |$)/;
const ORDRE = /(?:^| )(?:ajoutes?|rajoutes?|ajouter|enleves?|enlever|retires?|retirer|supprimes?|vires?|mets|mettre|remplaces?|changes?|changer|modifies?|corriges?|gardes?|il me faut|il faut|j ai besoin|prends|prevois|finalement|plutot|au lieu)(?= |$)/;
/** Ce qui se dit à Mobiiz, sans parler d'un matériau. */
const A_LUI =
  /(?:^| )(?:(?:donne|sors|fais|envoie|montre)(?: moi)? (?:la|ma|le|mon) (?:liste|quantitatif)|(?:tu as|t as|j ai) (?:rien |pas )?oublie|(?:arrete|stop)(?: avec| tes)? (?:tes |les )?questions|comment ca marche|(?:je m|on s) en (?:fous|fiche|fout|moque)|laisse tomber|je sais pas (?:trop )?(?:comment|par ou)|mobi+[sz]e?|tu m entends|tu m ecoutes?|tu me comprends|tu m as (?:pas )?(?:compris|entendu)|tu peux repeter|repetes?|redis(?: moi)?|calcules?|recalcules?|annules?|c est tout(?: ce que| bon)?|j ai fini|je me suis (?:trompe|plante|goure)\w*|on recommence|on repart|reviens (?:en arriere|sur)|question (?:d avant|suivante)|derniere (?:ligne|modification)|(?:pourquoi|combien|comment) (?:tu |t |il |t en )?(?:en )?(?:as|a|mets|comptes?|calcules?|y a)|envoie|bonjour mobi\w*)(?= |$)/;
const REPONSE =
  /^(?:euh |ben |bah |alors |bon |ah |mais )*(?:oui|ouais|non|nan|ok|okay|d accord|c est (?:bon|ca|parfait|note)|je (?:ne )?sais (?:pas|plus)|aucune? idee|rien|aucune?s?|tout(?:es?)?|tous|les deux|l un|l autre|(?:la|le) (?:premiere?|deuxieme|seconde?|troisieme|derniere?)|parfait|nickel|impeccable|vas y|comme d habitude|pareil|normale?|standard|protege|expose|passe|garde|je garde|je prends|j (?:en |les |l )?(?:achete|commande)|je (?:les |le |la |l |tout )?(?:achete|commande|fais|fabrique)|tout(?:es?)? (?:fait|faites?|prets?|pretes?)|moi meme|sur place|zero)(?= |$)/;
/** Une réponse entière, sans rien autour. */
const NETTE = /^(?:(?:je (?:les |la |le )?(?:prends|veux|commande|achete) tout(?:es?)? faite?s?|je (?:ne )?sais pas|comme d habitude|tout(?:es?)?|aucune?|rien|les deux|la meme(?: chose)?|pareil|(?:la|le) (?:premiere?|deuxieme|troisieme|derniere?)|je (?:les |le |la )?(?:achete|commande|fais|fabrique|prends|garde)(?: tout)?|j (?:en |les |l )?(?:achete|commande)|tout(?:es?)? (?:fait|faites?|pretes?)|moi meme|sur place) ?)+$/;
const CONFIRME = /^(?:(?:oui|ouais|non|nan|ok|okay|d accord|c est|bon|ca|rien|parfait|nickel|impeccable|note|merci|vas y|normale?|standard|protege|expose|passe|je garde|garde|zero|euh|ben|bah|alors|ah) ?)+$/;
/** « Je sais pas, faut que je retourne voir », « non c'est la même, je voulais vérifier ». */
const REPONSE_LONGUE = /^(?:euh |ben |bah )*(?:je (?:ne )?sais (?:pas|plus)|(?:ah )?non (?:c est|plutot|finalement|mets|prends))(?= |$)/;
/** Un format dit en deux nombres : « 32 22 », « 33×23 ». */
const FORMAT = /(?:^| )\d{2} ?(?:x|par|sur)? ?\d{2}(?= |$)/;
/** Dits seuls : « stop », « attends », « merci ». */
const SEUL = /^(?:(?:oui|non|ok|bon|bah|euh|voila|allez) )?(?:stop|attends?(?: attends?)*(?: stop)?|attends? (?:deux|une) secondes?|pause|continue|(?:(?:d accord|c est|tres|bien|super|parfait|nickel|impeccable|bon|ca marche|merci|beaucoup|au revoir|a plus|a bientot) ?)+)$/;
/** Ce qui se crie dans un dessin animé ou se dit à quelqu'un dans la pièce. */
const AILLEURS =
  /(?:^| )(?:merde|putain|bordel|maman|papa|cheri\w*|mon coeur|les enfants|les gars|mon amour|monsieur|madame|mesdames|messieurs|docteur|capitaine|princesse|roi|reine|dragon|monstre|police|mechants?|au secours|a l aide|bravo|youpi|hourra|super heros|a table|a taule|telespectateurs?|telespectatrices?|generique|sous titr\w*|abonnez|episode|journal|actualite|ministre|president|gouvernement|publicite|musique)(?= |$)/;
/** La question attend un nom que personne ne peut deviner (une commune, un modèle, une teinte). */
const ATTEND_UN_NOM = /\b(?:commune|ville|ou (?:se trouve|est)|quel(?:le)? (?:tuile|modele|ardoise|teinte|couleur|marque|reference|chantier)|modele|teinte|couleur|reference|nom)\b/;
/** Des mots de tous les jours : une phrase, pas un nom. */
const COURANTS = /(?:^| )(?:je|j|arrive|attends?|tu|il|elle|on|nous|vous|ils|elles|que|qui|quoi|est|es|sont|va|vas|vais|viens?|venez|voici|voila|et|mais|maintenant|avec|pas|plus|tout|tous|bien|tres|ici|la bas|encore|regarde\w*|courez|attention|vite|ton|ta|tes|mon|ma|mes|son|sa|ses|au|aux|ete|etait|avoir|faire)(?= |$)/;
const VIDES = new Set("les des une un le la de du et en ou au aux sur dans pour par que qui est sont pas plus tu te ton ta tes moi toi ce ces cet cette ca se sa son ses il elle on nous vous avec sans tout tous toute fait faire ai as a mais donc car ne si je j c d l n s m t y quel quelle combien comment veux voir bien peux dis dit bon alors chantier".split(" "));

/** « Vas-y, mets-les », « enlève-la » : la phrase est finie (vraies conversations du 27 décembre 2026 : trois secondes d'attente pour rien). */
const ORDRE_COMPLET = /(?:mets?|ajoutes?|rajoutes?|enl[èe]ves?|retires?|gardes?|prends?|laisses?|supprimes?|vires?|changes?|comptes?|oublies?|fais|prévois|donne|mets-moi|ajoute-moi)[-\s]+(?:les|le|la|en)\s*[.!?…]*\s*$/iu;
/** Il a commencé une phrase et ne l'a pas finie (« j'ai besoin de ») : la suite va avec. */
export const phraseEnSuspens = (texte: string): boolean => !ORDRE_COMPLET.test(texte) && /(?:^| )(?:de|du|des|d|a|au|aux|en|et|ou|avec|sans|pour|sur|dans|le|la|les|un|une|mon|ma|mes|par|plus|euh|besoin)$/.test(plat(texte));

/** Ce qui se dit et s'écrit autrement : « Ch'sais pas », « j'sais pas », « Demironde » (vraies conversations, 27 décembre 2026). */
export const enClair = (texte: string): string =>
  texte
    .replace(/(^|[\s,.])(?:ch['’ ]?s?ais|j['’ ]?sais|je sais) pas(?!\p{L})/giu, (_, avant: string) => `${avant}${avant === "" || avant === "." ? "Je" : "je"} ne sais pas`)
    .replace(/^sais pas(?!\p{L})/iu, "Je ne sais pas")
    .replace(/demi[ -]?rondes?/gi, "demi-ronde")
    .replace(/^demi-ronde/, "Demi-ronde");

/** Un mot qu'on ne dit pas à son téléphone (« Oh merde ! », « à table »). */
export const vientDAilleurs = (texte: string): boolean => AILLEURS.test(plat(texte));

export function pourMobiiz(texte: string, c: Contexte): Verdict {
  const t = plat(enClair(texte));
  if (!t) return "non";
  const mots = t.split(" ");
  const n = mots.length;
  const loin = c.niveau !== null && c.niveau !== undefined && c.niveau < 0.45;
  // « C'est » tout court est un bout de télé ; « c'est parfait, merci », c'est lui.
  const seul = SEUL.test(t) && !/^(?:c est|tres|bien|beaucoup| )+$/.test(t);
  if (c.fond && t === "merci") return "non";
  const metier = METIER.test(t);
  const ailleurs = AILLEURS.test(t);
  if (c.fond && loin && !c.insiste) return "non";
  // Le chantier en toutes lettres : c'est lui, même s'il a posé son téléphone plus loin.
  // Dans le bruit, le nommer ne suffit pas (« Voici une gouttière » écrit sur une émission) : un nombre, un ordre, une question, un
  // « oui » ou « non », ou l'un des choix de la question posée.
  const choix = c.question.includes("?") ? plat(c.question.slice(c.question.indexOf("?") + 1)) : "";
  const parmi = (mot: string) => mot.length > 2 && !VIDES.has(mot) && ` ${choix} `.includes(` ${mot} `);
  const affirme = NOMBRE.test(t) || ORDRE.test(t) || A_LUI.test(t) || REPONSE.test(t) || /(?:^| )(?:pourquoi|combien|j ai|je|on)(?= |$)/.test(t) || mots.some(parmi) || (c.question.includes("?") && !choix.trim());
  // Dit aussi fort que lui, c'est lui.
  const pres = c.niveau !== null && c.niveau !== undefined && c.niveau >= 0.8;
  // « Et les pointes ? », la télé allumée derrière, dit de près (27 décembre 2026) : c'est lui.
  const proche = c.niveau !== null && c.niveau !== undefined && c.niveau >= 0.6;
  if (!ailleurs && proche && ((metier && /^(?:et|avec|aussi|plutot|finalement) /.test(t) && n <= 7) || (METIER_FAIBLE.test(t) && /^(?:et|avec) (?:les?|la|des|pour) /.test(t) && n <= 5))) return "oui";
  if (metier && !ailleurs && (!c.fond || affirme || pres)) return "oui";
  if (metier && (NOMBRE.test(t) || ORDRE.test(t))) return "oui";
  if (/(?:^| )mobi+[sz]e?(?= |$)/.test(t)) return "oui";
  if (ailleurs) return "non";
  // Le reste se dit aussi à la télé : bien plus faible que sa voix, ce n'est pas lui (sauf s'il le répète).
  if (loin && !c.insiste) return "non";
  // Par-dessus sa voix, l'écho et la télé se mêlent (« Ligne de basses américaine », « Aucun point ») : rien d'approchant ne passe.
  if (c.parDessus) {
    if (c.niveau !== null && c.niveau !== undefined && c.niveau < 0.6) return "non";
    if (seul || (A_LUI.test(t) && n <= 14) || (n <= 4 && /^(?:euh |ben |bah )*(?:oui|ouais|non|nan|ok|d accord|c est (?:bon|ca|parfait))(?= |$)/.test(t))) return "oui";
    return (UNITE.test(t) || FORMAT.test(t) || METIER_FAIBLE.test(t)) && (NOMBRE.test(t) || ORDRE.test(t)) && n <= 14 ? "oui" : n <= 7 && NETTE.test(t) ? "oui" : "non";
  }
  const q = plat(c.question);
  const demande = /\?/.test(c.question);
  // « Au fait, c'est à Paimpol » : le lieu du chantier (hors du bruit).
  if ((!c.fond || pres) && n <= 7 && /(?:^|\s)(?:[Cc]['’]est|[Oo]n est|[Jj]e suis) (?:à|a|sur|en) \p{Lu}\p{L}{2,}/u.test(texte)) return "oui";
  if (A_LUI.test(t) && n <= 14) return "oui";
  // Dans le bruit, une réponse entière ou rien : « Non, tout va bien », « tout à la porte l'on sonne » venaient d'une pièce de théâtre.
  const repond = REPONSE.test(t) && (!(c.fond || (n > 4 && /^(?:tout|aucun|rien|les deux|l un|l autre)/.test(t))) || NETTE.test(t) || CONFIRME.test(t));
  if (NETTE.test(t) && /tout(?:es?)? faite?s?$/.test(t) && n <= 7) return "oui";
  if (seul || (demande && ((n <= 7 && repond) || (n <= 12 && REPONSE_LONGUE.test(t))))) return "oui";
  if ((UNITE.test(t) || FORMAT.test(t)) && n <= 14) return "oui";
  // DANS LE CALME, IL EST SEUL AVEC MOBIIZ (vraies conversations du 27 décembre 2026 : « Et les pointes. », « C'est à Lannion ? »
  // écartés) : un mot du chantier suffit, même sans nombre.
  if (!c.fond && !loin && METIER_FAIBLE.test(t) && n <= 9) return "oui";
  if (METIER_FAIBLE.test(t) && (NOMBRE.test(t) || ORDRE.test(t) || /(?:^| )(?:pourquoi|combien|autant)(?= |$)/.test(t))) return "oui";
  if (demande) {
    const attendus = new Set(q.split(" ").filter((m) => m.length > 2 && !VIDES.has(m)).map((m) => m.replace(/s$/, "")));
    // Sa propre question redite (« Le modèle ? ») n'y répond pas.
    if (/\?\s*$/.test(texte) && mots.every((m) => VIDES.has(m) || attendus.has(m.replace(/s$/, "")))) return "non";
    // Dans le bruit, un mot de la question ne suffit pas (« Un modèle courant ») : un de ses choix, oui.
    if (c.fond && choix.trim() ? n <= 9 && mots.some(parmi) : n <= 9 && !/\?\s*$/.test(texte) && mots.some((m) => attendus.has(m.replace(/s$/, "")))) return "oui";
    if (n <= 5 && NOMBRE.test(t)) return "oui";
    const nom = t.replace(/^(?:c est |ce sera |plutot )?(?:a |en |sur |du |de la )?/, "");
    if (nom && nom.split(" ").length <= (c.fond && choix.trim() ? 1 : 4) && ATTEND_UN_NOM.test(q) && !/!/.test(texte) && !COURANTS.test(nom) && !/^(?:oh|ah|eh|he|hein|ouah|wow|chut|aie)(?= |$)/.test(nom) && !phraseEnSuspens(texte)) return "oui";
  }
  if (n <= 3 || phraseEnSuspens(texte)) return "non";
  return "doute";
}

/**
 * La télé collée devant sa phrase (« Bien ostoir, et tiens-toi bien, en façade sur le bandeau. ») : les morceaux du début qui, seuls,
 * ne sont pas pour Mobiiz sont retirés ; « non », « finalement » restent.
 */
export function sansLaTele(texte: string, c: Contexte): string {
  const morceaux = texte.match(/[^.!?,]+[.!?,]*\s*/g) ?? [texte];
  let i = 0;
  while (i < morceaux.length - 1 && pourMobiiz(morceaux[i]!, c) !== "oui" && !ORDRE.test(plat(morceaux[i]!)) && !REPONSE.test(plat(morceaux[i]!))) i++;
  const reste = morceaux.slice(i).join("").trim();
  return i > 0 && pourMobiiz(reste, c) === "oui" ? reste.charAt(0).toUpperCase() + reste.slice(1) : texte;
}

/** « C'est à moi que tu parles ? » : « oui » reprend ce qu'il avait dit. */
export const estOui = (texte: string): boolean => /^(?:euh |ben |bah )*(?:oui|ouais|si|bien sur|evidemment|c est a toi|a toi)(?= |$)/.test(plat(texte)) && plat(texte).split(" ").length <= 6;
/** Sa voix, des mots illisibles : on lui fait redire, jamais un silence. */
export const PHRASE_REDIS = "Je n'ai pas bien entendu. Tu me le redis ?";
export const PHRASE_DOUTE = "C'est à moi que tu parles ?";
