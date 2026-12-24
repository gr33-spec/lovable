import { BadgeCheck, CalendarDays, Clock, Mail, MapPin, Phone, ShieldCheck, Star } from "lucide-react";
import { communesDesChantiers, lienAppel, modeleDe, titreAccueil } from "@baticlair/domain/page-entreprise";
import { EnTeteSite, ListeChantiers, RetourMonSite, SuiviDefilement } from "./navigation";
import { iconeDePrestation } from "./icones";
import { Photo } from "./photo";
import { AdresseEntreprise, ContactPage } from "./interactions";
import { EntrePros } from "./entre-pros";
import { ReseauxSite } from "./reseaux-site";
import { archivo, cormorant, dmSans, fraunces, inter, manrope } from "./polices-modeles";
import { BarreAppel, initiales, LIBELLES, PiedSite, preparerSite, type VuePageProps } from "./vue-page";

/**
 * LA PASSE « SITES ARTISANS 2026 » (Greg, 24 décembre 2026). UN SEUL SQUELETTE pour les dix modèles : mêmes rubriques,
 * mêmes données, mêmes gestes (barre du haut, carrousel, visionneuse, avant / après, formulaire, barre « Appeler »). Un
 * modèle n'est plus qu'une DIRECTION ARTISTIQUE : ses polices, ses surfaces, la composition de son accueil, la forme de
 * ses cartes (`site-2026.css`, variables par `data-modele`). Changer de modèle ou de design ne touche à aucune donnée.
 *
 * Ce que la passe apporte, pour tous : une vraie mise en page d'écran large (toute la largeur, jusqu'à 1 680 px de
 * contenu), un chantier en vedette et les autres en galerie, un bloc « confiance » (zone, communes des chantiers,
 * assurances et labels déclarés, horaires), des apparitions discrètes au défilement (CSS seul, rien sous « réduire les
 * animations »). Tout est lu du profil et de « Mon site » : aucun champ de plus à remplir.
 *
 * Un site créé AVANT la passe garde le design d'origine (`vue-page.tsx`, `ModeleAtelier`, Horizon, Héritage) tant que
 * l'artisan n'a pas choisi « Passer au design 2026 » dans « Mon site ».
 */

/** Les polices d'un modèle : seules ses familles sont déclarées, donc téléchargées (`preload: false`). */
const POLICES: Record<string, string> = {
  atelier: "",
  horizon: `${manrope.variable} ${inter.variable}`,
  heritage: `${cormorant.variable} ${dmSans.variable}`,
  ancrage: `${archivo.variable} ${inter.variable}`,
  impact: `${archivo.variable} ${inter.variable}`,
  matiere: `${fraunces.variable} ${dmSans.variable}`,
  ligne: `${manrope.variable} ${inter.variable}`,
  trame: `${archivo.variable} ${inter.variable}`,
  relief: `${manrope.variable} ${dmSans.variable}`,
  perspective: `${fraunces.variable} ${inter.variable}`,
};

