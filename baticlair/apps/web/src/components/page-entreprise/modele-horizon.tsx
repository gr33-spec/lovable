import { ReseauxSite } from "./reseaux-site";
import { BadgeCheck, CalendarDays, Mail, MapPin, Phone, ShieldCheck, Star } from "lucide-react";
import { lienAppel, titreAccueil } from "@baticlair/domain/page-entreprise";
import { EnTeteSite, ListeChantiers, RetourMonSite, SuiviDefilement } from "./navigation";
import { iconeDePrestation } from "./icones";
import { Photo } from "./photo";
import { AdresseEntreprise, ContactPage } from "./interactions";
import { EntrePros } from "./entre-pros";
import { inter, manrope } from "./polices-modeles";
import { BarreAppel, PiedSite, initiales, preparerSite, type VuePageProps } from "./vue-page";
import "./modele-horizon.css";

/**
 * LE MODÈLE « HORIZON » (Greg, 28 novembre 2026, cahier « Sites vitrines », le modèle des nouvelles pages). Les MÊMES
 * données que « Original », un autre habillage : blanc et gris clair, titres en Manrope, texte en Inter. UNE signature :
 * la photo d'accueil coupée en biais, doublée d'une bande de la teinte de l'artisan (l'horizon). Tout le reste est calme :
 * garanties sur une ligne, prestations en colonnes à filets, bande de la teinte pour la zone et les horaires, chantiers,
 * à propos avec la photo de l'équipe coupée du même biais, contact sur gris clair. Rien n'est inventé : tout vient de ce
 * que l'artisan a écrit ou déclaré ; une rubrique vide ne s'affiche pas ; sans photo, l'accueil reste net (texte seul).
 */
