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
