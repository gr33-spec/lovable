// Les fiches métier (`baticlair/referentiels/metiers/*.md`) deviennent un module du domaine à chaque build, test et
// vérification de types : ajouter un métier = ajouter un fichier, zéro code (mission du fondateur, 2026-10-19).
// Un fichier qui commence par « _ » (le modèle) n'est pas chargé.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dossier = join(here, "../../../referentiels/metiers");
const sortie = join(here, "../src/referential/fiches/sources.generated.ts");
const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".md") && !f.startsWith("_")).sort();
const sources = fichiers.map((f) => ({ fichier: f, texte: readFileSync(join(dossier, f), "utf8") }));
mkdirSync(dirname(sortie), { recursive: true });
const contenu = `// Généré par scripts/gen-fiches.mjs depuis referentiels/metiers/*.md : ne pas modifier à la main.\nexport const FICHES_SOURCES: readonly { fichier: string; texte: string }[] = ${JSON.stringify(sources, null, 2)};\n`;
// Build, tests et types se lancent en parallèle (turbo) : on n'écrit que si le contenu change, d'un seul geste (rename).
if (!existsSync(sortie) || readFileSync(sortie, "utf8") !== contenu) {
  const tmp = `${sortie}.${process.pid}.tmp`;
  writeFileSync(tmp, contenu);
  renameSync(tmp, sortie);
}
console.log(`gen-fiches : ${sources.length} fiche(s) métier`);

// BatiClair Groupé, étape 4 : les seuils de formation des lots (`baticlair/groupe/seuils.json`) deviennent un module de la
// même façon : changer un seuil = changer le fichier, zéro code.
const seuils = readFileSync(join(here, "../../../groupe/seuils.json"), "utf8");
const sortieSeuils = join(here, "../src/groupe/seuils.generated.ts");
const contenuSeuils = `// Généré par scripts/gen-fiches.mjs depuis groupe/seuils.json : ne pas modifier à la main.\nexport const SEUILS_SOURCE: string = ${JSON.stringify(seuils)};\n`;
if (!existsSync(sortieSeuils) || readFileSync(sortieSeuils, "utf8") !== contenuSeuils) {
  const tmp = `${sortieSeuils}.${process.pid}.tmp`;
  writeFileSync(tmp, contenuSeuils);
  renameSync(tmp, sortieSeuils);
}
// Les BASES DE RÉFÉRENCE métier (`baticlair/referentiels/<métier>/fiche-<métier>.json`, format commun
// `docs/format-base-metier.md`) et leur carte des régions deviennent un module du domaine, sous forme de texte : le code
// les lit par `lireBase` (schéma vérifié au chargement), jamais autrement.
const racine = join(here, "../../../referentiels");
const bases = [];
for (const metier of readdirSync(racine).sort()) {
  const fiche = join(racine, metier, `fiche-${metier}.json`);
  if (!existsSync(fiche)) continue;
  const carte = join(racine, metier, "carte-regions.json");
  bases.push({ metier, fiche: readFileSync(fiche, "utf8"), carte: existsSync(carte) ? readFileSync(carte, "utf8") : null });
}
const sortieBases = join(here, "../src/referential/base/sources.generated.ts");
mkdirSync(dirname(sortieBases), { recursive: true });
const contenuBases = `// Généré par scripts/gen-fiches.mjs depuis referentiels/<métier>/fiche-<métier>.json : ne pas modifier à la main.\nexport const BASES_SOURCES: readonly { metier: string; fiche: string; carte: string | null }[] = ${JSON.stringify(bases)};\n`;
if (!existsSync(sortieBases) || readFileSync(sortieBases, "utf8") !== contenuBases) {
  const tmp = `${sortieBases}.${process.pid}.tmp`;
  writeFileSync(tmp, contenuBases);
  renameSync(tmp, sortieBases);
}
console.log(`gen-fiches : ${bases.length} base(s) de référence`);

// LE LEXIQUE DU MÉTIER (Greg, 12 décembre 2026, `baticlair/referentiels/lexique/`) : les termes de chantier et leurs formes
// deviennent un module du domaine, sous forme de texte : ajouter un terme = ajouter une entrée dans `ajouts.json`, zéro code.
// Le schéma, les cas de recette et l'inventaire multimétier ne sont PAS chargés (hors activation automatique).
const dossierLexique = join(here, "../../../referentiels/lexique");
const lexiques = ["couverture-zinguerie.json", "ajouts.json"].filter((f) => existsSync(join(dossierLexique, f))).map((f) => ({ fichier: f, texte: readFileSync(join(dossierLexique, f), "utf8") }));
const rapprochement = readFileSync(join(dossierLexique, "rapprochement.json"), "utf8");
const sortieLexique = join(here, "../src/lexique/sources.generated.ts");
mkdirSync(dirname(sortieLexique), { recursive: true });
const contenuLexique = `// Généré par scripts/gen-fiches.mjs depuis referentiels/lexique/*.json : ne pas modifier à la main.\nexport const LEXIQUES_SOURCES: readonly { fichier: string; texte: string }[] = ${JSON.stringify(lexiques)};\nexport const RAPPROCHEMENT_SOURCE: string = ${JSON.stringify(rapprochement)};\n`;
if (!existsSync(sortieLexique) || readFileSync(sortieLexique, "utf8") !== contenuLexique) {
  const tmp = `${sortieLexique}.${process.pid}.tmp`;
  writeFileSync(tmp, contenuLexique);
  renameSync(tmp, sortieLexique);
}
console.log(`gen-fiches : ${lexiques.length} lexique(s)`);
