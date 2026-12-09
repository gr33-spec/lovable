# Alertes du groupé et installation de Mobiiz : proposition (9 décembre 2026)

Étape 1 seulement : rien n'est codé. Greg valide, corrige ou retire chaque point. Maquettes : `docs/maquettes/alertes-installation-2026-12-09.png`.

## Ce qui existe déjà (rien à refaire)

- Notifications sur le téléphone (Web Push) : clés, envoi, abonnement de l'appareil (`apps/api/src/platform/push/`, `apps/web/src/lib/push.ts`). Aujourd'hui elles servent à « ta liste est prête ».
- Réglages des alertes par rubrique (`reglage_alertes` : groupe, prix, site, missions) et par canal (e-mail, notification).
- La cloche de l'appli, et un petit guide « ajoute Mobiiz à l'écran d'accueil » (`install-hint.tsx`).
- Les étapes d'une session (ouverte, clôturée, offres) sont connues du serveur (`sessions-groupees.service.ts`).

## 1. Les alertes du groupé

### Les cinq alertes (textes exacts)

| # | Déclencheur | Qui la reçoit | Titre | Texte |
|---|---|---|---|---|
| A1 | Une session s'ouvre pour une famille active dans le département | Artisans du département dont le métier vend cette famille, pas encore inscrits | Groupé ouvert dans le 22 | Ardoise 32 × 22 : clôture le 20 décembre. Ajoute tes quantités. |
| A2 | Un artisan ajoute un article à une session | Artisans du département, du métier, PAS encore dans cet article, ayant déjà ouvert Mobiiz dans les 60 jours | Un couvreur du 22 vient de s'ajouter | Ardoise 32 × 22. Toi aussi ? Clôture dans 5 j. |
| A3 | La famille atteint son minimum d'artisans | Les artisans déjà inscrits dans la famille | Le groupé part | Ardoise : 2 artisans dedans. Les négoces seront consultés à la clôture. |
| A4 | 48 h avant la clôture | Les artisans déjà inscrits (pour vérifier leur quantité) | Clôture dans 48 h | Vérifie ta quantité d'ardoise 32 × 22 avant le 20 décembre. |
| A5 | Les offres sont validées | Les artisans inscrits | Ton offre est arrivée | Groupé ardoise : regarde le prix et décide. |

Notes sur les textes :
- Jamais un nom d'entreprise ; « un couvreur du 22 », c'est tout.
- Jamais un volume tant que moins de 3 entreprises sont inscrites (A3 dit le nombre d'artisans, jamais une quantité ; à partir de 3, on peut ajouter « 12 000 ardoises en tout »).
- A2 n'est jamais envoyée à celui qui vient d'ajouter, ni pour un ajout fait par la même entreprise depuis un autre chantier.
- A5 remplace l'alerte « offre reçue » qui existe déjà : une seule alerte pour la même chose.

### Les règles anti-harcèlement (codées dans le domaine, testées)

1. Au plus UNE alerte « groupé » par jour et par artisan, tous canaux confondus. Si deux tombent le même jour, on garde la plus utile, dans cet ordre : A5, A4, A3, A1, A2. L'autre est perdue (sauf A5, qui attend le lendemain).
2. A2 : au plus une par jour ET au plus deux par session et par artisan. Après deux A2 ignorées (aucune ouverture de Mobiiz), plus d'A2 jusqu'à la prochaine session.
3. Heures calmes : rien entre 20 h et 7 h 30 (heure de Paris), rien le dimanche. Une alerte prévue dans ces heures part au prochain créneau permis (7 h 30, lundi 7 h 30 pour le dimanche), sauf si elle n'a plus de sens (session clôturée entre-temps : jetée).
4. Volumes cachés sous 3 entreprises (règle déjà en place).
5. Pas d'alerte « groupé » à un compte qui a tout coupé dans Profil › Notifications, ni à un département où aucune famille n'est active.

### Les trois canaux

| Canal | Quand | Contenu |
|---|---|---|
| Notification sur le téléphone | Mobiiz installé et notifications acceptées | Titre et texte ci-dessus, logo Mobiiz, un toucher ouvre l'écran Groupés à l'article. |
| Dans l'appli | Toujours | La cloche + une vignette en haut de l'onglet Groupés et de l'accueil (maquette 1) : fond noir Mobiiz, pastille jaune, titre, texte, petit chrono « 4 j 6 h » jusqu'à la clôture, bouton « Ajouter » ou « Voir ». Une seule vignette à la fois, fermable (✕), elle ne revient pas pour la même alerte. |
| E-mail | Au plus une fois par jour, à 7 h 30 | « Ton groupé du jour » : l'alerte du jour (une seule) et un bouton « Voir le groupé ». Même mise en page que les autres e-mails. Pas d'e-mail pour A2 (trop léger pour un e-mail). |

### Les réglages (Profil › Notifications)

Une grille « Achats groupés » : une ligne par type, une colonne par canal.

| | Téléphone | Dans l'appli | E-mail |
|---|---|---|---|
| Nouveau groupé ouvert | oui | oui | oui |
| Un artisan vient de s'ajouter | oui | oui | — |
| Le groupé part | oui | oui | non |
| Rappel 48 h avant la clôture | oui | oui | oui |
| Offres arrivées | oui | oui | oui |

« Dans l'appli » ne se coupe pas pour « Offres arrivées » (c'est le moment de décider). Les valeurs ci-dessus sont celles par défaut.

