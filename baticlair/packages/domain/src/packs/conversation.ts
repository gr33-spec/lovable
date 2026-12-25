import type { Attente, ChampDeFiche, FichePacks, ListeDePacks, OuvrageDePack, OuvrageDit, PackMetier } from "./modele.js";
import { calculerLaListe, champsManquants, champsUtiles, nomDeLOuvrage, ouvrageDuPack } from "./moteur.js";
import { type Remplissage, type RemplissageValide, choixDit, convertir, horsBornes, uniteDite, validerLeRemplissage } from "./remplir.js";
import { auPropre, avecUnite, sansAccent } from "./texte.js";

export interface QuestionDePack {
  texte: string;
  boutons: string[];
}

export interface TourDePack {
  fiche: FichePacks;
  /** Ce que Mobiiz répond : ce qu'il a noté (une ligne), puis UNE question, ou « ta liste est prête ». Écrit par le code. */
  reponse: string;
  question: QuestionDePack | null;
  liste: ListeDePacks;
  /** Ce que le garde-fou a refusé de croire (journal du banc). */
  refus: string[];
}

export const JE_NE_SAIS_PAS = "Je ne sais pas";
const NE_SAIT_PAS = /^(?:je (?:ne )?sais pas|j en sais rien|aucune idee|sais pas|je sais plus|pas sur|\?+)$/;
const OUI = /^(?:oui|ouais|yes|ok|c est (?:bien )?ca|exact|je garde|oui je garde|tout a fait|affirmatif)(?:[ ,.!].*)?$/;
const NON = /^(?:non|nan|pas du tout|non je corrige|je corrige|erreur)(?:[ ,.!].*)?$/;

/**
 * LA RÉPONSE DIRECTE, SANS IA : l'artisan touche un bouton ou répond d'un mot à la question posée. Le code suffit, et
 * l'IA n'est pas appelée. Rend null quand la phrase dit autre chose (elle part alors au remplissage).
 */
export function reponseDirecte(packs: readonly PackMetier[], fiche: FichePacks, message: string): Remplissage | null {
  const a = fiche.attente;
  if (!a) return null;
  const propre = auPropre(packs, message);
  if (a.genre === "travaux") {
    const candidats = packs.filter((p) => !a.pack || p.id === a.pack);
    for (const p of candidats) {
      const o = p.ouvrages.find((x) => sansAccent(x.libelle) === propre);
      if (o) return { ouvrages: [{ n: null, pack: p.id, ouvrage: o.id, donnees: [] }] };
    }
    return null;
  }
  const o = fiche.ouvrages.find((x) => x.n === a.n);
  const def = o && ouvrageDuPack(packs, o.pack, o.ouvrage);
  const champ = def?.champs.find((c) => c.cle === a.cle);
  if (!o || !def || !champ) return null;
  const base = { n: o.n, pack: o.pack, ouvrage: o.ouvrage };
  if (a.genre === "confirmer") {
    if (OUI.test(propre)) return { ouvrages: [{ ...base, donnees: [{ cle: `confirme:${a.cle}`, valeurs: ["oui"] }] }] };
    // Il redonne la bonne valeur au lieu de répondre oui ou non : c'est la correction.
    const corrige = nombreRepondu(champ, propre.replace(/^(?:non|nan|je corrige|non je corrige|erreur)[ ,.:!]*(?:c est |plutot |en fait )?/, ""));
    if (corrige !== null) return { ouvrages: [{ ...base, donnees: [{ cle: a.cle, valeurs: [String(corrige)] }] }] };
    if (NON.test(propre)) return { ouvrages: [{ ...base, donnees: [{ cle: `confirme:${a.cle}`, valeurs: ["non"] }] }] };
    return null;
  }
  if (NE_SAIT_PAS.test(propre)) return { ouvrages: [], neSaitPas: [{ n: o.n, cle: a.cle }] };
  if (champ.type === "choix") {
    const v = choixDit(champ, propre);
    // Une phrase longue peut dire autre chose en plus : elle part au remplissage.
    return v !== null && propre.split(" ").length <= 6 ? { ouvrages: [{ ...base, donnees: [{ cle: a.cle, valeurs: [v] }] }] } : null;
  }
  if (champ.type === "texte") {
    const t = message.trim().replace(/\s+/g, " ");
    // Une réponse courte à la question posée : ses mots sont la valeur. Une phrase longue part au remplissage.
    return t.length <= 60 && t.split(" ").length <= 6 ? { ouvrages: [{ ...base, donnees: [{ cle: a.cle, valeurs: [t] }] }] } : null;
  }
  const v = nombreRepondu(champ, propre);
  return v === null ? null : { ouvrages: [{ ...base, donnees: [{ cle: a.cle, valeurs: [String(v)] }] }] };
}

