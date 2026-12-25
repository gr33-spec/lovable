# Recette de nuit : tout Mobiiz de bout en bout (hors quantitatif et sites)

Demandée par Greg le 25 décembre 2026. Ce fichier dit où en est la passe, pour reprendre si la session s'arrête.
Une nouvelle session lit ce fichier et continue sans refaire ce qui est validé.

## Règles de la passe

- Branche de test seulement (`claude/saas-achat-artisans-prompt-1lyihx`), jamais `main`, jamais la prod, aucune clé de prod.
- Aucun vrai e-mail ni SMS, Stripe en mode test, aucune migration destructive, aucun DNS.
- Appels IA réels : plafond 5 € pour toute la passe, vérifié avant chaque appel. Compteur plus bas.
- Fichiers pris par les autres discussions (verrou `banc-quantitatif/COORDINATION.md`) : on note, avec capture, on ne corrige pas.
  - Quantitatif : `packages/domain/src/{cerveau,fiche-chantier,lecture,lexique,referential,trust}`, `apps/api/src/modules/{quantitatifs,takeoff,interpretation,voix}`,
    `apps/web/src/components/{chat-mobiiz,barre-conversation,liste-en-direct,journey,nouveau-quantitatif,project-takeoff,supply-list,mode-conversation,conversation-en-direct}.tsx`, `lib/voix-realtime.ts`, page Confidentialité.
  - Sites artisans : `page-entreprise/*` (site, moteur, API), parcours `site-*`, `ma-page`, `avant-apres`.
  - Multimétier : `packs/*`, `essai-metiers`.
  - Écriture de l'e-mail : `send-preview.tsx`, `ecrire-email` (pas de « LIBRE » écrit après le 24/12 22:54).
  - Landing / SEO : page d'accueil publique et pages de référencement.

## Installation locale (à refaire dans une nouvelle session)

- `service postgresql start`, mot de passe local `postgres`, bases `baticlair_test`, `baticlair_e2e`, `baticlair_recette`.
- Instance de recette : API sur 4100, site sur 3100, configuration de test.mobiiz.fr (Missions, assistant allumés), e-mails
  capturés, IA factice, aucune clé. Les ports 3000 et 4000 restent libres pour les suites de tests.
- Trois moteurs de navigateur : Chromium (Chrome, Edge, Android), Firefox, WebKit (Safari Mac et iPhone).
- 15 profils : iPhone Safari, iPhone appli installée, iPhone SE, Android, Chrome Windows 1366×768, Chrome 1920×1080,
  Edge 1920×1080, Safari Mac 1440×900, Firefox 1366 et 1920, grand écran 2560×1440, demi-fenêtre (960 et 683), zoom 125 % et 150 %.

## Coût IA de la passe

- 0,00 € sur 5,00 € (aucun appel réel à ce stade ; les testeurs tournent sur l'IA factice).

## Étapes

- [x] 0. Installation, lecture des règles et du verrou.
- [ ] 1. Passe 1 des agents testeurs (6 parcours × téléphone et ordinateur).
- [ ] 2. Corrections hors fichiers pris, tests ajoutés.
- [ ] 3. Rejeu des parcours qui échouaient.
- [ ] 4. Suite complète, vérification GitHub verte, mise en ligne sur le site de test.
- [ ] 5. Compte rendu.

## Constats et corrections

(rempli au fil de la passe)

1. **Faille, haute : un seul e-mail reçu gelait le serveur.** Un e-mail HTML hostile (balises jamais fermées, longues suites
   d'espaces) faisait tourner `texteDuHtml` sans fin ; une entité `&#x110000;` rendait une erreur 500 au webhook.
   Corrigé dans `packages/domain/src/messagerie/citation.ts` (lecture en un passage, taille plafonnée à 200 Ko, entité bornée).
   Tests : `packages/domain/test/emails-cites.test.ts` (« un e-mail hostile ne gèle jamais la lecture »). FAIT, pas encore poussé.

## Noté pour les autres discussions (sans y toucher)

(rempli au fil de la passe ; captures dans `docs/recette-nuit/`)

## Décisions produit ou prix pour Greg

(aucune à ce stade)
