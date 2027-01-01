# RGPD : ce que dit la page, ce que fait le code (constat du 1er janvier 2027)

Comparaison de la page Confidentialité réellement servie, des CGU, des mentions légales et du registre avec le code
de la branche de test. Aucun code n'a été modifié : ce fichier liste les écarts et la correction proposée pour chacun.

Fichiers comparés :
- la page : `apps/web/src/app/(auth)/confidentialite/page.tsx` (version affichée : 28/12/2026) ;
- les CGU : `apps/web/src/lib/cgu-texte.ts` ; les mentions légales : `apps/web/src/lib/legal.ts` ;
- le registre : `docs/groupe/RGPD-REGISTRE.md` ; les sous-traitants : `docs/groupe/RGPD-SOUS-TRAITANTS.md` ;
- le code : `apps/api/src/modules/privacy/` (export, suppression, purges), `apps/api/vercel.json` (tâches de nuit),
  et chaque appel sortant de `apps/api/src`.

Dans la suite, « page » = `apps/web/src/app/(auth)/confidentialite/page.tsx` et « compte » =
`apps/api/src/modules/privacy/infrastructure/account-data.ts`.

Vérifié et conforme (rien à changer) :
- aucune mention des magasins d'applications ni de « Flouzeo » dans une page servie (le mot « Flouzeo » ne reste que
  dans le registre interne, ligne 25 : à retirer de ce document) ;
- l'admin ne lit pas les messages ni les e-mails : les routes de l'admin ne rendent ni l'objet, ni le texte, ni les
  pièces d'un e-mail (`apps/api/src/platform/email/journal-entrants.ts`, ligne 60 : expéditeur, adresse, raisons,
  date seulement) ;
- les journaux techniques masquent mots de passe, jetons, clés et cookies
  (`apps/api/src/platform/logging/logger.ts`, lignes 19 à 44) et n'écrivent que le chemin d'une requête, sans ses
  paramètres ;
- les durées de 30 jours, 12 mois, 25 mois, 3 ans, 5 ans et 10 ans de la page ont toutes leur ligne dans
  `apps/api/src/modules/privacy/application/purges.ts` et dans `menage`
  (`apps/api/src/modules/page-entreprise/application/page-entreprise.service.ts`, ligne 1166).

---

## A. Bloquants avant d'ouvrir au public

### 1. Supprimer son compte ne résilie pas l'abonnement chez Stripe

- Ce que disent les textes : CGU, article 15.6 (`apps/web/src/lib/cgu-texte.ts`, ligne 540) : « La suppression met
  fin à l'abonnement ». Page, ligne 300 : « Supprimer mon compte », immédiat.
- Ce que fait le code : compte, lignes 90 à 120. La suppression efface l'entreprise ; la ligne d'abonnement part en
  cascade (`prisma/schema.prisma`, modèle `Abonnement`, ligne 1810). Aucun appel à Stripe. Le port Stripe n'a même
  pas de résiliation immédiate (`apps/api/src/modules/abonnement/application/stripe.port.ts` : seulement
  `resilierEnFinDePeriode`). La carte continue donc d'être prélevée, et les webhooks qui suivent ne trouvent plus
  d'entreprise. Même chose pour la purge des comptes inactifs (compte, ligne 77).
- Correction proposée (code) : dans `AccountData.delete`, avant la transaction, pour chaque entreprise dont
  l'utilisateur est le seul membre, lire `abonnement.stripeSubscriptionId` et l'annuler chez Stripe (nouvelle méthode
  du port, par exemple `resilierTout(subscriptionId)` : `DELETE subscriptions/<id>`). Si Stripe ne répond pas, ne
  rien supprimer et dire « Réessaie dans un instant ». Ajouter un test dans `apps/api/test/rgpd-droits.test.ts`.
  Écran (`apps/web/src/components/profil-cartes.tsx`, ligne 104) : ajouter « Ton abonnement s'arrête tout de suite,
  sans remboursement de la période commencée. »

### 2. « Seuls restent les bons de commande (10 ans) » : plus aucun bon n'est archivé

- Ce que dit la page : lignes 85 à 90 (« Les bons de commande passés … 10 ans ») et lignes 300-301 (« Seuls restent,
  sans ton nom, les bons de commande (10 ans) et la preuve de ton accord (5 ans) »).
