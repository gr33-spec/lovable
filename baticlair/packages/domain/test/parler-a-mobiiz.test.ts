import { describe, expect, it } from "vitest";
import { calculerLaFiche, comprendreEnCode, ficheDeLaDictee, unTour, ROOFING_REFERENTIAL as ref, type FicheDeChantier } from "../src/index.js";

/**
 * PARLER À MOBIIZ SUR UN DEVIS (Greg, 21 décembre 2026 : « finalement, dans le devis je me suis trompé, c'est pas de
 * l'ardoise 32-22, c'est de la 30-20 ; est-ce que tu peux faire le quantitatif en fonction de ça ? »). Même sans l'IA, la
 * phrase change le format, la liste est recalculée, et l'annonce (« je me suis trompé ») ne reçoit jamais « Je n'ai pas compris ».
 */
function repondu(f: FicheDeChantier): FicheDeChantier {
  let fiche = f;
  for (let i = 0; i < 20; i++) {
    const q = calculerLaFiche(ref, fiche).questions[0];
    if (!q) break;
    fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: q.options?.length ? { value: q.options[0]!.value, unit: q.unit ?? "u" } : null } };
  }
  return fiche;
}
const ardoises = (f: FicheDeChantier) => calculerLaFiche(ref, f).purchase.toBuy.find((b) => /^Ardoise/i.test(b.label));

describe("parler à Mobiiz : un format pour un autre", () => {
  const avant = repondu(ficheDeLaDictee(ref, "60 m² d'ardoise 32x22 Espagne 1er choix, crochets 9 cm, chantier à Paimpol"));
  it.each([
    "Finalement dans le devis je me suis trompé, c'est pas de l'ardoise 32-22, c'est de la 30-20",
    "c'est pas 32x22 c'est 30x20",
    "remplace l'ardoise 32x22 par de la 30x20",
    "il y a une erreur, te fie pas à ça : c'est du 30 sur 20",
  ])("« %s »", (phrase) => {
    expect(ardoises(avant)!.label).toMatch(/32\s?[x×]\s?22/);
    const u = unTour(ref, avant, phrase, (vue) => comprendreEnCode(ref, vue, phrase));
    expect(u.doute).toBeNull();
    expect(u.message).not.toMatch(/pas compris/);
    const apres = ardoises(repondu(u.fiche))!;
    expect(apres.label).toMatch(/30\s?[x×]\s?20/);
    expect(apres.label).not.toMatch(/32\s?[x×]\s?22/);
    // Plus petite, il en faut plus.
    expect(Number(apres.order?.count)).toBeGreaterThan(Number(ardoises(avant)!.order?.count));
  });
});