const UN = /^(?:un|une|un seul|une seule|1 seul|1 seule)(?: [a-z]+){0,2}$/;
const ZERO = /^(?:aucun|aucune|zero|non|pas d[e ]?|sans)(?: [a-z]+){0,2}$/;

/**
 * Un nombre répondu à la question posée, dans l'unité du champ : « 12 », « 12 m », « 200 litres », « 10 m² au litre »,
 * « aucun » (0), « une seule » (1). Null quand la phrase dit autre chose.
 */
function nombreRepondu(champ: ChampDeFiche, propre: string): number | null {
  if (champ.type !== "nombre") return null;
  const compte = !champ.unite || champ.unite === "u";
  if (compte && UN.test(propre)) return 1;
  if (compte && ZERO.test(propre)) return 0;
  // « 65 m2 », « 3 m3 » : le chiffre de l'unité n'est pas un second nombre.
  const m = /^(?:environ |a peu pres |dans les |c est |ca fait |il fait |elle fait |il y en a |y en a |je dirais |disons )?(\d+(?:[.,]\d+)?) ?([^0-9]*)$/.exec(propre.replace(/(?<![a-z])m ?2(?![\d,.])/g, "m²").replace(/(?<![a-z])m ?3(?![\d,.])/g, "m³"));
  if (!m) return null;
  const n = Number(m[1]!.replace(",", "."));
  const suite = m[2]!.trim();
  if (!suite) return champ.entier && !Number.isInteger(n) ? null : n;
  if (suite.split(" ").length > 4) return null;
  const mots = suite.split(" ");
  // L'unité dite : les deux premiers mots (« metres carres »), sinon le premier (« m² au litre », « kg par m3 »).
  const dite = /^(?:%|pour cent|pourcent)/.test(suite) ? "%" : (uniteDite(mots.slice(0, 2).join(" ")) ?? uniteDite(mots[0]!));
  if (dite === null) return compte || mots.length <= 2 ? (champ.entier && !Number.isInteger(n) ? null : n) : null;
  const du = (champ.unite ?? "u").toLowerCase();
  if (dite === du) return n;
  return convertir(n, dite, du) === null || !["m", "cm", "mm"].includes(du) || !["m", "cm", "mm"].includes(dite) ? null : convertir(n, dite, du);
}

/**
 * UN TOUR DE CONVERSATION. Le remplissage (de l'IA ou du code) est revalidé, posé sur la fiche, puis le CODE choisit la
 * suite : une contradiction à trancher, une valeur étonnante à confirmer, la prochaine donnée qui manque, ou la liste.
 * Une seule question à la fois. Ce qui est dit ne se redemande jamais.
 */
