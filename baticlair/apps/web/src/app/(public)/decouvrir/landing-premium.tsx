import Link from "next/link";
import { CtaFixePremium, EntetePremium, PaliersCollectif } from "@/components/landing-premium";
import { PAGES_LEGALES } from "@/lib/legal";
import { PrevenirMissions, SitesDefilants } from "@/components/landing-sections";
import { SceneDevis } from "@/components/scene-devis";
import { DeclencheAuDefilement, SceneMessagerie, SceneMissions } from "@/components/landing-scenes";
import "./premium.css";

/**
 * LA LANDING (Greg, 12 décembre 2026, deuxième message : « je préférais mon autre version », « on ne comprend pas la
 * proposition de valeur », « la plus grosse proposition de valeur, c'est les achats groupés » ; RÈGLE CHANGÉE : le matin,
 * une page claire qui ouvrait sur le quantitatif). Retour à la direction « premium V3 » sombre (`premium.css`, `.mzp`),
 * avec ce que Greg a gardé de la version du matin : les VRAIES captures de l'appli (`public/landing/v4/`), les prix lus au
 * serveur et les questions données aux moteurs. Dans l'ordre :
 * 1. l'accroche : les achats groupés (« Plus on est, moins on paie. »), deux vrais écrans du groupé ;
 * 2. comment marche le groupé, en trois étapes, chacune avec son vrai écran ;
 * 3. « plus on est, moins on paie » en trois paliers (exemple fictif, jamais une économie promise) et trois garanties ;
 * 4. « Et aussi » : la liste de matériaux envoyée aux négoces, et Mon site (trois modèles réels) ;
 * 5. « Pourquoi Mobiiz ? », le dernier appel, les questions. Les prix : seulement par « Prix » du menu (page Tarifs ;
 * Greg, 12 décembre 2026, RÈGLE CHANGÉE : avant, une section « Les prix » sur la landing).
 * Interdits : faux avis, faux chiffres, logos de clients, magasins d'applications, Mission, comparaison automatique des
 * devis, « IA », économie garantie.
 */

/** Une visite comptée (tableau de bord, 24 octobre 2026) : ni cookie, ni adresse ; sans réponse, la page s'affiche. */
function compterLaVisite() {
  const api = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
  void fetch(`${api}/v1/public/visite`, { method: "POST", signal: AbortSignal.timeout(1500) }).catch(() => undefined);
}

/** Le bouton principal, partout sur la page (en haut, en bas, et fixe sur téléphone). */
export const CTA_PRINCIPAL = { bouton: "Essayer gratuitement", sous: "Gratuit pour commencer, sans carte bancaire" } as const;

/**
 * Sous « Essayer gratuitement » (en haut et à l'appel final), la seule trace des tarifs sur la landing (Greg, 12 décembre
 * 2026) : une petite ligne, jamais un montant, avec un lien vers la page Tarifs.
 */
function LigneTarifs() {
  return (
    <>
      {CTA_PRINCIPAL.sous} · <Link href="/tarifs">Voir les tarifs</Link>
    </>
  );
}

function Icone({ id, className }: { id: string; className?: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  );
}

