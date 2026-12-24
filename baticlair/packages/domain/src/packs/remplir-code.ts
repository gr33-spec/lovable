import type { ChampDeFiche, FichePacks, OuvrageDePack, OuvrageDit, PackMetier } from "./modele.js";
import { champsUtiles, ouvrageDuPack } from "./moteur.js";
import { type Remplissage, convertir, horsBornes, uniteDite } from "./remplir.js";
import { auPropre, motifDe, sansAccent } from "./texte.js";

/**
 * LA LECTURE SANS IA : quand l'IA est éteinte, en panne ou au-delà du plafond, le code lit la phrase avec les mots des
 * packs. Il comprend moins bien qu'elle mais reste PRUDENT : une mesure ne va à une donnée que si un mot du pack la
 * désigne, ou si elle ne peut aller nulle part ailleurs. Ce qu'il ne lit pas sûrement se redemande ; rien n'est deviné.
 */
export function remplirParLeCode(packs: readonly PackMetier[], fiche: FichePacks, message: string): Remplissage {
  const propre = auPropre(packs, message);
  const tous = ouvragesDits(packs, fiche, propre);
  const retirer: number[] = [];
  const vus = tous.filter((v) => {
    // « enlève la descente », ou « pas de lavabos finalement, enlève-les ».
    const suite = propre.slice(v.fin).split(/[.;\n]/)[0]!;
    const apres = /(?<![a-z])(?:pas|plus) d[e ] ?$/.test(propre.slice(0, v.debut)) && /(?<![a-z])(?:enleve|retire|supprime|vire|annule|oublie)/.test(suite);
    if (!RETRAIT.test(propre.slice(0, v.debut)) && !apres) return true;
    for (const o of fiche.ouvrages) if (o.pack === v.pack.id && o.ouvrage === v.def.id && !retirer.includes(o.n)) retirer.push(o.n);
    return false;
  });
  const attendu = fiche.attente && fiche.attente.genre !== "travaux" ? fiche.attente : null;

  // Aucun ouvrage nommé : la phrase complète ou corrige l'ouvrage en cours (la question posée, ou le seul de la fiche).
  if (vus.length === 0) {
    if (retirer.length > 0) return { ouvrages: [], retirer, lignes: [] };
    const pourTous = /(?<![a-z])(?:tout|tous|toutes|partout|l ensemble|chaque)(?![a-z])/.test(propre);
    const cibles = attendu ? fiche.ouvrages.filter((o) => o.n === attendu.n) : fiche.ouvrages.length === 1 ? fiche.ouvrages : [];
    const ouvrages: Remplissage["ouvrages"] = [];
    for (const o of pourTous ? fiche.ouvrages : cibles) {
      const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
      if (!def) continue;
      const lues = donneesDuMorceau(def, propre, o, attendu?.n === o.n ? attendu.cle : null);
      const gardees = pourTous && !cibles.includes(o) ? lues.filter((d) => d.cle === "marge") : lues;
      if (gardees.length > 0) ouvrages.push({ n: o.n, pack: o.pack, ouvrage: o.ouvrage, donnees: gardees });
    }
    return { ouvrages, lignes: [] };
  }

  const autre = /(?<![a-z])(?:autre|deuxieme|second|seconde)(?![a-z])/.test(propre);
  const enPlus = /(?<![a-z])(?:ajoute[srz]?|rajoute[srz]?|en plus|aussi|encore|et puis)(?![a-z])/.test(propre);
  const debuts = vus.map((v, i) => (i === 0 ? 0 : debutDuMorceau(propre, vus[i - 1]!.fin, v.debut)));
  const ouvrages: (Remplissage["ouvrages"][number] & { def: OuvrageDePack })[] = [];
  for (const [i, v] of vus.entries()) {
    const morceau = propre.slice(debuts[i]!, debuts[i + 1] ?? propre.length);
    const existant = autre ? undefined : celuiDeLaFiche(fiche, v, attendu?.n ?? null);
    const donnees = donneesDuMorceau(v.def, morceau, existant ?? null, existant && attendu?.n === existant.n ? attendu.cle : null);
    // Le même ouvrage nommé deux fois dans la phrase : une seule entrée, sauf si les valeurs se contredisent (deux ouvrages).
    const meme = ouvrages.findLast((o) => o.def === v.def);
    if (meme && !donnees.some((d) => meme.donnees.some((m) => m.cle === d.cle && m.valeurs.join() !== d.valeurs.join()))) {
      for (const d of donnees) if (!meme.donnees.some((m) => m.cle === d.cle)) meme.donnees.push(d);
      continue;
    }
    // « ajoute aussi 4 disjoncteurs 20 A » quand 9 de 16 A sont notés : un ouvrage de plus, pas une correction.
    const contredit = !!existant && donnees.some((d) => existant.donnees[d.cle] !== undefined && d.valeurs.length === 1 && String(existant.donnees[d.cle]) !== d.valeurs[0]);
    ouvrages.push({ n: meme || (enPlus && contredit) ? null : (existant?.n ?? null), pack: v.pack.id, ouvrage: v.def.id, donnees: enPlus && contredit ? donneesDuMorceau(v.def, morceau, null, null) : donnees, def: v.def });
  }
  // « …, tout en dépose totale », « le tout avec 10 % de chute » : ce qui suit « tout » vaut pour chaque ouvrage de la phrase.
  const tout = /(?<![a-z])(?:tout|tous|toutes|partout)(?![a-z])/.exec(propre);
  if (tout) {
    const fin = propre.slice(tout.index);
    for (const o of ouvrages) for (const d of donneesDuMorceau(o.def, fin, null, null)) if (d.valeurs.length === 1 && !o.donnees.some((x) => x.cle === d.cle)) o.donnees.push(d);
  }
  return { ouvrages: ouvrages.map(({ def: _def, ...o }) => o), ...(retirer.length ? { retirer } : {}), lignes: [] };
}

