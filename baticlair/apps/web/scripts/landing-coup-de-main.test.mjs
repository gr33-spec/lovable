import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * LA LANDING ET LES TROIS FAÇONS DE FAIRE SA LISTE (Greg, 27 octobre 2026, 2e message, points 29, 30, 31 et 34) : le titre
 * et la deuxième promesse, le bloc « On te file un coup de main » mot pour mot, les trois choix de l'app, la page Tarifs
 * sans montant ; jamais « précis », « exact », « automatique » ni « IA » dans ce que voit le visiteur.
 */
const src = join(fileURLToPath(new URL(".", import.meta.url)), "..", "src");
const lire = (p) => readFileSync(join(src, p), "utf8");
const sansCommentaires = (texte) => texte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
const INTERDITS = /\b(IA|automatiques?|précise?s?|exacte?s?)\b/i;

// Le bloc « coup de main » n'est plus affiché sur l'accueil (Greg, 29 octobre 2026 : doublons) ; son texte reste mot pour
// mot dans `CoupDeMain`, prêt à revenir.
test("la landing : le titre, la deuxième promesse, le coup de main mot pour mot, aucun mot interdit", () => {
  const landing = sansCommentaires(lire("app/(public)/decouvrir/landing.tsx"));
  for (const t of [
    "Achète tes matériaux <span className=\"mz-surligne\">au prix des gros.</span>",
    "Arrête de perdre du temps sur tes quantitatifs.",
    "Ta liste de matériaux ? On te file un coup de main.",
    "Pas besoin de tout taper. Choisis ce qui t'arrange.",
    "Donne-nous ton devis, on t'avance ta liste. C'est pas parfait, mais t'as plus qu'à vérifier et peaufiner.",
    "Tu as déjà ta liste sur papier ? Prends-la en photo, on la met dans l'app pour toi.",
    "Tu préfères la faire toi-même ? Note-la directement, ligne par ligne.",
  ])
    assert.ok(landing.includes(t), t);
  assert.doesNotMatch(landing, INTERDITS);
  assert.doesNotMatch(landing, /\d+\s?€/);
});

// RÈGLE CHANGÉE (Greg, 12, 16 et 27 novembre 2026) : avant, « Importer un document », « Saisir ma liste », « Décrire mon
// chantier » (31 octobre) → « Nouveau quantitatif » ouvre trois cartes, « Je saisis ma liste », « Mobiiz m'aide », « À la
// voix » ; RÈGLE CHANGÉE (Greg, 13 décembre 2026) → « Déposer mon devis », « À la voix », « Je saisis ma liste », dans
// cet ordre (`ChoixCreation`, par `PorteCreation`). Le test suit l'écran en place ; l'écran n'a pas changé ici.
test("l'app : trois choix, dans le même ordre ; la page Tarifs sans montant", () => {
  const page = sansCommentaires(lire("app/(app)/chantiers/nouveau/page.tsx"));
  assert.ok(page.includes("<PorteCreation"));
  const choix = sansCommentaires(lire("components/choix-creation.tsx"));
  const ordre = ['titre="Déposer mon devis"', 'titre="Photo ou voix"', 'titre="Je saisis ma liste"'].map((t) => choix.indexOf(t));
  assert.ok(ordre.every((i) => i > 0), JSON.stringify(ordre));
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre);
  for (const t of ["PDF ou photo de ton devis.", "Une photo de ton chantier, ou tu le décris en parlant.", "Je choisis mes matériaux moi-même."]) assert.ok(choix.includes(t), t);
  // Ce que voit l'artisan : jamais « IA », « automatique », « précis », « exact » (les commentaires sont retirés).
  assert.doesNotMatch(choix.replace(/^import .*$/gm, ""), INTERDITS);
  const tarifs = sansCommentaires(lire("app/(public)/tarifs/page.tsx"));
  // Greg, 29 octobre 2026 : la phrase vient de `TARIFS` (domaine), la même partout.
  assert.ok(tarifs.includes("TARIFS.enUneLigne"));
  assert.doesNotMatch(tarifs, /\d+\s?€/);
});

// LA LANDING (Greg, 12 décembre 2026 ; RÈGLE CHANGÉE : avant, la « premium V3 » sans prix) : jamais les mots interdits,
// jamais une adresse écrite en dur, les prix tirés du domaine (jamais écrits à la main), ni Mission, ni magasin
// d'applications, ni Flouzeo, ni comparaison automatique, ni avis ; le pied discret.
test("la landing : aucun prix hors du menu, aucun mot interdit, aucun lien en dur", () => {
  const landingBrute = sansCommentaires(lire("app/(public)/decouvrir/landing-premium.tsx"));
  // « IA » sur la carte Quantitatifs (Greg, 13 décembre 2026 ; RÈGLE CHANGÉE : avant, jamais « IA » sur la landing) :
  // seulement cette pastille, une fois ; partout ailleurs, toujours interdit.
  assert.equal(landingBrute.split('badge: "IA"').length - 1, 1);
  const landing = landingBrute.replace('badge: "IA"', "");
  assert.doesNotMatch(landing, INTERDITS);
  assert.doesNotMatch(landing, /automatisée?s?/i);
  assert.doesNotMatch(landing, /https?:\/\/[a-z.-]*mobiiz\.fr/);
  assert.doesNotMatch(landing, /App Store|Google Play|Play Store|Flouzeo|compar|témoign|aggregateRating/i);
  // MISSIONS N'OUVRE PAS AU LANCEMENT (Greg, 12 décembre 2026 ; RÈGLE CHANGÉE : avant, jamais un mot de Mission) : elle
  // apparaît avec « Bientôt disponible » et un « Préviens-moi », jamais dans la grille de prix.
  assert.ok(landing.includes("Bientôt disponible") && landing.includes("<PrevenirMissions />"));
  // LES PRIX SEULEMENT DANS LE MENU (Greg, 12 décembre 2026 ; RÈGLE CHANGÉE : avant, une section « Les prix ») : aucun
  // montant ni section de prix sur la landing ; « Prix » du menu mène à /tarifs.
  assert.ok(!landing.includes('id="prix"') && !landing.includes("#prix"));
  assert.doesNotMatch(landing, /€|PRIX_LANCEMENT_PRO_HT|OFFRES\.pro|\/v1\/public\/tarif|PHRASE_PRIX_GARANTI|lirePrixLanding/);
  const menu = lire("components/landing-premium.tsx");
  assert.ok(menu.includes('{ href: "/tarifs", label: "Prix" }') && !menu.includes('"#prix"'));
  // Discrétion (Greg, 28 novembre 2026) : le pied mène aux mentions légales ; aucun bloc légal complet.
  assert.ok(landing.includes("PAGES_LEGALES") && !landing.includes("BLOC_LEGAL"));
  assert.ok(landing.includes('"Essayer gratuitement"'));
});