/** Les icônes de la maquette, une fois pour toute la page. */
function Sprite() {
  return (
    <svg style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <symbol id="i-arrow" viewBox="0 0 24 24">
        <path d="M4 12h16m-7-7 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-upload" viewBox="0 0 24 24">
        <path d="M12 16V3m0 0L7 8m5-5 5 5M4 15v4a2 2 0 002 2h12a2 2 0 002-2v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-list" viewBox="0 0 24 24">
        <rect x="5" y="3" width="14" height="19" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M9 8h6M9 12h6M9 16h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </symbol>
      <symbol id="i-people" viewBox="0 0 24 24">
        <circle cx="9" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M2.5 20v-2.6A5.4 5.4 0 018 12h2a5.4 5.4 0 015.5 5.4V20M17 4a3 3 0 010 6m1.5 3c2.2.6 3 2.3 3 4.3V20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </symbol>
      <symbol id="i-person" viewBox="0 0 24 24">
        <circle cx="12" cy="7.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M4.5 20.5v-1.6A5.9 5.9 0 0110.4 13h3.2a5.9 5.9 0 015.9 5.9v1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </symbol>
      <symbol id="i-globe" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3.6 12h16.8M12 3.4c2.3 2.4 3.4 5.3 3.4 8.6s-1.1 6.2-3.4 8.6c-2.3-2.4-3.4-5.3-3.4-8.6S9.7 5.8 12 3.4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-inbox" viewBox="0 0 24 24">
        <path d="M4 5.5h16v10H8.5L4 19.5z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
        <path d="M8 9.5h8M8 12.5h5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      </symbol>
      <symbol id="i-lock" viewBox="0 0 24 24">
        <rect x="4.5" y="10.5" width="15" height="10" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 10.5V8a4 4 0 018 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </symbol>
      <symbol id="i-check" viewBox="0 0 24 24">
        <path d="M4 12l5 5L20 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </symbol>
      <symbol id="i-search" viewBox="0 0 24 24">
        <circle cx="10" cy="10" r="6.6" stroke="currentColor" strokeWidth="2" fill="none" />
        <path d="m15 15 6 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      </symbol>
      {/* Le casque de chantier, en silhouette pleine (retour de Greg, 30 octobre 2026 : l'ancien dessin prêtait à confusion) :
          la calotte, sa nervure centrale, la visière qui déborde. */}
      <symbol id="i-helmet" viewBox="0 0 32 32">
        <path d="M5 21.5C5 14.6 9.6 9.2 16 9.2s11 5.4 11 12.3z" fill="currentColor" />
        <path d="M13.2 21.5v-9.6c0-1.3 1.2-2.4 2.8-2.4s2.8 1.1 2.8 2.4v9.6" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.4" />
        <rect x="2.5" y="21.2" width="27" height="3.6" rx="1.8" fill="currentColor" />
      </symbol>
    </svg>
  );
}


/** Les questions (7), affichées ET données aux moteurs (`FAQPage`), mot pour mot. Le groupé d'abord. */
export function questionsLanding(): { q: string; r: string; lien?: { href: string; texte: string } }[] {
  return [
    {
      q: "Comment marchent les achats groupés ?",
      r: "Les artisans d'un même métier et d'un même département mettent leurs besoins ensemble, session après session. Quand ils sont assez nombreux, Mobiiz demande un prix aux négoces pour le volume total, et chacun reçoit son offre pour sa quantité, livrée sur son chantier. Sinon, ton besoin passe à la session suivante.",
    },
    {
      q: "Je suis obligé de commander ?",
      r: "Non. Ajouter un besoin n'est pas une commande : tu décides quand l'offre arrive. Les prix dépendent des offres reçues, aucune économie n'est garantie.",
    },
    {
      q: "Les autres artisans voient mon nom ?",
      r: "Non. Les artisans d'un groupé ne voient jamais le nom ni la quantité des autres, seulement le volume total, quand le groupe est assez grand. Un négoce ne voit jamais les prix d'un autre.",
    },
    {
      q: "Combien ça coûte ?",
      r: "Les achats groupés sont gratuits, comme ta liste saisie à la main et l'envoi à tes négoces, avec 3 analyses offertes. Pro ajoute la lecture de tes devis, de tes photos et de ta voix, et la mise en ligne de ton site, sans engagement. Tous les prix sont sur la page Tarifs.",
      lien: { href: "/tarifs", texte: "Voir les tarifs" },
    },
    {
      q: "Mes négoces doivent-ils s'inscrire ?",
      r: "Non. Ils reçoivent la demande par e-mail, avec la liste en PDF, et répondent avec leur devis : par e-mail ou sur une page simple, sans compte. Rien ne leur est facturé.",
    },
    {
      q: "Et Missions, c'est quoi ?",
      r: "Bientôt disponible : la mise en relation entre artisans. Tu te lances à ton compte et tu cherches des missions près de chez toi, ou ton carnet est plein et tu cherches du renfort. Mobiiz vous met en relation, vous vous arrangez entre vous, contrat et assurances compris. Laisse ton e-mail dans la section Missions : on te prévient à l'ouverture.",
    },
    {
      q: "Mon métier est-il concerné ?",
      r: "Mobiiz s'ouvre métier par métier. Si le tien n'est pas encore ouvert, ta liste saisie à la main, l'envoi à tes négoces et ton site marchent déjà. Inscris-toi : on te prévient dès qu'il ouvre en entier.",
    },
  ];
}