- Ce que fait le code : la table `archive_commande` n'est plus jamais écrite. Le seul usage restant est sa purge
  (`apps/api/src/modules/privacy/application/purges.ts`, ligne 134). L'ancienne commande commune a été supprimée le
  30 novembre 2026 (compte, ligne 69). En revanche, ce qui reste vraiment après une suppression n'est pas dit dans
  ce paragraphe : les factures d'abonnement, **avec** la raison sociale, le SIRET et l'adresse en clair
  (`prisma/schema.prisma`, modèle `FactureAbonnement`, lignes 1863 à 1890, lien à l'entreprise mis à « rien »).
- Correction proposée (texte) :
  - retirer la ligne « Les bons de commande passés » du tableau (page, lignes 85 à 90) ;
  - remplacer la phrase des lignes 300-301 par : « Seuls restent tes factures d'abonnement (10 ans, c'est une
    obligation comptable : elles portent le nom, le SIRET et l'adresse de ton entreprise), la preuve de ton accord
    aux CGU (5 ans, sans ton nom) et l'adresse de ton site, qui n'est jamais redonnée à un autre. » ;
  - registre : marquer la ligne 6 « plus en service depuis le 30 novembre 2026 ».

### 3. « Mobiiz ne les enregistre pas » : les messages de la discussion sont enregistrés

- Ce que dit la page : lignes 117 à 121, ligne de l'assistant : « Mobiiz ne les enregistre pas : seule la liste que
  tu valides est enregistrée » ; durée : « Chez Mobiiz : le temps de la réponse ». Ligne 125 (voix) : « seuls restent
  ce qui entre dans ta liste et la durée de la conversation ».
- Ce que fait le code : chaque message de la discussion d'un chantier est gardé en base, texte entier, y compris la
  transcription de ce qui est dit à voix haute (`apps/api/src/modules/quantitatifs/application/discussion-chantier.ts`,
  ligne 116, table `message_discussion`). Le registre le dit (ligne 39) et l'export les rend (compte, lignes 53 à 57).
  La page n'a pas suivi.
- Correction proposée (texte, page ligne 118) : « Tes messages à l'assistant et les photos que tu lui joins. Ils sont
  envoyés tels quels à notre prestataire Anthropic (États-Unis) pour préparer la réponse : n'y mets pas le nom,
  l'adresse ni le téléphone d'un client. Mobiiz garde le texte de la discussion de chaque chantier (ce que tu écris
  ou dis, et les réponses de Mobiiz), pour que tu la retrouves ; jamais la photo ni le son de ta voix. »
  Durée (ligne 120) : « Le texte de la discussion : aussi longtemps que le chantier, effacé avec lui ou avec le
  compte. Chez Anthropic : une durée limitée, fixée par son contrat. Le nombre d'appels et leur coût : tant que le
  compte existe, sans le nom de l'utilisateur après 1 an. »
  Voix (ligne 125) : remplacer « seuls restent ce qui entre dans ta liste et la durée de la conversation » par
  « Mobiiz n'enregistre pas ta voix ; le texte de ce que tu as dit reste dans la discussion du chantier ».

### 4. Les durées ne s'appliquent que si la tâche de nuit tourne

- Ce que dit la page : ligne 232, « Ces durées sont appliquées chaque nuit, automatiquement. »
- Ce que fait le code : la purge n'est lancée que par la tâche planifiée de Vercel
  (`apps/api/vercel.json`, lignes 8 à 11), qui ne part qu'en production, et la route refuse tout appel sans
  `CRON_SECRET` (`apps/api/src/modules/privacy/http/retention.controller.ts`, ligne 32 ;
  `apps/api/src/platform/http/secret-interne.ts` : « sans secret posé, rien ne passe »). `CRON_SECRET` est
  facultatif dans la configuration (`apps/api/src/platform/config/config.ts`, ligne 373) : oublié, l'API démarre et
  plus rien n'est purgé, sans aucune alerte.
- Correction proposée (code) : dans `loadConfig`, refuser de démarrer en production Vercel sans `CRON_SECRET`
  (même forme que les autres refus, lignes 572 à 599). Et faire dire à la carte « Santé » de l'admin la date de la
  dernière purge réussie.

---

## B. Sous-traitants : la page contre les appels réels

Appels sortants relevés dans `apps/api/src` :

| Destinataire | Où dans le code | Ce qui part | Sur la page ? |
|---|---|---|---|
| Anthropic | `platform/ai`, `modules/takeoff`, `modules/interpretation`, `modules/pilotage` | Texte anonymisé des devis, images des pages scannées, messages et photos de l'assistant, chiffres d'ensemble de l'admin | Oui (ligne 169) |
| OpenAI | `modules/voix/application/conversation-voix.ts` (lignes 145, 185), `voix.service.ts` (lignes 94, 149) | La voix en direct, sa transcription, la liste en cours, les phrases dites par Mobiiz | Oui (ligne 168) |
| OpenAI, autres usages possibles | `modules/interpretation/infrastructure/conversation-openai.ts` (ligne 17), `platform/ai/openai-document-reader.ts` (ligne 37) | Le texte de la discussion ou le devis, seulement si `CONVERSATION_MODEL` commence par « gpt- » ou si `AI_PROVIDER` vaut « openai » | **Non** (écart 5) |
| Brevo | `platform/sms/sms.ts` (ligne 27) | Le portable et le texte du SMS | Oui (ligne 172) |
| Resend | `platform/email/resend-email.sender.ts`, `contact-entrant.ts` | E-mails envoyés et reçus, pièces jointes | Oui, incomplet (écart 6) |
| Stripe | `modules/abonnement/infrastructure/stripe.ts` | E-mail, identifiant de l'entreprise, formule ; la carte est saisie chez Stripe | Oui (ligne 170) |
| Vercel (hébergement et stockage Blob des photos) | `modules/page-entreprise/infrastructure/stockage-photos.ts` | Tout ce qui transite ; les photos des sites | Oui (ligne 166) |
| Neon | `DATABASE_URL` | Toute la base | Oui (ligne 167) |
| Cloudflare Turnstile | `platform/http/turnstile.ts` (ligne 9) | Le jeton du défi, l'adresse IP | Oui (ligne 173) |
| INSEE, API Sirene | `modules/groupe/application/siret-verifier.ts` (ligne 49), `sirene.service.ts` (ligne 79) | Le SIRET seul | Oui (ligne 174) |
| API Adresse de l'État | `modules/groupe/application/geocodeur.ts` (ligne 28) | Une adresse | Oui (ligne 175) |
| API Recherche d'entreprises (État) | `modules/recentrage/application/verification-negoce.service.ts` (ligne 56) | Le SIRET d'un négoce | **Non** (écart 7) |
| API Géo de l'État | `platform/communes/communes.ts` (ligne 48) | Un nom de commune ou un code postal | **Non** (écart 7) |
| Have I Been Pwned | `modules/identity/infrastructure/auth.ts` (ligne 87) | Les 5 premiers caractères de l'empreinte du mot de passe, jamais le mot de passe | **Non** (écart 7) |
| Google, Microsoft (connexion) | `modules/identity/infrastructure/auth.ts` (lignes 162 à 164) | Nom, e-mail, échange d'identité, seulement si les clés sont posées | **Non** (écart 8) |
| GitHub (sauvegardes) | `.github/workflows/sauvegarde-base.yml` | Une copie chiffrée de toute la base, gardée 30 jours (90 jours le 1er du mois) | **Non** (écart 9) |
| Apple, Google (notifications) | Web Push | Titre et texte court | Oui (ligne 176) |

### 5. OpenAI peut recevoir plus que la voix

- Ce que dit la page : ligne 168, OpenAI ne sert qu'à « la conversation à voix haute ». Ligne 125 : « Si tu préfères,
  écris : rien ne part alors chez OpenAI. »
- Ce que fait le code : si `CONVERSATION_MODEL` commence par « gpt- », la conversation **écrite** part chez OpenAI
  (`apps/api/src/modules/interpretation/interpretation.module.ts`, ligne 136) ; si `AI_PROVIDER` vaut « openai », la
  lecture des devis aussi (`apps/api/src/platform/ai/openai-document-reader.ts`). Par défaut, les deux restent chez
  Anthropic (`config.ts`, lignes 100 et 136).
- Correction proposée : au choix. Soit garder la promesse et la verrouiller dans le code : refuser en production
  un `CONVERSATION_MODEL` en « gpt- » et `AI_PROVIDER=openai` (deux refus de plus dans `loadConfig`). Soit, si ce
  réglage doit rester possible, retirer la phrase « rien ne part alors chez OpenAI » et écrire ligne 168 :
  « La conversation à voix haute, et selon le réglage du service, la conversation écrite ».
  Recommandé : le verrou dans le code, la page ne change pas.

### 6. Resend : la réception des adresses Mobiiz des artisans n'est pas dite

- Ce que dit la page : ligne 171, « Envoi des e-mails, et réception des e-mails écrits à contact@mobiiz.fr ».
- Ce que fait le code : Resend reçoit **tous** les e-mails du domaine, donc aussi les réponses des négoces et des
  clients sur l'adresse Mobiiz de chaque artisan, avec leurs pièces jointes
  (`apps/api/src/modules/groupe/http/webhook-resend.controller.ts`, ligne 56 ;
  `apps/api/src/platform/email/contact-entrant.ts`, lignes 53 et 62).
- Correction proposée (texte, ligne 171) : « Envoi des e-mails ; réception des e-mails écrits à contact@mobiiz.fr et
  à l'adresse Mobiiz de ton entreprise (réponses des négoces et de tes clients, pièces jointes comprises) ».

### 7. Trois services appelés et absents de la page

- Correction proposée (texte, trois lignes à ajouter au tableau `SOUS_TRAITANTS`, après la ligne 175) :
  - « API Recherche d'entreprises de l'État · Vérification du SIRET d'un négoce (le numéro seul) · France · Service
    public, aucun transfert » ;
  - « API Géo de l'État · Recherche d'une commune (le nom ou le code postal tapé) · France · Service public, aucun
    transfert » ;
  - « Have I Been Pwned · Refuser un mot de passe déjà fuité : seuls les 5 premiers caractères de son empreinte
    partent, jamais le mot de passe ni ton e-mail · États-Unis · Aucune donnée personnelle transmise ».
- Mêmes lignes à ajouter à `docs/groupe/RGPD-SOUS-TRAITANTS.md`.

### 8. Connexion Google et Microsoft

- Ce que dit la page : rien.
- Ce que fait le code : si les clés sont posées, « Continuer avec Google » (et Microsoft) échange le nom et l'e-mail
  avec ces sociétés (`apps/api/src/modules/identity/infrastructure/auth.ts`, lignes 162 à 164).
- Correction proposée (texte), seulement si la connexion Google est allumée au lancement : ajouter au tableau
  « Google, Microsoft · Connexion avec ton compte Google ou Microsoft, si tu la choisis (nom et e-mail) · UE et
  États-Unis · Clauses contractuelles types, Data Privacy Framework ». Sinon, ne rien ajouter et ne pas poser les
  clés.

### 9. Les sauvegardes chez GitHub, et « Effacement : immédiat »

- Ce que dit la page : ligne 300, « Effacement : "Supprimer mon compte", immédiat. » Aucune mention des sauvegardes.
- Ce que fait le code : chaque nuit, une copie chiffrée de toute la base est gardée chez GitHub 30 jours, et celle du
  1er du mois 90 jours (`.github/workflows/sauvegarde-base.yml`, en-tête, lignes 6 à 13). Un compte supprimé y reste
  donc jusqu'à 90 jours. Neon garde aussi son propre historique.
- Correction proposée (texte) :
  - ligne 300, après « immédiat » : « Tes données restent au plus 90 jours dans nos sauvegardes chiffrées, que
    personne n'ouvre sauf pour réparer une panne, puis elles s'effacent toutes seules. » ;
  - tableau des sous-traitants : « GitHub (Microsoft) · Garde des sauvegardes chiffrées de la base (30 jours, 90 jours
    pour celle du mois) · États-Unis · Clauses contractuelles types, Data Privacy Framework ; fichier chiffré, clé
    gardée par Mobiiz seul » ;
  - ajouter GitHub à `docs/groupe/RGPD-SOUS-TRAITANTS.md` et à la liste des contrats à accepter.

---

## C. Durées : écrites contre appliquées

### 10. Les fichiers d'origine gardés plus de 30 jours

- Ce que dit la page : lignes 30 à 34, « Le PDF ou la photo déposés · 30 jours ; seul le texte anonymisé reste ».
- Ce que fait le code : seuls les fichiers de type « devis client » sont effacés à 30 jours
  (`apps/api/src/modules/privacy/application/purges.ts`, ligne 107, `purpose: "client_quote"`). Les croquis
  (`sketch`) et les devis de négoce rangés (`supplier_quote`) restent aussi longtemps que le compte
  (`prisma/schema.prisma`, `DocumentPurpose`, ligne 364).
- Correction proposée (texte, ligne 33) : « 30 jours pour le devis de ton client ; seul son texte anonymisé reste
  ensuite. Tes croquis et les devis de tes négoces restent tant que le compte vit. »

### 11. Les sessions : adresse IP et navigateur de chaque connexion, jamais dits

- Ce que dit la page : lignes 104 à 108, « adresse IP des connexions à l'admin », durée 1 an. Registre, ligne 91 :
  « Sessions (date, IP, navigateur) : durée à vérifier et à inscrire ».
- Ce que fait le code : chaque session de chaque utilisateur garde son adresse IP et son navigateur
  (`prisma/schema.prisma`, modèle `Session`, lignes 79-80). Une session dure 30 jours, prolongée à chaque visite
  (`apps/api/src/modules/identity/infrastructure/auth.ts`, lignes 121-122).
- Correction proposée (texte, nouvelle ligne du tableau) : « Ta connexion · L'adresse IP et le navigateur de chaque
  connexion · Intérêt légitime (sécurité du compte) · 30 jours après ta dernière visite sur cet appareil, ou dès que
  tu te déconnectes ». Et l'inscrire au registre à la place du « à vérifier ».

### 12. L'objet de chaque e-mail reçu est gardé 12 mois

- Ce que dit la page : lignes 56 à 59, pour l'équipe « jamais l'objet, le contenu ni les pièces jointes ».
- Ce que fait le code : le journal des e-mails entrants garde l'objet de chaque e-mail reçu, bloqué ou non
  (`prisma/schema.prisma`, modèle `EmailEntrant`, ligne 3870 ; écrit dans
  `apps/api/src/platform/email/journal-entrants.ts`), pendant 12 mois. Aucune route de l'admin ne le rend (même
  fichier, ligne 60) : la promesse « l'équipe ne le voit pas » tient à l'écran, pas en base.
