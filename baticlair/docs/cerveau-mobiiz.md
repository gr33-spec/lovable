# Le cerveau de Mobiiz (plan, 29 novembre 2026)

« L'IA comprend, le moteur calcule, le code vérifie. »

1. **Ce qu'on garde.** La fiche chantier (seule source de vérité), le moteur et son banc (99/99), le contrôle avant envoi, les + / −, « Ajouter un article » et le PDF.
2. **Ce qui change.** Chaque message de l'artisan (texte, dictée, bouton, et la conversation après un devis) part à UNE boucle IA : Opus 5.5, avec des outils. Avant, il passait par un lecteur de phrases en code, qui remplissait des cases.
3. **Ce que l'IA reçoit.** Toute la conversation, la fiche (éléments et données), la liste calculée, la fiche couverture (règles de Greg, ouvrages et questions du moteur) et les unités de vente.
4. **Ses outils, ses seules mains :**
   - `modifier_fiche` : ajouter, changer ou retirer un élément ou une donnée ;
   - `calculer` : le moteur recalcule toute la liste ;
   - `ouvrage_inconnu` : des articles proposés, « À vérifier », avec leur calcul expliqué ;
   - `poser_question` : une question à la fois, avec des boutons ;
   - `expliquer` : le détail du calcul d'une ligne.
5. **Les garde-fous, dans le code.** Chaque appel d'outil est relu. Une phrase de l'artisan n'entre jamais en ligne. Une question sur une donnée déjà dans la fiche est refusée, avec sa valeur rendue à l'IA. Une clé, une valeur, un élément ou une unité inconnus sont refusés avec la raison, et l'IA corrige.
6. **La réponse.** 1 à 3 phrases, au tutoiement. Les boutons de sa question sont de vrais boutons.
7. **Sans IA** (coupée, en panne, budget atteint, droits épuisés) : le lecteur en code d'aujourd'hui répond, comme avant.
8. **Coût et temps.** Effort bas, cache du prompt (fiche métier et outils), 6 appels d'outils au plus par message, moins de 10 s visés. « Je réfléchis… » s'affiche à l'écran. Chaque tour compte dans `BUDGET_IA_JOUR` et les droits du compte.
9. **Journal.** Chaque tour est gardé : le texte, les appels d'outils, leurs refus et la fiche d'après. Il servira au journal de débogage.
10. **Tests sans dépense.** Un double scripté joue le modèle, comme les lectures enregistrées. Aucun test n'appelle la clé de Mobiiz.
11. **La preuve, le faux couvreur.** 50 conversations au moins, non écrites à l'avance, dont les deux dictées de Greg mot pour mot. Le cerveau y est joué par des agents Claude de la même famille (Opus 5.5), avec le même prompt et les mêmes outils, branchés sur le vrai code (outil en ligne de commande). Un couvreur et un juge séparés.
12. **Ce qui ne passe pas** devient une conversation enregistrée au banc, un test permanent.
13. **Mise en ligne** seulement quand les 50 sont propres, chaîne verte et banc 99/99.
