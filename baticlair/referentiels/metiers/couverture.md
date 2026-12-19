---
code: couverture
metier: roofing
nom: Couverture, zinguerie
etat: relu
version: 2026-10-13
moteur: tiroir
document: docs/referentiel-couverture.md
---

# Couverture, zinguerie

Le métier garde son tiroir (`packages/domain/src/referential/data/roofing.ts`) et son référentiel complet, écrit et relu
par le fondateur : `docs/referentiel-couverture.md` (sections 1 à 52). Mission du 19 octobre : « couverture (existe, ne
touche pas) ». Cette fiche ne sert qu'au registre des métiers couverts.

Base de référence (mission du 19 novembre 2026) : `referentiels/couverture/fiche-couverture.json`, classée famille >
marque > modèle, et sa carte des régions `referentiels/couverture/carte-regions.json` (format commun :
`docs/format-base-metier.md`). Le tiroir y passe ses données par étapes, tests verts à chaque pas.

Deux cartes à ne jamais mélanger (Greg, 5 décembre 2026). La question d'exposition de Mobiiz suit les zones du NF DTU 40.11
(ardoise) : Zone 1, 2, 3, « Site exposé ». VMZINC (joint debout, largeur de bobine, pattes) raisonne en régions de vent
NV65 / Eurocode 1, une autre carte. Les libellés de la bobine ne citent ni l'une ni l'autre. Règle prudente de Greg, seulement
quand le couvreur répond « Je ne sais pas » à « Bobine de 500 ou de 650 ? » : 500 en Zone 3, en « Site exposé » ou sans
exposition dite, 650 ailleurs, toujours « À vérifier ». Pattes du joint debout : tableau VMZINC 36.2, « À vérifier » jusqu'à
la validation de Greg sur un vrai chantier.
