import { ReseauxSite } from "./reseaux-site";
import { Award, BadgeCheck, CalendarDays, Car, Clock, FileCheck, Leaf, MapPin, Phone, ShieldCheck, Zap, type LucideIcon } from "lucide-react";
import {
  lienAppel,
  menuDeLaPage,
  photoAccueil,
  preuvesCourtes,
  rubriquesVisibles,
  couleurBoutonsDe,
  couleurSurSombre,
  melange,
  teinteDe,
  texteSurCouleur,
  titreAccueil,
  villeDeLaZone,
  decouperPresentation,
  zoneLisible,
  villeLisible,
  type ContenuPage,
} from "@baticlair/domain/page-entreprise";
import { EDITEUR, HEBERGEUR } from "@/lib/legal";
import { TRADES } from "@/lib/trades";
import { Photo } from "./photo";

export { Photo };
import { GarderLeContact, SignalerPage } from "./interactions";
import { Site2026 } from "./site-2026";
import "./page-entreprise.css";
import "./vitrines-agence.css";
import "./pied-compact.css";
// La passe 2026, chargée en dernier : à précision égale, elle passe devant les feuilles du design d'origine.
import "./site-2026.css";

/**
 * MA PAGE MOBIIZ (Greg, 16 novembre 2026, REFONTE du même jour : « quand un client ouvre le lien, il doit croire qu'il est
 * sur le site web de l'artisan »). UN SEUL MODÈLE, le site vitrine d'une page d'un bon artisan : barre du haut, accueil
 * plein écran sur une vraie photo, prestations, réalisations par chantier, à propos, zone, contact, pied de page. Fond
 * ivoire et typographie de la landing de Mobiiz ; les boutons de la couleur choisie (jaune Mobiiz par défaut) ; la teinte
 * de l'artisan pour les fonds sombres. Aucune rubrique vide, ni dans la page ni dans le menu. Mise en page par requêtes de CONTENEUR :
 * l'aperçu de l'éditeur se dessine comme un vrai téléphone, même sur un ordinateur.
 */
/** L'icône d'une garantie, d'après ses mots (jamais un label inventé). */
/** Les engagements cochés par l'artisan (Greg, 18 novembre 2026) : une icône chacun. */
const ICONES_ENGAGEMENT: Record<string, LucideIcon> = { "Devis gratuit": FileCheck, "Déplacement gratuit": Car, "Intervention rapide": Zap };

