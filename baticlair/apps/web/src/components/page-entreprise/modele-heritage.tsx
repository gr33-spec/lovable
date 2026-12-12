import { ReseauxSite } from "./reseaux-site";
import { BadgeCheck, CalendarDays, Mail, MapPin, Phone, ShieldCheck, Star } from "lucide-react";
import { lienAppel, titreAccueil } from "@baticlair/domain/page-entreprise";
import { EnTeteSite, ListeChantiers, RetourMonSite, SuiviDefilement } from "./navigation";
import { iconeDePrestation } from "./icones";
import { Photo } from "./photo";
import { AdresseEntreprise, ContactPage } from "./interactions";
import { EntrePros } from "./entre-pros";
import { cormorant, dmSans } from "./polices-modeles";
import { BarreAppel, PiedSite, initiales, preparerSite, type VuePageProps } from "./vue-page";
import "./modele-heritage.css";

/**
 * LE MODÈLE « HÉRITAGE » (Greg, 30 novembre 2026 : « le 3e modèle HÉRITAGE » ; cahier « Sites vitrines », fiche 01,
 * « Le savoir-faire qui dure »). Les MÊMES données que « Original » et « Horizon », un autre habillage : fond ivoire,
 * texte anthracite, titres en Cormorant Garamond, texte en DM Sans, filets bronze, boutons rectangulaires. UNE signature :
 * la photo d'accueil posée dans un cadre bronze décalé, comme une gravure. Sur ordinateur, le texte à gauche et la photo à
 * droite ; les garanties en bandeau entre deux filets ; les prestations en quatre colonnes ; les chantiers en galerie
 * asymétrique ; « À propos » en vis-à-vis ; la zone et le contact sur la teinte de l'artisan. Sur téléphone : le titre,
 * l'appel, puis la photo ; tout en une colonne. Sans photo, l'accueil est une composition typographique sur l'ivoire.
 * Pas d'avis (règle « ni avis, ni note ») : seulement le lien vers la fiche Google quand l'artisan l'a donné. Rien n'est
 * inventé ; une rubrique vide ne s'affiche pas.
 */
