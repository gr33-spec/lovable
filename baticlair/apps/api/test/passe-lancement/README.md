# Passe « parfait avant lancement » (24 décembre 2026)

48 cas de couvreur breton (24 dictées T, 15 devis P, 9 saisies à la main S), un compte neuf par cas.

- `scenarios/<id>.json` : ce que l'artisan écrit ou dit. `attendus.json` : la liste d'un vrai couvreur (`attendu`), les lignes tolérées (`admis`), les fausses (`interdits`), les questions.
- Jouer : `node scripts/banc-vraie-ia.mjs <dossier> <api> test/passe-lancement/scenarios/*.json`, puis noter : `node scripts/noter-passe.mjs <dossier>`.
- À la vraie IA : workflow « Vraie lecture », `banc`, `dossier=test/passe-lancement/scenarios`, `chantiers=T01,P02,…`, `budget` (plafond vérifié avant chaque appel).
- Les crochets de gouttière non dits sont une case « Suggestions » (règle du 18 novembre) : tolérés, jamais exigés.
