# Étude : parrainage et programme d'ambassadeurs (29 novembre 2026)

Étude en lecture seule. Aucun code, aucune base, aucun réglage Stripe, aucun service n'est touché. Code lu : la branche
de test au commit `5eb47a29`. Les chiffres du marché viennent de sources publiques datées (liste en fin) ; ils sont à
revérifier le jour du choix.

Légende : **[vérifié]** = lu dans le code ; **[hypothèse]** = estimation ou fonction future.

---

## 1. Les 5 points clés

1. **La moitié de la structure existe déjà** [vérifié]. Le chantier 05 a posé :
   - un code personnel par entreprise (`invitation_artisan`) ;
   - la trace « qui a invité qui » (`invitation_suivi`, un invité une seule fois) ;
   - la page `/invitation/<code>` et l'encart « Invite d'autres artisans » ;
   - la liste admin « Qui a invité qui ».

   Il manque trois choses : le lien avec le paiement du filleul, les réglages de la récompense dans l'admin, et
   l'interrupteur.
2. **Pour les artisans, récompense en mois offerts plutôt qu'en argent.** Un mois de Pro offert coûte à Mobiiz
   environ 3 € (Stripe, IA, hébergement), pas 19,90 €. Il n'y a ni versement, ni facture à recevoir du parrain, ni
   fraude au retrait d'argent. Et ça colle au slogan « Plus on est, moins on paie ». L'argent (prime ou pourcentage) est
   pour les ambassadeurs, plus tard.
3. **La marge le permet, mais un pourcentage « à vie » est dangereux** avec un prix de lancement garanti à vie :
   - 30 % à vie prend environ 36 % de la marge de chaque abonné apporté, pour toujours, et 45 % si l'abonné consomme
     beaucoup d'IA ;
   - une prime unique, ou un pourcentage sur 12 mois, reste maîtrisé.

   Détail au point 3.
4. **Trois trous à boucher avant tout versement d'argent** [vérifié] :
   - **Remboursements.** Le serveur ne traite aucun remboursement Stripe : une commission versée ne serait jamais
     reprise.
   - **Code perdu en route.** Le code d'invitation n'est gardé que dans l'onglet ouvert, et seulement sur `/commencer` ;
     l'ancienne inscription `/inscription` ne le suit pas. Un artisan qui clique sur WhatsApp et s'inscrit plus tard est
     perdu.
   - **Pas de script tiers.** Les outils d'affiliation du marché (Rewardful, Tolt, FirstPromoter…) fonctionnent avec un
     script posé sur le site. La règle du projet est « aucun script ni cookie tiers » (test permanent
     `sans-tiers.test.mjs`). Il faudrait donc les brancher côté serveur seulement, ou s'en passer.
5. **Ne pas retarder le lancement.** La structure (point 2 ci-dessous) prend environ 2 à 3 jours de travail, avec les
   tests, et ne change rien de visible : elle peut partir avant le lancement, interrupteur fermé. L'espace ambassadeurs,
   les versements automatiques et les plateformes externes attendent d'avoir de vrais abonnés et des chiffres de
   bouche-à-oreille.

---

## 2. La structure à poser avant le lancement (rien de visible)

### Ce qui existe déjà [vérifié]

