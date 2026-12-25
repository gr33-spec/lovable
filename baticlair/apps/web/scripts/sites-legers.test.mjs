// VITESSE DES SITES DES ARTISANS (Greg, 9 décembre 2026 : 71 à 74 sur 100 en vitesse mobile). La cause : un composant du site
// importait le paquet « @baticlair/domain » ENTIER (référentiels, catalogue, départements : un fichier de 8 Mo chargé par
// chaque visiteur). Le code du site public (`components/page-entreprise`, hors éditeur) n'importe que le sous-paquet léger
// « @baticlair/domain/page-entreprise ». Après : 89 à 94 sur les 10 modèles (Lighthouse mobile).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const DOSSIER = new URL("../src/components/page-entreprise/", import.meta.url).pathname;
// L'éditeur (« Mon site ») vit dans l'appli : il peut lire le paquet entier.
const EDITEUR = new Set(["editeur.tsx", "parcours-vitrine.tsx", "champ-zone.tsx", "editeur-chantiers.tsx", "publication-pro.tsx", "cadrage-logo.tsx", "barre-modeles.tsx"]);

test("le code du site public n'importe jamais le paquet domaine entier", () => {
  const fautifs = [];
  for (const f of readdirSync(DOSSIER)) {
    if (!/\.(tsx?|ts)$/.test(f) || EDITEUR.has(f)) continue;
    const texte = readFileSync(join(DOSSIER, f), "utf8");
    if (!texte.includes('"use client"')) continue;
    if (/from "@baticlair\/domain"/.test(texte)) fautifs.push(f);
  }
  assert.deepEqual(fautifs, [], `Importe « @baticlair/domain/page-entreprise » à la place, dans : ${fautifs.join(", ")}`);
});

// VITESSE DE L'APPLI (recette « public », 25 décembre 2026). Avant : chaque écran de l'appli chargeait un fichier de 8,9 Mo
// (tout le paquet domaine : référentiels, catalogue), parce que le paquet ne se déclarait pas « sans effet de bord » et que
// le constructeur n'osait rien en retirer. Après : `"sideEffects": false` dans son package.json, et chaque écran ne charge
// que ce qu'il importe (/demandes : 9,8 Mo → 0,85 Mo de JavaScript). Ce test garde la déclaration, et vérifie qu'elle
// reste VRAIE : aucun fichier du domaine n'est importé pour son seul effet (`import "./x"`).
const DOMAINE = new URL("../../../packages/domain/", import.meta.url).pathname;
function fichiersTs(dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiersTs(join(dossier, e.name)) : /\.ts$/.test(e.name) ? [join(dossier, e.name)] : []));
}

test("le paquet domaine se déclare sans effet de bord : l'appli ne charge que ce qu'elle importe", () => {
  const paquet = JSON.parse(readFileSync(join(DOMAINE, "package.json"), "utf8"));
  assert.equal(paquet.sideEffects, false, "« sideEffects: false » a disparu de packages/domain/package.json : chaque écran rechargerait 9 Mo.");
});

test("aucun fichier du domaine n'est importé pour son seul effet", () => {
  const fautifs = fichiersTs(join(DOMAINE, "src")).filter((f) => /^\s*import\s+["']/m.test(readFileSync(f, "utf8")));
  assert.deepEqual(fautifs, [], `Un « import "…" » nu serait retiré par le constructeur : ${fautifs.join(", ")}`);
});
