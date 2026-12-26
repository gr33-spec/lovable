import { test } from "node:test";
import assert from "node:assert/strict";

// MOBIIZ NE S'ENTEND PAS LUI-MÊME (capture iPhone de Greg, 26 décembre 2026).
const { estUnEcho, pasDuFrancais, uneVraieInterruption } = await import("../src/lib/echo-voix.ts");
const LUE = "Je pars sur ces valeurs : Ardoise, Espagne 1er choix ; Lignes de gouttière, 1 côté ; Espacement des crochets, Tous les 50 cm ; Longueur des tubes, 2 m. Je garde ?";

test("le faux anglais n'est jamais l'artisan", () => {
  for (const t of ["This banging punished.", "Thank you for watching.", "you", "Спасибо"]) assert.equal(pasDuFrancais(t), true, t);
  for (const t of ["Oui, c'est bon.", "Velux MK04", "Demi-ronde.", "Nantaise", "60 m²", "Volnay PV rouge", "OK", "D'accord, vas-y"]) assert.equal(pasDuFrancais(t), false, t);
});
test("un morceau de sa phrase pendant qu'il parle est un écho ; une vraie réponse passe", () => {
  for (const t of ["Espagne 1er choix, je garde ?", "Tous les 50 cm", LUE]) assert.equal(estUnEcho(t, LUE, true), true, t);
  for (const t of ["Oui, c'est bon.", "Non, plutôt tous les 40", "Attends, stop", "Ajoute deux Velux"]) assert.equal(estUnEcho(t, LUE, true), false, t);
});
test("une fois qu'il s'est tu, reprendre ses mots est une réponse", () => {
  assert.equal(estUnEcho("Espagne 1er choix", LUE, false), false);
  assert.equal(estUnEcho(LUE, LUE, false), true);
});

test("par-dessus sa voix, un mot isolé ne le coupe que s'il répond ou l'arrête", () => {
  for (const t of ["Oui.", "Stop", "Attends", "Non", "Finalement mets du PVC"]) assert.equal(uneVraieInterruption(t), true, t);
  for (const t of ["Punir.", "Garage", ""]) assert.equal(uneVraieInterruption(t), false, t);
});
