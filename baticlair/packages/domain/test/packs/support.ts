import { PACKS, appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, type FichePacks, type LigneDeListe, type Remplissage, type TourDePack } from "../../src/packs/index.js";

/** Un tour SANS IA : la réponse directe (bouton, mot, nombre) d'abord, sinon la lecture par le code. */
export function dire(fiche: FichePacks, message: string): TourDePack {
  return appliquerLeTour(PACKS, fiche, message, lireSansIa(PACKS, fiche, message) ?? remplirParLeCode(PACKS, fiche, message));
}

const DEPART = (): TourDePack => ({ fiche: ficheVide(), reponse: "", question: null, liste: calculerLaListe(PACKS, ficheVide()), refus: [] });

/** Plusieurs phrases de suite, sans IA. */
export const jouer = (phrases: string[]): TourDePack => phrases.reduce<TourDePack>((t, p) => dire(t.fiche, p), DEPART());

/** Un tour où l'on donne à la main ce que l'IA aurait rendu (le code le revalide comme en vrai). */
export const tourRempli = (fiche: FichePacks, message: string, remplissage: Remplissage): TourDePack => appliquerLeTour(PACKS, fiche, message, remplissage);

/** Un ouvrage posé d'un coup sur une fiche vide, avec ses données : pour tester les règles de calcul seules. */
export function calculer(pack: string, ouvrage: string, donnees: Record<string, number | string>): TourDePack {
  const fiche = ficheVide();
  fiche.ouvrages.push({ n: 1, pack, ouvrage, donnees, inconnus: [], confirmes: [] });
  fiche.suivant = 2;
  // Tout ce qui n'est pas donné est « je ne sais pas » : les lignes qui en dépendent sortent à préciser.
  const def = PACKS.find((p) => p.id === pack)!.ouvrages.find((o) => o.id === ouvrage)!;
  fiche.ouvrages[0]!.inconnus = def.champs.filter((c) => donnees[c.cle] === undefined).map((c) => c.cle);
  return { fiche, reponse: "", question: null, liste: calculerLaListe(PACKS, fiche), refus: [] };
}

export const ligne = (t: TourDePack, mot: RegExp): LigneDeListe | undefined => t.liste.lignes.find((l) => mot.test(l.designation));
