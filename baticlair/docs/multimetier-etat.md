# Passe « multimétier : préparer les autres métiers » : état

> À relire avant de continuer si la session s'arrête. Mis à jour à chaque étape. Demande de Greg : 24 décembre 2026.

## Règles de la passe

- Branche de test `claude/saas-achat-artisans-prompt-1lyihx` uniquement ; jamais `main`, jamais la production, aucune clé de production.
- Aucune dépense hors IA, aucun vrai e-mail ni SMS, aucune migration destructive, aucun DNS, Stripe en test.
- Verrou `banc-quantitatif/COORDINATION.md`. La passe 2 du quantitatif couverture (session vigilant-hopper) tient la conversation,
  la fiche chantier, le moteur et la liste : **on n'y touche pas**. Les packs vivent à part ; ce qu'il faudra brancher est noté
  dans COORDINATION.md (section « Multimétier : à brancher »).
- IA réelle : 5 € au total, vérifié avant chaque appel (registre `packages/domain/test/packs/banc/cout-ia.json`) ; le reste en rejeu.
- Décision de Greg : au lancement, Mobiiz reste en couverture. Les autres métiers sont derrière un interrupteur, visibles
  seulement sur les comptes de test. Aucun artisan ne les voit.
- Règle d'or : le moteur calcule, l'IA ne fait que remplir. Rien d'inventé. Ni norme ni DTU vérifiés. Référence inconnue =
  désignation générique « à préciser avec ton négoce ».

## Où est le code

- Socle des packs : `packages/domain/src/packs/` (`modele.ts`, `texte.ts`, `moteur.ts`, `remplir-code.ts`, `remplir-ia.ts`,
  `conversation.ts`, `registre.ts`, `ouverture.ts`).
- Un dossier par métier : `packages/domain/src/packs/<metier>/pack.ts`.
- Tests et banc : `packages/domain/test/packs/` (sous-dossier : l'audit des règles de couverture ne le balaie pas).
- API : `apps/api/src/modules/packs-metier/`. Écran : `apps/web/src/app/(app)/essai-metiers/`.

## Étapes

1. [en cours] Socle commun des packs + pack modèle (zinguerie).
2. [à faire] Packs : charpente, isolation et plaquiste, menuiserie, maçonnerie, peinture, plomberie, électricité.
3. [à faire] Interrupteur (coupé par défaut, comptes de test) : API, écran, test « intrus ».
4. [à faire] Banc : 15 cas par métier + 10 multi-métiers, deux notes (justesse, guidage).
5. [à faire] Agents testeurs par métier (pressé, perdu, brouillon, photo ou PDF, négoce) + moteur, UX, intrus.
6. [à faire] Passage à la vraie IA (plafond 5 €), corrections, rejeu.
7. [à faire] Suite complète, vérification GitHub verte, mise en ligne sur le site de test, compte rendu.

## Journal

- 24 décembre 2026 : exploration faite. Constats : pas de notion de compte de test ; la zinguerie n'a pas de fiche de calcul ;
  la conversation et la fiche chantier communes sont pleines de règles de toit (fichiers sous verrou).
