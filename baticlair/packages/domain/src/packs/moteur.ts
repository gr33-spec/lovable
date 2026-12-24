import type { ChampDeFiche, Donnees, FichePacks, LigneDeListe, ListeDePacks, OuvrageDePack, OuvrageDit, PackMetier, Vente } from "./modele.js";
import { avecUnite, fr } from "./texte.js";

/** « À préciser avec ton négoce » : la seule formule pour ce que Mobiiz ne sait pas et ne veut pas inventer. */
export const A_PRECISER = "à préciser avec ton négoce";

export function ouvrageDuPack(packs: readonly PackMetier[], pack: string, ouvrage: string): OuvrageDePack | null {
  return packs.find((p) => p.id === pack)?.ouvrages.find((o) => o.id === ouvrage) ?? null;
}

/** Les champs qui comptent pour cet ouvrage, vu ce qui est déjà dit (un champ conditionnel peut ne pas se poser). */
export function champsUtiles(def: OuvrageDePack, d: Donnees): ChampDeFiche[] {
  return def.champs.filter((c) => !c.si || c.si(d));
}

/** Ce qu'il reste à demander pour un ouvrage : ni dit, ni « je ne sais pas », ni facultatif. */
export function champsManquants(def: OuvrageDePack, o: OuvrageDit): ChampDeFiche[] {
  return champsUtiles(def, o.donnees).filter((c) => !c.facultatif && o.donnees[c.cle] === undefined && !o.inconnus.includes(c.cle));
}

const resoudre = <T>(x: T | ((d: Donnees) => T), d: Donnees): T => (typeof x === "function" ? (x as (d: Donnees) => T)(d) : x);

interface Morceau {
  cle: string;
  pack: string;
  designation: string;
  unite: string;
  vente: Vente;
  perte: number;
  besoin: number | null;
  detail: string;
  manque: string[];
  aPreciser: string | undefined;
  n: number;
}

/**
 * LE CALCUL, 100 % CODE. Chaque règle donne un besoin ; les besoins de même clé s'additionnent ; la perte s'applique une
 * fois ; on arrondit au-dessus à l'unité de vente. Un besoin dont une donnée manque sort sans quantité, « à préciser ».
 */
