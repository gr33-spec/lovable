/**
 * LES CGU / CGV ARTISAN, version du 27 décembre 2026 (6.5 et 7.7 ; avant : 19 décembre, relue par Greg : `docs/legal-2026-12.md`,
 * partie 1). Texte tiré tel quel de ce document ; « **mot** » s'affiche en gras. Une nouvelle version : changer ce texte,
 * monter `VERSION_CGU` et, si elle demande l'accord, `VERSION_CGU_MAJEURE` et `RESUME_CGU` (`lib/legal.ts`).
 */
export interface BlocCgu {
  p?: string;
  ul?: { t: string; sous?: string[] }[];
}
export const ARTICLES_CGU: readonly { titre: string; blocs: BlocCgu[] }[] = [
  {
    "titre": "Article 1. Qui est Mobiiz",
    "blocs": [
      {
        "p": "1.1. Mobiiz est un service en ligne pour les entreprises du bâtiment. Mobiiz est le nom commercial de la société BATI INVEST, dont l'identification complète figure dans les mentions légales. Dans ce texte, « Mobiiz » désigne cette société. Contact : contact@mobiiz.fr."
      },
      {
        "p": "1.2. Mobiiz propose :"
      },
      {
        "ul": [
          {
            "t": "**le quantitatif** : préparer la liste de matériaux d'un chantier, à la main, ou à partir d'un devis, d'une photo de devis ou de notes, ou d'une description dictée ;"
          },
          {
            "t": "**les demandes de prix** : envoyer cette liste à vos négoces, jusqu'à cinq par demande, et recevoir leurs réponses au même endroit ;"
          },
          {
            "t": "**les achats groupés** : réunir les besoins d'entreprises d'un même métier et d'un même département, pour que des négoces fassent une offre sur le volume total ;"
          },
          {
            "t": "**« Mon site »** : un site vitrine pour votre entreprise ;"
          },
          {
            "t": "**les missions** : bientôt disponibles (article 11)."
          }
        ]
      },
      {
        "p": "1.3. Ce texte (les « Conditions ») fixe les règles entre Mobiiz et l'entreprise titulaire d'un compte artisan (« vous »). Les négoces ont leurs propres conditions (« conditions négoces »)."
      },
      {
        "p": "1.4. Le contrat est formé des présentes Conditions, de la page « Tarifs » au jour du paiement et de la politique de confidentialité. En cas de contradiction, les Conditions l'emportent. Vos propres conditions générales d'achat ne s'appliquent pas à Mobiiz."
      }
    ]
  },
  {
    "titre": "Article 2. Un service réservé aux professionnels",
    "blocs": [
      {
        "p": "2.1. Mobiiz est réservé aux entreprises immatriculées, qui l'utilisent pour leur activité professionnelle. En créant un compte, vous déclarez agir comme professionnel, pour votre entreprise. Le service n'est pas destiné aux particuliers."
      },
      {
        "p": "2.2. Avant d'envoyer une demande à un négoce ou de participer à un achat groupé, vous indiquez le SIRET de votre entreprise. Mobiiz le contrôle auprès du registre officiel et vous confirmez que l'entreprise trouvée est bien la vôtre. Un seul compte est admis par SIRET vérifié. Les informations de votre entreprise doivent être justes et tenues à jour dans « Mon entreprise »."
      },
      {
        "p": "2.3. La personne qui crée le compte déclare avoir le pouvoir d'engager l'entreprise. L'entreprise répond de ce que font les personnes qui utilisent son compte. Chacun garde ses accès pour lui."
      },
      {
        "p": "2.4. Créer plusieurs comptes pour obtenir plusieurs fois un avantage (analyses offertes, code fondateur) est interdit."
      }
    ]
  },
  {
    "titre": "Article 3. Acceptation, versions et preuve",
    "blocs": [
      {
        "p": "3.1. Vous acceptez les Conditions en créant votre compte, par une case à cocher. Sans elle, le compte n'est pas ouvert."
      },
      {
        "p": "3.2. Chaque version des Conditions porte sa date. Quand une nouvelle version demande votre accord (article 21), elle vous est présentée à votre prochaine connexion, avec un résumé de ce qui change, et vous l'acceptez pour continuer."
      },
      {
        "p": "3.3. Mobiiz enregistre la version acceptée, la date et l'heure, et une empreinte de votre adresse e-mail. Cet enregistrement prouve votre accord, sauf preuve contraire. Il est gardé cinq ans après la fin du compte."
      },
      {
        "p": "3.4. La version en vigueur est toujours lisible sur la page « CGU ». Vous pouvez l'enregistrer ou l'imprimer."
      }
    ]
  },
  {
    "titre": "Article 4. Le rôle de Mobiiz : un intermédiaire, ni vendeur ni acheteur",
    "blocs": [
      {
        "p": "4.1. **Mobiiz ne vend pas de matériaux.** Mobiiz fournit un outil : il prépare vos listes, transmet vos demandes, réunit des volumes et vous transmet les réponses et les offres des négoces. Mobiiz n'est ni vendeur, ni acheteur, ni revendeur des matériaux."
      },
      {
        "p": "4.2. **Pas de mandat d'achat.** Mobiiz ne négocie pas, ne commande pas et ne paie pas en votre nom. Quand vous appuyez sur « Commander » dans une demande de prix, Mobiiz transmet au négoce, sur votre ordre, le bon de commande que vous avez validé. Mobiiz ne représente pas non plus les négoces."
      },
      {
        "p": "4.3. **La vente est entre vous et le négoce.** Elle se conclut directement entre vous deux, aux conditions du négoce (prix, livraison, paiement, garanties). Le négoce vous livre et vous facture ; vous le payez directement. Mobiiz n'encaisse aucun paiement de matériaux."
      },
      {
        "p": "4.4. **Aucune garantie sur ce que font les autres.** Mobiiz ne garantit pas :"
      },
      {
        "ul": [
          {
            "t": "les prix, les délais, la disponibilité, la qualité ou la conformité des produits ;"
          },
          {
            "t": "la livraison, ni le paiement ;"
          },
          {
            "t": "qu'un négoce répondra, ni qu'un achat groupé aboutira ;"
          },
          {
            "t": "une économie."
          }
        ]
      },
      {
        "p": "4.5. **Comment Mobiiz est rémunéré.**"
      },
      {
        "ul": [
          {
            "t": "Par l'abonnement Pro des artisans (article 12)."
          },
          {
            "t": "Aucune commission n'est perçue, ni sur vos commandes, ni auprès des négoces. Rien n'est facturé aux négoces."
          },
          {
            "t": "Mobiiz pourra plus tard introduire une commission payée par les négoces, par un contrat écrit avec chaque négoce. Dans ce cas :",
            "sous": [
              "vous en serez informé au moins 30 jours avant (article 21) ;",
              "elle resterait à la charge du négoce : vous ne paieriez à Mobiiz rien de plus que votre abonnement ;",
              "elle ne changerait pas l'ordre dans lequel les offres vous sont présentées."
            ]
          }
        ]
      },
      {
        "p": "4.6. **« Vérifié »** sur une entreprise ou un négoce veut dire seulement que son immatriculation a été contrôlée. Cela ne dit rien de sa solvabilité, de ses assurances, de ses qualifications ni de la qualité de son travail."
      }
    ]
  },
  {
    "titre": "Article 5. Le quantitatif : Mobiiz aide, vous vérifiez",
    "blocs": [
      {
        "p": "5.1. **Vos listes.** Vous saisissez vos listes à la main, sans limite de nombre, dans toutes les formules."
      },
      {
        "p": "5.2. **L'analyse de vos documents et de vos paroles.** Mobiiz peut lire un devis, une photo de devis ou de notes, ou ce que vous dictez, pour vous proposer une liste de matériaux, et comprendre vos corrections. Cette lecture utilise un outil d'intelligence artificielle fourni par un prestataire (article 17). Les quantités sont ensuite calculées par des règles de métier écrites, à partir des fiches des fabricants. Une photo de chantier ou de toit n'est pas analysée : seuls les devis et les notes le sont. Au lancement, l'analyse est ouverte aux couvreurs ; les autres métiers ouvrent au fur et à mesure."
      },
      {
        "p": "5.3. **Mobiiz peut se tromper.** L'application le rappelle au-dessus de votre liste : « Vérifie ta liste avant l'envoi. » Le résultat peut contenir une ligne mal lue, un article oublié, une unité ou une quantité fausse. Le quantitatif est une aide : vous restez responsable de votre commande (article 5.5). Il ne remplace ni votre métré, ni votre étude, ni l'avis d'un fabricant ou d'un bureau d'études."
      },
      {
        "p": "5.4. **Vous vérifiez votre liste avant de l'envoyer et avant de commander** : désignation, quantité, unité, caractéristiques. Une valeur prise par défaut est signalée sur sa ligne (ⓘ) et se change d'un geste. Une ligne marquée « à vérifier » demande votre attention, mais une ligne non marquée n'est pas garantie juste pour autant. La liste qui part chez un négoce est celle que vous avez validée. Mobiiz ne contrôle pas les règles de pose de votre chantier : vous restez maître de vos choix techniques."
      },
      {
        "p": "5.5. **Votre responsabilité.** Vous restez seul responsable des produits, des quantités et des caractéristiques que vous demandez et commandez, et de leur adaptation au chantier, aux règles de l'art et aux normes."
      },
      {
        "p": "5.6. **Métiers en cours de validation.** Quand l'application affiche « Ratios en cours de validation », les règles de calcul de ce métier n'ont pas encore été relues par un professionnel du métier. Redoublez d'attention."
      },
      {
        "p": "5.7. **Les documents que vous déposez.** Vous garantissez avoir le droit de les transmettre. Avant d'enregistrer et de lire un devis, Mobiiz retire de son texte le nom, le téléphone, l'e-mail et la rue de votre client ; seule la commune reste. Le fichier d'origine est effacé après 30 jours. Ce retrait ne peut pas masquer ce qui figure sur l'image d'une page scannée ou d'une photo."
      },
      {
        "p": "5.8. **Ce que vous écrivez ou dictez à Mobiiz** est transmis tel quel au prestataire d'analyse. N'y mettez ni le nom, ni l'adresse, ni le téléphone d'un client."
      },
      {
        "p": "5.9. **Le prix écrit sur votre devis client** est votre prix de vente. Mobiiz ne le traite jamais comme un prix d'achat : il n'entre ni dans « Mes prix », ni dans les statistiques de prix (article 8.6), et il n'est jamais montré à un négoce."
      },
      {
        "p": "5.10. **Limites.** Un devis de plus de 20 pages n'est pas analysé. Un fichier ne dépasse pas 10 Mo. Une analyse demande une adresse e-mail confirmée."
      }
    ]
  },
  {
    "titre": "Article 6. Vos demandes de prix chez vos négoces",
    "blocs": [
      {
        "p": "6.1. **Une demande de prix n'est pas une commande.** Vous envoyez votre liste aux négoces de votre choix, jusqu'à cinq par demande, à votre nom. Vous n'êtes jamais obligé de commander."
      },
      {
        "p": "6.2. **Les négoces que vous ajoutez.** L'adresse e-mail que vous indiquez pour un négoce doit être une adresse professionnelle que vous avez le droit d'utiliser pour lui demander un prix. Un négoce qui demande à ne plus être contacté ne l'est plus, même si vous l'ajoutez de nouveau. Si vous prévenez vous-même un négoce par SMS, le message part de votre téléphone, pas de Mobiiz."
      },
      {
        "p": "6.3. **Les réponses.** Les négoces répondent le plus souvent par un devis PDF, en réponse à l'e-mail ou déposé sur la page de la demande. Mobiiz les range dans votre messagerie, par chantier, telles qu'elles ont été envoyées. Mobiiz ne lit pas et ne compare pas automatiquement ces devis. Le devis et la facture du négoce font foi."
      },
      {
        "p": "6.4. **Commander.** « Commander » ouvre un écran de confirmation, avec la date de livraison que vous souhaitez. Mobiiz envoie alors votre bon de commande au négoce par e-mail. La commande n'est notée dans Mobiiz que si l'e-mail est parti. La date est un souhait : le délai réel se convient entre vous et le négoce. Ensuite, tout se règle entre vous et le négoce : acceptation, modification, annulation, livraison, réclamation, paiement."
      },
      {
        "p": "6.5. **Prévenir les autres négoces.** Après votre commande, Mobiiz prévient les négoces dont l'offre n'est pas retenue. Si vous le demandez, Mobiiz dit aussi aux négoces qui n'ont pas répondu que la demande est close. Aucun ne reçoit le prix ni le nom du négoce retenu."
      },
      {
        "p": "6.6. **Votre adresse Mobiiz et votre messagerie.** Les réponses des négoces et de vos clients arrivent sur une adresse à votre nom sur le domaine mobiiz.fr. Vous pouvez y répondre et les transférer depuis Mobiiz. Un message d'un expéditeur douteux est rangé dans les « Indésirables », jamais supprimé en silence. Personne chez Mobiiz ne lit vos messages, sauf dans les cas de l'article 17.4."
      },
      {
        "p": "6.7. **« Mes prix ».** Mobiiz garde l'historique des prix que vous avez reçus des négoces par la page de chiffrage. Ils ne sont visibles que de vous. En formule gratuite, l'historique consultable couvre les trois derniers mois ; en Pro, tout l'historique."
      }
    ]
  },
  {
    "titre": "Article 7. Les achats groupés",
    "blocs": [
      {
        "p": "7.1. **Le principe.** Mobiiz ouvre les achats groupés article par article, dans un département, pour un métier (par exemple l'ardoise pour les couvreurs des Côtes-d'Armor). Vous ajoutez votre besoin : la quantité, dans l'unité de l'article (ardoises, mètres, m²…), et le code postal de votre chantier. Les besoins sont réunis par sessions à dates fixes ; la date de clôture et le délai qui reste sont affichés."
      },
      {
        "p": "7.2. **Un besoin réel, mais aucun engagement d'achat.** Vous indiquez un besoin sincère : les autres comptent sur ce volume. Ajouter un besoin n'est pas une commande et ne vous engage à rien acheter. Vous pouvez modifier votre quantité jusqu'à la clôture de la session, puis elle est figée ; vous pouvez toujours retirer votre besoin."
      },
      {
        "p": "7.3. **Les vérifications.** Pour protéger les autres participants et les négoces :"
      },
      {
        "ul": [
          {
            "t": "votre entreprise doit avoir un SIRET vérifié, actif, d'une activité du bâtiment, au même nom que dans le registre officiel, et une adresse e-mail confirmée (les adresses jetables sont refusées) ;"
          },
          {
            "t": "chaque ajout se valide par un code reçu par SMS sur votre numéro de portable ;"
          },
          {
            "t": "une quantité inhabituelle (au-delà du seuil fixé par Mobiiz, ou plus de trois fois la quantité de votre quantitatif) vous est signalée et doit être confirmée ; elle est ensuite regardée par l'équipe de Mobiiz ;"
          },
          {
            "t": "en cas d'abus (fausse quantité, faux compte), Mobiiz peut retirer une participation avant l'envoi aux négoces et suspendre le compte (article 16)."
          }
        ]
      },
      {
        "p": "7.4. **Le minimum d'artisans.** Une session ne part chez les négoces que si assez d'artisans y participent (le minimum est affiché). Sinon, votre besoin passe à la session suivante et vous en êtes prévenu ; vous pouvez aussi l'envoyer seul à vos négoces."
      },
      {
        "p": "7.5. **Les négoces consultés.** À la clôture, Mobiiz transmet le volume total, article par article, et les codes postaux de livraison à des négoces : ceux que les participants ont invités, complétés par des négoces de la zone. Chaque négoce répond par un devis, dans le délai affiché. Mobiiz transmet les demandes et les offres ; il n'achète ni ne revend rien."
      },
      {
        "p": "7.6. **La livraison est toujours chiffrée.** Chaque négoce chiffre la livraison pour le code postal de chaque chantier. Si vous préférez venir chercher votre commande au dépôt, vous le dites dans Mobiiz : la livraison est retirée de votre offre et le négoce en est prévenu."
      },
      {
        "p": "7.7. **Vous décidez à la réception de l'offre.** Mobiiz vérifie que les offres sont complètes et lisibles, pas le niveau de leur prix ni la capacité du négoce à livrer. Vous recevez votre offre : le négoce, son prix, la livraison pour votre chantier. Vous commandez directement auprès du négoce, si vous le voulez. Refuser est toujours possible, gratuit, sans motif, et ne vous exclut pas des achats suivants. Vous voyez aussi les réponses des négoces que vous avez vous-même invités, même partielles : une réponse partielle est signalée, avec ce qui manque. Vous ne voyez jamais les réponses des négoces invités par d'autres participants. Mobiiz ne passe pas la commande et n'encaisse rien. Vous pouvez indiquer « J'ai commandé » dans Mobiiz, c'est facultatif."
      },
      {
        "p": "7.8. **Chacun commande et paie pour soi.** Il n'y a ni commande commune, ni paiement commun, ni solidarité entre participants. Chaque entreprise reçoit sa facture du négoce et le paie directement. Le négoce reste libre de maintenir ou non son offre si le volume commandé est plus faible que le volume annoncé."
      },
      {
        "p": "7.9. **Les participants restent anonymes entre eux.** Vous ne voyez jamais le nom d'une autre entreprise, ni sa quantité. Vous voyez seulement le nombre d'artisans, la zone et, à partir de trois entreprises, le volume total. Les autres voient la même chose de vous."
      },
      {
        "p": "7.10. **Gratuit.** Participer aux achats groupés et voir le négoce de votre offre sont gratuits, dans toutes les formules."
      },
      {
        "p": "7.11. **Un même article peut partir des deux côtés.** Un article mis en achat groupé peut aussi partir en demande de prix chez vos négoces. À vous de ne pas le commander deux fois."
      },
      {
        "p": "7.12. **Aucune garantie.** Une session peut ne recevoir aucune offre, ou une offre moins intéressante que celle de votre négoce habituel."
      }
    ]
  },
  {
    "titre": "Article 8. Concurrence, confidentialité et statistiques de prix",
    "blocs": [
      {
        "p": "8.1. **Ce qui reste privé.** Votre nom, vos quantités, vos chantiers et vos prix ne sont jamais montrés aux autres artisans. Un négoce ne voit jamais les prix ni les offres d'un autre négoce."
      },
      {
        "p": "8.2. **L'équipe de Mobiiz** peut voir l'identité des participants d'un achat groupé, pour faire fonctionner le service et le protéger des abus. Ses consultations sont tracées."
      },
      {
        "p": "8.3. **Mobiiz additionne des volumes d'achat, rien d'autre.** Il n'organise aucun échange entre entreprises concurrentes sur leurs prix de vente, leurs marges, leurs clients ou leurs marchés."
      },
      {
        "p": "8.4. **Vous vous interdisez :**"
      },
      {
        "ul": [
          {
            "t": "de vous entendre, par Mobiiz, avec d'autres entreprises sur des prix de vente, des tarifs de pose, un partage de clients, de chantiers ou de zones, ou des réponses à des appels d'offres ;"
          },
          {
            "t": "de chercher à identifier les autres participants d'un achat groupé, ou à contourner un masquage ;"
          },
          {
            "t": "de faire pression sur un négoce pour qu'il refuse de vendre à une autre entreprise ;"
          },
          {
            "t": "de transmettre à un négoce l'offre d'un autre négoce reçue dans un achat groupé."
          }
        ]
      },
      {
        "p": "8.5. **Liberté d'achat.** Aucun achat groupé n'est exclusif. Vous restez libre d'acheter ailleurs."
      },
      {
        "p": "8.6. **Statistiques de prix.** Mobiiz garde, sans nom ni identifiant de compte, les prix proposés par les négoces, par article et par zone, pour établir des repères de prix du secteur : des moyennes arrondies, qui ne permettent d'identifier ni un artisan, ni un négoce, ni un prix isolé. Le prix de votre devis client n'en fait jamais partie. Ces repères ne sont pas affichés aujourd'hui ; avant de les montrer un jour, Mobiiz l'annoncera selon l'article 21."
      }
    ]
  },
  {
    "titre": "Article 9. Vos engagements et les usages interdits",
    "blocs": [
      {
        "p": "Vous vous engagez à :"
      },
      {
        "ul": [
          {
            "t": "donner des informations justes ;"
          },
          {
            "t": "utiliser Mobiiz pour votre propre activité, pas pour le compte de tiers ni pour revendre le service ;"
          },
          {
            "t": "ne rien publier d'illicite, de trompeur, d'injurieux ou qui porte atteinte aux droits d'un tiers ;"
          },
          {
            "t": "ne pas chercher à accéder aux données d'un autre utilisateur, ni à contourner une limite, un masquage ou une sécurité ;"
          },
          {
            "t": "ne pas extraire en masse les données du service, ni le faire utiliser par un robot ;"
          },
          {
            "t": "ne pas démarcher les autres utilisateurs pour autre chose que l'objet du service ;"
          },
          {
            "t": "respecter l'article 8 (concurrence)."
          }
        ]
      }
    ]
  },
  {
    "titre": "Article 10. « Mon site »",
    "blocs": [
      {
        "p": "10.1. **Le service.** « Mon site » vous permet de publier un site vitrine pour votre entreprise, à une adresse du domaine mobiiz.fr. Le préparer est possible dans toutes les formules ; le mettre en ligne fait partie de l'abonnement Pro. Les exemples montrés pendant la préparation (chantiers, présentation, logo) ne sont jamais publiés."
      },
      {
        "p": "10.2. **Ce que montre le site.** Le nom, le métier, la zone, le téléphone et le logo de votre entreprise, lus dans votre profil. Les textes, les photos, les liens de vos réseaux sociaux et les choix que vous faites dans l'éditeur. Il ne montre ni avis ni note. L'adresse exacte n'apparaît que si vous l'activez."
      },
      {
        "p": "10.3. **Vous êtes responsable du contenu de votre site.** Vous garantissez que vos textes et vos photos sont exacts et que vous avez le droit de les publier. Une garantie affichée (« Devis gratuit », « Déplacement gratuit », « Intervention rapide ») n'apparaît que si vous la cochez, et vous engage envers vos clients."
      },
      {
        "p": "10.4. **Les mentions légales de votre site.** Chaque site a, en pied de page, un lien « Mentions légales » qui ouvre les informations de votre entreprise que la loi demande, lues dans votre profil, et l'hébergeur (Mobiiz). Vous les tenez exactes et à jour. Votre site s'adresse au public, souvent à des particuliers : vous restez tenu des obligations de votre métier envers vos clients."
      },
      {
        "p": "10.5. **Les photos proposées par Mobiiz** sont sous licence libre ; leur crédit s'affiche quand la licence l'exige. Ne le retirez pas."
      },
      {
        "p": "10.6. **Les demandes de vos visiteurs.** Les demandes envoyées depuis votre site arrivent dans votre messagerie. Vous les utilisez seulement pour leur répondre. Elles sont gardées 12 mois après le dernier échange, puis supprimées."
      },
      {
        "p": "10.7. **Hébergement et signalement.** Mobiiz héberge votre site sans en contrôler le contenu avant sa mise en ligne. Toute personne peut signaler une page par « Signaler ». Mobiiz peut retirer un contenu manifestement illicite ou contraire aux Conditions ; vous en êtes informé avec le motif (article 16)."
      },
      {
        "p": "10.8. **Votre adresse de site** vous reste réservée, même après la suppression de votre compte : elle n'est jamais donnée à une autre entreprise."
      },
      {
        "p": "10.9. **À la fin de l'abonnement**, l'article 15.3 s'applique."
      }
    ]
  },
  {
    "titre": "Article 11. Les missions entre entreprises",
    "blocs": [
      {
        "p": "11.1. Les missions (mise en relation d'une entreprise qui cherche du renfort et d'une entreprise disponible) sont **bientôt disponibles**. Elles ne sont pas encore ouvertes : aucune mise en relation n'est possible aujourd'hui. Vous pouvez demander à être prévenu de leur ouverture."
      },
      {
        "p": "11.2. Leurs règles seront ajoutées à ces Conditions avant leur ouverture, par une nouvelle version que vous accepterez (article 21). Mobiiz n'y fera que de la mise en relation : jamais d'intérim, de recrutement ni de mission garantie."
      }
    ]
  },
  {
    "titre": "Article 12. Les formules et les prix",
    "blocs": [
      {
        "p": "12.1. **Gratuit**, sans limite de durée et sans carte bancaire :"
      },
      {
        "ul": [
          {
            "t": "vos listes saisies à la main, sans limite ;"
          },
          {
            "t": "l'envoi à vos négoces, jusqu'à cinq par demande, et leurs réponses dans votre messagerie ;"
          },
          {
            "t": "les achats groupés : participer et voir le négoce de votre offre ;"
          },
          {
            "t": "trois analyses offertes en tout, pour essayer (un devis, ou une photo de devis ou de notes) ;"
          },
          {
            "t": "« Mes prix » sur trois mois ;"
          },
          {
            "t": "la préparation de votre site, sans mise en ligne."
          }
        ]
      },
      {
        "p": "12.2. **Pro** : l'accès complet à Mobiiz. Pro ajoute :"
      },
      {
        "ul": [
          {
            "t": "l'analyse de vos devis, de vos photos de devis et de vos dictées, et la compréhension de vos corrections, dans la limite mensuelle de l'article 14 ;"
          },
          {
            "t": "tout l'historique de « Mes prix » ;"
          },
          {
            "t": "la mise en ligne de « Mon site » ;"
          },
          {
            "t": "les nouvelles fonctions, dès leur sortie."
          }
        ]
      },
      {
        "p": "12.3. **Prix de Pro.**"
      },
      {
        "ul": [
          {
            "t": "Prix normal : 29,90 € HT par mois, ou 299 € HT par an."
          },
          {
            "t": "Prix de lancement, tant que l'offre de lancement est ouverte : 19,90 € HT par mois, ou 199 € HT par an."
          },
          {
            "t": "Si vous vous abonnez pendant l'offre de lancement, votre prix de lancement est garanti tant que votre abonnement reste actif. « Actif » veut dire sans interruption, sur le même compte : l'abonnement se renouvelle à chaque échéance, sans résiliation et sans retour en formule gratuite après un paiement refusé. Si l'abonnement s'arrête, puis reprend plus tard, c'est le prix du moment qui s'applique."
          },
          {
            "t": "Mobiiz peut mettre fin à l'offre de lancement à tout moment pour les nouveaux abonnés ; les abonnés déjà au prix de lancement le gardent selon la règle ci-dessus."
          }
        ]
      },
      {
        "p": "12.4. **Au mois ou à l'année.**"
      },
      {
        "ul": [
          {
            "t": "Au mois : sans engagement de durée, payé d'avance chaque mois."
          },
          {
            "t": "À l'année : douze mois pour le prix de dix (deux mois offerts), payés d'avance en une fois."
          }
        ]
      },
      {
        "p": "12.5. **Prix.** Les prix sont hors taxes ; la TVA s'ajoute au taux en vigueur. Le prix appliqué est celui de la page « Tarifs » au jour du paiement, sous réserve de l'article 12.3. Aucun dépassement n'est jamais facturé."
      }
    ]
  },
  {
    "titre": "Article 13. Paiement et factures",
    "blocs": [
      {
        "p": "13.1. **Par carte bancaire**, dans « Mon abonnement », auprès du prestataire de paiement Stripe. Mobiiz ne voit ni ne garde votre numéro de carte. Un compte qui a déjà un abonnement en cours ne peut pas en payer un second."
      },
      {
        "p": "13.2. **Factures.** Une facture est disponible à chaque paiement dans « Mon abonnement ». Vous acceptez de la recevoir sous forme électronique."
      },
      {
        "p": "13.3. **Paiement refusé.** Vous êtes prévenu par e-mail et vous gardez votre formule 7 jours pour mettre votre carte à jour. Passé ce délai, votre compte repasse en formule gratuite ; l'article 15.3 s'applique alors à votre site, et le prix de lancement n'est plus garanti (article 12.3)."
      },
      {
        "p": "13.4. **Mentions obligatoires entre professionnels.** Le prix étant payé d'avance, aucun escompte n'est accordé pour un paiement anticipé. Toute somme restant due après son échéance porte, de plein droit, des pénalités de retard au taux de trois fois le taux d'intérêt légal, et une indemnité forfaitaire de 40 € pour frais de recouvrement (article L441-10 du code de commerce)."
      }
    ]
  },
  {
    "titre": "Article 14. La limite mensuelle des analyses",
    "blocs": [
      {
        "p": "14.1. **Compte gratuit.** Les trois analyses offertes le sont une seule fois par entreprise. Un devis de plus de 150 lignes compte pour deux analyses ; vous en êtes prévenu avant, et vous pouvez annuler."
      },
      {
        "p": "14.2. **Pro : un usage normal d'entreprise, avec une limite visible.** Les analyses comprises correspondent à l'usage normal d'une entreprise du bâtiment. Elles ne sont pas sans limite : Pro a une limite par mois d'abonnement, qui repart chaque mois, à la date anniversaire de l'abonnement, y compris à l'année. Vous voyez où vous en êtes dans « Mon abonnement », par une barre (« Analyses du mois : 62 % utilisées »), et l'application vous prévient à partir de 80 %."
      },
      {
        "p": "14.3. **Si la limite est atteinte**, vous êtes prévenu, avec la date à laquelle elle repart. D'ici là, les analyses s'arrêtent ; la saisie à la main et tout le reste du service continuent ; votre liste commencée est gardée. Rien n'est facturé en plus, et rien n'est remboursé. Mobiiz ne remplace jamais une analyse par une lecture sans le dire."
      },
      {
        "p": "14.4. **La limite n'est jamais baissée pendant une période déjà payée.** Une baisse vous est annoncée selon l'article 21."
      },
      {
        "p": "14.5. **Usage anormal.** En cas d'usage manifestement anormal (comptes multiples, envois par un robot, usage pour des tiers), Mobiiz peut suspendre les analyses du compte, après vous avoir prévenu, sauf urgence."
      }
    ]
  },
  {
    "titre": "Article 15. Durée, changement de formule et résiliation",
    "blocs": [
      {
        "p": "15.1. **Renouvellement.** L'abonnement au mois dure un mois, l'abonnement à l'année dure un an. Il se renouvelle à chaque échéance pour la même durée, au prix alors applicable (article 12.3), sauf si vous résiliez avant. Pour l'abonnement à l'année, un e-mail vous rappelle la date et le montant 30 jours avant l'échéance."
      },
      {
        "p": "15.2. **Changer de formule.**"
      },
      {
        "ul": [
          {
            "t": "**Vers une formule plus chère** (du mois à l'année) : le changement est immédiat. La part non utilisée de la période déjà payée est déduite au prorata."
          },
          {
            "t": "**Vers une formule moins chère** (de l'année au mois) : le changement prend effet à la fin de la période déjà payée, sans remboursement."
          }
        ]
      },
      {
        "p": "15.3. **Résilier.**"
      },
      {
        "ul": [
          {
            "t": "**Quand.** À tout moment, depuis « Mon abonnement », sans motif ni frais."
          },
          {
            "t": "**Effet.** La résiliation prend effet à la fin de la période déjà payée. La période commencée reste due et n'est pas remboursée. Jusqu'à cette date, vous pouvez annuler la résiliation d'un geste : l'abonnement continue tel quel."
          },
          {
            "t": "**Ensuite.** Votre compte repasse en formule gratuite et vous gardez l'accès à vos listes, demandes, bons de commande et factures."
          },
          {
            "t": "**Votre site.** Il reste en ligne 30 jours après la fin de la période payée. Un e-mail vous prévient 7 jours avant son retrait, puis il est retiré de la ligne. Ses textes, ses photos et son adresse sont gardés : si vous vous réabonnez, vous le republiez en un geste."
          },
          {
            "t": "**Sans connexion pendant 3 ans**, le compte et ses données sont effacés, selon la politique de confidentialité."
          }
        ]
      },
      {
        "p": "15.4. **Changement de prix.** Tout changement de prix vous est annoncé par e-mail au moins 30 jours avant. Il s'applique à l'échéance suivante. Vous pouvez résilier avant, sans frais. Un prix de lancement garanti n'est pas concerné tant que votre abonnement reste actif."
      },
      {
        "p": "15.5. **Pas de droit de rétractation.** Le service est souscrit par un professionnel pour son activité : le délai de rétractation des consommateurs ne s'applique pas."
      },
      {
        "p": "15.6. **Supprimer votre compte.** À tout moment, dans « Mes données ». La suppression met fin à l'abonnement, sans remboursement de la période commencée, et efface vos données, sauf ce que la loi oblige à garder (politique de confidentialité)."
      },
      {
        "p": "15.7. **Si Mobiiz arrête le service** ou ferme votre compte sans faute de votre part, vous êtes prévenu au moins 30 jours avant, et la part payée pour la période qui reste vous est remboursée."
      }
    ]
  },
  {
    "titre": "Article 16. Contenus, signalement, suspension",
    "blocs": [
      {
        "p": "16.1. **Vos contenus.** Mobiiz stocke ce que vous publiez sans le contrôler avant : besoins, textes et photos de votre site, messages. Vous en êtes seul responsable."
      },
      {
        "p": "16.2. **Signaler.** Toute personne peut signaler un contenu qu'elle estime illicite, par le bouton « Signaler » ou à contact@mobiiz.fr, en indiquant où il se trouve et pourquoi. Le signalement est traité avec soin et dans un délai raisonnable."
      },
      {
        "p": "16.3. **Retrait et suspension.** En cas de contenu illicite ou de manquement aux Conditions, la mesure est proportionnée : le retrait d'un contenu, le retrait d'une participation à un achat groupé, la suspension d'une fonction, la suspension du compte, ou sa fermeture. Les manquements visés sont notamment : un faux SIRET, des comptes multiples, une quantité fausse dans un achat groupé, une entente entre entreprises, un contenu illicite, un usage anormal."
      },
      {
        "p": "16.4. **Avant toute mesure**, sauf urgence, fraude ou obligation légale, vous êtes prévenu par e-mail, avec le motif, et vous avez 15 jours pour répondre ou corriger. Vous pouvez contester une décision à contact@mobiiz.fr : elle est réexaminée par une personne."
      }
    ]
  },
  {
    "titre": "Article 17. Données personnelles",
    "blocs": [
      {
        "p": "17.1. **Les données de votre compte.** Mobiiz est responsable du traitement des données de votre compte. Tout est détaillé dans la politique de confidentialité : quelles données, pourquoi, combien de temps, chez qui, et vos droits."
      },
      {
        "p": "17.2. **Les données de vos clients.** Pour les données de vos clients qui figurent dans les documents que vous déposez ou dans les demandes reçues sur votre site, vous êtes responsable et Mobiiz agit pour votre compte. Mobiiz ne les traite que pour vous rendre le service, retire les coordonnées du client du texte d'un devis avant lecture (article 5.7), les protège et en limite l'accès, fait appel aux seuls prestataires listés dans la politique de confidentialité, et les efface à la fin de votre compte."
      },
      {
        "p": "17.3. **Ce que voient les autres.** Un négoce reçoit ce qu'il faut pour chiffrer et livrer ; il reçoit vos coordonnées quand vous lui envoyez une demande à votre nom ou une commande. Dans les achats groupés, l'article 7.9 s'applique."
      },
      {
        "p": "17.4. **Vos messages.** L'équipe de Mobiiz ne lit pas vos messages. Un e-mail que Mobiiz n'a pas pu ranger ou qu'il a mis de côté comme suspect n'est montré à l'équipe que par son expéditeur, son objet et sa date. Son contenu n'est ouvert que pour un motif précis (par exemple votre signalement, ou un e-mail à rattacher au bon compte), et chaque ouverture est notée : qui, quand, pourquoi."
      },
      {
        "p": "17.5. **Aucune décision sans vous.** Aucune liste ne part et aucune commande n'est passée sans votre validation."
      }
    ]
  },
  {
    "titre": "Article 18. Responsabilité",
    "blocs": [
      {
        "p": "18.1. **Une obligation de moyens.** Mobiiz apporte au service le soin d'un professionnel diligent. Mobiiz ne s'engage pas sur un résultat : ni sur un prix, ni sur une économie, ni sur une réponse, ni sur la justesse d'une analyse."
      },
      {
        "p": "18.2. **Mobiiz ne répond pas :**"
      },
      {
        "ul": [
          {
            "t": "des faits d'un négoce ou d'un autre utilisateur (prix, retard, défaut d'un produit, refus de vente, impayé, fausse déclaration) ;"
          },
          {
            "t": "d'une commande passée sur une liste que vous avez validée, même si elle vient d'une analyse ;"
          },
          {
            "t": "d'une double commande d'un même article (article 7.11) ;"
          },
          {
            "t": "d'un contrat entre utilisateurs ni de ses suites ;"
          },
          {
            "t": "d'un e-mail ou d'un SMS non reçu du fait de la messagerie ou de l'opérateur du destinataire, ni d'une coupure due à un prestataire technique, au réseau ou à un cas de force majeure."
          }
        ]
      },
      {
        "p": "18.3. **Dommages directs seulement.** Si la responsabilité de Mobiiz est retenue, elle porte seulement sur les dommages directs et prévisibles causés par sa faute prouvée. Sont exclus : la perte de chiffre d'affaires, de marge, de marché ou de clientèle ; un retard de chantier ; les pénalités dues à un client ; l'atteinte à l'image."
      },
      {
        "p": "18.4. **Plafond.** Tous dommages confondus, la responsabilité de Mobiiz est limitée au montant hors taxes que vous lui avez payé pendant les douze mois qui précèdent le fait en cause ; pour un compte qui n'a rien payé pendant cette période, à 100 €."
      },
      {
        "p": "18.5. **Ce que ces limites n'écartent jamais** : la faute lourde ou intentionnelle de Mobiiz, un dommage corporel, et l'engagement essentiel de Mobiiz : vous fournir le service décrit et protéger vos données."
      },
      {
        "p": "18.6. **Votre garantie.** Vous garantissez Mobiiz contre les réclamations de tiers (client, négoce, autre entreprise) nées d'un usage du service contraire aux Conditions ou à la loi, de vos contenus ou de vos commandes."
      }
    ]
  },
  {
    "titre": "Article 19. Disponibilité et évolution du service",
    "blocs": [
      {
        "p": "19.1. Le service peut être interrompu pour maintenance ou incident. Mobiiz s'efforce de limiter ces interruptions, sans garantir une disponibilité continue. Vous pouvez à tout moment télécharger vos données (« Mes données »)."
      },
      {
        "p": "19.2. Mobiiz peut faire évoluer le service. Une fonction peut être affichée « Bientôt disponible ». Le retrait d'une fonction essentielle de Pro est annoncé selon l'article 21."
      }
    ]
  },
  {
    "titre": "Article 20. Propriété intellectuelle",
    "blocs": [
      {
        "p": "20.1. Le service, son nom, ses écrans, ses catalogues et ses règles de calcul appartiennent à Mobiiz. Vous recevez un droit d'usage pour votre entreprise, non exclusif et non cessible, pour la durée du compte."
      },
      {
        "p": "20.2. Vos listes, vos documents, vos textes et vos photos restent à vous. Vous autorisez Mobiiz à les utiliser pour vous rendre le service et, pour votre site, à les afficher en ligne. Sous une forme qui ne permet plus de vous identifier ni d'identifier vos clients, Mobiiz peut s'en servir pour améliorer le service, par exemple vos corrections de lignes."
      }
    ]
  },
  {
    "titre": "Article 21. Modification des Conditions",
    "blocs": [
      {
        "p": "21.1. Mobiiz peut modifier les Conditions pour suivre l'évolution du service, des prix ou de la loi. Chaque version porte sa date."
      },
      {
        "p": "21.2. **Modification importante.** Sont importants les changements qui portent sur les prix, la rémunération de Mobiiz, la responsabilité, les achats groupés, les missions, le site ou les données. Vous en êtes prévenu au moins 30 jours avant, par e-mail, avec un résumé de ce qui change. À votre prochaine connexion après son entrée en vigueur, l'écran « Nos conditions ont changé » vous présente ce résumé et vous l'acceptez pour continuer."
      },
      {
        "p": "21.3. **Si vous refusez**, vous pouvez résilier avant l'entrée en vigueur, sans frais. Si vous avez un abonnement en cours, la part payée pour la période qui reste vous est remboursée."
      },
      {
        "p": "21.4. **Modification mineure** (correction, précision, nouvelle fonction sans obligation de plus) : elle s'applique dès sa mise en ligne."
      }
    ]
  },
  {
    "titre": "Article 22. Droit applicable et litiges",
    "blocs": [
      {
        "p": "22.1. Les Conditions sont soumises au droit français et rédigées en français."
      },
      {
        "p": "22.2. **D'abord à l'amiable.** En cas de désaccord, écrivez à contact@mobiiz.fr. Les deux parties cherchent une solution pendant 30 jours avant toute action en justice, sauf urgence."
      },
      {
        "p": "22.3. **Tribunal.** Si vous êtes commerçant, tout litige relève du tribunal de commerce de Saint-Brieuc. Sinon, le tribunal compétent est celui que désigne la loi."
      },
      {
        "p": "22.4. **Divers.** Les parties sont indépendantes : les Conditions ne créent ni société, ni mandat, ni lien de subordination. Si une clause tombe, les autres restent. Ne pas se prévaloir d'une clause un jour ne vaut pas renonciation. Mobiiz peut transférer le contrat à une société qui reprendrait le service, en vous prévenant ; vous ne pouvez pas céder votre compte sans accord."
      }
    ]
  },
  {
    "titre": "Annexe. Les codes fondateurs",
    "blocs": [
      {
        "p": "A.1. Mobiiz peut remettre à certains artisans un code fondateur personnel (« MBZ-… »), par message ou par lien. Chaque code ne sert qu'une fois, pour un seul compte ; le premier compte qui le saisit le réserve. Il n'est ni cessible, ni remboursable, et ne se cumule avec aucune autre offre."
      },
      {
        "p": "A.2. **Ce qu'il donne.** Des mois de Pro offerts (le nombre est écrit avec le code, trois mois en général), puis Pro au mois au prix de lancement, 19,90 € HT par mois, même si l'offre de lancement a pris fin entre-temps."
      },
      {
        "p": "A.3. **Le prix garanti.** Ce prix de lancement est garanti tant que votre abonnement reste actif, au sens de l'article 12.3. Il s'arrête si vous résiliez, si le compte repasse en gratuit après un paiement refusé ou s'il est fermé, et il ne revient pas ensuite."
      },
      {
        "p": "A.4. **Les mois offerts** donnent une facture à 0 € chaque mois. Le premier prélèvement a lieu à leur fin ; sa date est affichée dans « Mon abonnement ». Vous pouvez résilier avant, sans rien payer."
      },
      {
        "p": "A.5. **Si la formule Pro disparaît**, vous êtes prévenu au moins 30 jours avant et votre prix garanti est reporté sur la formule qui la remplace."
      },
      {
        "p": "A.6. Un usage frauduleux (comptes multiples, fausse identité, code deviné ou partagé) fait perdre l'avantage. Après plusieurs essais ratés, la saisie d'un code est bloquée pour un temps."
      }
    ]
  }
];