export function appliquerLeTour(packs: readonly PackMetier[], avant: FichePacks, message: string, remplissage: Remplissage, document?: string | null): TourDePack {
  const fiche = JSON.parse(JSON.stringify(avant)) as FichePacks;
  const notes: string[] = [];
  const confirmations = remplissage.ouvrages.flatMap((o) => o.donnees.filter((d) => d.cle.startsWith("confirme:")).map((d) => ({ n: o.n ?? 0, cle: d.cle.slice(9), oui: d.valeurs[0] === "oui" })));
  const sansConfirmation: Remplissage = { ...remplissage, ouvrages: remplissage.ouvrages.map((o) => ({ ...o, donnees: o.donnees.filter((d) => !d.cle.startsWith("confirme:")) })) };
  const valide = validerLeRemplissage(packs, fiche, document ? `${message}\n${document}` : message, sansConfirmation);
  const contradictions: Attente[] = [];
  const tranchees: string[] = [];
  let redits = 0;
  const nouveaux: number[] = [];
  const nomsNouveaux: string[] = [];

  for (const c of confirmations) {
    const o = fiche.ouvrages.find((x) => x.n === c.n);
    if (!o) continue;
    if (c.oui) {
      if (!o.confirmes.includes(c.cle)) o.confirmes.push(c.cle);
      notes.push("Je garde.");
    } else {
      delete o.donnees[c.cle];
    }
  }

  for (const n of valide.retirer) {
    const o = fiche.ouvrages.find((x) => x.n === n);
    const def = o && ouvrageDuPack(packs, o.pack, o.ouvrage);
    fiche.ouvrages = fiche.ouvrages.filter((x) => x.n !== n);
    if (def && o) notes.push(`J'enlève : ${nomDeLOuvrage(def, o).toLowerCase()}.`);
  }

  for (const v of valide.ouvrages) {
    const def = ouvrageDuPack(packs, v.pack, v.ouvrage)!;
    let o = v.n === null ? undefined : fiche.ouvrages.find((x) => x.n === v.n);
    const nouveau = !o;
    if (!o) {
      // Un ouvrage sans rien de dit et déjà noté n'est pas ajouté deux fois.
      const jumeau = fiche.ouvrages.find((x) => x.pack === v.pack && x.ouvrage === v.ouvrage && (x.nom ?? null) === v.nom);
      if (jumeau && Object.keys(v.donnees).length === 0 && v.contradictions.length === 0) continue;
      o = { n: fiche.suivant, pack: v.pack, ouvrage: v.ouvrage, ...(v.nom ? { nom: v.nom } : {}), donnees: {}, inconnus: [], confirmes: [] };
      fiche.suivant += 1;
      fiche.ouvrages.push(o);
    } else if (v.nom && !o.nom) o.nom = v.nom;
    const dits: string[] = [];
    for (const [cle, valeur] of Object.entries(v.donnees)) {
      const champ = def.champs.find((c) => c.cle === cle)!;
      const ancien = o.donnees[cle];
      tranchees.push(`${o.n}/${cle}`);
      if (ancien === valeur) redits += 1;
      if (ancien === valeur) {
        if (avant.attente?.genre === "contradiction" && avant.attente.n === o.n && avant.attente.cle === cle) dits.push(`je garde ${valeurLisible(champ, valeur)}`);
        continue;
      }
      // Un devis ou une photo qui dit autre chose que l'artisan : on ne choisit pas à sa place.
      if (document && ancien !== undefined && !message.trim().match(/\d/)) {
        delete o.donnees[cle];
        contradictions.push({ genre: "contradiction", n: o.n, cle, valeurs: [ancien, valeur] });
        continue;
      }
      o.donnees[cle] = valeur;
      o.inconnus = o.inconnus.filter((x) => x !== cle);
      o.confirmes = o.confirmes.filter((x) => x !== cle);
      dits.push(ancien === undefined ? valeurNommee(champ, valeur) : `${minuscule(champ.libelle)} ${valeurLisible(champ, ancien)} → ${valeurLisible(champ, valeur)}`);
    }
    for (const c of v.contradictions) contradictions.push({ genre: "contradiction", n: o.n, cle: c.cle, valeurs: c.valeurs });
    // Un document qui détaille le même travail en plusieurs lignes (« fenêtres en réno » annoncées, puis deux dimensions
    // sur le carnet) : un choix dit pour ce travail vaut pour la ligne de plus, si toutes les lignes déjà notées le partagent.
    if (nouveau && document) {
      const memes = avant.ouvrages.filter((x) => x.pack === o.pack && x.ouvrage === o.ouvrage);
      const reditAussi = valide.ouvrages.some((x) => x.n !== null && memes.some((m) => m.n === x.n));
      if (memes.length > 0 && reditAussi) {
        for (const champ of def.champs) {
          if (champ.type !== "choix" || o.donnees[champ.cle] !== undefined) continue;
          const valeurs = new Set(memes.map((m) => m.donnees[champ.cle]));
          const [commune] = [...valeurs];
          if (valeurs.size === 1 && commune !== undefined) {
            o.donnees[champ.cle] = commune;
            dits.push(valeurNommee(champ, commune));
          }
        }
      }
    }
    const nom = nomDeLOuvrage(def, o).toLowerCase();
    if (nouveau) {
      notes.push(`Noté : ${nom}${dits.length ? ` (${dits.join(", ")})` : ""}.`);
      nouveaux.push(notes.length - 1);
      nomsNouveaux.push(nom);
    }
    else if (dits.length) notes.push(`${dits.some((d) => d.includes("→")) ? "Je corrige" : "Noté"} pour ${nom} : ${dits.join(", ")}.`);
  }

  for (const x of valide.neSaitPas) {
    const o = fiche.ouvrages.find((y) => y.n === x.n);
    if (o && o.donnees[x.cle] === undefined && !o.inconnus.includes(x.cle)) {
      o.inconnus.push(x.cle);
      notes.push(`Pas de souci, je laisse ça ${"à préciser avec ton négoce"}.`);
    }
  }

  for (const l of valide.lignes) {
    fiche.lignes.push({ n: fiche.suivant, mots: l.mots, quantite: l.quantite, unite: l.unite });
    fiche.suivant += 1;
    notes.push(`Noté tel que tu le dis : ${l.mots}${l.quantite === null ? "" : ` (${l.quantite}${l.unite ? ` ${l.unite}` : ""})`}.`);
  }

  // Les champs devenus sans objet (le diamètre quand il n'y a plus de descente) ne restent pas en mémoire.
  for (const o of fiche.ouvrages) {
    const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
    if (!def) continue;
    const utiles = new Set(champsUtiles(def, o.donnees).map((c) => c.cle));
    o.inconnus = o.inconnus.filter((c) => utiles.has(c));
  }

  // Les contradictions attendent chacune leur tour : une seule question à la fois, aucune n'est oubliée.
  const doutes = [...(fiche.doutes ?? []), ...contradictions.flatMap((c) => (c.genre === "contradiction" ? [{ n: c.n, cle: c.cle, valeurs: c.valeurs }] : []))].filter((d) => !tranchees.includes(`${d.n}/${d.cle}`) || contradictions.some((c) => c.genre === "contradiction" && c.n === d.n && c.cle === d.cle));
  const uniques = doutes.filter((d, i) => doutes.findLastIndex((x) => x.n === d.n && x.cle === d.cle) === i && fiche.ouvrages.some((o) => o.n === d.n && !o.inconnus.includes(d.cle)));
  if (uniques.length) fiche.doutes = uniques;
  else delete fiche.doutes;
  fiche.attente = prochaineAttente(packs, fiche, uniques.map((d) => ({ genre: "contradiction" as const, ...d })), avant.attente, valide);
  const liste = calculerLaListe(packs, fiche);
  const question = fiche.attente ? questionDe(packs, fiche, fiche.attente) : null;
  // Un devis qui redit ce qui est déjà noté, ou une contradiction à trancher : ce n'est pas « rien compris ».
  if (notes.length === 0 && confirmations.length === 0 && uniques.length === 0 && redits > 0) notes.push("C'est bien ce que j'avais noté.");
  const rienCompris = notes.length === 0 && confirmations.length === 0 && uniques.length === 0;
  const dejaLa = avant.ouvrages.length + avant.lignes.length > 0;
  // Beaucoup d'ouvrages d'un coup : on ne relit pas tout, on les nomme (le détail est dans la liste).
  const longue = notes.join(" ").length > 260 && nouveaux.length > 1;
  const dites = longue ? [`Noté : ${nomsNouveaux.join(", ")}.`, ...notes.filter((_, i) => !nouveaux.includes(i))] : notes;
  const tete = rienCompris ? ((avant.attente && avant.attente.genre !== "travaux" && question) || dejaLa ? (document && dejaLa ? "Rien de nouveau dans ton document : je garde ce que j'ai noté." : question ? "Je n'ai pas saisi." : "Je n'ai pas saisi : rien n'est changé.") : "") : dites.join(" ");
  const fin = question ? question.texte : fiche.ouvrages.length + fiche.lignes.length > 0 ? phraseDeFin(liste) : "";
  return { fiche, reponse: [tete, fin].filter(Boolean).join(" "), question, liste, refus: valide.refus };
}