// RÈGLE CHANGÉE (Greg, 15 novembre 2026, nouveaux tarifs) : avant, « Analyses disponibles » et deux compteurs (devis,
// photos) → aucun compteur ni barre à l'écran ; un compte gratuit lit ce qui lui reste seulement dans la fenêtre
// « Analyser ce document ? », qui dit le type reconnu, puis « Annuler » ou « Analyser le document ».
test("Ma liste de matériaux : aucun compteur à l'écran ; la fenêtre « Analyser ce document ? » dit le type reconnu", () => {
  const info = sansCommentaires(lire("components/coup-de-main-ia.tsx"));
  for (const t of ["Analyses disponibles", "quotas.analyses.restantes", "quotas.scans.restantes"]) assert.ok(!info.includes(t), t);
  const fenetre = lire("components/nouveau-quantitatif.tsx");
  for (const t of ["Analyser ce document ?", "Ce document semble être un devis", "Ce document semble être une liste", "Annuler", "Analyser le document"]) assert.ok(fenetre.includes(t), t);
});


// LE PDF DANS L'ANIMATION (Greg, 12 décembre 2026) : la demande de prix se construit dans la scène ; plus de PDF fixe, plus
// de « Voir en grand », plus aucun fichier PDF ni image de PDF sur la landing.
test("la landing : la demande de prix est dans l'animation, sans PDF fixe", () => {
  const landing = lire("app/(public)/decouvrir/landing-premium.tsx");
  const sections = lire("components/landing-sections.tsx");
  assert.ok(!landing.includes("ApercuPdf") && !sections.includes("ApercuPdf"));
  const scene = lire("components/scene-devis.tsx");
  assert.ok(!sections.includes("Voir en grand") && !scene.includes("Voir en grand"));
  assert.ok(landing.includes("<SceneDevis"));
  assert.ok(scene.includes("Demande de prix — Matériaux") && scene.includes("Le chantier en bref") && scene.includes("1. Fournitures à chiffrer"));
  assert.ok(!sections.includes("ListeAnimee") && !landing.includes("ListeAnimee"), "l'ancienne animation est retirée");
  assert.ok(!/\.pdf["']/.test(scene));
  assert.ok(!/\.pdf["']/.test(landing) && !/\.pdf["']/.test(sections), "aucun lien vers un fichier PDF");
  for (const f of ["exemple-demande-de-prix.pdf", "pdf-demande-640.webp", "pdf-demande-1100.webp", "pdf-demande-page-1240.webp"]) assert.ok(!existsSync(join(src, "..", "public", "landing", "v4", f)), f);
});

// L'EXEMPLE « TA LISTE DE MATÉRIAUX » (Greg, 12 décembre 2026) : 2 203 ardoises, un crochet à pointe pour 5 (environ 441 à
// pointe, 1 762 à agrafe) en boîtes de 500, 12 ml de gouttière en 3 longueurs de 4 m ; jamais « 500 crochets ».
test("la landing : la liste d'exemple a les quantités corrigées", () => {
  const sections = lire("components/scene-devis.tsx");
  assert.ok(sections.includes('qte: 2203, unite: "pièces"'));
  assert.ok(sections.includes('qte: 4, unite: "boîtes de 500"'));
  assert.ok(sections.includes('qte: 1, unite: "boîte de 500"'));
  assert.ok(sections.includes('qte: 3, unite: "longueurs de 4 m"'));
  assert.ok(!sections.includes('unite: "crochets"'));
  assert.equal(Math.ceil(Math.round(2203 / 5) / 500), 1);
  assert.equal(Math.ceil((2203 - Math.round(2203 / 5)) / 500), 4);
});

// LE SLOGAN RESTE SUR LA PAGE D'ACCUEIL (Greg, 25 décembre 2026) : « Plus on est, moins on paie » est interdit seulement dans
// les e-mails et chez les négoces (test du serveur `slogan-jamais-dans-les-emails`) ; la page d'accueil, son titre, son aperçu de
// partage, la page Côtes-d'Armor et la page d'invitation le gardent.
test("la page d'accueil et ses pages sœurs gardent « Plus on est, moins on paie »", () => {
  for (const f of ["app/(public)/decouvrir/landing-premium.tsx", "app/(public)/decouvrir/page.tsx", "lib/partage.ts", "components/page-locale/page-locale.tsx", "app/(entree)/invitation/[code]/page.tsx"]) {
    assert.match(sansCommentaires(lire(f)), /plus on est,? moins on paie/i, f);
  }
});