- Correction proposée (code, recommandé) : ne plus écrire l'objet dans `email_entrant` (mettre une chaîne vide ; la
  colonne reste, on arrête de s'en servir). Sinon (texte) : ajouter ligne 105 « l'objet des e-mails reçus ».

### 13. L'adresse du site gardée pour toujours après la suppression

- Ce que dit la page : rien.
- Ce que fait le code : l'adresse du site d'une entreprise supprimée (souvent son nom) est gardée sans limite, pour
  ne jamais la redonner à un autre (`prisma/schema.prisma`, modèle `AdressePageReservee`, lignes 3613 à 3620).
- Correction proposée : couverte par la phrase de l'écart 2 (« l'adresse de ton site, qui n'est jamais redonnée à un
  autre »). À inscrire au registre.

### 14. Les photos d'un site après la suppression du compte

- Ce que dit la page : « Effacement … immédiat ».
- Ce que fait le code : les lignes partent tout de suite, mais les fichiers des photos ne sont effacés du stockage
  que par le ménage de la nuit suivante (`page-entreprise.service.ts`, lignes 1192 à 1197, « orphelins »).
- Correction proposée : aucune au texte si l'écart 9 est corrigé (la phrase sur les sauvegardes couvre ce délai) ;
  sinon ajouter « les photos de ton site dans les 24 heures ».

