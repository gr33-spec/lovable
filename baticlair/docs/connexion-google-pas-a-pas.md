# « Continuer avec Google » : créer la clé (Greg, 19 décembre 2026)

Tu la crées toi-même et tu la ranges toi-même dans Vercel. Ne la colle jamais dans une discussion.
Compte Google à utiliser : celui qui gérera Mobiiz (pas un compte d'artisan). Durée : 10 minutes.

## 1. Le projet
1. Ouvre https://console.cloud.google.com et connecte-toi.
2. En haut à gauche, le sélecteur de projet → « Nouveau projet » → nom : **Mobiiz** → « Créer ».
   *Tu dois voir* : « Mobiiz » écrit dans le sélecteur en haut.

## 2. L'écran de consentement (ce que l'artisan voit chez Google)
1. Menu ☰ → « API et services » → « Écran de consentement OAuth » (ou « Google Auth Platform »).
   Bouton « Commencer ».
2. **Informations sur l'application** : nom **Mobiiz**, e-mail d'assistance **contact@mobiiz.fr** → « Suivant ».
3. **Audience** : **Externe** → « Suivant ».
4. **Coordonnées** : contact@mobiiz.fr → « Suivant », coche l'accord → « Créer ».
   *Tu dois voir* : une page « Présentation » avec « Mobiiz ».
5. Onglet **Branding** : « Domaines autorisés » → ajoute **mobiiz.fr** ; page d'accueil https://mobiiz.fr,
   règles de confidentialité https://mobiiz.fr/confidentialite, conditions https://mobiiz.fr/cgu → « Enregistrer ».
   Pas de logo pour l'instant (un logo déclenche une vérification de Google de plusieurs jours).
6. Onglet **Audience** : « Publier l'application » → confirmer.
   *Tu dois voir* : « État de publication : En production ». Sans ça, seuls les comptes Google listés en « test »
   peuvent se connecter.
   (Mobiiz ne demande que le nom et l'e-mail : aucune vérification de Google n'est nécessaire.)

## 3. La clé (l'« ID client »)
1. Onglet **Clients** → « Créer un client ».
2. Type d'application : **Application Web**, nom : **Mobiiz test**.
3. « Origines JavaScript autorisées » → **https://test.mobiiz.fr**
4. « URI de redirection autorisés » → **https://test.mobiiz.fr/v1/auth/callback/google**
   (exactement, sans « / » à la fin).
5. « Créer ».
   *Tu dois voir* : une fenêtre avec l'**ID client** (finit par `.apps.googleusercontent.com`) et le
   **Code secret du client**. Laisse-la ouverte pour l'étape 4.

## 4. Ranger la clé dans Vercel
1. https://vercel.com → projet **baticlair-api** → « Settings » → « Environment Variables ».
2. Ajoute deux variables, chacune avec : environnement **Preview** seulement, branche
   **claude/saas-achat-artisans-prompt-1lyihx**, case « Sensitive » cochée :
   - `GOOGLE_CLIENT_ID` = l'ID client ;
   - `GOOGLE_CLIENT_SECRET` = le code secret.
   *Tu dois voir* : les deux noms dans la liste, avec la branche de test.
3. Dis-le à Claude Code : il relance la mise en ligne du site de test et vérifie le bouton.

## Ce qui se passe ensuite
- Sur test.mobiiz.fr/connexion, « Continuer avec Google » apparaît au-dessus de l'e-mail et du mot de passe.
- Il sert à se connecter à un compte Mobiiz qui existe déjà (même adresse e-mail, confirmée). Il ne crée jamais de
  compte : l'inscription garde ses étapes (métier, département, conditions, portable).
- Pour la production, plus tard : un second client « Mobiiz » avec https://mobiiz.fr et
  https://mobiiz.fr/v1/auth/callback/google, rangé dans Vercel en **Production** (MISE-EN-PROD.md).
