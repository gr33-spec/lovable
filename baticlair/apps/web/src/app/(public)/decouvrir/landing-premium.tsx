import Link from "next/link";
import { ApparitionLanding } from "@/components/landing-apparition";
import { IconeReseau } from "@/components/page-entreprise/reseaux-site";
import { PAGES_LEGALES } from "@/lib/legal";
import { OFFRES, PHRASE_PRIX_GARANTI, PRIX_LANCEMENT_PRO_HT, prixAnnuelDeLOffre, prixDeLOffre } from "../../../../../../packages/domain/src/groupe/tarifs";
import "./landing-mobiiz.css";

/**
 * LA LANDING (Greg, 12 décembre 2026 : « au niveau des sites artisans, voire au-dessus » ; RÈGLE CHANGÉE : avant, la
 * landing « premium V3 » du 30 octobre, centrée sur la comparaison des négoces, avec le collectif des 20 artisans, Missions,
 * « Pourquoi Mobiiz ? », « Voir Mobiiz en images » et AUCUN prix). Maintenant, dans l'ordre :
 * 1. ce que fait Mobiiz pour un couvreur, un téléphone avec une VRAIE capture de l'appli, « Essayer gratuitement » ;
 * 2. les trois piliers (la liste envoyée aux négoces, les achats groupés, Mon site avec trois modèles réels) ;
 * 3. « Comment ça marche » en trois étapes, avec la dictée d'exemple et la liste qu'elle a vraiment donnée ;
 * 4. les prix (Gratuit, Pro au prix de lancement, le prix normal barré), lus au serveur comme sur la page Tarifs ;
 * 5. les métiers (les couvreurs d'abord, les autres sur liste d'attente) ; 6. six questions (données structurées FAQ).
 * Captures : `public/landing/v4/`, prises sur l'appli (données d'exemple, jamais un écran dessiné). Interdits : faux avis,
 * faux chiffres, faux logos de clients, magasins d'applications, Mission, comparaison automatique des devis, « IA ».
 */

/** Une visite comptée (tableau de bord, 24 octobre 2026) : ni cookie, ni adresse ; sans réponse, la page s'affiche. */
function compterLaVisite() {
  const api = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
  void fetch(`${api}/v1/public/visite`, { method: "POST", signal: AbortSignal.timeout(1500) }).catch(() => undefined);
}

/** Le bouton principal, partout sur la page (en haut, dans les prix, en bas). */
export const CTA_PRINCIPAL = { bouton: "Essayer gratuitement", sous: "Gratuit, sans carte bancaire." } as const;

/** La dictée d'exemple, et ce qu'elle a vraiment donné dans l'appli (réponses : Espagne 1er choix, développé 25). */
export const DICTEE_EXEMPLE = "80 m² d'ardoise à Paimpol, 12 m de gouttière zinc";
const LISTE_OBTENUE: readonly { article: string; quantite: string }[] = [
  { article: "Ardoises naturelles Espagne 1er choix 40 × 25", quantite: "2 203 pièces" },
  { article: "Crochets d'ardoise inox à agrafe, 10 cm", quantite: "4 boîtes de 500" },
  { article: "Crochets d'ardoise inox à pointe, 10 cm", quantite: "500 crochets" },
  { article: "Gouttière zinc demi-ronde, développé 25", quantite: "4 longueurs de 4 m" },
];

/**
 * Les réseaux de Mobiiz (« Suivez Mobiiz ») : vides tant qu'ils n'existent pas, et alors le bloc n'apparaît pas. Un lien
 * ajouté ici apparaît dans le pied, sans rien d'autre à changer.
 */
const RESEAUX_MOBIIZ: Partial<Record<"facebook" | "instagram" | "tiktok" | "linkedin" | "youtube", string>> = {};
const NOMS_RESEAUX = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn", youtube: "YouTube" } as const;