| Besoin de Greg | État | Où |
|---|---|---|
| 1. Un lien ou code par artisan | **Existe**, mais créé seulement quand l'artisan ouvre son lien (« à la première demande ») | `invitation_artisan`, `communaute.service.ts` (`invitation`) |
| 2a. Qui a amené qui | **Existe** : un invité une seule fois, jamais soi-même, noté seulement dans les 24 h après l'inscription | `invitation_suivi` (`inviteId` unique), `suivreInvitation` |
| 2b. Le filleul devient payant, mensuel ou annuel, avec la date | **Pas relié**, mais la donnée existe : chaque facture d'abonnement est en base avec l'entreprise, la date, la formule et le montant HT | `facture_abonnement`, écrite par `emettreFacture` à chaque `invoice.paid` |
| 3. Récompense et interrupteur réglables dans l'admin | **N'existe pas**. Le modèle à suivre existe : les plafonds IA et l'interrupteur Missions vivent en base, réglables sans redéploiement | `parametre_groupe`, `platform/reglages/reglage-plafonds-ia.ts`, `reglage-missions.ts` |
| 4. Rien versé ni affiché tant que c'est fermé | **Vrai aujourd'hui** (aucune récompense n'existe) ; à garder | — |

### Ce qu'il faudrait ajouter, en français simple

1. **Le code dès l'inscription.** À la création de l'entreprise, on lui crée son code, sans rien afficher de plus.
   L'encart « Invite d'autres artisans » reste tel quel.
   - À toucher : la création d'entreprise (identité) appelle la fonction qui existe déjà.
   - Risque : très faible ; si la création du code échoue, l'inscription passe quand même et le code se crée plus tard,
     comme aujourd'hui.
2. **Le code ne se perd plus.**
   - Le lien `/invitation/<code>` garde le code 30 jours sur l'appareil (stockage du site lui-même, jamais un cookie
     tiers).
   - `/inscription` le suit comme `/commencer`.
   - La fenêtre de 24 h reste : elle empêche de rattacher après coup un compte déjà existant.
   - À toucher : la page d'invitation, les deux écrans d'inscription.
   - Risque : faible ; la question « traceur, consentement ou pas » est à faire valider par l'avocat (point 7).
3. **Un « registre des parrainages »**, une nouvelle table, ajoutée sans rien changer aux autres (migration additive).
   Une ligne par filleul, qui note :
   - son premier paiement : la date, mensuel ou annuel, le tarif (lancement ou normal) ;
   - ses paiements suivants ;
   - un éventuel remboursement ou impayé.

   Elle est remplie par le même webhook Stripe qui écrit déjà les factures : quand une facture est émise pour une
   entreprise qui a un parrain, on ajoute une ligne. Aucune récompense n'est calculée tant que le programme est fermé.
   C'est un simple journal.
   - À toucher : `abonnement.service.ts` (`emettreFacture`), plus la prise en compte des événements Stripe de
     remboursement (`charge.refunded`) et de litige (`charge.dispute.created`), absente aujourd'hui.
   - Risque : moyen. C'est le seul endroit sensible, car on touche au circuit du paiement. Protections :
     - l'écriture se fait dans la même transaction que la facture, et une erreur du registre ne bloque jamais la
       facture ;
     - le cas est tenu par un test qui rejoue les webhooks.
