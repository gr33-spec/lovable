# Lexique couverture / zinguerie

Validé par Greg le 12 décembre 2026 (`python3 valider_lexique.py` : tout passe). 120 termes, 406 formes, 32 cas de recette.

- `couverture-zinguerie.json` : le lexique tel que livré (ne pas le modifier à la main).
- `ajouts.json` : **les termes ajoutés plus tard** (régionaux, d'atelier). C'est le seul fichier à toucher pour ajouter un mot.
- `rapprochement.json` : le lien concept → familles du référentiel et produits du catalogue (aucun produit créé).
- `cas-recette.json` : les 32 cas, rejoués par `packages/domain/test/lexique-*.test.ts`.
- `inventaire-multimetier-a-revoir.json` : non chargé, hors activation.

## Ajouter un terme régional (aucun code)

Dans `ajouts.json`, ajouter une entrée au format du schéma (`schema.json`) :

```json
{
  "id": "goulotte_bzh",
  "libelle": "Goulotte (Trégor)",
  "famille": "evacuation_eaux",
  "definition": "Mot entendu dans le Trégor pour une naissance de gouttière.",
  "metier": ["zinguerie"],
  "statut": "a_reviser",
  "sources": ["greg-2026-12"],
  "alias": [{ "forme": "goulotte", "normalisee": "goulotte", "mode": "confirmation", "source": "greg-2026-12", "provenance": "Dit par un couvreur de Lannion, chantier du 14/12" }],
  "contexte": { "positifs": ["gouttiere", "zinc", "descente"], "negatifs": ["electrique", "cable"] },
  "action": "rattacher au concept naissance"
}
```

et la source dans `sources` (`"greg-2026-12": { "titre": "…", "url ou contexte": "…" }`).

- Un terme ajouté naît **`a_reviser`** : il est lu mais n'agit pas. Il agit quand Greg le passe à **`documente`**.
- Trois modes : `lexical` (le mot suffit), `contextuel` (il faut un indice du même poste), `confirmation` (avec un indice : appliqué avec un ⓘ ; sans indice : une question courte oui / non).
- Les indices (`positifs`, `negatifs`) ne valent que dans le même poste (même ligne du devis, même morceau de dictée).
- Pour que le terme range un article, ajouter son concept dans `rapprochement.json` (familles du référentiel).
- Le build (`pnpm -s build` dans `packages/domain`) relit les deux fichiers ; lancer `python3 valider_lexique.py` avant.