/** Un téléphone sans marque, avec une vraie capture de l'appli (`public/landing/v4/`). */
function Cadre({ nom, alt, classe = "", exemple = false, tailles, prioritaire = false }: { nom: string; alt: string; classe?: string; exemple?: boolean; tailles: string; prioritaire?: boolean }) {
  return (
    <figure className={`mz2-tel ${classe}`}>
      <div className="mz2-tel-ecran">
        <div className="mz2-tel-barre" aria-hidden="true">
          <span>9:41</span>
          <span className="mz2-tel-ilot" />
          <span className="mz2-tel-etat" />
        </div>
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
      {exemple ? <figcaption className="mz2-tel-exemple">Exemple</figcaption> : null}
    </figure>
  );
}

/**
 * Le haut de page, « le couteau suisse des artisans » (dossier de Greg, 12 décembre 2026) : le téléphone s'allume avec
 * le vrai écran du groupé, puis Quantitatifs, Négoces, Achats groupés et Mon site pro se déploient autour, reliés par un
 * trait jaune, et « Missions · Bientôt disponible » en dernier. CSS seul : une fois au chargement, environ 5 secondes,
 * puis fixe ; sans JavaScript comme sous « réduire les animations », l'état final.
 */
const OUTILS = [
  { cle: "c1", ico: "i-list", titre: "Quantitatifs", sous: "Devis · photo · voix", badge: "IA" },
  { cle: "c2", ico: "i-upload", titre: "Demande de\u00a0prix", sous: "Ta liste chez 5\u00a0négoces" },
  { cle: "c3", ico: "i-people", titre: "Achats groupés", sous: "Plus on est, moins on paie" },
  { cle: "c4", ico: "i-globe", titre: "Mon site pro", sous: "Ton site en ligne" },
] as const;

function HeroCouteau() {
  return (
    <DeclencheAuDefilement className="mz2-hero-visuel mz10">
      <noscript>
        <style>{".mz10 *{animation:none!important}"}</style>
      </noscript>
      <span className="mz10-halo" aria-hidden="true" />
      <svg className="mz10-liens" viewBox="0 0 560 600" preserveAspectRatio="none" aria-hidden="true">
        <ellipse className="mz10-anneau" cx="280" cy="330" rx="262" ry="250" />
        <path className="l1" d="M96 214 C104 262 140 270 188 262" />
        <path className="l2" d="M464 204 C456 252 420 262 372 256" />
        <path className="l3" d="M96 478 C104 520 140 528 192 520" />
        <path className="l4" d="M464 470 C456 514 420 522 368 516" />
      </svg>
      <Cadre nom="ecran-groupe" classe="mz10-tel" exemple prioritaire tailles="(max-width: 900px) 200px, 230px" alt="L'onglet Groupés de Mobiiz : 2 500 ardoises dans les besoins en cours, et la prochaine session du département." />
      <ul className="mz10-cartes" aria-label="Ce que tu trouves dans Mobiiz">
        {OUTILS.map((o) => (
          <li key={o.cle} className={`mz10-carte ${o.cle}`}>
            <span className="mz10-tete">
              <span className="mz10-ico">
                <Icone id={o.ico} />
              </span>
              {"badge" in o && (
                <span className="mz10-badge" aria-label="avec l'intelligence artificielle">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0l1.7 5.1L15 7l-5.3 1.9L8 14l-1.7-5.1L1 7l5.3-1.9z" /><path d="M13.2 10.5l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6z" /></svg>
                  <span aria-hidden="true">{o.badge}</span>
                </span>
              )}
            </span>
            <b>{o.titre}</b>
            <small>{o.sous}</small>
          </li>
        ))}
        <li className="mz10-missions">
          <Icone id="i-helmet" />
          <b>Missions</b>
          <em>Bientôt disponible</em>
        </li>
      </ul>
    </DeclencheAuDefilement>
  );
}

