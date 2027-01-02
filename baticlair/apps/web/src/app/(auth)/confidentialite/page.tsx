import type { Metadata } from "next";
import Link from "next/link";
import { styleLegal as s } from "@/components/legal-style";
import { PageTitle } from "@/components/ui";
import { EDITEUR, HEBERGEUR_BASE } from "@/lib/legal";
import { NOM_APP, nom } from "@/lib/nom";

export const metadata: Metadata = {
  title: { absolute: `Politique de confidentialité · ${NOM_APP}` },
  description: `Données personnelles traitées par ${NOM_APP} : finalités, durées de conservation, sous-traitants et droits.`,
  alternates: { canonical: "/confidentialite" },
};

/** La version de cette page (une date, comme les CGU). */
const VERSION = "01/01/2027";

/**
 * La politique de confidentialité (RGPD, Greg, 24 octobre 2026) : en tableau, chaque traitement avec ses données, sa base
 * légale et sa durée ; les durées sont celles de `docs/groupe/RGPD-REGISTRE.md`, appliquées chaque nuit par la purge
 * (`apps/api/.../privacy/application/purges.ts`). Les sous-traitants sont ceux de `docs/groupe/RGPD-SOUS-TRAITANTS.md`.
 */
const TRAITEMENTS: readonly { finalite: string; donnees: string; base: string; duree: string }[] = [
  {
    finalite: "Ton compte artisan et le service (listes, devis, demandes de prix)",
    donnees: "Nom, e-mail, mot de passe chiffré, entreprise, SIRET, adresse, téléphone, chantiers, listes, devis déposés (anonymisés), fournisseurs",
    base: "Contrat (les CGU)",
    duree: "Tant que le compte vit. Un compte où plus personne ne se connecte pendant 3 ans est effacé, sans e-mail envoyé avant",
  },
  {
    finalite: "Les fichiers que tu déposes (devis d'un client, croquis, devis d'un négoce)",
    donnees: "Le PDF ou la photo déposés",
    base: "Contrat",
    duree: "Le fichier d'origine d'un devis client : 30 jours, seul le texte anonymisé reste ensuite. Un croquis ou le devis d'un négoce : tant que le compte vit",
  },
  {
    finalite: `Les listes et les devis du ${nom}`,
    donnees: "Lignes de matériaux, quantités, commune de livraison, grilles de prix des négoces",
    base: "Contrat",
    duree: "Tant que le compte vit (Greg, 26 octobre 2026 : devis et e-mails, durée du compte)",
  },
  {
    finalite: "Les e-mails reçus sur contact@mobiiz.fr et sur l'adresse Mobiiz de ton entreprise (réponses des négoces, pièces jointes)",
    donnees: "Expéditeur, destinataire, objet, texte, pièces jointes",
    base: "Contrat (les CGU) ; intérêt légitime pour contact@ (te répondre)",
    duree: "Tant que le compte vit ; contact@ : renvoyé à l'équipe, pas gardé dans l'application",
  },
  // Greg, 24 décembre 2026 : un e-mail envoyé à une adresse Mobiiz inconnue n'est jamais ouvert par l'équipe.
  {
    finalite: "Les e-mails envoyés à une adresse Mobiiz qui n'existe pas (une faute de frappe) : les remettre au bon artisan, prévenir l'expéditeur",
    donnees: "Expéditeur, adresse visée, date ; le contenu est gardé pour l'artisan mais jamais ouvert par l'équipe ; le journal de chaque remise",
    base: "Intérêt légitime (faire marcher la messagerie)",
    duree: "30 jours après l'arrivée, puis effacés ; le journal des remises : 12 mois",
  },
  // Greg, 24 décembre 2026 : un e-mail bloqué n'est jamais ouvert par l'équipe non plus.
  {
    finalite: "Les e-mails bloqués comme suspects : te protéger (pièce jointe dangereuse, expéditeur douteux), te laisser les débloquer ou les supprimer",
    donnees: "Pour l'équipe : expéditeur, adresse visée, date, raison du blocage, jamais l'objet, le contenu ni les pièces jointes ; pour toi : le message entier dans ton dossier « Bloqués », sans ses pièces dangereuses ; le journal de chaque déblocage ou suppression par l'équipe",
    base: "Intérêt légitime (sécurité)",
    duree: "30 jours après l'arrivée, puis effacés (un e-mail débloqué devient un message normal) ; le journal : 12 mois",
  },
  {
    finalite: "Les statistiques anonymes de prix (« prix observés dans ton secteur »)",
    donnees: "Moyennes arrondies par article et par département, sans nom ni identifiant ; publiées seulement au-delà de 5 entreprises ou 2 regroupements",
    base: "Intérêt légitime (informer le secteur), données anonymes",
    duree: "Sans limite : ce ne sont plus des données personnelles",
  },
  {
    finalite: "Le code par SMS qui valide ta participation à un achat groupé",
    donnees: "Le portable de ton entreprise, le code (gardé sous forme chiffrée, jamais en clair), l'heure d'envoi, le nombre d'essais, la date de validation du numéro. Le SMS est envoyé par notre prestataire Brevo, qui reçoit ton numéro et le texte du message (le code et ce qu'il valide), rien d'autre de ton compte",
    base: "Intérêt légitime (vérifier que la quantité vient bien de toi, empêcher les faux comptes)",
    duree: "Codes : 30 jours, puis effacés. Numéro validé : tant que le compte existe",
  },
  {
    finalite: "Les comptes des négoces inscrits",
    donnees: "Enseigne, e-mail, téléphone, SIRET, dépôts, conditions de livraison, acceptation des conditions",
    base: "Contrat (les conditions négoces)",
    duree: "Tant que le compte vit, puis 3 ans après la dernière connexion",
  },
  {
    finalite: "Les négoces invités par un artisan, pas encore inscrits",
    donnees: "Nom du négoce, e-mail donné par l'artisan, département",
    base: "Intérêt légitime (faire chiffrer la commande de l'artisan)",
    duree: "3 relances au plus, puis effacé ; 12 mois au plus",
  },
  {
    finalite: "L'abonnement et ses factures",
    donnees: "Raison sociale, SIRET, adresse, n° de TVA, montants, dates de paiement ; jamais le numéro de carte (gardé par Stripe seul). Une facture garde le nom et l'adresse de l'entreprise, même après la suppression du compte",
    base: "Contrat (les CGU) et obligation légale (comptabilité)",
    duree: "Factures : 10 ans, même après la suppression du compte",
  },
  {
    finalite: "La preuve de ton accord aux CGU ou aux conditions négoces",
    donnees: "Version, date, e-mail chiffré (empreinte)",
    base: "Intérêt légitime (prouver l'accord)",
    duree: "5 ans après la fin du compte",
  },
  {
    finalite: "Les e-mails envoyés et les journaux techniques",
    donnees: "E-mails envoyés : destinataire, objet, date. E-mails reçus : expéditeur, adresse visée, date, dans un journal technique que l'équipe ne peut pas afficher. Erreurs, adresse IP des connexions à l'admin",
    base: "Intérêt légitime (sécurité, preuve d'envoi)",
    duree: "1 an",
  },
  {
    finalite: "Tes connexions (te garder connecté, protéger ton compte)",
    donnees: "Pour chaque connexion : la date, l'adresse IP et le navigateur. Quand tu choisis un mot de passe, une petite partie de son empreinte chiffrée (5 caractères, jamais le mot de passe) est comparée à la liste publique des mots de passe déjà volés",
    base: "Contrat (te connecter) et intérêt légitime (sécurité)",
    duree: "Une connexion ne vaut plus après 30 jours sans visite ; son adresse IP est alors effacée la nuit suivante, le navigateur 12 mois après ; la date reste avec le compte",
  },
  {
    // Greg, 14 novembre 2026 : l'espace d'administration (vue globale) et son journal des consultations.
    finalite: "Le suivi du service par l'équipe (espace d'administration)",
    donnees: "Ce que l'équipe voit de ton compte : entreprise, prénom, adresse, SIRET, téléphone, e-mail, nom et e-mail de chaque personne du compte, métier, département, formule, état du paiement, code promo, tes 12 dernières factures d'abonnement, date d'inscription, date et heure de tes 15 dernières connexions, nombre de listes, de demandes, d'achats groupés et de négoces dans ton carnet. Pour un négoce : enseigne, raison sociale, e-mail, téléphone, SIRET, familles, départements, dernière connexion, nombre de demandes reçues et part de celles où il a répondu. Dans cet espace, le contenu de tes chantiers (lignes, clients, prix) n'est pas affiché. Chaque liste ou fiche ouverte par l'équipe est notée : qui, quoi, quand, depuis quelle adresse IP",
    base: "Intérêt légitime (faire fonctionner, sécuriser et améliorer le service)",
    duree: "Tant que le compte existe ; le journal des consultations : 1 an",
  },
  {
    finalite: "L'assistant (ce que tu écris, dictes ou photographies pour préparer ta liste)",
    donnees: "Tes messages à l'assistant et les photos que tu lui joins. Ils sont envoyés tels quels à notre prestataire Anthropic (États-Unis) pour préparer la réponse : n'y mets pas le nom, l'adresse ni le téléphone d'un client. Mobiiz garde le texte de la discussion de chaque chantier (ce que tu as écrit ou dit, les réponses de Mobiiz, le nom du fichier joint) pour que tu la retrouves ; jamais la photo elle-même",
    base: "Contrat (les CGU)",
    duree: "Chez Mobiiz : le texte de la discussion, tant que le chantier existe ; la photo, le temps de la réponse. Chez Anthropic : une durée limitée, fixée par son contrat. Le nombre d'appels et leur coût : tant que le compte existe, sans le nom de l'utilisateur après 1 an",
  },
  {
    // Greg, 24 décembre 2026 : la conversation à voix haute passe par OpenAI (API Realtime). On dit ce qui part, sans promesse de plus.
    finalite: "La conversation à voix haute avec Mobiiz (le micro jaune)",
    donnees: "Quand tu parles à Mobiiz, ta voix part en direct chez notre prestataire OpenAI (États-Unis), qui l'écoute, la transcrit et te répond à voix haute. Il reçoit aussi ce qu'il lui faut pour te répondre : ta liste en cours, la question posée, ce qu'une photo montre. Ne dis pas le nom, l'adresse ni le téléphone d'un client. Mobiiz n'enregistre pas ta voix : restent le texte de ce qui a été dit, dans la discussion du chantier, ce qui entre dans ta liste et la durée de la conversation. Si tu préfères, écris : ta voix ne part alors nulle part, et ton texte est traité par Anthropic",
    base: "Contrat (les CGU) ; le micro ne s'ouvre que quand tu touches le bouton",
    duree: "Chez Mobiiz : ta voix n'est pas gardée ; le texte de la discussion reste tant que le chantier existe. Chez OpenAI : 30 jours au plus, pour repérer les abus, selon les conditions de son API ; rien ne sert à entraîner ses modèles. La durée et le coût de la conversation : tant que le compte existe",
  },
  {
    // Greg, 15 novembre 2026 : 12 mois, puis suppression automatique.
    finalite: "Les problèmes que tu signales",
    donnees: "Ton message, la page, ton e-mail, ton navigateur, la capture d'écran jointe",
    base: "Intérêt légitime (corriger le service)",
    duree: "12 mois, puis suppression automatique",
  },
  {
    // Greg, 17 novembre 2026 : la copie dans « Messages et réponses » de l'artisan.
    finalite: "Les demandes envoyées depuis le site d'un artisan (« Demander un devis »)",
    donnees: "Le nom, le téléphone ou l'e-mail, la commune du chantier et le message du visiteur ; l'heure de l'envoi et une empreinte chiffrée de son adresse IP (contre les abus)",
    base: "Mesures précontractuelles à la demande du visiteur (transmettre sa demande à l'artisan)",
    duree: "12 mois dans l'espace de l'artisan, puis suppression automatique ; l'heure et l'empreinte : 30 jours",
  },
  {
    // Greg, 12 décembre 2026 : le « Préviens-moi » (métiers pas encore ouverts, Missions).
    finalite: "La liste d'attente (« Préviens-moi » d'un métier pas encore ouvert ou de Missions)",
    donnees: "Ton e-mail, le métier, le département s'il est donné, la date et la version de ton accord",
    base: "Consentement (la case ou le bouton « Préviens-moi »)",
    duree: "Ton e-mail sert uniquement à te prévenir de l'ouverture. Effacé dès l'envoi de l'e-mail d'ouverture ; sans ouverture, 12 mois au plus. Désinscription en un clic, par le lien de chaque e-mail",
  },
  {
    // Greg, 18 décembre 2026 : la mesure d'audience maison, à la place d'un outil tiers.
    finalite: "La mesure d'audience des pages publiques (Mobiiz et sites des artisans)",
    donnees: "Seulement des nombres par jour : la page, la provenance (Google, un réseau social, un lien…) et le type d'appareil (téléphone ou ordinateur). Aucun cookie, aucune adresse IP ni empreinte gardée : pour compter une seule fois un visiteur dans la journée, une empreinte chiffrée avec une clé du jour est effacée chaque nuit avec sa clé",
    base: "Intérêt légitime (savoir si le site est vu), sans cookie ni consentement à donner",
    duree: "Les nombres : 25 mois ; l'empreinte du jour : effacée chaque nuit",
  },
  {
    finalite: "La liste d'exclusion (« ne plus jamais être contacté »)",
    donnees: "Empreinte de l'e-mail et du SIRET, jamais en clair",
    base: "Obligation légale (respecter ton opposition)",
    duree: "Tant que l'opposition vaut",
  },
];