interface Vu {
  pack: PackMetier;
  def: OuvrageDePack;
  debut: number;
  fin: number;
}

/** « enlève la descente », « laisse tomber le solin », « plus de noue » : juste avant le mot de l'ouvrage. */
const RETRAIT = /(?<![a-z])(?:enleve[srz]?|retire[srz]?|supprime[srz]?|vire[srz]?|annule[srz]?|oublie[srz]?|laisse tomber|pas besoin d[e ]|plus besoin d[e ]|finalement pas d[e ]|plus d[e ]) ?(?:moi )?(?:(?:le|la|les|l|du|des|de la|de l|ce|cette|ces|mon|ma|mes) )?$/;
/** « sur le chevronnage », « sous la gouttière », « entre chevrons » : le mot dit un support, pas un ouvrage à compter. */
const SUPPORT = /(?<![a-z])(?:sur|sous|contre|sans|entre) (?:(?:le|la|les|l|un|une|du|des|de la|de l|mon|ma|mes|chaque) )?$/;

const motsDuChamp = (c: ChampDeFiche): string[] => [...(c.mots ?? []), ...(c.choix ?? []).flatMap((x) => [x.libelle, ...x.mots])];

/**
 * Le mot trouvé fait partie d'un mot que l'ouvrage en cours connaît déjà (« rive » dans « cornière de rive » d'un plafond),
 * ou c'est le même mot dans un autre métier (« cloison » d'un bloc-porte n'ouvre pas une cloison de plaquiste).
 */
function dansUnMotDe(courant: Vu["def"], autrePack: boolean, propre: string, v: Vu): boolean {
  for (const mot of courant.champs.flatMap(motsDuChamp)) {
    for (const r of propre.matchAll(motifDe(mot, "g"))) {
      const [d, f] = [r.index, r.index + r[0].length];
      if (d <= v.debut && f > v.debut && (autrePack ? f >= v.fin || d === v.debut : f >= v.fin && f - d > v.fin - v.debut)) return true;
    }
  }
  return false;
}