/** Le groupé en trois étapes, chacune avec son vrai écran de l'appli. */
const ETAPES = [
  { titre: "Ajoute ton besoin", texte: "Le matériau, la quantité et ta commune. Depuis ta liste de chantier ou en deux touchers.", ecran: "ecran-groupe-ajout", alt: "L'appli Mobiiz : ajouter 2 500 ardoises Espagne 1er choix au groupé, livrées à Paimpol." },
  { titre: "Le groupe se forme", texte: "À chaque session, les besoins de ton métier et de ton département partent ensemble. Les négoces chiffrent le volume total.", ecran: "ecran-groupe-fiche", alt: "L'appli Mobiiz : le besoin dans la session du groupé, la date de clôture et le nombre d'artisans inscrits." },
  { titre: "Tu reçois ton offre, tu décides", texte: "Chacun reçoit le prix pour sa quantité, livrée sur son chantier. Rien n'est commandé d'office.", ecran: "ecran-groupe", alt: "L'appli Mobiiz : l'onglet Groupés, avec ses besoins en cours et la prochaine session." },
] as const;

const GARANTIES = [
  { ico: "i-lock", titre: "Anonyme", texte: "Personne ne voit ton nom ni ta quantité." },
  { ico: "i-check", titre: "Sans engagement", texte: "Ajouter un besoin n'est pas une commande." },
  { ico: "i-people", titre: "Gratuit", texte: "Participer au groupé ne coûte rien." },
] as const;