const SOUS_TRAITANTS: readonly { nom: string; role: string; pays: string; garantie: string }[] = [
  { nom: "Vercel Inc.", role: "Hébergement du site et de l'application", pays: "Serveurs à Francfort (UE) ; société aux États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework" },
  { nom: HEBERGEUR_BASE.nom, role: "Base de données", pays: "Serveurs à Francfort (UE) ; société aux États-Unis", garantie: "Clauses contractuelles types" },
  { nom: "OpenAI", role: "La conversation à voix haute avec Mobiiz : ta voix pendant la conversation, sa transcription, ce que l'écran en dit à Mobiiz (ta liste, la question en cours, ce qu'une photo montre) et les phrases que dit Mobiiz. Aujourd'hui, rien d'autre : la conversation écrite et la lecture des devis passent par Anthropic", pays: "États-Unis", garantie: "Clauses contractuelles types ; API commerciale : aucune donnée utilisée pour entraîner les modèles ; gardé 30 jours au plus par OpenAI pour repérer les abus" },
  { nom: "Anthropic", role: "Lecture des listes et des devis (texte anonymisé) ; réponses de l'assistant à tes messages et à tes photos (envoyés tels quels) ; réponses aux questions de l'équipe sur l'activité du service, à partir de chiffres d'ensemble (le nom d'un négoce qui ne répond pas aux demandes peut y figurer)", pays: "États-Unis", garantie: "Clauses contractuelles types ; API commerciale : aucune donnée utilisée pour entraîner les modèles" },
  { nom: "Stripe", role: "Paiement de l'abonnement (carte bancaire, prélèvements, portail client)", pays: "Irlande (UE) ; société mère aux États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework" },
  { nom: "Resend", role: "Envoi des e-mails ; réception de tous les e-mails écrits à une adresse mobiiz.fr : contact@ et l'adresse Mobiiz de chaque entreprise (réponses des négoces et des clients, pièces jointes comprises)", pays: "Serveurs en Irlande (UE) ; société aux États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework" },
  { nom: "Brevo", role: "Envoi des SMS : le code qui valide ta participation à un achat groupé (ton numéro de portable et le texte du message)", pays: "France (UE)", garantie: "Contrat de sous-traitance (RGPD)" },
  { nom: "Cloudflare (Turnstile)", role: "Vérification anti-robots à l'inscription et sur les pages négoce, quand elle est activée (adresse IP et signaux du navigateur, sans cookie publicitaire)", pays: "UE et États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework" },
  { nom: "API Sirene de l'INSEE", role: "Vérification du SIRET (le numéro seul)", pays: "France", garantie: "Service public, aucun transfert" },
  { nom: "API Adresse de l'État", role: "Distance de livraison (adresses du chantier et du dépôt)", pays: "France", garantie: "Service public, aucun transfert" },
  { nom: "API Recherche d'entreprises de l'État", role: "Retrouver un négoce par son SIRET ou son nom (le numéro ou le nom cherché)", pays: "France", garantie: "Service public, aucun transfert" },
  { nom: "API Géo de l'État", role: "Retrouver une commune par son nom ou son code postal", pays: "France", garantie: "Service public, aucun transfert" },
  { nom: "Have I Been Pwned", role: "Vérifier qu'un mot de passe choisi n'est pas dans la liste publique des mots de passe volés : 5 caractères de son empreinte chiffrée, jamais le mot de passe ni ton e-mail", pays: "États-Unis", garantie: "Aucune donnée qui permette de te reconnaître n'est transmise" },
  { nom: "GitHub (Microsoft)", role: "Sauvegarde de la base chaque nuit, chiffrée avant d'être déposée ; GitHub ne peut pas la lire. Gardée 30 jours, 90 jours pour celle du 1er du mois", pays: "États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework ; fichier chiffré" },
  { nom: "Google (connexion)", role: "Seulement si tu choisis « Continuer avec Google », quand ce bouton est proposé : Google nous donne ton nom et ton e-mail, et sait que tu te connectes à Mobiiz", pays: "UE et États-Unis", garantie: "Clauses contractuelles types, Data Privacy Framework" },
  { nom: "Apple, Google", role: "Notifications sur ton téléphone, si tu les actives", pays: "UE et États-Unis", garantie: "Message transmis, jamais gardé" },
];

