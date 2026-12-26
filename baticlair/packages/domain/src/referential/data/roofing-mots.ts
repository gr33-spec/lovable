import type { MotsDuMetier } from "../mots.js";

const debut = (mots: string) => new RegExp(String.raw`^(?:(?:les?|la|l|des|du|un|une|et|avec|aussi)\s+)*(?:${mots})(?![a-z])`);

/**
 * LES MOTS DU COUVREUR ET DU ZINGUEUR (test réel de Greg, 26 décembre 2026, terrasse en zinc à joint debout). Aucun calcul ni
 * quantité ici : ce qu'on demande, et avec quels boutons. L'ordre compte : le premier qui reconnaît la ligne l'emporte.
 */
export const ROOFING_MOTS: MotsDuMetier = {
  dejaComptes: [
    {
      // « Les pattes » sur un joint debout : ses pattes fixes et coulissantes, que le calcul compte déjà.
      mots: /^(?=.*\b(?:pattes?|coulissantes?)\b)(?:(?:les?|des|mes|avec|et|aussi|toutes)\s+)*(?:pattes?|fixes?|coulissantes?|et|de|du|en|zinc|joints?|debouts?|agrafes?|fixation|bacs?|\s)+$/,
      ouvrage: "couverture-zinc-joint-debout",
      articles: [
        { nom: /^pattes fixes/, court: "fixes" },
        { nom: /^pattes coulissantes/, court: "coulissantes" },
      ],
      phrase: "Les pattes de joint debout sont déjà comptées",
    },
  ],
  pieces: [
    {
      mots: debut("habillages?"),
      sauf: /\b(?:interieur|fenetre|velux|cheminee|souche|lucarne|jouees?|bandeau)\b/,
      cle: "matiere habillage",
      question: "Habillage de rive : en quelle matière ?",
      matieres: [
        { label: "Zinc", re: /\bzinc\b/, calculee: true },
        { label: "PVC", re: /\bpvc\b/ },
        { label: "Alu", re: /\balu(?:minium)?\b/ },
        { label: "Cuivre", re: /\bcuivre\b/, calculee: true },
      ],
      longueur: (nom) => `${nom} : combien de mètres ?`,
    },
  ],
  ambigus: [
    {
      mots: /^(?:(?:les?|des|mes|et|avec)\s+)*pattes?(?:\s+de\s+fixation)?$/,
      question: "Tu parles de quelles pattes ?",
      choix: [
        { label: "Pattes de joint debout", valeur: "Pattes fixes et coulissantes de joint debout" },
        { label: "Pattes de gouttière", valeur: "Pattes à souder pour gouttière" },
        { label: "Pattes à tasseau", valeur: "Pattes de tasseau zinc" },
      ],
    },
    {
      mots: /^(?:(?:les?|des|mes|et|avec)\s+)*crochets?$/,
      question: "Tu parles de quels crochets ?",
      choix: [
        { label: "Crochets d'ardoise", valeur: "Crochets d'ardoise" },
        { label: "Crochets de gouttière", valeur: "Crochets de gouttière" },
      ],
    },
    {
      mots: /^(?:(?:les?|des|mes|et|avec)\s+)*bandes?(?:\s+(?:de\s+|en\s+)?zinc)?$/,
      question: "Tu parles de quelles bandes ?",
      choix: [
        { label: "Bandes de rive", valeur: "Bandes de rive zinc" },
        { label: "Bandes d'égout", valeur: "Bandes d'égout zinc" },
        { label: "Bandes porte-solin", valeur: "Bandes porte-solin" },
      ],
    },
  ],
  articles: [
    { mots: debut("crochets? (?:de |pour )?(?:la )?gouttieres?"), unite: "u", question: "Combien de crochets de gouttière ?" },
    { mots: debut("noquets?"), unite: "u", question: "Combien de noquets ?" },
    { mots: debut("besaces?"), unite: "u", question: "Combien de besaces ?" },
    { mots: debut("moignons?"), unite: "u", question: "Combien de moignons ?" },
    { mots: debut("naissances?"), unite: "u", question: "Combien de naissances ?" },
    { mots: debut("crapaudines?"), unite: "u", question: "Combien de crapaudines ?" },
    { mots: debut("dauphins?"), unite: "u", question: "Combien de dauphins ?" },
    { mots: debut("cuvettes?|jambons?"), unite: "u", question: "Combien de cuvettes ?" },
    { mots: debut("boites? a eau"), unite: "u", question: "Combien de boîtes à eau ?" },
    { mots: debut("colliers?"), unite: "u", question: "Combien de colliers ?" },
    { mots: debut("(?:jeux? de )?coudes?"), unite: "u", question: "Combien de coudes ?" },
    { mots: debut("talons?|fonds?(?: de gouttiere)?"), unite: "u", question: "Combien de talons de gouttière ?" },
    { mots: debut("equerres?|angles? de gouttiere"), unite: "u", question: "Combien d'équerres de gouttière ?" },
    { mots: debut("coulisseaux?"), unite: "u", question: "Combien de coulisseaux ?" },
    { mots: debut("chatieres?"), unite: "u", question: "Combien de chatières ?" },
    { mots: debut("tabatieres?"), unite: "u", question: "Combien de tabatières ?" },
    { mots: debut("gargouilles?"), unite: "u", question: "Combien de gargouilles ?" },
    { mots: debut("platines?"), unite: "u", question: "Combien de platines ?" },
    { mots: debut("chapeaux?"), unite: "u", question: "Combien de chapeaux ?" },
    { mots: debut("frontons?|abouts?"), unite: "u", question: "Combien d'abouts de faîtage ?" },
    { mots: debut("pattes?"), unite: "u", question: "Combien de pattes ?", pieceAPart: true },
    { mots: debut("solins?|bandes? (?:de )?solins?|(?:bandes? )?portes? solins?"), unite: "ml", question: "Combien de mètres de solin ?" },
    { mots: debut("couvres? joints?"), unite: "ml", question: "Combien de mètres de couvre-joints ?" },
    { mots: debut("closoirs?"), unite: "ml", question: "Combien de mètres de closoir ?" },
    { mots: debut("cheneaux?"), unite: "ml", question: "Combien de mètres de chéneau ?" },
    { mots: debut("bandes? (?:de )?rives?"), unite: "ml", question: "Combien de mètres de bande de rive ?" },
    { mots: debut("bandes? d egouts?"), unite: "ml", question: "Combien de mètres de bande d'égout ?" },
    { mots: debut("planches? de rives?"), unite: "ml", question: "Combien de mètres de planche de rive ?", pieceAPart: true },
    { mots: debut("bavettes?"), unite: "ml", question: "Combien de mètres de bavette ?" },
    { mots: debut("larmiers?"), unite: "ml", question: "Combien de mètres de larmier ?" },
    { mots: debut("couvertines?"), unite: "ml", question: "Combien de mètres de couvertine ?" },
    { mots: debut("membrons?"), unite: "ml", question: "Combien de mètres de membron ?" },
    { mots: debut("bandeaux?"), unite: "ml", question: "Combien de mètres de bandeau ?" },
    { mots: debut("tasseaux?"), unite: "ml", question: "Combien de mètres de tasseaux ?" },
    { mots: debut("contres? (?:liteaux?|lattes?)"), unite: "ml", question: "Combien de mètres de contre-liteaux ?" },
    { mots: debut("liteaux?|lattes?"), unite: "ml", question: "Combien de mètres de liteaux ?" },
    { mots: debut("faitieres?"), unite: "ml", question: "Combien de mètres de faîtage ?" },
    { mots: debut("aretiers?"), unite: "ml", question: "Combien de mètres d'arêtiers ?" },
    { mots: debut("noues?"), unite: "ml", question: "Combien de mètres de noue ?" },
    { mots: debut("voliges?"), unite: "m²", question: "Combien de m² de volige ?" },
    { mots: debut("ecrans?|films? sous toiture"), unite: "m²", question: "Combien de m² d'écran ?" },
    { mots: debut("releves?"), unite: "ml", question: "Combien de mètres de relevé ?" },
    { mots: debut("clous?"), unite: "boîtes", question: "Combien de boîtes de clous ?" },
    { mots: debut("pointes?"), unite: "boîtes", question: "Combien de boîtes de pointes ?", saLigne: true },
    { mots: debut("vis"), unite: "boîtes", question: "Combien de boîtes de vis ?" },
    { mots: debut("etains?|soudures?|baguettes?(?: d etain)?"), unite: "baguettes", question: "Combien de baguettes d'étain ?" },
    { mots: debut("mastics?|silicones?"), unite: "cartouches", question: "Combien de cartouches de mastic ?" },
    { mots: debut("nattes?"), unite: "m²", question: "Combien de m² de natte ?" },
  ],
  aPart: "pointes?|pattes?|habillages?|bandes? (?:de )?rives?|bandes? portes?[- ]solins?|noquets?|crapaudines?|moignons?|besaces?",
  accessoires: [{ mots: /^(?:(?:les?|la|des|une?|et|avec|\d+)\s+)*(?:talons?|fonds?|naissances?|crochets?|angles?|equerres?|jonctions?|etriers?|supports?|coulisseaux?|crapaudines?)\s+(?:de\s+|pour\s+)?(?:la\s+)?gouttieres?\b/, ouvrage: /^goutti/ }],
  malEntendus: [
    [/\bmembranes?(?=\s+(?:de\s+)?(?:brisis|zinc|terrasson))/giu, "membron"],
    [/\b(?:nok[eé]ts?|noqu[eé](?:s|ts?|es?)?|noquais?)(?!\p{L})/giu, "noquets"],
    [/\bcrapo(?:t|d)ines?(?!\p{L})/giu, "crapaudine"],
    [/\bcrapaud[\s-]+ines?(?!\p{L})/giu, "crapaudine"],
    [/\bclosoires?(?!\p{L})/giu, "closoir"],
    [/\b(?:bessaces?|bézaces?|bezaces?)(?!\p{L})/giu, "besace"],
    [/\bmoig?nions?(?!\p{L})/giu, "moignon"],
    [/\bcoulissots?(?!\p{L})/giu, "coulisseaux"],
    [/\bcouvres?[\s-]+joints?(?!\p{L})/giu, "couvre-joints"],
  ],
};