export function ModeleHorizon({ contenu: c, apercu = false, annee = new Date().getFullYear() }: VuePageProps) {
  const { visibles, menu, accueil, titreHaut, titreBas, activite, style, garanties, premierePhrase, suitePresentation, zone, confiance, lien } = preparerSite(c, apercu, annee);
  const presentation = [premierePhrase, suitePresentation].filter(Boolean).join(" ").trim();
  return (
    <div className={`pe pe-m-horizon ${manrope.variable} ${inter.variable}${accueil ? " ph-avec-photo" : ""}${apercu ? " pe-apercu" : ""}`} data-modele="horizon" style={style}>
      <SuiviDefilement />
      {apercu ? null : <RetourMonSite />}
      <EnTeteSite nom={c.nom} activite={activite} logo={c.logo} initiales={initiales(c.nom)} telephone={c.telephone} menu={menu} />

      <main id="contenu">
        <section id="accueil" className="ph-accueil" data-site="accueil" aria-labelledby="pe-titre">
          <div className="ph-accueil-grille">
            <div className="ph-accueil-texte">
              <p className="ph-nom" data-site="nom">{c.nom}</p>
              <h1 id="pe-titre">
                <span className="ph-titre-ligne">{titreHaut}</span>
                {titreBas ? (
                  <>
                    {" "}
                    <span className="ph-titre-ligne">{titreBas}</span>
                  </>
                ) : null}
              </h1>
              {c.accroche ? <p className="ph-accroche">{c.accroche}</p> : null}
              <div className="pe-actions ph-actions">
                <a href="#contact" className="pe-btn pe-btn-appel">
                  <Mail size={19} strokeWidth={2.2} aria-hidden="true" /> Demander un devis
                </a>
                {c.telephone ? (
                  <a href={lienAppel(c.telephone)} className="pe-btn ph-btn-contour">
                    <Phone size={19} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                  </a>
                ) : null}
              </div>
              {zone ? (
                <p className="ph-zone">
                  <MapPin size={17} strokeWidth={2} aria-hidden="true" />
                  {zone}
                </p>
              ) : null}
              {c.lienGoogle ? (
                <a href={lien(c.lienGoogle)} rel="noopener nofollow" target="_blank" className="ph-lien">
                  <Star size={17} strokeWidth={2.2} aria-hidden="true" /> Voir nos avis Google
                </a>
              ) : null}
            </div>
            {accueil ? (
              <div className="ph-accueil-photo">
                <span className="ph-horizon" aria-hidden="true" />
                <div className="ph-accueil-image" data-site="photo-accueil">
                  <Photo photo={accueil} alt={accueil.id.startsWith("defaut:") ? `Photo d'illustration : ${titreAccueil(c)}` : `Chantier réalisé par ${c.nom}`} sizes="(min-width: 960px) 55vw, 100vw" prioritaire />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {garanties.length ? (
          <section className="ph-garanties">
            <div className="pe-cadre">
            <ul className="ph-garanties-liste" data-site="garanties" aria-label="Garanties">
              {garanties.map(({ texte, Icone }) => (
                <li key={texte}>
                  <Icone size={22} strokeWidth={1.8} aria-hidden="true" />
                  {texte}
                </li>
              ))}
            </ul>
            </div>
          </section>
        ) : null}

        {visibles.includes("prestations") ? (
          <section id="prestations" className="ph-section" aria-labelledby="pe-t-prestations">
            <div className="pe-cadre ph-deux-colonnes">
              <div className="ph-tete">
                <h2 id="pe-t-prestations">Nos prestations</h2>
                <p className="ph-sous-titre">Ce que {c.nom} réalise pour vous.</p>
              </div>
              <ul className="ph-prestations">
                {c.prestations.map((x) => {
                  const Icone = iconeDePrestation(x.titre, c.metierPrincipal);
                  return (
                    <li key={x.titre}>
                      <span className="ph-prestation-icone" aria-hidden="true">
                        <Icone size={24} strokeWidth={1.8} />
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

        {confiance.length ? (
          <section id="zone" className="ph-bande" aria-label="Zone d'intervention, horaires et certifications">
            <div className="pe-cadre">
            <ul className="ph-bande-liste">
              {confiance.map(({ etiquette, valeur, Icone }) => (
                <li key={etiquette + valeur}>
                  <Icone size={26} strokeWidth={1.7} aria-hidden="true" />
                  <span>
                    <span className="ph-bande-etiquette">{etiquette}</span>
                    <span className="ph-bande-valeur">{valeur}</span>
                  </span>
                </li>
              ))}
            </ul>
            </div>
          </section>
        ) : null}

        {apercu ? null : <EntrePros adresse={c.adresse} />}

        {visibles.includes("realisations") ? (
          <section id="realisations" className="ph-section ph-realisations" aria-labelledby="pe-t-realisations">
            <div className="pe-cadre">
              <ListeChantiers realisations={c.realisations} nom={c.nom} titre={<h2 id="pe-t-realisations">Nos réalisations</h2>} />
            </div>
          </section>
        ) : null}

        {visibles.includes("a-propos") ? (
          <section id="a-propos" className="ph-section ph-apropos" aria-labelledby="pe-t-apropos">
            <div className={`pe-cadre ph-apropos-grille${c.photoEquipe ? " ph-apropos-avec-photo" : " ph-apropos-sans-photo"}`}>
              {c.photoEquipe ? (
                <div className="ph-apropos-photo">
                  <Photo photo={c.photoEquipe} alt={`L'équipe de ${c.nom}`} sizes="(min-width: 960px) 40vw, 100vw" />
                </div>
              ) : null}
              <div className="ph-apropos-texte">
                <h2 id="pe-t-apropos">À propos</h2>
                {c.exemples?.presentation ? <span className="pe-exemple">Exemple</span> : null}
                {presentation ? (
                  <div className="ph-apropos-corps">
                    {presentation.split(/\n{2,}/).map((para, i) => (
                      <p key={i} className="ph-texte">
                        {para}
                      </p>
                    ))}
                  </div>
                ) : null}
                <div className="ph-apropos-preuves">
                {c.verifiee || c.certifications.length || c.creeeEn ? (
                  <ul className="ph-qualifs">
                    {c.verifiee ? (
                      <li>
                        <BadgeCheck size={19} aria-hidden="true" /> Entreprise vérifiée
                      </li>
                    ) : null}
                    {c.certifications.map((x) => (
                      <li key={x}>
                        <ShieldCheck size={19} aria-hidden="true" /> {x}
                      </li>
                    ))}
                    {c.creeeEn ? (
                      <li>
                        <CalendarDays size={19} aria-hidden="true" /> Depuis {c.creeeEn}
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

        <section id="contact" className="ph-contact" aria-labelledby="pe-t-contact">
          <div className="pe-cadre ph-contact-grille">
            <div>
              <h2 id="pe-t-contact">Parlons de votre projet</h2>
              <p className="ph-sous-titre">{c.nom} vous répond directement.</p>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="ph-telephone">
                  <Phone size={22} strokeWidth={2.2} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
              {c.adressePostale ? <AdresseEntreprise adresse={c.adressePostale} /> : null}
              <ReseauxSite c={c} lien={lien} />
            </div>
            <div className="ph-contact-carte">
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