function phraseDeFin(liste: ListeDePacks): string {
  const n = liste.lignes.length;
  const aPreciser = liste.lignes.filter((l) => l.quantite === null).length;
  return `Ta liste est prête : ${n} ligne${n > 1 ? "s" : ""}${aPreciser ? `, dont ${aPreciser} à préciser avec ton négoce` : ""}. Tu peux encore ajouter ou corriger.`;
}

function prochaineAttente(packs: readonly PackMetier[], fiche: FichePacks, contradictions: Attente[], avant: Attente | null, valide: RemplissageValide): Attente | null {
  if (contradictions[0]) return contradictions[0];
  for (const o of fiche.ouvrages) {
    const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
    if (!def) continue;
    for (const c of champsUtiles(def, o.donnees)) {
      const v = o.donnees[c.cle];
      if (c.type === "nombre" && typeof v === "number" && horsBornes(c, v) && !o.confirmes.includes(c.cle)) return { genre: "confirmer", n: o.n, cle: c.cle, valeur: v };
    }
  }
  for (const o of fiche.ouvrages) {
    const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
    const manque = def ? champsManquants(def, o)[0] : undefined;
    if (manque) return { genre: "champ", n: o.n, cle: manque.cle };
  }
  if (fiche.ouvrages.length === 0 && fiche.lignes.length === 0) {
    const seul = packs.length === 1 ? packs[0]!.id : avant?.genre === "travaux" ? avant.pack : null;
    return { genre: "travaux", pack: seul };
  }
  void valide;
  return null;
}