Migration additive à prévoir : une colonne JSON `groupe_canaux` dans `reglage_alertes`, et une table `alerte_groupe` (artisan, type, session, prévue le, envoyée le, canal) pour compter « une par jour » et ne jamais envoyer deux fois.

## 2. Installer Mobiiz sur le téléphone

### Quand le proposer

- Après la première action utile : le premier quantitatif envoyé aux négoces, OU le premier article ajouté au groupé. Une feuille qui monte du bas (maquettes 2 à 4), une seule fois.
- Plus une petite carte discrète sur l'accueil, sous « Mon activité » : « Mets Mobiiz sur ton écran d'accueil · Installer ». Fermable.
- « Plus tard » : on ne redemande pas avant 7 jours (feuille et carte). Après trois « Plus tard », plus jamais la feuille ; la carte reste dans Profil.
- Jamais si Mobiiz est déjà installé (ouvert en mode application), ni sur ordinateur.

### Selon l'appareil (détection par le navigateur)

| Appareil | Ce qu'on montre |
|---|---|
| Android (Chrome, Samsung Internet, Edge) | Titre « Mobiiz sur ton écran d'accueil ». Texte « Un toucher pour ouvrir Mobiiz comme une appli, et être prévenu des groupés. » Bouton jaune « Installer Mobiiz » (la vraie fenêtre d'installation du téléphone), lien « Plus tard ». |
| iPhone, Safari | Même titre. Deux étapes avec une flèche jaune animée vers le bouton Partager en bas : « 1. Touche Partager », « 2. Choisis Sur l'écran d'accueil ». Bouton « J'ai compris ». |
| iPhone, Chrome | Même chose, flèche vers le bouton Partager en HAUT à droite (dans la barre d'adresse) : « 1. Touche Partager en haut », « 2. Choisis Sur l'écran d'accueil ». |
| iPhone avant iOS 16.4 | Pas de notification possible : on propose l'installation sans parler de notifications, et les alertes passent par la cloche et l'e-mail. |
| Huawei (sans services Google) | Pas d'installation ni de notification fiable : rien à installer ; un petit mot dans Profil › Notifications : « Sur ce téléphone, tes alertes arrivent dans la cloche et par e-mail. » |
| Navigateur de Facebook ou d'Instagram | Titre « Ouvre Mobiiz dans ton navigateur ». Texte « Ici, Mobiiz ne peut pas s'installer. » Bouton « Ouvrir dans le navigateur » (Android : ouverture directe dans Chrome ; iPhone : impossible à forcer, donc flèche de secours vers les « … » en haut à droite avec « Choisis Ouvrir dans le navigateur »). |

Jamais un mot sur l'App Store ni le Play Store.

### Les notifications, après l'installation

Une fois Mobiiz ouvert depuis l'écran d'accueil, une seule question : « Être prévenu des groupés de ton département ? » [Oui, me prévenir] [Non merci]. « Oui » ouvre la vraie demande du téléphone. « Non merci » : redemandé au plus une fois, 30 jours après.

## 3. Les déclencheurs, en une liste

| Déclencheur | Ce qui part |
|---|---|
| Session ouverte (activation d'une famille ou nouvelle période) | A1 |
| Besoin ajouté à une session (par un artisan qui n'y était pas) | A2 (aux autres) |
| Nombre d'artisans de la famille = minimum | A3 |
| Tâche du matin, clôture dans moins de 48 h et plus de 24 h | A4 |
| Offres validées par l'admin | A5 |
| Premier quantitatif envoyé aux négoces | Feuille d'installation |
| Premier article ajouté au groupé | Feuille d'installation |
| Ouverture de l'accueil, ni installé ni « Plus tard » depuis moins de 7 jours | Carte « Mets Mobiiz sur ton écran d'accueil » |
| Première ouverture en mode application | Question « Être prévenu des groupés ? » |
| 7 h 30 chaque jour (tâche planifiée de production) | E-mail « Ton groupé du jour » s'il y a une alerte, et les alertes mises en attente pendant les heures calmes |

Sur le site de test, les tâches planifiées ne tournent pas : un bouton « Envoyer les alertes du groupé maintenant » dans Admin › Sessions, refusé en production, comme pour la clôture.

## À trancher par Greg

1. Les cinq textes.
2. A2 : au plus deux par session et par artisan, et seulement à ceux qui ont ouvert Mobiiz depuis 60 jours ?
3. Pas d'e-mail pour A2, et A3 sans e-mail par défaut ?
4. L'heure de l'e-mail du jour : 7 h 30 ?
5. Après trois « Plus tard », ne plus jamais montrer la feuille ?