const cellule = "border-t border-line px-2 py-2 align-top text-[14px] leading-snug";
const entete = "px-2 py-2 text-left text-[12px] font-semibold tracking-[0.04em] text-muted uppercase";

export default function ConfidentialitePage() {
  return (
    <article className="flex flex-col gap-5">
      <PageTitle>Confidentialité</PageTitle>
      <p className="text-sm text-muted">Version du {VERSION}.</p>
      <p className={s.p}>
        {NOM_APP} lit tes listes de matériaux et tes devis pour en sortir la liste des fournitures à chiffrer, et regroupe les besoins de plusieurs artisans pour
        obtenir un meilleur prix auprès des négoces. Voici ce que nous gardons, pourquoi, combien de temps, chez qui, et comment le récupérer ou l&apos;effacer.
        Pas de publicité, pas de revente, pas de pistage d&apos;un site à l&apos;autre.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className={s.h2}>Responsable du traitement</h2>
        <p className={s.p}>
          {EDITEUR.nom} ({EDITEUR.produit}), dont l&apos;adresse et l&apos;immatriculation sont dans les{" "}
          <Link href="/mentions-legales" className="font-semibold underline">
            mentions légales
          </Link>
          . Contact : {EDITEUR.contact}. {EDITEUR.nom} n&apos;a pas de délégué à la protection
          des données (il n&apos;est pas obligatoire pour cette activité) : le fondateur répond lui-même.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={s.h2}>Ce que nous gardons, pourquoi et combien de temps</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <caption className="sr-only">Les traitements : finalité, données, base légale, durée</caption>
            <thead>
              <tr>
                <th scope="col" className={entete}>Pourquoi</th>
                <th scope="col" className={entete}>Données</th>
                <th scope="col" className={entete}>Base légale</th>
                <th scope="col" className={entete}>Durée</th>
              </tr>
            </thead>
            <tbody>
              {TRAITEMENTS.map((t) => (
                <tr key={t.finalite}>
                  <th scope="row" className={`${cellule} text-left font-semibold`}>{t.finalite}</th>
                  <td className={cellule}>{t.donnees}</td>
                  <td className={cellule}>{t.base}</td>
                  <td className={cellule}>{t.duree}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={s.p}>
          Avant d&apos;être gardé et lu par l&apos;IA, un devis client est anonymisé : le nom, le téléphone, l&apos;e-mail et la rue du client sont retirés, la commune
          reste. Ces durées sont appliquées chaque nuit, automatiquement.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={s.h2}>Qui reçoit les données</h2>
        <p className={s.p}>
          Toi, et les négoces de le {nom} pour ce qu&apos;il faut chiffrer et livrer (lignes, quantités, commune ; ton nom seulement quand tu passes commande).
          Un négoce ne voit jamais les prix d&apos;un autre. Et nos sous-traitants, chacun pour sa seule tâche :
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <caption className="sr-only">Les sous-traitants : rôle, pays, garantie du transfert</caption>
            <thead>
              <tr>
                <th scope="col" className={entete}>Sous-traitant</th>
                <th scope="col" className={entete}>Rôle</th>
                <th scope="col" className={entete}>Pays</th>
                <th scope="col" className={entete}>Garantie</th>
              </tr>
            </thead>
            <tbody>
              {SOUS_TRAITANTS.map((x) => (
                <tr key={x.nom}>
                  <th scope="row" className={`${cellule} text-left font-semibold`}>{x.nom}</th>
                  <td className={cellule}>{x.role}</td>
                  <td className={cellule}>{x.pays}</td>
                  <td className={cellule}>{x.garantie}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={s.p}>
          Transferts hors de l&apos;Union européenne : seulement vers ces sociétés américaines, encadrés par les clauses contractuelles types de la Commission
          européenne (et le Data Privacy Framework quand la société y adhère).
        </p>
        <p className={s.p}>
          L&apos;équipe de {NOM_APP} ne lit pas tes messages. Un e-mail envoyé à une adresse Mobiiz qui n&apos;existe pas (une faute de frappe) n&apos;est jamais
          ouvert : l&apos;équipe n&apos;en voit que l&apos;expéditeur, l&apos;adresse visée et la date, le remet à l&apos;artisan qu&apos;il visait sans le lire, et
          l&apos;expéditeur est prévenu que l&apos;adresse est inconnue ; il est effacé 30 jours après son arrivée. Un e-mail bloqué comme suspect n&apos;est
          jamais ouvert non plus : l&apos;équipe n&apos;en voit que l&apos;expéditeur, l&apos;adresse visée, la date et la raison du blocage, et peut seulement le
          débloquer ou le supprimer ; tu le retrouves dans ton dossier « Bloqués », d&apos;où tu le débloques ou le supprimes ; il est effacé 30 jours après son
          arrivée. Chaque geste de l&apos;équipe est noté : qui, quand. Ces traces sont gardées 12 mois.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={s.h2}>Cookies</h2>
        <p className={s.p}>
          Seulement ceux qui sont nécessaires : le cookie qui te garde connecté (artisan ou négoce), un identifiant au hasard de ton appareil (contre les comptes créés à la chaîne pendant l&apos;essai gratuit, effacé de nos fichiers après 30 jours), et quelques réglages gardés dans ton navigateur
          (l&apos;entreprise choisie, une aide déjà vue). Aucun cookie de publicité ni de mesure d&apos;audience, rien à accepter : la mesure d&apos;audience de Mobiiz est anonyme et sans cookie. Seule exception, quand elle
          est activée : la vérification anti-robots de Cloudflare (Turnstile) à l&apos;inscription et sur les pages négoce, qui ne dépose pas de cookie
          publicitaire. Tu peux les effacer depuis les réglages de ton navigateur ; il faudra alors te reconnecter.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={s.h2}>Tes droits, en libre-service</h2>
        <ul className={s.ul}>
          <li>
            <strong>Accès et portabilité</strong> : Profil → Données et confidentialité → « Télécharger mes données » (un fichier JSON) ou « En PDF ». Tu y
            retrouves ton compte, tes connexions, ton entreprise, tes chantiers et listes, tes demandes, ta messagerie (sans les pièces jointes), ton site, tes
            achats groupés, ton abonnement et ses factures. Côté négoce : Mon compte → Mes données.
          </li>
          <li>
            <strong>Rectification</strong> : chaque information se corrige dans l&apos;application (Compte, ou Mon compte côté négoce).
          </li>
          <li>
            <strong>Effacement</strong> : « Supprimer mon compte », immédiat dans l&apos;application ; ton abonnement est arrêté avant. Restent ensuite : tes
            factures d&apos;abonnement, avec le nom et l&apos;adresse de l&apos;entreprise (10 ans, obligation comptable) ; la preuve de ton accord, sans ton nom (5
            ans) ; l&apos;adresse de ton site, sans rien d&apos;autre, pour qu&apos;elle ne soit jamais redonnée à une autre entreprise. Les photos de ton site
            sont effacées du stockage dans la nuit qui suit. Tes données peuvent rester jusqu&apos;à 90 jours dans nos sauvegardes chiffrées, puis elles
            disparaissent. Si d&apos;autres personnes utilisent la même entreprise, seul ton compte est supprimé : les données de l&apos;entreprise restent pour
            elles.
          </li>
          <li>
            <strong>Opposition</strong> : « Ne plus recevoir ces e-mails » en bas de chaque e-mail, en un clic. Un négoce invité peut demander à ne plus jamais être
            contacté : il est mis sur une liste d&apos;exclusion, respectée même si un autre artisan le rajoute. Tu peux aussi t&apos;opposer à un traitement
            fondé sur notre intérêt légitime (par exemple le suivi du service par l&apos;équipe) en écrivant à contact@mobiiz.fr : on te répond dans un délai
            d&apos;un mois.
          </li>
        </ul>
        <p className={s.p}>
          Pour tout le reste, écris à {EDITEUR.contact} (ou par courrier, à l&apos;adresse des mentions légales) : réponse dans un délai d&apos;un mois. Tu peux aussi saisir la CNIL
          (cnil.fr, 3 place de Fontenoy, 75007 Paris) si tu estimes que tes droits ne sont pas respectés.
        </p>
      </section>
      <Link href="/" className="min-h-11 self-start py-2 text-sm font-bold text-accent-text">
        Retour à l&apos;accueil
      </Link>
    </article>
  );
}