export function ModeleHeritage({ contenu: c, apercu = false, annee = new Date().getFullYear() }: VuePageProps) {
  const { visibles, menu, accueil, titreHaut, titreBas, activite, style, garanties, premierePhrase, suitePresentation, zone, confiance, lien } = preparerSite(c, apercu, annee);
  const presentation = [premierePhrase, suitePresentation].filter(Boolean).join(" ").trim();
  return (
    <div className={`pe pe-m-heritage ${cormorant.variable} ${dmSans.variable}${accueil ? " ht-avec-photo" : " ht-sans-photo"}${apercu ? " pe-apercu" : ""}`} data-modele="heritage" style={style}>
      <SuiviDefilement />
      {apercu ? null : <RetourMonSite />}
      <EnTeteSite nom={c.nom} activite={activite} logo={c.logo} initiales={initiales(c.nom)} telephone={c.telephone} menu={menu} />

      <main id="contenu">
        <section id="accueil" className="ht-accueil" data-site="accueil" aria-labelledby="pe-titre">
          <div className="pe-cadre ht-accueil-grille">
            <div className="ht-accueil-texte">
              <p className="ht-nom" data-site="nom">{c.nom}</p>
              <h1 id="pe-titre">
                <span className="ht-titre-ligne">{titreHaut}</span>
                {titreBas ? (
                  <>
                    {" "}
                    <span className="ht-titre-ligne ht-titre-ville">{titreBas}</span>
                  </>
                ) : null}
              </h1>
              <span className="ht-filet" aria-hidden="true" />
              {c.accroche ? <p className="ht-accroche">{c.accroche}</p> : null}
              <div className="pe-actions ht-actions">
                <a href="#contact" className="pe-btn pe-btn-appel">
                  <Mail size={18} strokeWidth={2} aria-hidden="true" /> Demander un devis
                </a>
                {c.telephone ? (
                  <a href={lienAppel(c.telephone)} className="pe-btn ht-btn-contour">
                    <Phone size={18} strokeWidth={2} aria-hidden="true" /> {c.telephone}
                  </a>
                ) : null}
              </div>
              {zone || c.lienGoogle ? (
                <p className="ht-repere">
                  {zone ? (
                    <span>
                      <MapPin size={16} strokeWidth={1.8} aria-hidden="true" /> {zone}
                    </span>
                  ) : null}
                  {c.lienGoogle ? (
                    <a href={lien(c.lienGoogle)} rel="noopener nofollow" target="_blank" className="ht-lien">
                      <Star size={16} strokeWidth={1.8} aria-hidden="true" /> Voir nos avis Google
                    </a>
                  ) : null}
                </p>
              ) : null}
            </div>
            {accueil ? (
              <div className="ht-accueil-photo">
                <span className="ht-cadre-bronze" aria-hidden="true" />
                <div className="ht-accueil-image" data-site="photo-accueil">
                  <Photo photo={accueil} alt={accueil.id.startsWith("defaut:") ? `Photo d'illustration : ${titreAccueil(c)}` : `Chantier réalisé par ${c.nom}`} sizes="(min-width: 960px) 50vw, 100vw" prioritaire />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {garanties.length ? (
          <section className="ht-garanties">
            <div className="pe-cadre">
              <ul className="ht-garanties-liste" data-site="garanties" aria-label="Garanties">
                {garanties.map(({ texte, Icone }) => (
                  <li key={texte}>
                    <Icone size={20} strokeWidth={1.6} aria-hidden="true" />
                    {texte}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {visibles.includes("prestations") ? (
          <section id="prestations" className="ht-section" aria-labelledby="pe-t-prestations">
            <div className="pe-cadre">
              <div className="ht-tete">
                <h2 id="pe-t-prestations">Nos prestations</h2>
                <p className="ht-sous-titre">Le travail de {c.nom}, du premier rendez-vous à la fin du chantier.</p>
              </div>
              <ul className="ht-prestations">
                {c.prestations.map((x) => {
                  const Icone = iconeDePrestation(x.titre, c.metierPrincipal);
                  return (
                    <li key={x.titre}>
                      <Icone size={26} strokeWidth={1.5} aria-hidden="true" className="ht-prestation-icone" />
                      <h3>{x.titre}</h3>
                      {x.texte ? <p>{x.texte}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ) : null}

        {apercu ? null : <EntrePros adresse={c.adresse} />}

        {visibles.includes("realisations") ? (
          <section id="realisations" className="ht-section ht-realisations" aria-labelledby="pe-t-realisations">
            <div className="pe-cadre">
              <ListeChantiers realisations={c.realisations} nom={c.nom} titre={<h2 id="pe-t-realisations">Nos réalisations</h2>} />
            </div>
          </section>
        ) : null}

        {visibles.includes("a-propos") ? (
          <section id="a-propos" className="ht-section ht-apropos" aria-labelledby="pe-t-apropos">
            <div className={`pe-cadre ht-apropos-grille${c.photoEquipe ? " ht-apropos-avec-photo" : ""}`}>
              {c.photoEquipe ? (
                <div className="ht-apropos-photo">
                  <Photo photo={c.photoEquipe} alt={`L'équipe de ${c.nom}`} sizes="(min-width: 960px) 40vw, 100vw" />
                </div>
              ) : null}
              <div className="ht-apropos-texte">
                <h2 id="pe-t-apropos">À propos</h2>
                {c.exemples?.presentation ? <span className="pe-exemple">Exemple</span> : null}
                {presentation
                  ? presentation.split(/\n{2,}/).map((para, i) => (
                      <p key={i} className="ht-texte">
                        {para}
                      </p>
                    ))
                  : null}
                {c.verifiee || c.certifications.length || c.creeeEn ? (
                  <ul className="ht-qualifs">
                    {c.verifiee ? (
                      <li>
                        <BadgeCheck size={18} aria-hidden="true" /> Entreprise vérifiée
                      </li>
                    ) : null}
                    {c.certifications.map((x) => (
                      <li key={x}>
                        <ShieldCheck size={18} aria-hidden="true" /> {x}
                      </li>
                    ))}
                    {c.creeeEn ? (
                      <li>
                        <CalendarDays size={18} aria-hidden="true" /> Depuis {c.creeeEn}
                      </li>
                    ) : null}
                  </ul>
                ) : null}
                {c.certifications.length ? <p className="pe-note">Certifications et assurances déclarées par l&apos;entreprise.</p> : null}
              </div>
            </div>
          </section>
        ) : null}

        <section id="contact" className="ht-contact" aria-labelledby="pe-t-contact">
          <div className="pe-cadre ht-contact-grille">
            <div className="ht-contact-texte">
              <h2 id="pe-t-contact">Parlons de votre projet</h2>
              <p className="ht-sous-titre">{c.nom} vous répond directement.</p>
              {c.telephone ? (
                <a href={lienAppel(c.telephone)} className="ht-telephone">
                  <Phone size={22} strokeWidth={1.8} aria-hidden="true" /> {c.telephone}
                </a>
              ) : null}
              {c.adressePostale ? <AdresseEntreprise adresse={c.adressePostale} /> : null}
              {confiance.length ? (
                <ul id="zone" className="ht-confiance" aria-label="Zone d'intervention, horaires et certifications">
                  {confiance.map(({ etiquette, valeur, Icone }) => (
                    <li key={etiquette + valeur}>
                      <Icone size={20} strokeWidth={1.6} aria-hidden="true" />
                      <span>
                        <span className="ht-confiance-etiquette">{etiquette}</span>
                        <span className="ht-confiance-valeur">{valeur}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <ReseauxSite c={c} lien={lien} />
            </div>
            <div className="ht-contact-carte">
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
