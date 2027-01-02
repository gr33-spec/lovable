// « APRÈS LA CONNEXION, ON RESTE SUR MOBIIZ » (recette de nuit, 25 décembre 2026, faille n° 3 de l'attaquant).
// Avant : « /connexion?retour=/%09/evil.example/x » envoyait l'artisan sur un autre site juste après son mot de passe
// (le navigateur retire tabulations et retours à la ligne : « /\t/evil » devient « //evil »). Ce test lit la vraie
// fonction du site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeReturnPath } from "../src/lib/safe-return.ts";

test("un retour piégé ramène à l'accueil", () => {
  const pieges = [
    "/\t/evil.example/x",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\t\\evil",
    "/\\evil.example",
    "//evil.example",
    "/\u0000/evil.example",
    "/chantiers\\..\\x",
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "evil.example",
    "",
    null,
    undefined,
  ];
  for (const piege of pieges) assert.equal(safeReturnPath(piege), "/", JSON.stringify(piege));
  // Tels que le navigateur les donne à la page (déjà décodés depuis %09, %0A, %0D).
  for (const code of ["%09", "%0A", "%0D"]) {
    const retour = new URLSearchParams(`retour=/${code}/evil.example/x`).get("retour");
    assert.equal(safeReturnPath(retour), "/", code);
  }
});

test("un chemin interne passe, avec sa recherche et son ancre", () => {
  assert.equal(safeReturnPath("/demandes?x=1"), "/demandes?x=1");
  assert.equal(safeReturnPath("/chantiers/abc#lignes"), "/chantiers/abc#lignes");
  assert.equal(safeReturnPath("/"), "/");
  // Une adresse entière en paramètre n'est pas une redirection : elle reste dans la recherche.
  assert.equal(safeReturnPath("/demandes?suite=https://evil.example"), "/demandes?suite=https://evil.example");
});

test("le résultat, relu par un navigateur, reste toujours sur le site", () => {
  for (const valeur of ["/a/../../b", "/.//evil.example", "/..//evil.example", "/./x", "/%2F%2Fevil.example", "/a?b=//evil.example", "/@evil.example", "/:80"]) {
    const rendu = safeReturnPath(valeur);
    assert.equal(new URL(rendu, "https://mobiiz.fr").origin, "https://mobiiz.fr", valeur);
    assert.ok(rendu.startsWith("/") && !rendu.startsWith("//"), valeur);
  }
});
