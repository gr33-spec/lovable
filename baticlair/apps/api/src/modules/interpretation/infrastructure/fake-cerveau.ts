import { normalizeText } from "@baticlair/domain";
import type { ModeleCerveau, TourDuModele } from "../application/cerveau.service.js";

/** Un tour joué d'avance : les appels d'outils qu'un modèle ferait pour cette phrase, puis sa réponse. */
export interface TourJoue {
  appels: readonly [string, unknown][];
  texte: string;
}

/**
 * Le double de test du cerveau (aucun appel IA) : pour une phrase connue, les appels d'outils écrits à l'avance, exécutés par le
 * vrai code (garde-fous compris) ; pour une autre, une panne, et le code d'avant répond. Les phrases du banc et des tests de
 * l'API y sont, mot pour mot.
 */
export const TOURS_JOUES: Readonly<Record<string, TourJoue>> = {
  "coup j ai un chantier a faire un chantier en juin debout c est un chantier en zingue naturel j ai environ au total de largeur de longueur pardon 17 m": {
    appels: [
      ["modifier_fiche", { modifications: [{ type: "element", mots: "couverture zinc naturel joint debout" }, { type: "donnee", cle: "param:aspect_zinc", valeur: "1" }] }],
      ["calculer", {}],
      ["poser_question", { question: "17 m, c'est la longueur de tes rampants, ou la largeur totale du toit ?", boutons: ["Longueur des rampants", "Largeur du toit"], donnee: "ia1:1" }],
    ],
    texte: "Compris : couverture en zinc naturel à joint debout, environ 17 m. Ce sont 17 m de longueur de rampant, ou la largeur totale du toit ?",
  },
  "largeur du toit": {
    appels: [["poser_question", { question: "Et tes rampants font combien de long, et combien de pans ?", boutons: [] }]],
    texte: "D'accord, 17 m de large. Tes rampants font combien de long ?",
  },
  "6 m deux pans": {
    appels: [
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "ia1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:nb_pans", valeur: "2" }] }],
      ["calculer", {}],
    ],
    texte: "Compris : 2 pans de 17 m sur 6 m, soit 204 m² de zinc à joint debout. Il me manque quelques infos pour ta commande.",
  },
  // Une correction (faux couvreur G2, 4 décembre 2026) : le modèle dit vague, le code redit « au lieu de ».
  "finalement c est 216 m2": {
    appels: [["modifier_fiche", { modifications: [{ type: "mesure", element: "ia1:1", quantite: "216", unite: "m²" }] }], ["calculer", {}]],
    texte: "Compris, j'ai recalculé ta couverture.",
  },
  // Une phrase dite telle quelle : le modèle essaie d'en faire une ligne, le code refuse, il se reprend.
  "il me faut aussi euh un truc pour la cheminee en pierre la couronne": {
    appels: [
      ["modifier_fiche", { modifications: [{ type: "element", mots: "il me faut aussi euh un truc pour la cheminée en pierre la couronne" }] }],
      ["ouvrage_inconnu", { nom: "couronnement de cheminée en pierre", articles: [{ libelle: "Pierre de couronnement de cheminée", quantite: "1", unite: "pièce", calcul: "1 couronnement pour 1 cheminée" }] }],
    ],
    texte: "Compris : je te propose 1 pierre de couronnement de cheminée. Vérifie la ligne marquée À vérifier.",
  },
};

const cle = (t: string) => normalizeText(t).replace(/[^a-z0-9]+/g, " ").trim();

export class FakeCerveau implements ModeleCerveau {
  readonly provider = "fake";
  readonly model = "fake-cerveau";

  constructor(private readonly tours: Readonly<Record<string, TourJoue>> = TOURS_JOUES) {}

  peutRepondre(phrase: string): boolean {
    return cle(phrase) in this.tours;
  }

  async tour(entree: Parameters<ModeleCerveau["tour"]>[0], executer: Parameters<ModeleCerveau["tour"]>[1]): Promise<TourDuModele> {
    const usage = { inputTokens: 0, outputTokens: 0 };
    const joue = this.tours[cle(entree.phrase)];
    if (!joue) return { texte: "", usage, status: "provider_error", appels: 0, durationMs: 0, model: this.model };
    for (const [nom, e] of joue.appels) await executer(nom, e);
    return { texte: joue.texte, usage, status: "success", appels: joue.appels.length, durationMs: 0, model: this.model };
  }
}