export function calculerLaListe(packs: readonly PackMetier[], fiche: FichePacks): ListeDePacks {
  const morceaux: Morceau[] = [];
  const rappels: string[] = [];
  const enAttente: ListeDePacks["enAttente"] = [];

  for (const o of fiche.ouvrages) {
    const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
    if (!def) continue;
    const d: Donnees = o.donnees;
    const manquants = champsManquants(def, o);
    // Tant qu'une question de l'ouvrage est ouverte, ses lignes attendent : on ne calcule pas sur une fiche à moitié dite.
    if (manquants.length > 0) {
      enAttente.push({ n: o.n, libelle: nomDeLOuvrage(def, o), manque: manquants.map((c) => c.libelle) });
      continue;
    }
    for (const r of def.besoins) {
      if (r.si && !r.si(d)) continue;
      const v: Record<string, number> = {};
      const manque: string[] = [];
      for (const cle of r.depend) {
        const x = d[cle];
        if (typeof x === "number" && Number.isFinite(x)) v[cle] = x;
        else manque.push(def.champs.find((c) => c.cle === cle)?.libelle ?? cle);
      }
      const complet = manque.length === 0;
      morceaux.push({
        cle: resoudre(r.cle, d),
        pack: o.pack,
        designation: resoudre(r.designation, d),
        unite: r.unite,
        vente: resoudre(r.vente, d),
        perte: r.perte === undefined ? 0 : resoudre(r.perte, d),
        besoin: complet ? r.besoin(v, d) : null,
        detail: complet ? r.detail(v, d) : "",
        manque,
        aPreciser: r.aPreciser === undefined ? undefined : resoudre(r.aPreciser, d),
        n: o.n,
      });
    }
    for (const t of resoudre(def.rappels ?? [], d)) if (!rappels.includes(t)) rappels.push(t);
  }

  const groupes = new Map<string, Morceau[]>();
  for (const m of morceaux) {
    const k = `${m.pack}/${m.cle}`;
    groupes.set(k, [...(groupes.get(k) ?? []), m]);
  }

  const lignes: LigneDeListe[] = [];
  for (const [cle, ms] of groupes) {
    const premier = ms[0]!;
    const ouvrages = [...new Set(ms.map((m) => m.n))];
    const aPreciser = ms.map((m) => m.aPreciser).find((x) => x !== undefined);
    const manque = [...new Set(ms.flatMap((m) => m.manque))];
    if (manque.length > 0 || ms.some((m) => m.besoin === null)) {
      lignes.push({
        cle,
        pack: premier.pack,
        designation: premier.designation,
        quantite: null,
        unite: premier.vente.plusieurs,
        texte: `Quantité ${A_PRECISER}`,
        calcul: `Il me manque : ${manque.join(", ").toLowerCase()}. Je ne calcule pas sans.`,
        etat: "a_preciser",
        aPreciser: `Quantité ${A_PRECISER} (il manque : ${manque.join(", ").toLowerCase()})${aPreciser ? ` ; ${aPreciser}` : ""}`,
        ouvrages,
      });
      continue;
    }
    const brut = ms.reduce((s, m) => s + (m.besoin ?? 0), 0);
    if (brut <= 0) continue;
    const avecPerte = brut * (1 + premier.perte / 100);
    const unites = avecPerte / premier.vente.contenance;
    const quantite = premier.vente.detailSousUnite && unites < 1 ? Math.ceil(unites * 100 - 1e-9) / 100 : Math.max(1, Math.ceil(unites - 1e-9));
    const unite = quantite > 1 ? premier.vente.plusieurs : premier.vente.un;
    const parts = ms.map((m) => m.detail).filter(Boolean);
    const etapes = [
      parts.length > 1 ? `${parts.join(" + ")} = ${avecUnite(brut, premier.unite)}` : `${parts[0] ?? ""}${parts[0]?.includes("=") ? "" : ` = ${avecUnite(brut, premier.unite)}`}`.trim(),
      ...(premier.perte > 0 ? [`+ ${fr(premier.perte)} % de perte = ${avecUnite(avecPerte, premier.unite)}`] : []),
      premier.vente.contenance === 1 && fr(avecPerte) === String(quantite) ? "" : `→ ${fr(quantite)} ${unite}`,
    ].filter(Boolean);
    lignes.push({
      cle,
      pack: premier.pack,
      designation: premier.designation,
      quantite,
      unite,
      texte: `${fr(quantite)} ${unite}`,
      calcul: etapes.join(" ; "),
      etat: "calcule",
      ...(aPreciser ? { aPreciser: `${aPreciser.charAt(0).toUpperCase()}${aPreciser.slice(1)} : ${A_PRECISER}` } : {}),
      ouvrages,
    });
  }

  for (const l of fiche.lignes) {
    lignes.push({
      cle: `dit/${l.n}`,
      pack: "dit",
      designation: l.mots,
      quantite: l.quantite,
      unite: l.unite ?? "",
      texte: l.quantite === null ? `Quantité ${A_PRECISER}` : `${fr(l.quantite)}${l.unite ? ` ${l.unite}` : ""}`,
      calcul: "Dit par toi, repris tel quel : aucun calcul.",
      etat: "dit",
      ...(l.quantite === null ? { aPreciser: `Quantité ${A_PRECISER}` } : {}),
      ouvrages: [],
    });
  }

  return { lignes, rappels, enAttente };
}

export function nomDeLOuvrage(def: OuvrageDePack, o: Pick<OuvrageDit, "nom">): string {
  return o.nom ? `${def.libelle} (${o.nom})` : def.libelle;
}