### 15. Le compte inactif est effacé sans prévenir

- Ce que dit la page : ligne 27, « puis 3 ans après la dernière connexion ».
- Ce que fait le code : compte, lignes 77 à 83 : effacement direct, sans e-mail avant.
- Correction proposée (code, après le lancement) : un e-mail 30 jours avant. Pas bloquant : aucun compte n'aura
  3 ans avant 2029.

---

## D. Export et suppression

### 16. « Télécharger mes données » ne rend pas tout

- Ce que dit la page : lignes 293-294, « Accès et portabilité : … Télécharger mes données ».
- Ce que fait le code : compte, lignes 16 à 74. L'export rend le profil, l'entreprise, les chantiers, les documents
  (sans le fichier), les listes, les discussions, les fournisseurs, les demandes, les offres, les habitudes, les
  corrections et les négoces. Il ne rend pas :
  - l'abonnement et les factures ;
  - les e-mails reçus et envoyés depuis l'adresse Mobiiz (messagerie) ;
  - le site (textes, photos) et les demandes reçues de ses visiteurs ;
  - les participations aux achats groupés ;
  - le portable validé par SMS ;
  - les signalements envoyés, les réglages de notification, la liste d'attente, les invitations.
- Correction proposée (code) : ajouter ces rubriques à `AccountData.export` et au PDF
  (`apps/api/src/modules/privacy/application/pdf-donnees.ts`), avec un test dans `rgpd-droits.test.ts`.
  En attendant (texte, ligne 294) : ajouter « Pour ce qui n'y figure pas encore (messagerie, site, abonnement, achats
  groupés), écris à contact@mobiiz.fr : on te l'envoie dans le mois. »