/** Les questions (6), affichées ET données aux moteurs (`FAQPage`), mot pour mot. */
export function questionsLanding(p: PrixLanding): { q: string; r: string }[] {
  return [
    {
      q: "Combien ça coûte ?",
      r: `Rien pour commencer : les achats groupés, ta liste saisie à la main et l'envoi à tes négoces sont gratuits, avec 3 analyses offertes. Pro coûte ${p.mois}${p.annee ? `, ou ${p.annee}` : ""}. Il ajoute la lecture de tes devis, de tes photos et de ta voix, et la mise en ligne de ton site.`,
    },
    { q: "Je peux arrêter quand je veux ?", r: "Oui. Pro est sans engagement : tu résilies depuis « Mon abonnement » et tu gardes l'accès jusqu'à la fin de la période payée. Tes listes restent dans ton compte gratuit." },
    {
      q: "Que deviennent mes données ?",
      r: "Tes chantiers restent à toi. Le nom et les coordonnées de ton client sont retirés du devis avant sa lecture. Les autres artisans ne voient jamais tes listes ni ton nom, et un négoce ne voit jamais les prix d'un autre. Tu peux tout télécharger ou tout supprimer depuis ton profil.",
    },
    {
      q: "Mes négoces doivent-ils s'inscrire ?",
      r: "Non. Ils reçoivent ta demande par e-mail, avec la liste en PDF, et te répondent avec leur devis : par e-mail ou sur une page simple, sans compte. Leurs réponses arrivent dans Mobiiz, rangées avec ton chantier. Rien ne leur est facturé.",
    },
    {
      q: "Je ne suis pas couvreur, c'est pour moi ?",
      r: "Mobiiz démarre avec la couverture et la zinguerie. Les autres métiers peuvent déjà saisir leur liste à la main, l'envoyer à leurs négoces et faire leur site. Inscris-toi : on te prévient dès que ton métier ouvre en entier.",
    },
    {
      q: "Le site, comment ça marche ?",
      r: "Tu choisis un modèle parmi dix, puis tu remplis tes prestations, tes chantiers en photos et ta zone, depuis ton téléphone. C'est gratuit à construire ; la mise en ligne vient avec Pro. Les demandes de devis de tes clients arrivent dans tes messages Mobiiz.",
    },
  ];
}

export interface PrixLanding {
  lancement: boolean;
  mois: string;
  moisBarre: string | null;
  annee: string | null;
  anneeBarre: string | null;
}

const PRO_LANCEMENT = { ...OFFRES.pro, prixHt: PRIX_LANCEMENT_PRO_HT };
const PRIX_PAR_DEFAUT: PrixLanding = {
  lancement: true,
  mois: prixDeLOffre(PRO_LANCEMENT),
  moisBarre: prixDeLOffre(OFFRES.pro),
  annee: prixAnnuelDeLOffre(PRO_LANCEMENT),
  anneeBarre: prixAnnuelDeLOffre(OFFRES.pro),
};

/**
 * Les prix, lus au serveur (`/v1/public/tarif`, comme la page Tarifs) : la fin de l'offre de lancement, décidée dans l'admin,
 * se voit ici aussi. Sans réponse en 1,5 s, l'offre en cours au départ.
 */
export async function lirePrixLanding(): Promise<PrixLanding> {
  const api = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
  try {
    const r = await fetch(`${api}/v1/public/tarif`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(1500), cache: "no-store" });
    if (!r.ok) return PRIX_PAR_DEFAUT;
    const b = (await r.json()) as { offreLancement?: boolean; offres?: { formule: string; prix: string; prixBarre?: string | null; annuel?: { prix: string; prixBarre?: string | null } | null }[] };
    const pro = b.offres?.find((o) => o.formule === "pro");
    if (!pro) return PRIX_PAR_DEFAUT;
    return { lancement: !!b.offreLancement, mois: pro.prix, moisBarre: pro.prixBarre ?? null, annee: pro.annuel?.prix ?? null, anneeBarre: pro.annuel?.prixBarre ?? null };
  } catch {
    return PRIX_PAR_DEFAUT;
  }
}

/** « 19,90 € HT par mois » → « 19,90 € » et « HT par mois ». */
function enDeux(prix: string): [string, string] {
  const m = /^(.+?€)\s+(.+)$/.exec(prix);
  return m ? [m[1]!, m[2]!] : [prix, ""];
}

