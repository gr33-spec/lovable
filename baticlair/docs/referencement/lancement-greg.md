# Référencement : ce que Greg fait lui-même au lancement (8 décembre 2026)

Gratuit. Environ 45 minutes en tout. Dans l'ordre, le jour où mobiiz.fr ouvre (étape 17 de `MISE-EN-PROD.md`),
une fois que Claude Code a posé `INDEXATION_SITE=on` et vérifié le pare-feu de Vercel.

## 1. Google Search Console (15 min)

Le détail, écran par écran : `search-console-bing.md`.

1. search.google.com/search-console → « Ajouter une propriété » → **Domaine** → `mobiiz.fr`.
2. Copier la ligne `google-site-verification=…`.
3. Vercel → équipe gr33-spec → Domains → `mobiiz.fr` → DNS Records → Add Record : Type `TXT`, Name vide, Value = la ligne.
   Ne pas toucher à la ligne `forward-email`.
4. Search Console → « Valider » (réessayer 10 minutes plus tard si besoin).
5. Menu « Sitemaps » → taper `sitemap.xml` → « Envoyer ».
6. « Inspection de l'URL » sur `https://mobiiz.fr/`, `https://mobiiz.fr/tarifs` et
   `https://mobiiz.fr/couvreurs-cotes-d-armor` → « Demander l'indexation » pour chacune.

## 2. Bing Webmaster Tools (5 min)

bing.com/webmasters → « Importer depuis Google Search Console ». Bing reprend le site et le sitemap. Bing nourrit aussi
les réponses de ChatGPT et de Copilot.

## 3. Fiche Google Business Profile de Mobiiz (15 min, puis un code reçu)

1. business.google.com → « Ajouter votre entreprise » → nom : **Mobiiz**.
2. Catégorie : « Éditeur de logiciels » (ou « Service informatique »).
3. « Avez-vous un établissement que les clients peuvent visiter ? » → **Non** (l'adresse du siège n'est jamais montrée).
4. Zone desservie : Côtes-d'Armor, Bretagne (élargir plus tard).
5. Site web : `https://mobiiz.fr`. Téléphone : seulement si tu veux le montrer publiquement. E-mail : contact@mobiiz.fr.
6. Description courte, sans prix ni promesse : « Mobiiz aide les artisans du bâtiment à préparer leur liste de matériaux,
   demander les prix à leurs négoces et acheter en groupe. »
7. Validation : Google demande une vidéo ou un courrier. Suivre ce qu'il propose.
8. Ajouter le logo (`apps/web/public/marque/logo-mobiiz-sombre.png`) et l'image de partage (`marque/partage.png`).

## 4. À vérifier une fois (5 min)

- Taper `https://www.mobiiz.fr` : doit renvoyer vers `https://mobiiz.fr` (Vercel › Domains : `www` en « Redirect to
  mobiiz.fr »).
- Coller `https://mobiiz.fr` dans WhatsApp et dans le débogueur de partage de Facebook
  (developers.facebook.com/tools/debug) : le logo et la belle image doivent apparaître.

## Plus tard (pas le jour J)

- Ouvrir les sites des artisans aux moteurs : demander à Claude Code de poser `PAGES_ENTREPRISES_INDEXEES=on` en
  production (les deux projets). Chaque site publié entre alors seul dans le plan du site.
- Ouvrir d'autres pages locales : seulement avec de vrais couvreurs du département.