function iconeDePreuve(texte: string): LucideIcon {
  if (/v[ée]rifi/i.test(texte)) return BadgeCheck;
  if (/d[ée]cennale|assurance|garantie/i.test(texte)) return ShieldCheck;
  if (/rge|[ée]co|environnement/i.test(texte)) return Leaf;
  if (/ans d'exp|depuis \d{4}/i.test(texte)) return CalendarDays;
  return Award;
}

export const LIBELLES: Record<string, string> = Object.fromEntries(TRADES.map((t) => [t.id, t.label]));

export const initiales = (nom: string) =>
  nom
    .split(/[\s-]+/)
    .filter((m) => /^[A-Za-zÀ-ÿ0-9]/.test(m) && !/^(et|de|du|des|la|le|les|sarl|sas|eurl|sasu)$/i.test(m))
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("") || "•";

export interface VuePageProps {
  contenu: ContenuPage;
  /** Dans l'éditeur : rien ne part, les liens ne mènent nulle part. */
  apercu?: boolean;
  /** L'année en cours (« 15 ans d'expérience »). */
  annee?: number;
}

/**
 * LES MODÈLES DE SITE (Greg, 27 novembre 2026) : chaque modèle est un habillage qui lit le MÊME contenu ; changer de
 * modèle ne touche à aucune donnée. UN SEUL DESIGN (Greg, 24 décembre 2026 : « le design 2026 n'est pas une option, c'est
 * LE design de Mobiiz ») : tous les sites, nouveaux et existants, sont rendus par `Site2026`, dans leur modèle. Avant : un
 * choix « design d'origine / design 2026 » et trois anciens rendus (Original, Horizon, Héritage), supprimés.
 */
export function VuePage(props: VuePageProps) {
  return <Site2026 {...props} />;
}

/**
 * Ce que tous les modèles lisent du contenu (Greg, 27 novembre 2026 : « tous les modèles partagent les mêmes données ») :
 * le titre, les garanties, la barre de confiance, la présentation coupée, les couleurs. Calculé une fois, ici.
 */
export function preparerSite(c: ContenuPage, apercu: boolean, annee: number) {
  const visibles = rubriquesVisibles(c);
  const menu = menuDeLaPage(c);
  const accueil = photoAccueil(c);
  const preuves = preuvesCourtes(c, annee);
  const titre = titreAccueil(c);
  // « Couvreur à Lannion » : le métier en blanc, « à Lannion » en jaune dessous (maquette de Greg, 17 novembre 2026).
  const coupure = c.titrePersonnalise ? -1 : titre.indexOf(" à ");
  const titreHaut = coupure > 0 ? titre.slice(0, coupure) : titre;
  // « à » jamais seul sur sa ligne : il reste collé à la ville.
  const titreBas = coupure > 0 ? titre.slice(coupure + 1).replace(" ", "\u00a0") : null;
  const activite = LIBELLES[c.metierPrincipal] ?? null;
  // La couleur des boutons choisie par l'artisan (jaune Mobiiz par défaut) : boutons, traits, icônes, ville du titre.
  const bouton = couleurBoutonsDe(c.couleurBoutons).hex;
  const style = {
    "--pe-teinte": teinteDe(c),
    "--jaune": bouton,
    "--jaune2": melange(bouton, "#FFFFFF", 0.18),
    "--sur-jaune": texteSurCouleur(bouton),
    "--jaune-sombre": couleurSurSombre(bouton),
  } as React.CSSProperties;
  const ville = villeDeLaZone(c.zone);
  // Le bandeau de garanties de l'accueil : seulement du vrai (preuves déclarées ou vérifiées, la zone écrite).
  // Les engagements COCHÉS par l'artisan d'abord (Greg, 18 novembre 2026), puis les preuves ; jamais un texte de Mobiiz.
  const garanties: { texte: string; Icone: LucideIcon }[] = [
    ...(c.engagements ?? []).map((x) => ({ texte: x, Icone: ICONES_ENGAGEMENT[x] ?? Award })),
    ...preuves.map((x) => ({ texte: x, Icone: iconeDePreuve(x) })),
  ];
  // La zone en choix simples (Greg, 7 décembre 2026) : sa forme courte (« 30 km autour de Ploubazlanec »).
  const zoneCourte = c.zoneIntervention?.court ?? null;
  if (garanties.length < 3 && (zoneCourte || ville)) garanties.push({ texte: zoneCourte ?? `${ville} et alentours`, Icone: MapPin });
  // La présentation n'apparaît jamais deux fois (Greg, 17 novembre 2026) : la première phrase dans la carte, la suite
  // dans « À propos » ; une seule phrase, pas de carte.
  const { carte: premierePhrase, suite: suitePresentation } = decouperPresentation(c.presentation);
  // La phrase entière (« Intervient dans un rayon de 30 km autour de Ploubazlanec ») ; l'ancien texte pour une page d'avant.
  const zone = c.zoneIntervention?.phrase ?? zoneLisible(c.zone);
  // La barre de confiance sous les prestations : la zone, les horaires et les certifications déclarées (quatre au plus).
  const confiance: { etiquette: string; valeur: string; Icone: LucideIcon }[] = [];
  // Spécialiste UI/UX (19 novembre 2026) : la zone telle que l'artisan l'a écrite, sans « et alentours » ajouté ; une
  // certification déjà dans le bandeau n'est pas redite ; une assurance n'est pas une certification ; l'expérience n'est
  // pas dite deux fois (« 18 ans d'expérience » et « Depuis 2008 »).
  if (zone) confiance.push({ etiquette: "Zone d'intervention", valeur: zoneCourte ?? zone, Icone: MapPin });
  // « 8 h à 18 h » : jamais un « h » seul en début de ligne.
  if (c.horaires) confiance.push({ etiquette: "Horaires", valeur: c.horaires.replace(/(\d) (h|H)\b/g, "$1\u00a0$2"), Icone: Clock });
  const dansLeBandeau = new Set(garanties.map((g) => g.texte.toLowerCase()));
  for (const x of c.certifications) if (confiance.length < 4 && !dansLeBandeau.has(x.toLowerCase())) confiance.push({ etiquette: /assurance|d[ée]cennale/i.test(x) ? "Assurance déclarée" : "Certification déclarée", valeur: x, Icone: iconeDePreuve(x) });
  if (confiance.length < 4 && c.creeeEn && !garanties.some((g) => /ans d'exp/i.test(g.texte))) confiance.push({ etiquette: "Expérience", valeur: `Depuis ${c.creeeEn}`, Icone: CalendarDays });
  // L'aperçu se comporte comme le site en ligne (Greg, 8 décembre 2026) : les liens y marchent aussi ; une page de Mobiiz
  // (mentions, confidentialité) s'ouvre dans un nouvel onglet depuis l'aperçu (`ouvrirLienDeLApercu`), sans quitter l'éditeur.
  const lien = (href: string) => href;

  return { visibles, menu, accueil, titreHaut, titreBas, activite, style, ville, garanties, premierePhrase, suitePresentation, zone, confiance, lien };
}

/** Le pied de page, le même pour tous les modèles (mentions légales, confidentialité, signalement : obligatoires). */
export function PiedSite({ c, activite, zone, lien, apercu }: { c: ContenuPage; activite: string | null; zone: string | null; lien: (href: string) => string | undefined; apercu: boolean }) {
  // LE PIED DE PAGE COMPACT (Greg, 9 décembre 2026 : « il prend presque tout l'écran du téléphone ») : une ligne pour
  // l'entreprise, une pour « Enregistrer le contact » et « Partager », une pour les liens, puis « Site créé avec Mobiiz ».
  // Le SIRET est dans les mentions légales. Chaque modèle garde ses couleurs (`pied-compact.css`, chargé en dernier).
  return (
    <footer className="pe-pied pe-pied-compact">
      <div className="pe-cadre pe-pied-grille">
        <div className="pe-pied-marque">
          {/* Le logo de l'artisan, sinon rien : son nom suit (Greg, 28 novembre 2026 ; avant, ses initiales en carré). */}
          {c.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.logo} alt="" className="pe-logo" width={32} height={32} />
          ) : null}
          <p className="pe-pied-identite">
            <span className="pe-pied-nom">{c.nom}</span>
            {/* Le métier en entier, à la ligne (Greg, 11 décembre 2026 : « Couverture, charpente, z… » coupé). */}
            {activite ? <span className="pe-pied-activite">{activite}</span> : null}
          </p>
        </div>
        <ReseauxSite c={c} lien={lien} variante="pied" />
        <GarderLeContact adresse={c.adresse} nom={c.nom} activite={activite} telephone={c.telephone} adressePostale={c.adressePostale} apercu={apercu} />
        <div className="pe-pied-liens">
          <details className="pe-mentions">
            <summary>Mentions légales</summary>
            <p>
              Page éditée par {c.nom}
              {c.siret ? ` (SIRET ${c.siret.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, "$1 $2 $3 $4")})` : ""}, responsable de son contenu, de ses photos et des informations déclarées.{" "}
              {c.adressePostale ? `Adresse : ${villeLisible(c.adressePostale)}. ` : zone ? `Zone : ${c.zoneIntervention?.court ?? zone}. ` : ""}Contact : le formulaire de cette page{c.telephone ? ` ou le ${c.telephone}` : ""}. Responsable de la publication : le représentant légal de {c.nom}.
            </p>
            <p>
              {/* Discrétion (Greg, 28 novembre 2026) : comme Wix ou Jimdo, l'hébergeur se nomme et renvoie à ses mentions légales
                  (où sont son adresse et son immatriculation) ; les serveurs sont nommés avec leur adresse. */}
              Hébergement : {EDITEUR.produit}, {EDITEUR.contact} (coordonnées complètes :{" "}
              <a href={lien("/mentions-legales")} className="pe-pied-lien">
                mentions légales de {EDITEUR.produit}
              </a>
              ) ; serveurs {HEBERGEUR.nom}, {HEBERGEUR.adresse}.
            </p>
            <p>
              Certifications et assurances : déclarées par l&apos;entreprise, non vérifiées par Mobiiz. « Entreprise vérifiée » : SIRET actif contrôlé à l&apos;INSEE, ce n&apos;est pas un label de qualité.
            </p>
          </details>
          <span className="pe-pied-sep" aria-hidden="true">·</span>
          <a href={lien("/confidentialite")} className="pe-pied-lien">
            Confidentialité
          </a>
          <span className="pe-pied-sep" aria-hidden="true">·</span>
          <SignalerPage adresse={c.adresse} apercu={apercu} court />
          {c.siteWeb ? (
            <>
              <span className="pe-pied-sep" aria-hidden="true">·</span>
              <a href={lien(c.siteWeb)} rel="noopener nofollow" target="_blank" className="pe-pied-lien">
                Autre site
              </a>
            </>
          ) : null}
        </div>
        {c.creditPhoto ? <p className="pe-credit-photo">Photo d&apos;accueil : {c.creditPhoto}</p> : null}
        {/* UNE SEULE mention Mobiiz (Greg, 9 décembre 2026 ; avant : « Créé avec MOBIIZ » et un cœur) : en tout petit, centrée,
            la petite icône et un lien vers mobiiz.fr. */}
        <a href="https://mobiiz.fr" className="pe-mobiiz">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marque/pastille-mobiiz.png" alt="" width={14} height={14} className="pe-mobiiz-icone" />
          Site créé avec Mobiiz
        </a>
      </div>
    </footer>
  );
}

/** La barre « Appeler » collée en bas sur téléphone, la même pour tous les modèles. */
export function BarreAppel({ telephone }: { telephone: string | null }) {
  return telephone ? (
    <div className="pe-barre-appel">
      <a href={lienAppel(telephone)} className="pe-btn pe-btn-appel">
        <Phone size={19} strokeWidth={2.2} aria-hidden="true" /> Appeler le {telephone}
      </a>
    </div>
  ) : null;
}