/** Un téléphone sans marque, avec une vraie capture de l'appli. */
function Telephone({ nom, alt, tailles, prioritaire = false, className = "" }: { nom: string; alt: string; tailles: string; prioritaire?: boolean; className?: string }) {
  return (
    <div className={`ml-tel ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- capture statique, deux tailles en srcset */}
      <img
        src={`/landing/v4/${nom}-420.webp`}
        srcSet={`/landing/v4/${nom}-420.webp 420w, /landing/v4/${nom}-720.webp 720w`}
        sizes={tailles}
        alt={alt}
        width={420}
        height={909}
        loading={prioritaire ? "eager" : "lazy"}
        fetchPriority={prioritaire ? "high" : "auto"}
        decoding="async"
      />
    </div>
  );
}

function Coche() {
  return (
    <svg className="ml-coche" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Micro() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-micro">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Logo() {
  return (
    <picture>
      <source srcSet="/marque/logo-actuel-sombre.png" media="(prefers-color-scheme: dark)" />
      <img src="/marque/logo-actuel-clair.png" alt="Mobiiz" width={112} height={33} className="ml-logo" />
    </picture>
  );
}

export function LandingPremium({ prix = PRIX_PAR_DEFAUT }: { prix?: PrixLanding }) {
  compterLaVisite();
  const questions = questionsLanding(prix);
  const [mois, moisDetail] = enDeux(prix.mois);
  const reseaux = (Object.keys(NOMS_RESEAUX) as (keyof typeof NOMS_RESEAUX)[]).filter((k) => RESEAUX_MOBIIZ[k]);
  return (
    <div className="ml" id="haut">
      <a className="ml-saut" href="#contenu">
        Aller au contenu
      </a>
      <header className="ml-entete">
        <div className="ml-cadre ml-entete-ligne">
          <Link href="/" aria-label="Mobiiz, accueil">
            <Logo />
          </Link>
          <nav aria-label="Sur cette page" className="ml-nav">
            <a href="#ce-que-fait-mobiiz">Ce que fait Mobiiz</a>
            <a href="#comment">Comment ça marche</a>
            <a href="#prix">Prix</a>
            <a href="#questions">Questions</a>
          </nav>
          <div className="ml-entete-actions">
            <Link href="/connexion" className="ml-lien-connexion">
              Se connecter
            </Link>
            <Link href="/commencer" className="ml-btn ml-btn-jaune ml-btn-petit">
              {CTA_PRINCIPAL.bouton}
            </Link>
          </div>
        </div>
      </header>

      <main id="contenu">
        {/* 1. CE QUE FAIT MOBIIZ, EN UNE PHRASE */}
        <section className="ml-hero" aria-labelledby="ml-titre">
          <div className="ml-cadre ml-hero-grille">
            <div className="ml-hero-texte">
              <p className="ml-pour">Pour les couvreurs</p>
              <h1 id="ml-titre">Dis ton chantier. Mobiiz prépare ta liste de matériaux.</h1>
              <p className="ml-chapeau">
                À voix haute, en photo ou avec le PDF du devis. Tu vérifies la liste, elle part chez tes négoces, et leurs réponses arrivent au même endroit.
              </p>
              <div className="ml-hero-actions">
                <Link href="/commencer" id="heroPrimaryCTA" className="ml-btn ml-btn-jaune">
                  {CTA_PRINCIPAL.bouton}
                </Link>
                <a href="#comment" className="ml-btn ml-btn-trait">
                  Voir comment ça marche
                </a>
              </div>
              <p className="ml-note">{CTA_PRINCIPAL.sous} Sans engagement.</p>
            </div>
            <div className="ml-hero-visuel">
              <figure className="ml-bulle" aria-label="Exemple de dictée">
                <span className="ml-bulle-micro">
                  <Micro />
                </span>
                <blockquote>« {DICTEE_EXEMPLE} »</blockquote>
              </figure>
              <Telephone nom="ecran-liste" prioritaire tailles="(min-width: 1024px) 320px, 260px" alt="La liste de matériaux dans Mobiiz : ardoises, crochets et gouttière zinc, calculés pour le chantier, avec le bouton Demander les prix." className="ml-tel-hero" />
            </div>
          </div>
        </section>

        {/* 2. LES TROIS PILIERS */}
        <section id="ce-que-fait-mobiiz" className="ml-section" aria-labelledby="ml-t-piliers">
          <div className="ml-cadre">
            <h2 id="ml-t-piliers" className="ml-h2">
              Trois outils, une seule appli
            </h2>

            <article className="ml-pilier" data-apparait>
              <div className="ml-pilier-texte">
                <h3>Ta liste de matériaux, envoyée à tes négoces</h3>
                <p>Envoie le devis de ton client, en PDF ou en photo, ou dis ton chantier à voix haute. Mobiiz pose les questions du comptoir et calcule ta liste. Tu la vérifies, puis tu l&apos;envoies.</p>
                <ul className="ml-points">
                  <li>
                    <Coche />
                    Devis, photo, voix, ou ta liste tapée à la main
                  </li>
                  <li>
                    <Coche />
                    Jusqu&apos;à 5 négoces par demande, en un envoi
                  </li>
                  <li>
                    <Coche />
                    Leurs réponses rangées avec ton chantier
                  </li>
                </ul>
              </div>
              <div className="ml-pilier-visuel ml-duo">
                <Telephone nom="ecran-questions" tailles="(min-width: 1024px) 240px, 44vw" alt="Une question du comptoir dans Mobiiz : le développé de la gouttière, avec des boutons De 25, De 28, De 33, De 40." className="ml-tel-arriere" />
                <Telephone nom="ecran-liste" tailles="(min-width: 1024px) 280px, 50vw" alt="La liste calculée : 2 203 ardoises naturelles, des crochets et 4 longueurs de gouttière zinc." />
              </div>
            </article>

            <article className="ml-pilier ml-pilier-inverse" data-apparait>
              <div className="ml-pilier-texte">
                <h3>Les achats groupés. Plus on est, moins on paie.</h3>
                <p>Tous les 15 jours, les couvreurs d&apos;un même département mettent leurs besoins ensemble. Les négoces chiffrent le volume total, et chacun reçoit son offre.</p>
                <ul className="ml-points">
                  <li>
                    <Coche />
                    Personne ne voit ton nom ni ta quantité
                  </li>
                  <li>
                    <Coche />
                    Tu ne commandes rien d&apos;office : tu décides à l&apos;offre
                  </li>
                  <li>
                    <Coche />
                    Gratuit. On démarre avec l&apos;ardoise et le bois
                  </li>
                </ul>
              </div>
              <div className="ml-pilier-visuel">
                <Telephone nom="ecran-groupe" tailles="(min-width: 1024px) 280px, 62vw" alt="L'onglet Groupés de Mobiiz : 2 500 ardoises ajoutées au groupé du département, avec la date de la prochaine session." />
              </div>
            </article>

            <article className="ml-pilier ml-pilier-site" data-apparait>
              <div className="ml-pilier-texte">
                <h3>Mon site : un site pro pour ton entreprise</h3>
                <p>Choisis un modèle, ajoute tes prestations, tes chantiers en photos et ta zone. Tes clients te demandent un devis depuis ton site, et la demande arrive dans Mobiiz.</p>
                <ul className="ml-points">
                  <li>
                    <Coche />
                    Dix modèles, à régler depuis ton téléphone
                  </li>
                  <li>
                    <Coche />
                    Tes réalisations, même en avant / après
                  </li>
                  <li>
                    <Coche />
                    Ton adresse en ligne, à partager par SMS
                  </li>
                </ul>
              </div>
              <ul className="ml-modeles" aria-label="Trois modèles de site, avec le même contenu">
                {[
                  { nom: "site-horizon", titre: "Horizon" },
                  { nom: "site-heritage", titre: "Héritage" },
                  { nom: "site-original", titre: "Original" },
                ].map((m) => (
                  <li key={m.nom}>
                    <Telephone nom={m.nom} tailles="(min-width: 1024px) 220px, 30vw" alt={`Le site d'un couvreur de Paimpol avec le modèle ${m.titre}.`} />
                    <span>{m.titre}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        {/* 3. COMMENT ÇA MARCHE */}
        <section id="comment" className="ml-section ml-section-ardoise" aria-labelledby="ml-t-comment">
          <div className="ml-cadre">
            <h2 id="ml-t-comment" className="ml-h2">
              Comment ça marche
            </h2>
            <p className="ml-intro">Un exemple réel, fait dans Mobiiz.</p>
            <ol className="ml-etapes">
              <li data-apparait>
                <h3>Tu dis ton chantier</h3>
                <p>Comme au comptoir, à voix haute ou au clavier.</p>
                <p className="ml-dit">
                  <Micro />« {DICTEE_EXEMPLE} »
                </p>
              </li>
              <li data-apparait>
                <h3>Tu réponds aux questions</h3>
                <p>Seulement ce qui change ta commande, en un toucher.</p>
                <dl className="ml-reponses">
                  <div>
                    <dt>Qualité de l&apos;ardoise ?</dt>
                    <dd>Espagne 1er choix</dd>
                  </div>
                  <div>
                    <dt>Développé de la gouttière ?</dt>
                    <dd>De 25</dd>
                  </div>
                </dl>
              </li>
              <li data-apparait>
                <h3>Ta liste est prête</h3>
                <p>Tu la vérifies, puis tu demandes les prix à tes négoces.</p>
                <table className="ml-liste">
                  <caption className="ml-invisible">La liste obtenue pour cette dictée</caption>
                  <thead className="ml-invisible">
                    <tr>
                      <th scope="col">Article</th>
                      <th scope="col">Quantité</th>
                    </tr>
                  </thead>
                  <tbody>
                    {LISTE_OBTENUE.map((l) => (
                      <tr key={l.article}>
                        <th scope="row">{l.article}</th>
                        <td>{l.quantite}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            </ol>
          </div>
        </section>

        {/* 4. LES PRIX */}
        <section id="prix" className="ml-section" aria-labelledby="ml-t-prix">
          <div className="ml-cadre">
            <h2 id="ml-t-prix" className="ml-h2">
              Les prix
            </h2>
            <p className="ml-intro">Commence gratuitement. Passe en Pro quand tu veux, sans engagement.</p>
            <div className="ml-formules">
              <section className="ml-formule" aria-labelledby="ml-f-gratuit" data-apparait>
                <h3 id="ml-f-gratuit">Gratuit</h3>
                <p className="ml-prix">
                  <span className="ml-prix-grand">0 €</span> sans limite de temps
                </p>
                <ul className="ml-points">
                  <li>
                    <Coche />
                    Les achats groupés
                  </li>
                  <li>
                    <Coche />
                    Ta liste saisie à la main, sans limite
                  </li>
                  <li>
                    <Coche />
                    L&apos;envoi à 5 négoces par demande
                  </li>
                  <li>
                    <Coche />3 analyses offertes : devis, photo ou liste
                  </li>
                  <li>
                    <Coche />
                    Ton site, à construire
                  </li>
                </ul>
              </section>
              <section className="ml-formule ml-formule-pro" aria-labelledby="ml-f-pro" data-apparait>
                <h3 id="ml-f-pro">
                  Pro {prix.lancement ? <span className="ml-badge">Offre de lancement</span> : null}
                </h3>
                <p className="ml-prix">
                  <span className="ml-prix-grand">{mois}</span> {moisDetail}
                  {prix.moisBarre ? (
                    <>
                      {" "}
                      <s aria-label={`au lieu de ${prix.moisBarre}`}>{enDeux(prix.moisBarre)[0]}</s>
                    </>
                  ) : null}
                </p>
                {prix.annee ? (
                  <p className="ml-prix-an">
                    ou {prix.annee}
                    {prix.anneeBarre ? (
                      <>
                        {" "}
                        <s aria-label={`au lieu de ${prix.anneeBarre}`}>{enDeux(prix.anneeBarre)[0]}</s>
                      </>
                    ) : null}
                    , deux mois offerts
                  </p>
                ) : null}
                {prix.lancement ? <p className="ml-garantie">{PHRASE_PRIX_GARANTI}</p> : null}
                <ul className="ml-points">
                  <li>
                    <Coche />
                    Tout le Gratuit
                  </li>
                  <li>
                    <Coche />
                    Mobiiz lit tes devis, tes photos et ta voix
                  </li>
                  <li>
                    <Coche />
                    Ton site en ligne, à ton adresse
                  </li>
                  <li>
                    <Coche />
                    Sans engagement, résiliable à tout moment
                  </li>
                </ul>
                <Link href="/commencer" className="ml-btn ml-btn-jaune ml-btn-large">
                  {CTA_PRINCIPAL.bouton}
                </Link>
              </section>
            </div>
            <p className="ml-note ml-note-centre">
              Tous les détails sur la page <Link href="/tarifs">Tarifs</Link>.
            </p>
          </div>
        </section>

        {/* 5. LES MÉTIERS */}
        <section className="ml-section ml-metiers" aria-labelledby="ml-t-metiers">
          <div className="ml-cadre ml-metiers-grille" data-apparait>
            <div>
              <h2 id="ml-t-metiers" className="ml-h2">
                Mobiiz démarre avec les couvreurs
              </h2>
              <p>Couverture et zinguerie : les questions, les calculs et les achats groupés sont faits pour ton métier.</p>
            </div>
            <div className="ml-metiers-autre">
              <p>
                <strong>Tu fais un autre métier ?</strong> Inscris-toi sur la liste d&apos;attente : on te prévient dès que ton métier ouvre. En attendant, ta liste à la main, l&apos;envoi à tes négoces et ton site marchent déjà.
              </p>
              <Link href="/commencer" className="ml-btn ml-btn-trait">
                M&apos;inscrire
              </Link>
            </div>
          </div>
        </section>

        {/* 6. LES QUESTIONS */}
        <section id="questions" className="ml-section" aria-labelledby="ml-t-questions">
          <div className="ml-cadre ml-faq">
            <h2 id="ml-t-questions" className="ml-h2">
              Tes questions
            </h2>
            <div className="ml-faq-liste">
              {questions.map((x) => (
                <details key={x.q}>
                  <summary>{x.q}</summary>
                  <p>{x.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="ml-final" aria-labelledby="ml-t-final">
          <div className="ml-cadre" data-apparait>
            <h2 id="ml-t-final">Ton prochain chantier, ta liste en une phrase.</h2>
            <Link href="/commencer" id="finalPrimaryCTA" className="ml-btn ml-btn-jaune">
              {CTA_PRINCIPAL.bouton}
            </Link>
            <p className="ml-note">{CTA_PRINCIPAL.sous}</p>
          </div>
        </section>
      </main>

      <footer className="ml-pied">
        <div className="ml-cadre ml-pied-grille">
          <a href="#haut" aria-label="Mobiiz, retour en haut">
            <Logo />
          </a>
          <nav aria-label="Liens utiles" className="ml-pied-liens">
            <Link href="/tarifs">Tarifs</Link>
            <Link href="/negoce/connexion">Accès négoce</Link>
            {PAGES_LEGALES.map((p) => (
              <Link key={p.href} href={p.href}>
                {p.label}
              </Link>
            ))}
          </nav>
          {reseaux.length ? (
            <nav aria-label="Suivez Mobiiz" className="ml-reseaux">
              <span>Suivez Mobiiz</span>
              <ul role="list">
                {reseaux.map((k) => (
                  <li key={k}>
                    <a href={RESEAUX_MOBIIZ[k]} target="_blank" rel="noopener" aria-label={`${NOMS_RESEAUX[k]} de Mobiiz (nouvel onglet)`}>
                      <IconeReseau id={k} />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <p className="ml-pied-bas">
            {/* Discrétion (Greg, 28 novembre 2026) : l'éditeur, son adresse et son immatriculation ne sont que dans les mentions légales. */}
            Mobiiz, par des artisans, pour les artisans. <a href="mailto:contact@mobiiz.fr">contact@mobiiz.fr</a>
          </p>
        </div>
      </footer>
      <ApparitionLanding />
    </div>
  );
}