/** Les ouvrages nommés dans la phrase, à chaque fois qu'ils le sont, dans l'ordre ; à la même place, le mot le plus long l'emporte. */
function ouvragesDits(packs: readonly PackMetier[], fiche: FichePacks, propre: string): Vu[] {
  const tous: Vu[] = [];
  for (const pack of packs) {
    for (const def of pack.ouvrages) {
      for (const mot of def.mots) for (const r of propre.matchAll(motifDe(mot, "g"))) tous.push({ pack, def, debut: r.index, fin: r.index + r[0].length });
    }
  }
  const gardes: Vu[] = [];
  for (const v of [...tous].sort((a, b) => b.fin - b.debut - (a.fin - a.debut))) if (!gardes.some((g) => v.debut < g.fin && g.debut < v.fin)) gardes.push(v);
  gardes.sort((a, b) => a.debut - b.debut);
  const a = fiche.attente && fiche.attente.genre !== "travaux" ? fiche.ouvrages.find((o) => o.n === (fiche.attente as { n: number }).n) : undefined;
  let courants = (a ? [a] : fiche.ouvrages).flatMap((o) => { const d = ouvrageDuPack(packs, o.pack, o.ouvrage); return d ? [{ def: d, pack: o.pack }] : []; });
  const vus: Vu[] = [];
  for (const v of gardes) {
    if (SUPPORT.test(propre.slice(0, v.debut))) continue;
    if (courants.some((c) => c.def !== v.def && dansUnMotDe(c.def, c.pack !== v.pack.id, propre, v))) continue;
    vus.push(v);
    courants = [{ def: v.def, pack: v.pack.id }];
  }
  return vus;
}

const NOMBRE = String.raw`\d+(?:[.,]\d+)?`;
const UNITE = String.raw`m2|m²|m3|m³|metres? carres?|metres? cubes?|ml|metres? lineaires?|metres?|cm|centimetres?|mm|millimetres?|litres?|kilos?|kg|%|pour cent|pourcent|m|l`;

/** Où commence ce qui est dit d'un ouvrage : après la dernière coupure qui le précède, sinon au nombre collé devant lui. */
function debutDuMorceau(propre: string, apres: number, debut: number): number {
  const entre = propre.slice(apres, debut);
  let coupe = -1;
  for (const r of entre.matchAll(/[,;.\n](?!\d)| et | plus | puis | ainsi que | avec /g)) coupe = r.index + r[0].length;
  if (coupe >= 0) return apres + coupe;
  const colle = new RegExp(`(?:${NOMBRE} ?(?:${UNITE})? ?(?:de |d |en )?(?:(?:x|par|sur) )?)+$`).exec(entre);
  return colle ? apres + colle.index : debut;
}

/** L'ouvrage de la fiche dont parle la phrase : le seul de ce genre, sinon celui de la question posée, sinon le dernier noté. */
function celuiDeLaFiche(fiche: FichePacks, v: Vu, attendu: number | null): OuvrageDit | undefined {
  const memes = fiche.ouvrages.filter((o) => o.pack === v.pack.id && o.ouvrage === v.def.id);
  return memes.find((o) => o.n === attendu) ?? memes[memes.length - 1];
}

interface Mesure {
  valeur: number;
  unite: string | null;
  debut: number;
  fin: number;
}

const uniteLue = (u: string | undefined): string | null => (!u ? null : /^(?:%|pour ?cent)$/.test(u) ? "%" : uniteDite(u));
const famille = (u: string | null | undefined): string => (!u || u === "u" ? "u" : ["m", "cm", "mm"].includes(u) ? "longueur" : u.toLowerCase());

/** La valeur dans l'unité du champ ; null quand les unités ne vont pas ensemble. Un nombre nu est pris dans l'unité du champ. */
function enUniteDuChamp(n: number, unite: string | null, c: ChampDeFiche): number | null {
  if (unite === null) return n;
  if (famille(unite) !== famille(c.unite)) return null;
  return famille(unite) === "longueur" ? convertir(n, unite, c.unite) : n;
}

const GENERIQUES = new Set(["oui", "non", "avec", "sans", "pas de", "aucun", "aucune"]);
const CORRECTION = /(?<![a-z])(?:non|pardon|plutot|attends?|finalement|je me trompe|je me suis trompe|rectification|en fait|enfin|erreur)(?![a-z])/;
const blanc = (t: string, debut: number, fin: number): string => t.slice(0, debut) + " ".repeat(fin - debut) + t.slice(fin);