export function LandingPremium() {
  compterLaVisite();
  const questions = questionsLanding();
  return (
    <div className="mzp">
      <Sprite />
      <EntetePremium />
      <main id="haut">
        <div className="mz2-nappes" aria-hidden="true">
          <span className="n1" />
          <span className="n2" />
          <span className="n3" />
          <span className="n4" />
        </div>

        {/* 1. L'ACCROCHE : LES ACHATS GROUPÉS */}
        <section className="mz2-hero" aria-labelledby="heroTitle">
          {/* Les reflets jaunes qui bougent (Greg, 12 décembre 2026 : « rendre dynamiques les reflets jaunes »). */}
          <div className="mz12-lueurs" aria-hidden="true">
            <span className="l1" />
            <span className="l2" />
            <span className="l3" />
          </div>
          <div className="wrap mz2-hero-grid">
            <div className="mz2-hero-copy">
              <span className="mz2-kicker">Plus on est, moins on paie</span>
              <h1 id="heroTitle">
                <span className="l1">Groupe tes achats entre artisans.</span> <span>Achète au prix des gros.</span>
              </h1>
              <p className="mz2-lead">Les artisans de ton métier et de ton département mettent leurs besoins en commun. Mobiiz demande un prix aux négoces pour tout le volume, chacun reçoit son offre et décide. Gratuit et anonyme.</p>
              <div className="hero-actions">
                <Link id="heroPrimaryCTA" className="btn btn-yellow" href="/commencer">
                  {CTA_PRINCIPAL.bouton} <Icone id="i-arrow" className="arrow" />
                </Link>
                <a className="text-link" href="#fonctionnement">
                  <span className="circle-down" aria-hidden="true">
                    ↓
                  </span>{" "}
                  Voir comment ça marche
                </a>
              </div>
              <p className="under-cta">
                <LigneTarifs />
              </p>
            </div>
            <HeroCouteau />
          </div>
        </section>

        {/* 2. COMMENT MARCHE LE GROUPÉ */}
        <section className="mz2-carte" id="fonctionnement" aria-labelledby="stepsTitle">
          <div className="wrap">
            <div className="mz11-pilier"><span className="mz11-num">1</span><span className="mz11-nom">Achats groupés</span></div>
            <h2 id="stepsTitle" className="mz2-souligne">
              Les achats groupés, comment ça marche ?
            </h2>
            <p className="mz3-exemple">Exemple : un couvreur ajoute 2 500 ardoises au groupé de son département. Le principe est le même pour chaque métier.</p>
            <ol className="mz2-etapes">
              {ETAPES.map((e, i) => (
                <li className="mz2-etape" key={e.titre}>
                  <div className="mz2-etape-texte">
                    <span className="mz2-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3>{e.titre}</h3>
                      <p>{e.texte}</p>
                    </div>
                  </div>
                  <Cadre nom={e.ecran} classe={`mz2-tel-${i + 1}`} alt={e.alt} tailles="(max-width: 900px) 150px, 264px" />
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 3. PLUS ON EST, MOINS ON PAIE */}
        <section className="mz2-collectif-wrap" id="collectif" aria-labelledby="collectiveTitle">
          <div className="wrap">
            <div className="mz2-collectif">
              <div className="mz2-collectif-texte">
                <span className="mz2-collectif-ico" aria-hidden="true">
                  <Icone id="i-people" />
                </span>
                <div>
                  <h2 id="collectiveTitle">Plus on est, moins on paie</h2>
                  <p>Seul, ta commande pèse peu. À plusieurs artisans du même métier et du même département, le volume compte face aux négoces.</p>
                  <Link id="collectifCTA" className="mz2-lien-jaune" href="/commencer">
                    Rejoindre le groupé <Icone id="i-arrow" className="arrow" />
                  </Link>
                </div>
              </div>
              <PaliersCollectif />
            </div>
            <p className="mz2-note">Exemple fictif : les prix réels dépendent des offres reçues, aucune économie n&apos;est garantie.</p>
          </div>
        </section>

        <section className="mz2-benefices-wrap" aria-label="Les règles du groupé">
          <ul className="wrap mz2-benefices">
            {GARANTIES.map((b) => (
              <li key={b.titre}>
                <Icone id={b.ico} />
                <div>
                  <h3>{b.titre}</h3>
                  <p>{b.texte}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* 4. TON DEVIS DEVIENT TA LISTE DE MATÉRIAUX */}
        <section className="mz4-section mz4-liste-section" id="liste" aria-labelledby="listeTitle">
          <div className="wrap">
            <div className="mz4-tete">
              <div className="mz11-pilier"><span className="mz11-num">2</span><span className="mz11-nom">Ta liste de matériaux</span></div>
              <h2 id="listeTitle">Ton devis devient ta liste de matériaux.</h2>
              <p>Depuis le devis de ton client, une photo ou à la voix : Mobiiz prépare ta liste, avec les quantités. Tu vérifies, tu corriges, puis elle part jusqu&apos;à 5 négoces en un envoi.</p>
            </div>
            <SceneDevis />
            <p className="mz4-legende">Exemple : un chantier d&apos;ardoise à Paimpol. La demande de prix est celle que reçoit le négoce.</p>
          </div>
        </section>

        {/* 5. TON SITE PRO */}
        <section className="mz4-section mz4-site-section" id="site" aria-labelledby="siteTitle">
          <div className="wrap mz4-site-grille">
            <div className="mz4-tete">
              <div className="mz11-pilier"><span className="mz11-num">3</span><span className="mz11-nom">Ton site pro</span></div>
              <h2 id="siteTitle">Un vrai site pour ton entreprise, fait depuis ton téléphone.</h2>
              <p>Tes chantiers en photos, tes prestations, ta zone d&apos;intervention. Choisis un modèle, mets tes couleurs. Les demandes de devis de tes clients arrivent dans Mobiiz.</p>
              <ul className="mz4-puces">
                <li>
                  <Icone id="i-check" /> Plusieurs modèles, tes couleurs
                </li>
                <li>
                  <Icone id="i-check" /> Tes chantiers, avant et après
                </li>
                <li>
                  <Icone id="i-check" /> Les demandes de tes clients dans tes messages
                </li>
              </ul>
            </div>
            <SitesDefilants />
          </div>
        </section>

        {/* 6. MISSIONS ENTRE ARTISANS : BIENTÔT */}
        <section className="mz4-section mz4-missions" id="missions" aria-labelledby="missionsTitle">
          <div className="wrap">
            <div className="mz4-missions-tete">
              <div className="mz11-pilier"><span className="mz11-num">4</span><span className="mz11-nom">Missions</span></div>
              <span className="mz4-bientot">Bientôt disponible</span>
              <h2 id="missionsTitle">Missions entre artisans</h2>
              <p>Mobiiz met en relation les artisans. Vous vous arrangez entre vous, contrat et assurances compris.</p>
            </div>
            <SceneMissions />
            <PrevenirMissions />
          </div>
        </section>

        {/* 7. TOUT ARRIVE AU MÊME ENDROIT */}
        <section className="mz4-endroit" aria-labelledby="endroitTitle">
          <div className="wrap mz4-endroit-grille">
            <div>
              <h2 id="endroitTitle">Tout arrive au même endroit.</h2>
              <p>Les demandes de tes clients, les réponses de tes négoces, les nouvelles de tes groupés : dans ta messagerie Mobiiz.</p>
            </div>
            <SceneMessagerie />
          </div>
        </section>

        {/* 8. POURQUOI MOBIIZ ? */}
        <section className="bridge" id="pourquoi" aria-labelledby="pourquoiTitle">
          <div className="wrap">
            <div className="bridge-content">
              <span className="label">Pourquoi Mobiiz ?</span>
              <h2 id="pourquoiTitle">
                Plus de volume. <span className="accent-underline">Plus de poids pour négocier.</span>
              </h2>
              <div className="histoire">
                <p>Dans le bâtiment, les volumes d&apos;achat font souvent la différence sur les prix.</p>
                <p>Avec Mobiiz, toutes les entreprises du bâtiment peuvent unir leurs forces, quelle que soit leur taille.</p>
                <p>En regroupant les besoins des professionnels d&apos;un même secteur, nous créons des volumes plus importants.</p>
                <p>Et les négoces y gagnent aussi : ces volumes leur permettent de négocier plus fort auprès de leurs propres fournisseurs, pour potentiellement proposer de meilleures conditions aux artisans.</p>
                <p>Tout le monde a intérêt à jouer collectif. Et chacun reste libre de ses achats.</p>
              </div>
              <p className="histoire-signature">Mobiiz. Plus on est, moins on paie.</p>
            </div>
          </div>
        </section>

        {/* 7. LE DERNIER APPEL */}
        <section className="final-section" id="commencer" aria-labelledby="finalTitle">
          <div className="wrap">
            <div className="final-card">
              <span className="label">Par des artisans. Pour les artisans.</span>
              <h2 id="finalTitle">
                Plus on est, <span>moins on paie.</span>
              </h2>
              <p>Inscris-toi, ajoute ton premier besoin au groupé de ton département. Ta liste de matériaux et ton site sont là aussi.</p>
              <Link id="finalPrimaryCTA" className="btn btn-yellow" href="/commencer">
                {CTA_PRINCIPAL.bouton} <Icone id="i-arrow" className="arrow" />
              </Link>
              <small>
                <LigneTarifs />
              </small>
            </div>
          </div>
        </section>

        {/* 8. LES QUESTIONS */}
        <section className="faq-section" id="questions" aria-labelledby="faqTitle">
          <div className="wrap faq-layout">
            <div>
              <span className="section-kicker smallcap">On répond sans détour</span>
              <h2 id="faqTitle">Tu te poses des questions ?</h2>
              <p className="faq-intro">Normal. Voilà l&apos;essentiel avant de te lancer.</p>
            </div>
            <div className="faq-list">
              {questions.map((x) => (
                <details key={x.q}>
                  <summary>{x.q}</summary>
                  <p>
                    {x.r}
                    {x.lien ? (
                      <>
                        {" "}
                        <Link href={x.lien.href}>{x.lien.texte}</Link>
                      </>
                    ) : null}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap">
          <div className="footer-flex">
            <a className="brand" href="#haut" aria-label="Mobiiz, retour en haut">
              {/* eslint-disable-next-line @next/next/no-img-element -- le logo de la maquette */}
              <img className="logo-nuit" src="/marque/logo-mobiiz-sombre-334.webp" alt="Mobiiz" width={129} height={34} loading="lazy" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="logo-jour" src="/marque/logo-mobiiz-clair-334.webp" alt="" aria-hidden="true" width={129} height={34} loading="lazy" />
            </a>
            <nav className="footer-links" aria-label="Liens utiles">
              {PAGES_LEGALES.map((p) => (
                <Link key={p.href} href={p.href}>
                  {p.label}
                </Link>
              ))}
              <Link href="/negoce/connexion">Accès négoce</Link>
            </nav>
          </div>
          <p className="footer-bottom" style={{ display: "block" }}>
            {/* Discrétion (Greg, 28 novembre 2026) : l'éditeur, son adresse et son immatriculation ne sont que dans les mentions légales. */}
            Mobiiz · <a href="mailto:contact@mobiiz.fr">contact@mobiiz.fr</a> · <Link href="/mentions-legales">Mentions légales</Link>
          </p>
          <div className="footer-bottom">
            <span>© Mobiiz</span>
            <span>Les matériaux, c&apos;est mieux ensemble.</span>
          </div>
        </div>
      </footer>
      <CtaFixePremium haut="heroPrimaryCTA" bas="finalPrimaryCTA" aussi={["collectifCTA"]} bouton={CTA_PRINCIPAL.bouton} />
    </div>
  );
}
