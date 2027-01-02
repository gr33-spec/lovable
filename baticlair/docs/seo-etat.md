# Vitesse, référencement, accessibilité : état (mis à jour le 25 décembre 2026)

Mesures Lighthouse « téléphone », en local, sur le site construit (`pnpm build && pnpm start`), base de test. Une mesure
bouge de ± 3 points d'un passage à l'autre. Score = performance / accessibilité / bonnes pratiques / référencement.

## Scores

| Page | Avant (25 déc.) | Après (25 déc.) |
| --- | --- | --- |
| Accueil `/` | 87 / 96 / 100 / 69 | 95 / 100 / 100 / 69 |
| Tarifs `/tarifs` | 94 / 100 / 100 / 69 | 95 / 100 / 100 / 69 |
| Connexion `/connexion` | 96 / 100 / 100 / 66 | 97 / 100 / 100 / 66 |
| Site d'artisan `/e/…` (Horizon, design 2026) | 91 / 100 / 96 / 58 | 87 à 91 / 100 / 96 / 69 (non touché, voir plus bas) |

Référencement à 66-69 : le seul point refusé est « noindex », voulu partout sauf sur mobiiz.fr en production
(`lib/indexation.ts`). Tous les autres contrôles de référencement passent (titre, description, liens, langue, adresse
officielle, robots.txt valide).

## Corrigé le 25 décembre 2026

- Vitesse : la police des titres « niveau studio » (Bricolage étroite) et `landing.css` (31 Ko) étaient chargées par TOUTES
  les pages publiques, landing comprise, sans servir. Elles ne le sont plus que par /couvreurs, les mentions légales et
  l'accès négoce (`app/(public)/titre.tsx`, un `layout.tsx` par page). Accueil : 87 → 95.
- Accessibilité : l'étiquette « IA » de la carte Quantitatifs avait un `aria-label` interdit sur un `span` (`role="img"`
  ajouté) ; lien « Aller au contenu » au premier Tab ; contour de focus noir en mode jour (le jaune se perdait sur l'ivoire)
  et sur les champs.
- Référencement : titres propres pour `/connexion` (« Se connecter · Mobiiz »), `/commencer` (« Créer mon compte · Mobiiz »,
  avec l'aperçu de partage, c'est le lien des invitations) et `/negoce/connexion` (« Accès négoce · Mobiiz ») ; avant,
  « Mobiiz » seul.
- Aperçu de partage (`/marque/partage.png`) refait : sans slogan, avec une vraie capture du groupé (avant : « PLUS ON EST, MOINS
  ON PAIE » et une capture où l'on lisait « Catalogue de test 22 », « Tuile », « Fenêtre de toit »).
- Page d'accueil, phrases justes : les trois captures du groupé sont refaites sur l'appli d'aujourd'hui (avant : « Livré sur
  chantier / Retrait au dépôt », retiré le 12 décembre, et un catalogue de test) ; l'étape 1 dit « le code postal du
  chantier » (c'est ce que l'appli demande) ; le slogan est retiré de la page, de son titre et de l'aperçu de partage.

## Le slogan (Greg, 25 décembre 2026, soir)

« Plus on est, moins on paie » revient sur la page d'accueil, la page Côtes-d'Armor, la page d'invitation et l'image de
partage. Interdit seulement dans les e-mails et chez les négoces (test `slogan-jamais-dans-les-emails`). Scores inchangés
(accueil 95/100/100, tarifs 95/100/100).

## Sites d'artisans (repris le 25 décembre au soir, verrou libéré)

- Fait : le bloc « Entre pros » répond 204 à un visiteur sans compte (avant : 401 et une erreur dans la console). Bonnes
  pratiques 96 → 100.
- JavaScript « inutilisé » (53 Ko) : ce sont les deux morceaux communs de Next et React (routeur, hydratation), chargés par
  toute page Next ; rien à retirer sans changer d'outil. CSS : 14 Ko inutilisés sur la feuille des sites (toutes les
  rubriques des dix modèles) ; la couper par modèle est possible plus tard, gain faible.
- Photo d'accueil : l'audit d'optimisation des images passe maintenant (design 2026, AVIF/WebP aux bonnes tailles).
- Performance du site artisan mesurée à 90 (avant 87 à 91).

## Historique : noté le matin, avant reprise


- Titre, description, données structurées (entreprise locale) et aperçu de partage : présents (vérifiés le 25 décembre).
- Un visiteur déclenche `GET /v1/pages-entreprises/<adresse>/entre-pros`, qui répond 401 : erreur dans la console (bonnes
  pratiques 96). Ne l'appeler que pour un compte connecté.
- JavaScript : 53 Ko inutilisés au premier affichage (dont un morceau de 45 Ko à moitié inutilisé) ; CSS : 15 Ko inutilisés
  sur 17. Performance 87 à 91 selon la mesure : la photo d'accueil (LCP) attend 1,8 s de rendu.
- La photo d'accueil par défaut (`/site/photos/roofing-800.avif`, 53 Ko) gagnerait 20 Ko avec une compression plus forte.

## Reste, hors de cette passe

- La feuille de style de toute l'appli (`globals.css`) reste chargée par la landing (décision du 9 décembre : on n'y touche pas).