4. **Les réglages dans l'admin**, sous une seule clé de `parametre_groupe`, comme les plafonds IA. Admin › Réglages ›
   « Parrainage » :
   - **Programme : ouvert / fermé** (fermé par défaut ; double confirmation pour l'ouvrir).
   - **Récompense du parrain** : mois offerts, prime unique en euros, ou pourcentage. Plus le montant, la durée (12 mois,
     24 mois, à vie) et sur quoi elle porte : abonnement mensuel, annuel, ou les deux.
   - **Conditions** :
     - délai avant validation (par exemple 60 jours, ou après le 2e paiement d'un mensuel) ;
     - plafond par parrain et par an ;
     - SIRET vérifié obligatoire pour le parrain et pour le filleul ;
     - récompense aussi pour le filleul, ou non.
   - **Version des conditions** : chaque changement crée une version, et chaque parrainage garde la version en vigueur
     le jour où le filleul a payé. Changer les règles ne touche jamais le passé.
   - À toucher : un nouveau petit module de réglage, sur le modèle de `reglage-plafonds-ia.ts`, et une page admin.
   - Risque : faible.
5. **Programme fermé = rien.** Pas de calcul, pas de bannière « gagne X € », pas d'e-mail, pas de versement. Seul le
   journal du point 3 se remplit, pour qu'à l'ouverture on sache déjà qui a amené qui (sans effet rétroactif, sauf
   décision de Greg).
   - Un test permanent vérifie que, fermé, aucune route ne renvoie de montant et aucun écran ne parle de récompense.

### Ce qu'on ne pose PAS maintenant

- Le calcul des récompenses, le tableau de bord des parrains, les versements, l'espace ambassadeurs, les supports
  publicitaires, le branchement Flouzeo ou d'un outil du marché.
- Raison : sans abonnés réels, on coderait des règles qu'on ne sait pas encore choisir.

**Charge** [hypothèse] : 2 à 3 jours avec les tests (domaine, API, un parcours). La discussion qui aura la main la fera
quand la branche de test sera libre. Les CGU devront mentionner le parrainage avant l'ouverture, pas avant le lancement
(fermé, il n'engage rien).

---

## 3. Ce que rapporte un abonné et ce que coûte une récompense

### Hypothèses de coût

- **Stripe** : 1,5 % + 0,25 € pour une carte européenne standard, et 2,8 % pour une carte professionnelle. Les
  artisans paient souvent avec leur carte pro, d'où le calcul au taux pro, prudent. Stripe Billing ajoute 0,7 % du
  montant. Les frais portent sur le TTC (TVA 20 %).
- **IA** [hypothèse] :
  - environ 1,50 € par mois pour un abonné normal (5 à 8 analyses à 0,14 à 0,26 $ : `quantitatif-ia-mesures.md`, passe
    9) ;
  - 5 € au pire, car c'est le plafond caché de Pro [vérifié : `PLAFOND_IA_EUR_DEFAUT`].
- **Hébergement et e-mails** [hypothèse] : environ 0,50 € par abonné et par mois.
- **Prix** [vérifié : `tarifs.ts`] : Pro 19,90 € HT par mois ou 199 € HT par an au lancement, garanti tant que l'abonné
  le reste ; 29,90 € et 299 € ensuite.

### Marge par abonné

| Formule | Encaissé HT | Stripe | IA + hébergement | **Marge** (IA normale) | Marge (IA au plafond) |
|---|---|---|---|---|---|
| Lancement, au mois | 19,90 € | ≈ 1,09 € | 2,00 € | **≈ 16,80 € / mois** | ≈ 13,30 € |
| Lancement, à l'an | 199 € | ≈ 8,60 € | 24 € | **≈ 166 € / an** | ≈ 124 € |
| Normal, au mois | 29,90 € | ≈ 1,50 € | 2,00 € | **≈ 26,40 € / mois** | ≈ 22,90 € |
| Normal, à l'an | 299 € | ≈ 12,80 € | 24 € | **≈ 262 € / an** | ≈ 220 € |

Ce n'est pas un bénéfice : salaires, support, publicité, avocat et impôts ne sont pas comptés.

### Coût des formules de récompense (abonné au prix de lancement)

| Formule | Coût pour Mobiiz | Part de la marge de la 1re année |
|---|---|---|
| **1 mois offert au parrain** (crédit Stripe) | ≈ 3 € (coût réel) | ≈ 2 % (annuel) |
| **2 mois offerts au parrain et 1 au filleul** | ≈ 9 € | ≈ 5 % |
| Prime unique de 20 € (filleul annuel) | 20 € | 12 % |
| Prime unique de 50 € (filleul annuel) | 50 € | 30 % |
| 15 % pendant 12 mois (filleul mensuel) | 35,80 € | 18 % |
| 20 % pendant 12 mois (mensuel) | 47,80 € | 24 % |
| 30 % pendant 12 mois (mensuel) | 71,60 € | 36 % |
| 15 % / 20 % / 30 % d'un annuel (1 an) | 29,85 € / 39,80 € / 59,70 € | 18 % / 24 % / 36 % |
| **30 % à vie** | 5,97 € par mois, pour toujours | 36 % de la marge, **pour toujours** (45 % si l'IA est au plafond) |

### Lecture

- Un mois offert, ou une prime de 20 €, est sans risque.
- 50 € reste acceptable pour un filleul à l'année, s'il ne se rembourse pas dans les 60 jours.
- 30 % à vie combiné au prix garanti à vie fige pour toujours un tiers de la marge, sans possibilité de revenir en
  arrière pour les filleuls déjà apportés.
- Le code FONDATEUR (6 mois offerts) : une commission ne porte jamais que sur ce qui est vraiment payé ; un filleul
  FONDATEUR ne rapporte donc rien pendant 6 mois.

---

## 4. Avis général sur la stratégie (les deux programmes)

- **A. Parrainage entre artisans : oui, et tôt.** Les couvreurs se connaissent, et le bouche-à-oreille est le canal le
  moins cher. Mais un artisan ne parraine pas pour 20 € : il parraine pour rendre service à un collègue et pour payer
  moins lui-même. D'où la recommandation des mois offerts aux deux, plutôt que de l'argent.
- **B. Ambassadeurs et influenceurs : plus tard.** Peu de créateurs de contenu « bâtiment » en France, et ils demandent
  souvent un fixe. Le volume ne justifie ni un espace dédié, ni des versements automatiques, ni des plateformes
  externes avant d'avoir quelques centaines d'abonnés. Au début, 3 à 5 partenaires suivis à la main, avec un code
  chacun, suffisent.
- **Je challenge « automatisation maximale » dès le départ.** Les versements d'argent automatiques ouvrent la fraude, la
  comptabilité (une facture ou une autofacturation par versement) et la vérification d'identité (KYC) ; c'est le plus
  cher à construire et à surveiller. Les mois offerts n'ont pas besoin de versements.

---

## 5. Interne, Flouzeo, ou outil du marché ?

| Option | Pour | Contre |
|---|---|---|
| **Interne (la structure ci-dessus, puis mois offerts)** | Déjà à moitié fait, aucun script tiers, aucun abonnement, données chez Mobiiz | Les versements d'argent restent à construire si on en veut un jour |
| **Flouzeo** (la plateforme de Greg) | Aucun coût de licence, Greg la maîtrise | **Rien de public trouvé à son sujet** : à vérifier avec Greg. Sait-elle recevoir les paiements de Stripe (webhooks ou API), reprendre une commission après un remboursement, verser l'argent et éditer les justificatifs ? |
| **Outils SaaS du marché branchés sur Stripe** (Rewardful, Tolt, FirstPromoter ; français : Affilae, Tapfiliate) | Tableau de bord affilié, versements, fraude : tout est prêt | De 49 à 99 $ par mois au départ, puis selon le volume ; Tolt prend 2 % des versements automatiques ; la plupart veulent un **script sur le site** (contraire à la règle « aucun script tiers ») ; données hors de Mobiiz, à ajouter au registre RGPD |
| **Réseaux d'affiliation** (Awin, Effinity…) | Accès à beaucoup d'éditeurs | Faits pour le commerce en ligne grand public : frais d'entrée, commission du réseau, attribution par cookie ; peu adaptés à un logiciel pro de niche |

**Recommandation : hybride.**

1. Mobiiz reste la source de vérité : le registre des parrainages et les réglages dans l'admin.
2. Les mois offerts sont faits en interne : un crédit Stripe sur la facture suivante, qui ne demande ni versement ni
   justificatif.
3. Pour les ambassadeurs payés en argent, plus tard, on branche **Flouzeo si elle sait le faire**, sinon un outil
   du marché **côté serveur seulement** (sans script), sur le même registre.
4. **Une seule source d'attribution** : le registre de Mobiiz décide qui a amené qui. Un outil externe ne fait que
   payer. Ça évite les doubles attributions et les doubles commissions.

---

## 6. Charge par phase [hypothèse]

| Phase | Contenu | Charge |
|---|---|---|
| **0, avant le lancement** | La structure du point 2 (code à l'inscription, code gardé 30 jours, registre, remboursements, réglages, interrupteur fermé, tests) | 2 à 3 jours |
| **1, parrainage entre artisans** | Calcul des mois offerts (crédit Stripe), encart « Invite un collègue, gagne un mois », e-mails, page « Mes parrainages » (combien d'invités, combien abonnés, mois gagnés ; jamais le nom d'un filleul sans son accord), anti-fraude simple, CGU | 4 à 6 jours |
| **2, ambassadeurs** | Compte ambassadeur distinct (pas forcément un artisan), contrat accepté en ligne, codes, tableau de bord, primes ou pourcentages, export comptable mensuel | 8 à 12 jours en interne, ou 3 à 5 jours avec Flouzeo ou un outil branché côté serveur |
| **3, versements et plateformes externes** | Versements automatiques (SEPA ou Stripe Connect), justificatifs, KYC, plateformes externes, aide au recrutement des créateurs | 10 jours et plus, ou un outil du marché |

## 7. Coûts de fonctionnement [hypothèse]

- **Phases 0 et 1** : 0 € de plus (Stripe et la base existent déjà). Coût réel : les mois offerts, environ 3 € chacun.
- **Phase 2 avec un outil du marché** : environ 50 à 100 $ par mois, plus 0 à 2 % des versements. Avec Flouzeo : à voir
  avec Greg.
- **Phase 3** : Stripe Connect facture chaque compte payé et chaque versement ; à chiffrer le jour venu.

## 8. Risques

- **Financier** : un pourcentage à vie sur un prix garanti à vie (point 3). Une commission versée avant la fin du délai
  de remboursement. Une commission calculée sur le TTC au lieu du HT.
- **Fraude** :
  - **Auto-parrainage par un second compte.** La règle « un compte par SIRET vérifié » protège déjà ; il faut la
    rendre obligatoire pour toucher une récompense.
  - **Faux filleuls qui paient un mois puis partent.** Parade : validation après 60 jours ou après le 2e paiement.
  - **Codes postés sur des sites de bons plans.** Parade : un plafond par parrain.
  - **Abonnement payé avec une carte volée.** Parade : reprise de la récompense sur un litige.
- **Juridique et fiscal** :
  - Une prime en argent versée à une entreprise est un revenu pour elle : il faut une facture du parrain, ou une
    autofacturation avec mandat. C'est à voir avec l'expert-comptable.
  - Un mois offert est une remise commerciale, beaucoup plus simple.
  - Les conditions du programme vont dans les CGU, à relire par l'avocat.
  - L'influenceur qui fait la promotion doit dire « collaboration commerciale » (loi de 2023 sur l'influence) : à écrire
    dans le contrat des ambassadeurs.
- **RGPD** :
  - le parrain ne voit jamais le nom d'un filleul sans son accord ;
  - une ligne de plus dans le registre (la ligne 25 parle déjà d'un futur programme) ;
  - garder le code 30 jours sur l'appareil : consentement ou pas, à faire trancher par l'avocat ;
  - un outil externe devient un sous-traitant, avec son contrat (DPA).
- **Sécurité** : un code devinable permettrait de s'attribuer des filleuls. Le code actuel n'est accepté que dans son
  format (`codeInvitationValide`) ; à vérifier qu'il reste aléatoire et non séquentiel. Les réglages de récompense sont
  réservés aux administrateurs, avec un journal.

## 9. Applications mobiles

[vérifié] Il n'y a pas d'application App Store ni Google Play aujourd'hui : Mobiiz est un site web installable. Si une
application vient un jour :

- **La commission des stores.** Un abonnement vendu dans l'application paie 15 % à Apple ou Google (petites
  entreprises), au lieu d'environ 3 % chez Stripe. La marge et les commissions de parrainage baissent d'autant.
- **Le crédit d'un mois offert ne marche pas** sur un abonnement Apple ou Google ; il faudrait des codes d'offre
  propres à chaque store.
- **L'attribution entre le site et l'application est difficile.** Un clic sur un lien, puis l'installation depuis le
  store, perd le code sans outil spécialisé.

Recommandation : garder la vente de l'abonnement sur le site, même quand l'application existe (les deux stores le
permettent, avec des conditions propres à chacun). Le parrainage reste alors simple.

## 10. Idées auxquelles vous n'aviez peut-être pas pensé

1. **Récompense des deux côtés** (un mois au parrain, un mois au filleul) : le filleul a une raison de s'inscrire avec
   le lien plutôt que sans.
2. **Un parrainage qui fait vivre les achats groupés** : « Invite les couvreurs de ton département, votre achat groupé
   atteint plus vite le seuil. » C'est la vraie promesse de Mobiiz, et elle ne coûte rien.
3. **Le négoce comme ambassadeur** : un négoce qui présente Mobiiz à ses clients artisans reçoit des demandes de prix,
   pas de l'argent. C'est cohérent avec « rien n'est facturé aux négoces ».
4. **Paliers plutôt que pourcentage** : 3 filleuls abonnés = 3 mois offerts, 10 = un an offert. C'est simple à dire,
   et plafonné.
5. **Mesurer avant de payer** : la phase 0 enregistre déjà le bouche-à-oreille, programme fermé. Après 2 ou 3 mois de
   lancement, on saura si les invitations marchent sans récompense, et on ne paiera que si ça change quelque chose.

## 11. Calendrier recommandé

| Quand | Quoi |
|---|---|
| **Avant le lancement** (quand une discussion a la main sur la branche de test) | Phase 0 seulement : la structure, interrupteur fermé. Rien de visible. |
| **Lancement → +2 mois** | On regarde dans l'admin combien d'artisans invitent sans récompense, et combien de filleuls paient. Greg choisit la récompense. |
| **+2 à +3 mois** | Phase 1 : parrainage entre artisans en mois offerts, CGU mises à jour, interrupteur ouvert. |
| **Quand il y a quelques centaines d'abonnés** | Phase 2 : 3 à 5 ambassadeurs suivis avec Flouzeo (si elle sait recevoir les paiements de Stripe) ou un outil branché côté serveur. |
| **Plus tard** | Phase 3 : versements automatiques et plateformes externes, seulement si la phase 2 rapporte. |

## Points à faire trancher

- **Greg** :
  - mois offerts, ou argent, pour les artisans ;
  - délai de validation ;
  - plafond par parrain ;
  - récompense aussi pour le filleul ;
  - ce que Flouzeo sait faire avec Stripe.
- **Avocat** :
  - les clauses du programme dans les CGU ;
  - garder le code 30 jours sur l'appareil : consentement ou pas ;
  - le contrat des ambassadeurs (mention « collaboration commerciale »).
- **Expert-comptable** : primes en argent (facture ou autofacturation) et traitement des mois offerts.

## Sources (consultées le 29 novembre 2026)

- Tarifs Stripe (cartes européennes, cartes pro, Billing) : https://stripe.com/fr/pricing,
  https://www.leptidigital.fr/logiciels/stripe/, https://quasa.io/fr/media/stripe-ou-mollie-en-france-le-moyen-de-paiement-change-la-facture
- Outils d'affiliation : https://www.referly.so/pricing/compare, https://refgrow.com/compare-competitors/rewardful-vs-tolt-vs-firstpromoter,
  https://www.rewardful.com/articles/rewardful-vs-tolt, https://tapfiliate.com/fr/ambassador-program-software/
- Flouzeo : aucune page publique trouvée ; à documenter par Greg.