/** Le texte et les boutons d'une question. Les boutons d'un choix sont ses libellés ; « Je ne sais pas » est toujours là. */
export function questionDe(packs: readonly PackMetier[], fiche: FichePacks, a: Attente): QuestionDePack {
  if (a.genre === "travaux") {
    const pack = a.pack ? packs.find((p) => p.id === a.pack) : undefined;
    if (pack) return { texte: pack.accueil, boutons: pack.ouvrages.map((o) => o.libelle) };
    return { texte: "Dis-moi ce que tu as à faire sur ce chantier, avec tes mots : je te pose ensuite les questions une par une.", boutons: [] };
  }
  const o = fiche.ouvrages.find((x) => x.n === a.n)!;
  const def = ouvrageDuPack(packs, o.pack, o.ouvrage)!;
  const champ = def.champs.find((c) => c.cle === a.cle)!;
  const plusieurs = fiche.ouvrages.filter((x) => x.pack === o.pack && x.ouvrage === o.ouvrage).length > 1 || fiche.ouvrages.length > 1;
  const pour = plusieurs ? `${nomDeLOuvrage(def, o)} : ` : "";
  if (a.genre === "contradiction") {
    return { texte: `${pour}${pour ? "tu" : "Tu"} m'as dit ${a.valeurs.map((v) => valeurLisible(champ, v)).join(" et ")} pour ${champ.libelle.toLowerCase()}. Je garde lequel ?`, boutons: a.valeurs.map((v) => valeurLisible(champ, v)) };
  }
  if (a.genre === "confirmer") {
    return { texte: `${pour}${champ.libelle} : ${valeurLisible(champ, a.valeur)}, c'est inhabituel. Tu confirmes ?`, boutons: ["Oui, je garde", "Non, je corrige"] };
  }
  return { texte: `${pour}${champ.question}`, boutons: [...(champ.type === "choix" ? (champ.choix ?? []).map((c) => c.libelle) : []), JE_NE_SAIS_PAS] };
}

/** « Zinc » → « zinc » ; « PVC », « BA13 », « 16 A » restent tels quels. */
const minuscule = (t: string): string => (/^\p{Lu}[^\p{Lu}]*$/u.test(t) ? t.toLowerCase() : /^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

function valeurLisible(champ: ChampDeFiche, v: number | string): string {
  if (typeof v === "number") return avecUnite(v, champ.unite === "l" ? "L" : champ.unite);
  const c = (champ.choix ?? []).find((x) => x.valeur === v);
  return c ? minuscule(c.libelle) : v;
}

/** La valeur avec le nom de sa donnée, pour que « Noté » se relise : « longueur 12 m », « dauphin : oui », « zinc ». */
function valeurNommee(champ: ChampDeFiche, v: number | string): string {
  if (champ.type === "choix") {
    const c = (champ.choix ?? []).find((x) => x.valeur === v);
    return c && /^(?:oui|non)$/i.test(c.libelle) ? `${minuscule(champ.libelle)} : ${c.libelle.toLowerCase()}` : valeurLisible(champ, v);
  }
  return `${minuscule(champ.libelle)} ${valeurLisible(champ, v)}`;
}

/** La réponse à une contradiction : le bouton touché (« 12 m ») ou la valeur redite. */
export function trancher(packs: readonly PackMetier[], fiche: FichePacks, message: string): Remplissage | null {
  const a = fiche.attente;
  if (a?.genre !== "contradiction") return null;
  const o = fiche.ouvrages.find((x) => x.n === a.n);
  const def = o && ouvrageDuPack(packs, o.pack, o.ouvrage);
  const champ = def?.champs.find((c) => c.cle === a.cle);
  if (!o || !champ) return null;
  const propre = auPropre(packs, message);
  const choisie = a.valeurs.find((v) => sansAccent(valeurLisible(champ, v)) === propre || (typeof v === "number" && new RegExp(`(?<![\\d.,])${String(v).replace(".", "[.,]")}(?![\\d.,])`).test(propre)) || (typeof v === "string" && choixDit({ ...champ, choix: (champ.choix ?? []).filter((c) => c.valeur === v) }, propre) === v));
  if (choisie === undefined) return null;
  return { ouvrages: [{ n: o.n, pack: o.pack, ouvrage: o.ouvrage, donnees: [{ cle: a.cle, valeurs: [String(choisie)] }] }] };
}

/** Ce que le code sait lire seul avant d'appeler l'IA : un bouton, un mot, un nombre en réponse à la question posée. */
export function lireSansIa(packs: readonly PackMetier[], fiche: FichePacks, message: string): Remplissage | null {
  return trancher(packs, fiche, message) ?? reponseDirecte(packs, fiche, message);
}

export type { OuvrageDePack, OuvrageDit };
