import { test } from "node:test";
import assert from "node:assert/strict";

// MOBIIZ NE S'ENTEND PAS LUI-MÊME (capture iPhone de Greg, 26 décembre 2026).
const { estUnEcho, justeUnArret, parleParDessus, pasDuFrancais, sansEcho, uneVraieInterruption, veutLeCouper, voixTropCourte } = await import("../src/lib/echo-voix.ts");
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

test("l'écho collé derrière ses mots est retiré, ses mots restent (vraie conversation du 26 décembre 2026)", () => {
  const lue = "Confirme d'abord ton adresse e-mail : le lien est dans ta boîte de réception. Ta liste commencée est gardée : complète-la à la main. C'est bon pour ces valeurs ?";
  const t = "D'accord, parfait. Merci. Y a d'abord ton adresse email. Le lien est dans ta boîte de réception. Ta liste commencée est gardée. Conquête là à la main. C'est bon pour ces valeurs ?";
  assert.equal(sansEcho(t, lue), "D'accord, parfait. Merci.");
  const dit = "Mets 12 m de gouttière. Et deux descentes de 3 mètres.";
  assert.equal(sansEcho(dit, "Combien de descentes ? Deux, ou trois."), dit);
});

test("il parle par-dessus Mobiiz quand son micro dépasse nettement l'écho", () => {
  assert.equal(parleParDessus(0.06, 0.2), false); // l'écho d'un haut-parleur
  assert.equal(parleParDessus(0.004, 0), false); // le souffle
  assert.equal(parleParDessus(0.12, 0.4), false); // un écho fort, sans filtre
  assert.equal(parleParDessus(0.18, 0.4), true); // sa voix
  assert.equal(parleParDessus(0.08, 0), true);
});
test("« attends », « stop » : Mobiiz se tait, sans rien répondre", () => {
  for (const t of ["Attends, attends, stop.", "Stop !", "Attendez, attendez.", "Attends deux secondes"]) assert.equal(justeUnArret(t), true, t);
  for (const t of ["Non.", "Stop, mets du PVC", "Deux", "Oui"]) assert.equal(justeUnArret(t), false, t);
});

test("répondre avec les mots de la question n'est pas un écho ; sa phrase, dans l'ordre, en est un", () => {
  const lue = "Ta liste commencée est gardée : complète-la à la main, le lien est là. Crochets : chevrons ou bandeau ? Sur les chevrons, ou en façade.";
  assert.equal(estUnEcho("En façade, sur le bandeau.", lue, false), false);
  assert.equal(estUnEcho("Crochets, chevrons ou bandeau, sur les chevrons.", lue, false), true);
});
test("« stop » mal transcrit autour le coupe quand même", () => {
  for (const t of ["Then you stop", "Tends à stop.", "Attends deux secondes"]) assert.equal(veutLeCouper(t, "Pliage des pièces zinc ?"), true, t);
  assert.equal(veutLeCouper("This banging punished.", "Pliage ?"), false);
});

test("une réponse doit tenir dans la voix captée : jamais un choix recopié sur un bruit", () => {
  assert.equal(voixTropCourte("Espagne 1er choix.", 160), true);
  assert.equal(voixTropCourte("Espagne, premier choix.", 1100), false);
  assert.equal(voixTropCourte("En zinc.", 320), false);
  assert.equal(voixTropCourte("Demi-ronde.", 480), false);
  assert.equal(voixTropCourte("Je façonne tout moi-même.", 1000), false);
});

test("sa phrase mêlée à la télé (27 décembre 2026) : un écho, jamais une réponse ; un ordre reste entendu", async () => {
  const { estUnEcho } = await import("../src/lib/echo-voix.ts");
  const lu = "On y va. Je prends : Lignes de gouttière 1 côté, Espacement des crochets tous les 50 cm. C'est bon, ou tu changes quoi ?";
  assert.equal(estUnEcho("Un couteau, et espacement décrochet.", lu, true), true);
  assert.equal(estUnEcho("et une cinquante centimètres.", lu, true), true);
  assert.equal(estUnEcho("Une passion des crochet?", lu, true), true);
  assert.equal(estUnEcho("Change plutôt l'écartement, mets quarante.", lu, true), false);
  assert.equal(estUnEcho("Ajoute deux descentes de trois mètres.", lu, true), false);
  assert.equal(estUnEcho("Bonjour, alors j'ai un chantier en membrane.", "Bonjour. Décris-moi ton chantier : la surface, les longueurs, la commune.", true), false);
});

test("la question soufflée à la transcription, recopiée derrière ses mots, est retirée ; ses mots restent", async () => {
  const { sansLIndice } = await import("../src/lib/echo-voix.ts");
  const q = "C'est ajouté : 7 articles. Combien de descentes ?";
  assert.equal(sansLIndice("Mets-moi aussi un écran sous-toiture. Combien de descentes?", q), "Mets-moi aussi un écran sous-toiture.");
  assert.equal(sansLIndice("Une seule.", q), "Une seule.");
  assert.equal(sansLIndice("Combien de descentes ?", q), "Combien de descentes ?");
});
