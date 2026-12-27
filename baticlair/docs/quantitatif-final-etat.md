# Quantitatif conversationnel : état (Greg, 27 décembre 2026)

> Reprise : lire ce fichier. Branche de travail `claude/admiring-thompson-6mgyze` ; mise en ligne sur `claude/saas-achat-artisans-prompt-1lyihx` (site de test) quand « CI BatiClair » est verte. Verrou posé dans `banc-quantitatif/COORDINATION.md`. Vraie IA : 10 $ au plus, comptés ici avant chaque lancement.

## Ce qu'il y avait entre ses mots et la réponse

| Couche | Aide ou bride | Décision |
|---|---|---|
| Modèle vocal avec sa consigne et son outil | bride (deux cerveaux) | la voix écoute et lit, rien d'autre |
| Dictée remise au propre (un appel), puis rangement | bride (un résumé) | retirée du chemin : le cerveau reçoit ses mots |
| Cerveau : 60 consignes, 7 outils, jusqu'à 6 allers-retours | bride (lent, contradictoire) | une consigne courte, un seul appel, il parle d'abord et remplit ensuite |
| Fil limité à 16 messages coupés à 600 caractères | bride (oublis) | toute la conversation |
| Relances, recentrages, trois réponses à côté, phrases réécrites par le code | bride | retirés du chemin |
| Étape « questions » avant la liste, façonnage obligatoire | bride (bloque) | la liste vit dès le premier mot, aucune question obligatoire |
| Relecture du code (rien d'inventé, unités), moteur | aide | gardés |

## Architecture

1. La voix (`voix-realtime`) écoute, transcrit et lit. 2. Le cerveau (`packages/domain/src/conversation/`) reçoit ses mots, toute la conversation, la fiche et les trous ; il répond, puis écrit ses gestes ligne par ligne ; le code les vérifie. 3. Le moteur recalcule la liste ; le code pose UNE question par trou, une seule fois.

## Dépense (plafond 10 $)

| Lancement | Coût |
|---|---|
| Cumul | 0 $ |

## Étapes

1. [en cours] Cerveau, gestes, carnet des questions (domaine), tests.
2. [ ] Route en continu (serveur), un seul chemin voix / texte / dictée / photo / devis.
3. [ ] Règles de Greg : zone de vent jamais, tuiles, arrondis, mots du métier, phrases interdites.
4. [ ] Écran : conversation et tableau en direct.
5. [ ] Voix : départ sous la seconde.
6. [ ] Banc : anciens cas, sessions de Greg, 30 nouveaux ; deux cerveaux comparés.
7. [ ] Suite complète, mise en ligne, vidéo, compte rendu.

## Dépense réelle (plafond 10 $)

| Quand | Quoi | Coût |
|---|---|---|
| 27/12, 15 h 38 UTC | Banc conversation, 10 cas (arrêté) | 0,20 $ |
| 27/12, 15 h 38 UTC | Erreur de ma part : l'ancien banc de lecture (DE00000071) est parti avec, arrêté aussitôt ; compté au plus cher | 0,35 $ |

## Point du 27 décembre (soir)

- Banc C01 à C36, premier passage à la vraie IA (Sonnet 5.5) : 8,92 de moyenne, 0,133 $ pour 48 appels, première phrase en 0,84 s de moyenne.
- Cause des 11 cas ratés : le cerveau comprenait tout, mais ses lignes repassaient par le lecteur de dictées, qui recolle et devine. Refait : chaque article arrive avec ses cases (article, quantité, unité, longueur) et devient une ligne directement (`enElement`, `conversation.ts`).
- En cours : l'écran unique (`components/conversation.tsx`, `tableau-chantier.tsx`, `lib/conversation.ts`), puis la voix phrase par phrase (`voix-realtime.ts`).
