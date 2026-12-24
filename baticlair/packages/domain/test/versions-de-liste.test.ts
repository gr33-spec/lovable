import { describe, expect, it } from "vitest";
import { ecartDeListe, etatDeVersion, mentionDeMiseAJour, phrasesDesChangements, type LigneDeVersion } from "../src/index.js";

/**
 * LES VERSIONS APRÈS L'ENVOI (Greg, 24 décembre 2026 : « Après l'envoi aux négoces, un ajout crée une nouvelle version de la
 * liste, clairement signalée, sans casser la demande déjà envoyée. ») : l'écart est calculé par le code, ligne par ligne.
 */
const l = (cle: string, libelle: string, quantite: string | null, unite: string | null): LigneDeVersion => ({ cle, libelle, quantite, unite });
const ENVOYEE = [l("a", "Article A", "10", "u"), l("b", "Article B", "3", "boîtes"), l("c", "Article C", "12", "m")];

describe("les versions d'une liste après son envoi", () => {
  it("avant tout envoi : version 1, rien de modifié", () => {
    expect(etatDeVersion([], ENVOYEE)).toEqual({ numero: 1, modifieeDepuisEnvoi: false, negoces: [], changements: [] });
  });

  it("la liste envoyée telle quelle reste la version 1, avec sa date et ses négoces", () => {
    const e = etatDeVersion([{ numero: 1, envoyeeLe: "2026-12-24T10:00:00.000Z", lignes: ENVOYEE, negoces: ["n1", "n2"] }], ENVOYEE);
    expect(e).toEqual({ numero: 1, envoyeeLe: "2026-12-24T10:00:00.000Z", modifieeDepuisEnvoi: false, negoces: ["n1", "n2"], changements: [] });
  });

  it("ajout, retrait et quantité changée ouvrent la version 2, avec l'avant et l'après", () => {
    const actuelle = [l("a", "Article A", "10", "u"), l("b", "Article B", "4", "boîtes"), l("d", "Article D", "2", "u")];
    const e = etatDeVersion([{ numero: 1, envoyeeLe: "2026-12-24T10:00:00.000Z", lignes: ENVOYEE, negoces: ["n1"] }], actuelle);
    expect(e.numero).toBe(2);
    expect(e.modifieeDepuisEnvoi).toBe(true);
    expect(e.changements).toEqual([
      { type: "quantite", cle: "b", libelle: "Article B", avant: { quantite: "3", unite: "boîtes" }, apres: { quantite: "4", unite: "boîtes" } },
      { type: "ajoutee", cle: "d", libelle: "Article D", apres: { quantite: "2", unite: "u" } },
      { type: "retiree", cle: "c", libelle: "Article C", avant: { quantite: "12", unite: "m" } },
    ]);
    expect(phrasesDesChangements(e.changements)).toEqual(["Quantité : Article B, 3 → 4 boîtes", "Ajouté : Article D, 2", "Retiré : Article C (12 m)"]);
    expect(mentionDeMiseAJour(e.numero)).toBe("Mise à jour (version 2)");
  });

  it("la version 2 envoyée devient la référence : sans écart depuis, plus rien n'est signalé ; un écart ouvre la version 3", () => {
    const v2 = [...ENVOYEE, l("d", "Article D", "2", "u")];
    const envois = [
      { numero: 1, envoyeeLe: "2026-12-24T10:00:00.000Z", lignes: ENVOYEE, negoces: ["n1"] },
      { numero: 2, envoyeeLe: "2026-12-24T12:00:00.000Z", lignes: v2, negoces: ["n1"] },
    ];
    expect(etatDeVersion(envois, v2)).toMatchObject({ numero: 2, envoyeeLe: "2026-12-24T12:00:00.000Z", modifieeDepuisEnvoi: false });
    expect(etatDeVersion(envois, v2.slice(1))).toMatchObject({ numero: 3, modifieeDepuisEnvoi: true, changements: [{ type: "retiree", libelle: "Article A" }] });
  });

  it("une ligne dont la clé a changé se retrouve par son nom ; « 3,0 » et « 3 » sont la même quantité ; ml et m la même unité", () => {
    expect(ecartDeListe([l("", "Article B", "3", "ml")], [l("x", "article b", "3,0", "m")])).toEqual([]);
  });

  it("un envoi d'avant les versions (liste figée inconnue) ne signale rien", () => {
    expect(etatDeVersion([{ numero: null, envoyeeLe: "2026-11-01T10:00:00.000Z", lignes: null, negoces: ["n1"] }], ENVOYEE)).toMatchObject({ numero: 1, modifieeDepuisEnvoi: false, changements: [] });
  });
});
