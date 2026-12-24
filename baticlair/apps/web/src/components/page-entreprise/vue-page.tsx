import { ReseauxSite } from "./reseaux-site";
import { ArrowRight, Award, BadgeCheck, CalendarDays, Car, Clock, FileCheck, Leaf, Mail, MapPin, Phone, ShieldCheck, Star, Zap, type LucideIcon } from "lucide-react";
import {
  lienAppel,
  menuDeLaPage,
  photoAccueil,
  preuvesCourtes,
  rubriquesVisibles,
  couleurBoutonsDe,
  couleurSurSombre,
  modeleDe,
  designDe,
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
import { EnTeteSite, ListeChantiers, RetourMonSite, SuiviDefilement } from "./navigation";
import { iconeDePrestation } from "./icones";
import { Photo } from "./photo";

export { Photo };
import { AdresseEntreprise, ContactPage, GarderLeContact, SignalerPage } from "./interactions";
import { EntrePros } from "./entre-pros";
import { ModeleHorizon } from "./modele-horizon";
import { ModeleHeritage } from "./modele-heritage";
import { Site2026 } from "./site-2026";
import "./page-entreprise.css";
import "./nouveaux-modeles.css";
import "./finition-vitrines.css";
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
 * modèle ne touche à aucune donnée. Horizon et Héritage ont leur propre structure ; les autres
 * modèles partagent les mêmes sections et interactions avec Original.
 */
export function VuePage(props: VuePageProps) {
  // LA PASSE 2026 (24 décembre 2026) : un site passé au design 2026 (ou né après) est rendu par `Site2026`, dans son modèle ;
  // un site d'avant garde le rendu d'origine ci-dessous, à l'identique, tant que l'artisan n'a pas choisi le nouveau.
  if (designDe(props.contenu.design)) return <Site2026 {...props} />;
  const { id } = modeleDe(props.contenu.modele);
  if (id === "horizon") return <ModeleHorizon {...props} />;
  if (id === "heritage") return <ModeleHeritage {...props} />;
  return <ModeleAtelier {...props} />;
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

/** Le modèle « Atelier » : barre blanche, grande photo d'accueil, prestations en cartes, réalisations en grand. */
function ModeleAtelier({ contenu: c, apercu = false, annee = new Date().getFullYear() }: VuePageProps) {
  const { id: modele } = modeleDe(c.modele);
  const { visibles, menu, accueil, titreHaut, titreBas, activite, style, ville, garanties, premierePhrase, suitePresentation, zone, confiance, lien } = preparerSite(c, apercu, annee);

  return (
    <div className={`pe${modele === "atelier" ? "" : " pe-nouveau-modele"}${accueil ? " pe-avec-photo" : ""}${apercu ? " pe-apercu" : ""}`} data-modele={modele} style={style}>
      <SuiviDefilement />
      {apercu ? null : <RetourMonSite />}
      <EnTeteSite nom={c.nom} activite={activite} logo={c.logo} initiales={initiales(c.nom)} telephone={c.telephone} menu={menu} />

      <main id="contenu">
        <section id="accueil" className="pe-accueil" data-site="accueil" aria-labelledby="pe-titre">
          {accueil ? (
            <div className="pe-accueil-photo" data-site="photo-accueil">
              <Photo photo={accueil} alt={accueil.id.startsWith("defaut:") ? `Photo d'illustration : ${titreAccueil(c)}` : `Chantier réalisé par ${c.nom}`} sizes="100vw" prioritaire />
            </div>
          ) : null}
          <div className="pe-cadre pe-accueil-texte">
            <p className="pe-accueil-nom" data-site="nom">{c.nom}</p>
            <h1 id="pe-titre">
              {titreHaut}
              {titreBas ? (
                <>
                  {" "}
                  <span className="pe-accueil-ville">{titreBas}</span>
                </>
              ) : null}
            </h1>
            {c.accroche ? <p className="pe-accueil-accroche">{c.accroche}</p> : null}
            <div className="pe-actions">
              <a href="#contact" className="pe-btn pe-btn-appel">
                <Mail size={19} strokeWidth={2.2} aria-hidden="true" /> Demander un devis
              </a>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="pe-btn pe-btn-second">
                  <Phone size={19} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
            </div>
            {c.lienGoogle ? (
              <a href={lien(c.lienGoogle)} rel="noopener nofollow" target="_blank" className="pe-lien-google">
                <Star size={17} strokeWidth={2.2} aria-hidden="true" /> Voir nos avis Google
              </a>
            ) : null}
            {garanties.length ? (
              <ul className="pe-preuves" data-site="garanties" aria-label="Garanties" lang="fr" style={{ "--pe-preuves": Math.min(garanties.length, 3) } as React.CSSProperties}>
                {garanties.map(({ texte, Icone }) => (
                  <li key={texte}>
                    <span className="pe-preuve-icone" aria-hidden="true">
                      <Icone size={20} strokeWidth={2} />
                    </span>
                    {texte}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>

        {visibles.includes("prestations") ? (
          <section id="prestations" className="pe-section pe-section-prestations" aria-labelledby="pe-t-prestations">
            <div className="pe-cadre pe-prestations-grille">
              <div className="pe-prestations-tete">
                <h2 id="pe-t-prestations">Nos prestations</h2>
                <p className="pe-sous-titre">Ce que {c.nom} réalise pour vous{ville ? `, à ${ville} et alentours` : ""}.</p>
              </div>
              <ul className="pe-prestations">
                {c.prestations.map((x) => {
                  const Icone = iconeDePrestation(x.titre, c.metierPrincipal);
                  return (
                    <li key={x.titre}>
                      <Icone className="pe-prestation-icone" size={34} strokeWidth={1.6} aria-hidden="true" />
                      <div>
                        <h3>{x.titre}</h3>
                        {x.texte ? <p className="pe-prestation-texte">{x.texte}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {premierePhrase && visibles.includes("a-propos") ? (
                <a href={lien("#a-propos")} className={`pe-carte-apropos${c.photoEquipe ?? accueil ? " pe-carte-apropos-photo" : ""}`}>
                  {c.photoEquipe ?? accueil ? (
                    <span className="pe-carte-apropos-image" aria-hidden="true">
                      <Photo photo={(c.photoEquipe ?? accueil)!} alt="" sizes="(min-width: 960px) 30vw, 100vw" />
                    </span>
                  ) : null}
                  <span className="pe-carte-apropos-texte">
                    <span className="pe-carte-apropos-titre">
                      {c.nom}
                      {c.exemples?.presentation ? <span className="pe-exemple">Exemple</span> : null}
                    </span>
                    <span className="pe-carte-apropos-phrase">{premierePhrase}</span>
                    <span className="pe-carte-apropos-lien">
                      En savoir plus <ArrowRight size={16} strokeWidth={2.4} aria-hidden="true" />
                    </span>
                  </span>
                </a>
              ) : null}
            </div>
            {confiance.length ? (
              <div className="pe-cadre">
                <ul id="zone" className="pe-confiance" aria-label="Zone d'intervention, horaires et certifications">
                  {confiance.map(({ etiquette, valeur, Icone }) => (
                    <li key={etiquette + valeur}>
                      <Icone size={30} strokeWidth={1.6} aria-hidden="true" />
                      <span>
                        <span className="pe-confiance-etiquette">{etiquette}</span>
                        <span className="pe-confiance-valeur">{valeur}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : confiance.length ? (
          <section id="zone" className="pe-section pe-section-confiance" aria-label="Zone d'intervention et horaires">
            <div className="pe-cadre">
              <ul className="pe-confiance">
                {confiance.map(({ etiquette, valeur, Icone }) => (
                  <li key={etiquette + valeur}>
                    <Icone size={30} strokeWidth={1.6} aria-hidden="true" />
                    <span>
                      <span className="pe-confiance-etiquette">{etiquette}</span>
                      <span className="pe-confiance-valeur">{valeur}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {/* Le niveau « pros » : rien pour un visiteur, rien dans l'aperçu ; une entreprise connectée le voit ici, après les
            prestations (spécialiste UI/UX, 19 novembre 2026 : avant, il passait devant elles). */}
        {apercu ? null : <EntrePros adresse={c.adresse} />}

        {visibles.includes("realisations") ? (
          <section id="realisations" className="pe-section pe-section-realisations" aria-labelledby="pe-t-realisations">
            <div className="pe-cadre">
              <ListeChantiers realisations={c.realisations} nom={c.nom} titre={<h2 id="pe-t-realisations">Nos réalisations</h2>} />
            </div>
          </section>
        ) : null}

        {visibles.includes("a-propos") ? (
          <section id="a-propos" className="pe-section" aria-labelledby="pe-t-apropos">
            <div className={`pe-cadre pe-apropos${c.photoEquipe ? " pe-apropos-photo" : ""}`}>
              {c.photoEquipe ? (
                <div className="pe-apropos-image">
                  <Photo photo={c.photoEquipe} alt={`L'équipe de ${c.nom}`} sizes="(min-width: 900px) 40vw, 100vw" />
                </div>
              ) : null}
              <div className="pe-apropos-texte">
                <div className="pe-apropos-tete">
                  <h2 id="pe-t-apropos">À propos</h2>
                  {c.exemples?.presentation ? <span className="pe-exemple">Exemple</span> : null}
                </div>
                <div className="pe-apropos-corps">
                  {suitePresentation
                    ? suitePresentation.split(/\n{2,}/).map((para, i) => (
                        <p key={i} className="pe-texte">
                          {para}
                        </p>
                      ))
                    : null}
                  {c.verifiee || c.certifications.length || c.creeeEn ? (
                    <ul className="pe-qualifs">
                      {c.verifiee ? (
                        <li>
                          <BadgeCheck size={20} aria-hidden="true" /> Entreprise vérifiée
                        </li>
                      ) : null}
                      {c.certifications.map((x) => (
                        <li key={x}>
                          <ShieldCheck size={20} aria-hidden="true" /> {x}
                        </li>
                      ))}
                      {c.creeeEn ? (
                        <li>
                          <CalendarDays size={20} aria-hidden="true" /> Depuis {c.creeeEn}
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                  {c.certifications.length ? <p className="pe-note">Certifications et assurances déclarées par l&apos;entreprise.</p> : null}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <section id="contact" className="pe-contact" aria-labelledby="pe-t-contact">
          <div className="pe-cadre pe-contact-grille">
            <div className="pe-contact-gauche">
              <h2 id="pe-t-contact">Un projet ? Parlons-en</h2>
              <p className="pe-contact-intro">{c.nom} vous répond directement.</p>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="pe-btn pe-btn-appel pe-btn-grand">
                  <Phone size={21} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
              {c.adressePostale ? <AdresseEntreprise adresse={c.adressePostale} /> : null}
              <ReseauxSite c={c} lien={lien} />
            </div>
            <div className="pe-contact-form">
              <ContactPage adresse={c.adresse} nom={c.nom} telephone={c.telephone} apercu={apercu} />
            </div>
          </div>
        </section>
      </main>

      <PiedSite c={c} activite={activite} zone={zone} lien={lien} apercu={apercu} />

      <BarreAppel telephone={c.telephone} />
    </div>
  );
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