function donneesDuMorceau(def: OuvrageDePack, morceau: string, existant: OuvrageDit | null, attendue: string | null): Remplissage["ouvrages"][number]["donnees"] {
  const deja = existant?.donnees ?? {};
  const lues: Record<string, string[]> = {};
  const vues = (): Record<string, number | string> => {
    const d: Record<string, number | string> = { ...deja };
    for (const [cle, vs] of Object.entries(lues)) {
      const c = def.champs.find((x) => x.cle === cle);
      if (vs.length === 1) d[cle] = c?.type === "nombre" ? Number(vs[0]) : vs[0]!;
    }
    return d;
  };
  let reste = morceau;

  // Deux passes : un choix lu peut ouvrir une donnée qui ne se pose que dans ce cas.
  for (let passe = 0; passe < 3; passe++) {
    const champs = champsUtiles(def, vues()).filter((c) => lues[c.cle] === undefined);
    reste = lireLesChoix(champs, reste, lues);
    reste = lireLesTextes(def, champs, reste, lues);
    reste = lireLesNombres(champs, reste, lues, deja, attendue);
  }
  return Object.entries(lues).map(([cle, valeurs]) => ({ cle, valeurs }));
}

function lireLesChoix(champs: ChampDeFiche[], texte: string, lues: Record<string, string[]>): string {
  const reste = texte;
  const blancs: [number, number][] = [];
  const avecUnite = new RegExp(`${NOMBRE} ?(?:${UNITE})(?![a-z0-9])`, "g");
  for (const c of champs.filter((x) => x.type === "choix")) {
    // Un nombre suivi de son unité est une mesure, jamais un choix (« gouttière de 25 m » n'est pas un développé de 25),
    // sauf quand le choix se dit avec un vrai mot (« plaque de 3 m », « pots de 5 l »).
    const sansMesures = reste.replace(avecUnite, (m) => " ".repeat(m.length));
    const trouves: { valeur: string; debut: number; fin: number; poids: number }[] = [];
    for (const x of c.choix ?? []) {
      for (const mot of [x.libelle, ...x.mots]) {
        const m = sansAccent(mot);
        const porteUnite = /[a-z]{3}/.test(m);
        const r = motifDe(m).exec(porteUnite ? reste : sansMesures);
        if (!r) continue;
        // « sans », « pas de », « avec » ne disent rien seuls : il faut le mot de la donnée juste derrière (« sans dauphin »).
        if (GENERIQUES.has(m)) {
          if (m === "oui" || m === "non") continue;
          const suite = reste.slice(r.index + r[0].length, r.index + r[0].length + 40).split(/[,;.\n]/)[0]!;
          const noms = [...(c.mots ?? []), ...c.libelle.split(/[^\p{L}]+/u).filter((w) => w.length > 3)];
          if (!noms.some((n) => new RegExp(`^ ?(?:(?:de|d|la|le|les|l|un|une|du|des) )*${sansAccent(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(suite))) continue;
        }
        trouves.push({ valeur: x.valeur, debut: r.index, fin: r.index + r[0].length, poids: m.length });
      }
    }
    if (trouves.length === 0) continue;
    const valeurs = [...new Set(trouves.map((t) => t.valeur))];
    let garde = valeurs.length === 1 ? trouves[0]! : null;
    if (!garde) {
      // « zinc naturel » et « zinc » dits ensemble : le mot dit le plus long l'emporte ; à égalité, on ne tranche pas.
      const tries = [...trouves].sort((a, b) => b.poids - a.poids);
      const second = tries.find((t) => t.valeur !== tries[0]!.valeur)!;
      if (tries[0]!.poids > second.poids && second.debut >= tries[0]!.debut && second.fin <= tries[0]!.fin) garde = tries[0]!;
      else if (new RegExp(`(?<![a-z])ou(?![a-z])`).test(reste.slice(Math.min(tries[0]!.fin, second.fin), Math.max(tries[0]!.debut, second.debut)))) {
        lues[c.cle] = [tries[0]!.valeur, second.valeur].sort((a, b) => trouves.find((t) => t.valeur === a)!.debut - trouves.find((t) => t.valeur === b)!.debut);
        continue;
      } else if (CORRECTION.test(reste.slice(Math.min(tries[0]!.fin, second.fin), Math.max(tries[0]!.debut, second.debut)))) garde = tries[0]!.debut > second.debut ? tries[0]! : second;
      else if (tries[0]!.poids > second.poids) garde = tries[0]!;
    }
    if (!garde) continue;
    lues[c.cle] = [garde.valeur];
    const long = trouves.filter((t) => t.valeur === garde.valeur).sort((a, b) => b.poids - a.poids)[0]!;
    // Le nombre d'un choix (« de 25 », « plaque de 3 m ») ne sert pas une deuxième fois comme mesure.
    if (/\d/.test(reste.slice(long.debut, long.fin))) blancs.push([long.debut, long.fin]);
  }
  return blancs.reduce((t, [d, f]) => blanc(t, d, f), reste);
}

const DIMENSIONS = new RegExp(`${NOMBRE}(?: ?[x×*/] ?${NOMBRE})+`, "g");

/** Une section ou une teinte gardée telle quelle : seulement quand le mot de la donnée est collé devant (« section 63x75 »). */
function lireLesTextes(def: OuvrageDePack, champs: ChampDeFiche[], texte: string, lues: Record<string, string[]>): string {
  let reste = texte;
  const textes = champs.filter((c) => c.type === "texte");
  for (const c of textes) {
    for (const r of reste.matchAll(DIMENSIONS)) {
      const avant = reste.slice(Math.max(0, r.index - 30), r.index);
      const nomme = (c.mots ?? []).some((m) => new RegExp(`(?<![a-z])${sansAccent(m).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s? ?(?:de |d |en |: ?)?$`).test(avant));
      const seul = textes.length === 1 && !def.champs.some((x) => x.unite === "m2") && !new RegExp(`^ ?(?:${UNITE})(?![a-z0-9])`).test(reste.slice(r.index + r[0].length));
      if (!nomme && !seul) continue;
      lues[c.cle] = [r[0].replace(/ ?[x×*/] ?/g, " × ")];
      reste = blanc(reste, r.index, r.index + r[0].length);
      break;
    }
  }
  return reste;
}

function lireLesNombres(champs: ChampDeFiche[], texte: string, lues: Record<string, string[]>, deja: Record<string, number | string>, attendue: string | null): string {
  let reste = texte;
  const nombres = champs.filter((c) => c.type === "nombre");
  const libre = (cle: string): ChampDeFiche | undefined => nombres.find((c) => c.cle === cle && lues[c.cle] === undefined);

  // « 2 pans de 9 x 4,50 », « 4 par 2,5 » : une surface, calculée par le code. Jamais quand la surface est dite à côté.
  const surface = nombres.find((c) => c.unite === "m2" && lues[c.cle] === undefined && !(c.mots ?? []).some((m) => /rouleau|paquet|sac|colis|pot|litre/.test(m)));
  const produit = new RegExp(`(?:(\\d+) ?(?:pans?|fois|murs?|faces?|cotes?) (?:de )?)?(${NOMBRE}) ?(m|metres?|cm|mm)? ?(?:par|x|×|sur) ?(${NOMBRE}) ?(m|metres?|cm|mm)?(?![a-z0-9²])`);
  const p = produit.exec(reste);
  if (p) {
    const [ua, ub] = [uniteLue(p[3]) ?? uniteLue(p[5]), uniteLue(p[5]) ?? uniteLue(p[3])];
    const enM = (n: string, u: string | null): number | null => convertir(Number(n.replace(",", ".")), u ?? "m", "m");
    const paire = (["largeur", "hauteur"].every(libre) ? ["largeur", "hauteur"] : ["longueur", "largeur"].every(libre) ? ["longueur", "largeur"] : ["longueur", "hauteur"].every(libre) ? ["longueur", "hauteur"] : null) as [string, string] | null;
    const surfaceDite = new RegExp(`\\d ?(?:m2|m²|metres? carres?)(?![a-z0-9])`).test(reste);
    if (paire && !p[1]) {
      const [a, b] = [enUniteDuChamp(Number(p[2]!.replace(",", ".")), ua, libre(paire[0])!), enUniteDuChamp(Number(p[4]!.replace(",", ".")), ub, libre(paire[1])!)];
      // Deux cotes sans unité ne sont prises que si elles tiennent dans les bornes de la donnée (120 par 135, en cm).
      const sures = ua !== null || (a !== null && b !== null && [libre(paire[0])!, libre(paire[1])!].every((c) => c.min !== undefined && c.max !== undefined) && !horsBornes(libre(paire[0])!, a) && !horsBornes(libre(paire[1])!, b));
      if (a !== null && b !== null && sures) {
        lues[paire[0]] = [String(a)];
        lues[paire[1]] = [String(b)];
        reste = blanc(reste, p.index, p.index + p[0].length);
      }
    } else if (surface && !surfaceDite && enM(p[2]!, ua) !== null && enM(p[4]!, ub) !== null) {
      lues[surface.cle] = [`${p[1] ? `${p[1]}*` : ""}${enM(p[2]!, ua)}*${enM(p[4]!, ub)}`];
      reste = blanc(reste, p.index, p.index + p[0].length);
    }
  }

  // « Fenêtre PVC 120x135 : 3 » : le compte en fin de ligne d'un document.
  const compte = libre("nombre") ?? libre("quantite");
  if (compte) {
    const r = /[:=] ?(\d+) ?(?:u|unites?|pieces?|pcs?)?[ .]*$/m.exec(reste);
    if (r) {
      lues[compte.cle] = [r[1]!];
      reste = blanc(reste, r.index, r.index + r[0].length);
    }
  }

  const mesures: Mesure[] = [...reste.matchAll(new RegExp(`(?<![a-z0-9.,])(${NOMBRE}) ?(${UNITE})?(?![a-z0-9])`, "g"))].map((m) => ({ valeur: Number(m[1]!.replace(",", ".")), unite: uniteLue(m[2]), debut: m.index, fin: m.index + m[0].length }));
  const poses: { mesure: Mesure; champ: ChampDeFiche }[] = [];
  const sansChamp: Mesure[] = [];
  const consommees: Mesure[] = [];
  for (const [i, mes] of mesures.entries()) {
    const avant = reste.slice(mesures[i - 1]?.fin ?? 0, mes.debut);
    const apres = reste.slice(mes.fin, mesures[i + 1]?.debut ?? reste.length).split(/[,;.\n]/)[0]!;
    const possibles = nombres.filter((c) => (mes.unite === null ? true : famille(mes.unite) === famille(c.unite)) && (!c.entier || Number.isInteger(mes.valeur)));
    // Une correction dans la phrase (« 12 m… non attends, 14 m ») : la dernière valeur remplace ; « 25 ou 33 » : les deux.
    const precedent = poses[poses.length - 1];
    const designe = nomme(possibles, avant, apres, mes);
    if (precedent && precedent.mesure === mesures[i - 1] && possibles.includes(precedent.champ) && (designe === undefined || designe === precedent.champ)) {
      const v = enUniteDuChamp(mes.valeur, mes.unite ?? precedent.mesure.unite, precedent.champ);
      if (v !== null && CORRECTION.test(avant)) {
        lues[precedent.champ.cle] = [String(v)];
        poses.push({ mesure: mes, champ: precedent.champ });
        consommees.push(mes);
        continue;
      }
      if (v !== null && /^ ?(?:ou|ou bien|voire) ?$/.test(avant)) {
        if (!lues[precedent.champ.cle]!.includes(String(v))) lues[precedent.champ.cle]!.push(String(v));
        poses.push({ mesure: mes, champ: precedent.champ });
        consommees.push(mes);
        continue;
      }
    }
    // La même donnée nommée deux fois avec deux valeurs, sans « non, plutôt » : il se contredit, on lui demandera.
    if (designe && lues[designe.cle] !== undefined) {
      const v = enUniteDuChamp(mes.valeur, mes.unite, designe);
      if (v !== null && !lues[designe.cle]!.includes(String(v))) {
        if (CORRECTION.test(avant)) lues[designe.cle] = [String(v)];
        else lues[designe.cle]!.push(String(v));
      }
      consommees.push(mes);
      continue;
    }
    const champ = designe;
    if (champ) {
      const v = enUniteDuChamp(mes.valeur, mes.unite, champ);
      if (v !== null) {
        lues[champ.cle] = [String(v)];
        poses.push({ mesure: mes, champ });
        consommees.push(mes);
      }
      continue;
    }
    if (mes.unite !== null) sansChamp.push(mes);
  }
  // Une mesure que rien ne nomme : seulement si elle ne peut aller qu'à une donnée, et qu'aucune autre mesure ne la dispute.
  for (const mes of sansChamp) {
    const possibles = nombres.filter((c) => lues[c.cle] === undefined && famille(mes.unite) === famille(c.unite) && c.cle !== "marge" && !c.facultatif);
    const rivales = sansChamp.filter((x) => famille(x.unite) === famille(mes.unite));
    if (rivales.length !== 1) continue;
    const plausibles = possibles.filter((c) => { const v = enUniteDuChamp(mes.valeur, mes.unite, c); return v !== null && !horsBornes(c, v); });
    const manquants = possibles.filter((c) => deja[c.cle] === undefined);
    const champ = possibles.find((c) => c.cle === attendue) ?? (manquants.length === 1 ? manquants[0] : manquants.length === 0 && plausibles.length === 1 ? plausibles[0] : undefined);
    if (!champ) continue;
    const v = enUniteDuChamp(mes.valeur, mes.unite, champ);
    if (v !== null) {
      lues[champ.cle] = [String(v)];
      consommees.push(mes);
    }
  }
  // Une mesure rangée ne sert pas deux fois.
  for (const mes of consommees) reste = blanc(reste, mes.debut, mes.fin);
  // « une couche », « un tronçon » : 1 ; « aucune descente », « pas de coude » : 0, quand le mot de la donnée suit juste.
  for (const c of nombres.filter((x) => famille(x.unite) === "u" && lues[x.cle] === undefined)) {
    const mots = (c.mots ?? []).map((m) => sansAccent(m).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    if (!mots) continue;
    if (new RegExp(`(?<![a-z])(?:un|une|un seul|une seule) (?:${mots})(?![a-z])`).test(reste)) lues[c.cle] = ["1"];
    else if (new RegExp(`(?<![a-z])(?:aucun|aucune|pas de|pas d|sans|zero) (?:${mots})s?(?![a-z])`).test(reste)) lues[c.cle] = ["0"];
  }
  return reste;
}

/** La donnée que les mots autour du nombre désignent : son mot collé devant (« entraxe 50 »), sinon juste derrière (« 2 tronçons »). */
function nomme(champs: ChampDeFiche[], avant: string, apres: string, mes?: Mesure): ChampDeFiche | undefined {
  const src = (m: string): string => sansAccent(m).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "(?:s|x)?[ -]+");
  const fin = avant.split(/[,;.\n]/).pop()!;
  const devant = champs
    .map((c) => ({ c, poids: Math.max(0, ...(c.mots ?? []).map((m) => (new RegExp(famille(c.unite) !== "u" ? `(?<![a-z])${src(m)}s?(?: (?:de|d|a|en|est|fait|font|fera|egale?|total|totale|environ|:|=))* ?$` : `(?<![a-z])${src(m)}s? ?[:=] ?$`).test(fin) ? sansAccent(m).length : 0))) }))
    .filter((x) => x.poids > 0)
    .sort((a, b) => b.poids - a.poids);
  if (devant[0] && (!devant[1] || devant[0].poids > devant[1].poids)) return devant[0].c;
  const derriere = champs
    .map((c) => ({ c, poids: Math.max(0, ...(c.mots ?? []).map((m) => ((mes?.unite != null || famille(c.unite) === "u") && new RegExp(`^ ?(?:(?:de|d|en|par) )?(?:(?:le|la|les|l) )?${src(m)}(?:s|x)?(?![a-z0-9])(?! ?(?:(?:de|d|a|en) |: ?|= ?)?\\d)`).test(apres) ? sansAccent(m).length : 0))) }))
    .filter((x) => x.poids > 0)
    .sort((a, b) => b.poids - a.poids);
  if (derriere.length === 0) return undefined;
  const meilleurs = derriere.filter((x) => x.poids === derriere[0]!.poids);
  if (meilleurs.length === 1) return meilleurs[0]!.c;
  // Deux données portent ce mot : celle dont les bornes acceptent la valeur.
  const plausibles = mes ? meilleurs.filter((x) => { const v = enUniteDuChamp(mes.valeur, mes.unite, x.c); return v !== null && !horsBornes(x.c, v); }) : [];
  return plausibles.length === 1 ? plausibles[0]!.c : undefined;
}