### 17. Le chemin « Compte → Mes données » n'existe plus sous ce nom

- Ce que dit la page : ligne 293, « Compte → Mes données ».
- Ce que fait le code : la rubrique s'appelle « Données et confidentialité »
  (`apps/web/src/lib/rubriques-profil.ts`, ligne 71).
- Correction proposée (texte) : « Profil → Données et confidentialité → "Télécharger mes données" ».
  Même correction dans les CGU, article 15.6 (« dans "Mes données" »).

### 18. La preuve d'accord n'est gardée que si les CGU ont été acceptées

- Ce que fait le code : compte, ligne 98 : la preuve est créée seulement si `cguAccepteLe` et `cguVersion` existent.
  C'est cohérent avec la page. Rien à changer.

### 19. Une entreprise à plusieurs comptes

- Ce que dit la page : « Tout sera effacé » (écran de suppression, `profil-cartes.tsx`, ligne 106).
- Ce que fait le code : si un autre membre reste, l'entreprise et ses données ne sont pas effacées ; seul le compte
  part et ses traces nominatives sont anonymisées (compte, lignes 106 à 114).
- Correction proposée (texte de l'écran) : ajouter « Si d'autres personnes utilisent cette entreprise, ses chantiers
  restent pour elles ; seul ton compte est effacé. »

---

## E. Journaux

Rien de bloquant. À connaître :

- L'adresse Mobiiz d'un artisan (elle contient souvent le nom de l'entreprise) est écrite dans les journaux à chaque
  e-mail reçu (`apps/api/src/modules/adresse-mobiiz/application/reponses-recues.service.ts`, lignes 297, 308, 333 ;
  `apps/api/src/platform/email/journal-entrants.ts`, ligne 43). Correction proposée (code) : écrire l'identifiant de
  l'entreprise à la place.
- L'objet des e-mails qui ne partent pas est écrit dans les journaux
  (`apps/api/src/platform/email/resend-email.sender.ts`, lignes 38 et 44 ; `disabled-email.sender.ts`, ligne 13).
  Un objet peut porter le nom d'un négoce ou d'une commune. Acceptable ; à limiter à une sorte d'e-mail si possible.
- Sans clé Brevo, le texte du SMS, donc le code, est écrit dans les journaux (`apps/api/src/platform/sms/sms.ts`,
  ligne 49). Jamais en production : sans clé, la production refuse d'envoyer un code.
- Durée des journaux chez Vercel : non réglée dans le code ; à vérifier dans la console (le registre, ligne 18,
  le note déjà « à vérifier »).

---

## F. Registre et documents internes à remettre d'accord

- `docs/groupe/RGPD-REGISTRE.md` :
  - en-tête (ligne 3 du fichier) : « version du 26 octobre 2026 », « BatiClair » : à dater et à renommer ;
  - ligne 6 (bons de commande) : plus en service (écart 2) ;
  - ligne 11 du tableau (abonnement) : cite « 49 € HT par mois ou 348 € HT par an », tarifs périmés ;
  - ligne 15 : « Comme les chantiers (3 ans) », alors que les chantiers vivent autant que le compte ;
  - ligne 25 : retirer le mot « Flouzeo » ;
  - lignes 35 et 36 : les colonnes sont décalées (la durée est dans la colonne des destinataires) ;
  - ligne 91 : « Sessions … à vérifier » : 30 jours (écart 11).
- `docs/groupe/RGPD-SOUS-TRAITANTS.md` : « version du 26 octobre 2026 » ; OpenAI n'y figure pas du tout ; ajouter
  OpenAI, GitHub, l'API Recherche d'entreprises, l'API Géo, Have I Been Pwned ; la liste des contrats à accepter ne
  cite ni OpenAI ni Stripe.
- La page, en-tête du fichier (lignes 17 à 21) : elle dit que les durées sont « celles du registre ». Après ces
  corrections, monter `VERSION` (ligne 15) à la date de publication.

---

## Ordre de correction conseillé

1. Écart 1 (résiliation Stripe à la suppression) : code, avant le paiement réel.
2. Écart 4 (`CRON_SECRET` obligatoire en production) : code, une ligne.
3. Écarts 2, 3, 6, 7, 9, 10, 11, 17 : textes de la page, en une seule nouvelle version.
4. Écart 5 (verrou OpenAI) et écart 12 (objet des e-mails) : code, petit.
5. Écart 16 (export complet) : code, peut suivre le lancement si la phrase d'attente est publiée.
6. Section F : documents internes.