export function Site2026({ contenu: c, apercu = false, annee = new Date().getFullYear() }: VuePageProps) {
  const { id: modele } = modeleDe(c.modele);
  const { visibles, menu: menuComplet, accueil, titreHaut, titreBas, activite, style, garanties, premierePhrase, suitePresentation, zone, lien } = preparerSite(c, apercu, annee);
  // La présentation telle qu'écrite (ses sauts de paragraphe compris) ; à défaut, ce que le socle en a tiré.
  const presentation = (c.presentation?.trim() || [premierePhrase, suitePresentation].filter(Boolean).join(" ")).trim();
  const paragraphes = presentation ? presentation.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean) : [];
  // En design 2026, vérification, labels et ancienneté sont dans le bloc « confiance » : « À propos » n'existe que s'il a
  // un texte ou une photo (jamais un titre seul, ni son entrée de menu).
  const aPropos = visibles.includes("a-propos") && (paragraphes.length > 0 || !!c.photoEquipe);
  const menu = aPropos ? menuComplet : menuComplet.filter((m) => m.id !== "a-propos");
  const metiers = c.metiers.map((m) => LIBELLES[m]).filter((x): x is string => !!x);
  const communes = communesDesChantiers(c.realisations);
  const experience = c.creeeEn && annee - c.creeeEn >= 1 ? annee - c.creeeEn : null;
  // LE BLOC « CONFIANCE » : seulement ce que l'artisan a saisi ou déclaré. Une colonne vide n'existe pas.
  const aLabels = c.verifiee || c.certifications.length > 0 || !!c.creeeEn;
  const colonnes = [zone || communes.length ? 1 : 0, aLabels ? 1 : 0, c.horaires ? 1 : 0].reduce((a, b) => a + b, 0);

  return (
    <div
      className={`pe pe26 ${POLICES[modele] ?? ""}${accueil ? " pe-avec-photo" : " pe-sans-photo"}${apercu ? " pe-apercu" : ""}`}
      data-modele={modele}
      data-passe="2026"
      style={style}
    >
      <SuiviDefilement />
      {apercu ? null : <RetourMonSite />}
      <EnTeteSite nom={c.nom} activite={activite} logo={c.logo} initiales={initiales(c.nom)} telephone={c.telephone} menu={menu} />

      <main id="contenu">
        <section id="accueil" className="s-hero" data-site="accueil" aria-labelledby="pe-titre">
          {accueil ? (
            <div className="s-hero-photo" data-site="photo-accueil">
              <Photo photo={accueil} alt={accueil.id.startsWith("defaut:") ? `Photo d'illustration : ${titreAccueil(c)}` : `Chantier réalisé par ${c.nom}`} sizes="(min-width: 960px) 60vw, 100vw" prioritaire />
            </div>
          ) : null}
          <div className="s-hero-texte">
            <p className="s-hero-nom" data-site="nom">{c.nom}</p>
            <h1 id="pe-titre">
              <span className="s-h1-a">{titreHaut}</span>
              {titreBas ? (
                <>
                  {" "}
                  <span className="s-h1-b">{titreBas}</span>
                </>
              ) : null}
            </h1>
            {c.accroche ? <p className="s-hero-accroche">{c.accroche}</p> : null}
            <div className="pe-actions s-actions">
              <a href="#contact" className="pe-btn pe-btn-appel">
                <Mail size={19} strokeWidth={2.2} aria-hidden="true" /> Demander un devis
              </a>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="pe-btn s-btn-contour">
                  <Phone size={19} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
            </div>
            {c.lienGoogle ? (
              <a href={lien(c.lienGoogle)} rel="noopener nofollow" target="_blank" className="s-hero-lien">
                <Star size={17} strokeWidth={2.2} aria-hidden="true" /> Voir nos avis Google
              </a>
            ) : null}
          </div>
          {garanties.length ? (
            <ul className="s-preuves" data-site="garanties" aria-label="Garanties">
              {garanties.map(({ texte, Icone }) => (
                <li key={texte}>
                  <Icone size={20} strokeWidth={1.9} aria-hidden="true" />
                  {texte}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        {visibles.includes("prestations") ? (
          <section id="prestations" className="s-section s-prestations" aria-labelledby="pe-t-prestations">
            <div className="s-cadre">
              <div className="s-tete">
                <h2 id="pe-t-prestations">Nos prestations</h2>
                <p className="s-sous-titre">{metiers.length > 1 ? metiers.join(", ") : `Ce que ${c.nom} réalise pour vous.`}</p>
              </div>
              <ul className="s-prestas" data-nombre={c.prestations.length}>
                {c.prestations.map((x, i) => {
                  const Icone = iconeDePrestation(x.titre, c.metierPrincipal);
                  return (
                    <li key={`${i}-${x.titre}`}>
                      <span className="s-presta-icone" aria-hidden="true">
                        <Icone size={26} strokeWidth={1.7} />
                      </span>
                      <h3>{x.titre}</h3>
                      {x.texte ? <p>{x.texte}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ) : null}

        {/* Le niveau « pros » : rien pour un visiteur, rien dans l'aperçu ; une entreprise connectée le voit ici. */}
        {apercu ? null : <EntrePros adresse={c.adresse} />}

        {visibles.includes("realisations") ? (
          <section id="realisations" className="s-section s-realisations" aria-labelledby="pe-t-realisations">
            <div className="s-cadre">
              <ListeChantiers realisations={c.realisations} nom={c.nom} titre={<h2 id="pe-t-realisations">Nos réalisations</h2>} vedettePhoto />
            </div>
          </section>
        ) : null}

        {colonnes ? (
          <section id="zone" className="s-confiance" aria-labelledby="pe-t-confiance">
            <div className="s-cadre">
              <h2 id="pe-t-confiance">{zone || communes.length ? (aLabels ? "Zone d’intervention et garanties" : "Zone d’intervention") : aLabels ? "Nos garanties" : "Horaires"}</h2>
              <div className="s-confiance-grille" data-colonnes={colonnes}>
                {zone || communes.length ? (
                  <div className="s-confiance-bloc">
                    <h3>
                      <MapPin size={22} strokeWidth={1.8} aria-hidden="true" /> Où nous intervenons
                    </h3>
                    {zone ? <p className="s-confiance-fort">{zone}</p> : null}
                    {communes.length ? (
                      <>
                        <p className="s-confiance-note">Nos chantiers, entre autres à :</p>
                        <ul className="s-communes">
                          {communes.map((x) => (
                            <li key={x}>{x}</li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </div>
                ) : null}
                {aLabels ? (
                  <div className="s-confiance-bloc">
                    <h3>
                      <ShieldCheck size={22} strokeWidth={1.8} aria-hidden="true" /> Assurances et labels
                    </h3>
                    <ul className="s-labels">
                      {c.certifications.map((x, i) => (
                        <li key={`${i}-${x}`}>
                          <ShieldCheck size={19} strokeWidth={1.9} aria-hidden="true" /> {x}
                        </li>
                      ))}
                      {c.verifiee ? (
                        <li>
                          <BadgeCheck size={19} strokeWidth={1.9} aria-hidden="true" /> Entreprise vérifiée
                        </li>
                      ) : null}
                      {c.creeeEn ? (
                        <li>
                          <CalendarDays size={19} strokeWidth={1.9} aria-hidden="true" /> {experience && experience >= 2 ? `Depuis ${c.creeeEn}, ${experience} ans d’expérience` : `Depuis ${c.creeeEn}`}
                        </li>
                      ) : null}
                    </ul>
                    {c.certifications.length ? <p className="s-confiance-note">Certifications et assurances déclarées par l’entreprise.</p> : null}
                  </div>
                ) : null}
                {c.horaires ? (
                  <div className="s-confiance-bloc">
                    <h3>
                      <Clock size={22} strokeWidth={1.8} aria-hidden="true" /> Horaires
                    </h3>
                    <p className="s-confiance-fort">{c.horaires.replace(/(\d) (h|H)\b/g, "$1\u00a0$2")}</p>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {aPropos ? (
          <section id="a-propos" className="s-section s-apropos" aria-labelledby="pe-t-apropos">
            <div className={`s-cadre s-apropos-grille${c.photoEquipe ? " s-apropos-photo" : ""}`}>
              {c.photoEquipe ? (
                <div className="s-apropos-image">
                  <Photo photo={c.photoEquipe} alt={`L'équipe de ${c.nom}`} sizes="(min-width: 900px) 40vw, 100vw" />
                </div>
              ) : null}
              <div className="s-apropos-texte">
                <div className="s-apropos-tete">
                  <h2 id="pe-t-apropos">À propos</h2>
                  {c.exemples?.presentation ? <span className="pe-exemple">Exemple</span> : null}
                </div>
                {paragraphes.map((para, i) => (
                  <p key={i} className={i === 0 ? "s-apropos-chapo" : undefined}>
                    {para}
                  </p>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        <section id="contact" className="s-contact" aria-labelledby="pe-t-contact">
          <div className="s-cadre s-contact-grille">
            <div className="s-contact-gauche">
              <h2 id="pe-t-contact">Un projet ? Parlons-en</h2>
              <p className="s-contact-intro">{c.nom} vous répond directement.</p>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="pe-btn pe-btn-appel pe-btn-grand">
                  <Phone size={21} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
              {c.adressePostale ? <AdresseEntreprise adresse={c.adressePostale} /> : null}
              <ReseauxSite c={c} lien={lien} />
            </div>
            <div className="s-contact-form">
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
