import Link from "next/link";
import { CtaFixePremium, EntetePremium, PaliersCollectif } from "@/components/landing-premium";
import { PAGES_LEGALES } from "@/lib/legal";
import { ContenuPro } from "@/components/contenu-pro";
import { ListeAnimee, PrevenirMissions, SitesDefilants } from "@/components/landing-sections";
import { CONTENU_PRO, OFFRES, PHRASE_PRIX_GARANTI, PRIX_LANCEMENT_PRO_HT, prixAnnuelDeLOffre, prixDeLOffre } from "../../../../../../packages/domain/src/groupe/tarifs";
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
 * 5. « Pourquoi Mobiiz ? », les prix, les métiers, le dernier appel, six questions.
 * Interdits : faux avis, faux chiffres, logos de clients, magasins d'applications, Mission, comparaison automatique des
 * devis, « IA », économie garantie.
 */

/** Une visite comptée (tableau de bord, 24 octobre 2026) : ni cookie, ni adresse ; sans réponse, la page s'affiche. */
function compterLaVisite() {
  const api = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
  void fetch(`${api}/v1/public/visite`, { method: "POST", signal: AbortSignal.timeout(1500) }).catch(() => undefined);
}

/** Le bouton principal, partout sur la page (en haut, dans les prix, en bas, et fixe sur téléphone). */
export const CTA_PRINCIPAL = { bouton: "Essayer gratuitement", sous: "Gratuit, sans carte bancaire." } as const;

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
      <symbol id="i-case" viewBox="0 0 24 24">
        <rect x="3" y="7.5" width="18" height="12.5" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M9 7.5V6a2 2 0 012-2h2a2 2 0 012 2v1.5M3 13h18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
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
export function questionsLanding(p: PrixLanding): { q: string; r: string }[] {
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
      r: `Les achats groupés sont gratuits, comme ta liste saisie à la main et l'envoi à tes négoces, avec 3 analyses offertes. Pro coûte ${p.mois}${p.annee ? `, ou ${p.annee}` : ""}, sans engagement. Il ajoute la lecture de tes devis, de tes photos et de ta voix, et la mise en ligne de ton site.`,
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

/** Le groupé en trois étapes, chacune avec son vrai écran de l'appli. */
const ETAPES = [
  { titre: "Ajoute ton besoin", texte: "Le matériau, la quantité et ta commune. Depuis ta liste de chantier ou en deux touchers.", ecran: "ecran-groupe-ajout", alt: "L'appli Mobiiz : ajouter 2 500 ardoises Espagne 1er choix au groupé, livrées à Paimpol." },
  { titre: "Le groupe se forme", texte: "À chaque session, les besoins de ton métier et de ton département partent ensemble. Les négoces chiffrent le volume total.", ecran: "ecran-groupe-fiche", alt: "L'appli Mobiiz : le besoin dans la session du groupé, la date de clôture et le nombre d'artisans inscrits." },
  { titre: "Tu reçois ton offre, tu décides", texte: "Chacun reçoit le prix pour sa quantité, livrée sur son chantier. Rien n'est commandé d'office.", ecran: "ecran-groupe", alt: "L'appli Mobiiz : l'onglet Groupés, avec ses besoins en cours et la prochaine session." },
] as const;

/** Les quatre pastilles de l'accroche : chacune descend à sa section. Missions n'ouvre pas au lancement. */
const PILIERS = [
  { href: "#fonctionnement", label: "Achats groupés", ico: "i-people", bientot: false },
  { href: "#liste", label: "Ta liste de matériaux", ico: "i-list", bientot: false },
  { href: "#site", label: "Ton site pro", ico: "i-globe", bientot: false },
  { href: "#missions", label: "Missions", ico: "i-case", bientot: true },
] as const;

const GARANTIES = [
  { ico: "i-lock", titre: "Anonyme", texte: "Personne ne voit ton nom ni ta quantité." },
  { ico: "i-check", titre: "Sans engagement", texte: "Ajouter un besoin n'est pas une commande." },
  { ico: "i-people", titre: "Gratuit", texte: "Participer au groupé ne coûte rien." },
] as const;

export function LandingPremium({ prix = PRIX_PAR_DEFAUT }: { prix?: PrixLanding }) {
  compterLaVisite();
  const questions = questionsLanding(prix);
  const [mois, moisDetail] = enDeux(prix.mois);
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
                {CTA_PRINCIPAL.sous} · <Link href="#prix">Voir les prix</Link>
              </p>
              <nav className="mz4-pastilles" aria-label="Ce que fait Mobiiz">
                {PILIERS.map((p) => (
                  <a key={p.href} href={p.href}>
                    <Icone id={p.ico} />
                    {p.label}
                    {p.bientot ? <span className="mz4-bientot-mini">bientôt</span> : null}
                  </a>
                ))}
              </nav>
            </div>
            <div className="mz2-hero-visuel mz3-hero-tels">
              <span className="mz2-hero-halo" aria-hidden="true" />
              <span className="mz2-bande" aria-hidden="true" />
              <Cadre nom="ecran-groupe-ajout" classe="mz3-tel-arriere" tailles="(max-width: 900px) 150px, 250px" alt="L'appli Mobiiz : ajouter 2 500 ardoises au groupé, livrées sur le chantier." />
              <Cadre nom="ecran-groupe" classe="mz3-tel-avant" exemple prioritaire tailles="(max-width: 900px) 180px, 290px" alt="L'onglet Groupés de Mobiiz : 2 500 ardoises dans les besoins en cours, et la prochaine session du département." />
            </div>
          </div>
        </section>

        {/* 2. COMMENT MARCHE LE GROUPÉ */}
        <section className="mz2-carte" id="fonctionnement" aria-labelledby="stepsTitle">
          <div className="wrap">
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
              <span className="label">Ta liste de matériaux</span>
              <h2 id="listeTitle">Ton devis devient ta liste de matériaux.</h2>
              <p>Depuis le devis de ton client, une photo ou à la voix : Mobiiz prépare ta liste, avec les quantités. Tu vérifies, tu corriges, puis elle part jusqu&apos;à 5 négoces en un envoi.</p>
            </div>
            <ListeAnimee />
            <p className="mz4-legende">Exemple : un chantier d&apos;ardoise à Paimpol. Les lignes de la liste sont celles du vrai PDF que reçoit le négoce.</p>
            <figure className="mz3-pdf mz4-pdf">
              <a
                href="/landing/v4/exemple-demande-de-prix.pdf"
                target="_blank"
                rel="noopener"
                className="mz4-pdf-lien"
                aria-label="Ouvrir l'exemple de demande de prix en PDF"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- capture statique d'un vrai PDF produit par Mobiiz */}
                <img
                  src="/landing/v4/pdf-demande-640.webp"
                  srcSet="/landing/v4/pdf-demande-640.webp 640w, /landing/v4/pdf-demande-1100.webp 1100w"
                  sizes="(max-width: 900px) 86vw, 560px"
                  alt="La demande de prix en PDF reçue par le négoce : ardoises naturelles Espagne 1er choix, 2 203 pièces ; crochets d'ardoise ; gouttière zinc, 4 longueurs de 4 m."
                  width={640}
                  height={428}
                  loading="lazy"
                  decoding="async"
                />
              </a>
              <figcaption>
                Le PDF que reçoit ton négoce · exemple.
                <a href="/landing/v4/exemple-demande-de-prix.pdf" target="_blank" rel="noopener" className="btn btn-yellow mz4-pdf-ouvrir">
                  Voir le PDF en entier
                </a>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 5. TON SITE PRO */}
        <section className="mz4-section mz4-site-section" id="site" aria-labelledby="siteTitle">
          <div className="wrap mz4-site-grille">
            <div className="mz4-tete">
              <span className="label">Ton site pro</span>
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
              <span className="mz4-bientot">Bientôt disponible</span>
              <h2 id="missionsTitle">Missions entre artisans</h2>
              <p>Mobiiz met en relation les artisans. Vous vous arrangez entre vous, contrat et assurances compris.</p>
            </div>
            <ul className="mz4-missions-cartes">
              <li>
                <Icone id="i-person" />
                <h3>Tu te lances à ton compte&nbsp;?</h3>
                <p>Trouve des missions près de chez toi.</p>
              </li>
              <li>
                <Icone id="i-people" />
                <h3>Carnet de commandes plein&nbsp;?</h3>
                <p>Trouve du renfort.</p>
              </li>
            </ul>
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
            <ul className="mz4-boite" aria-label="Exemple de messagerie Mobiiz">
              <li>
                <span className="mz4-pastille client">C</span>
                <span>
                  <b>Nouvelle demande de devis</b>
                  Réfection de toiture à Ploubazlanec
                </span>
              </li>
              <li>
                <span className="mz4-pastille negoce">
                  <Icone id="i-inbox" />
                </span>
                <span>
                  <b>Ton négoce a répondu</b>
                  Chantier Paimpol · devis en PDF
                </span>
              </li>
              <li>
                <span className="mz4-pastille groupe">
                  <Icone id="i-people" />
                </span>
                <span>
                  <b>Ton offre groupée est arrivée</b>
                  Ardoise 32 × 22 · Espagne 1er choix
                </span>
              </li>
            </ul>
          </div>
        </section>

        {/* 8. POURQUOI MOBIIZ ? */}
        <section className="bridge" id="pourquoi" aria-labelledby="pourquoiTitle">
          <div className="wrap">
            <div className="bridge-content">
              <span className="label">Pourquoi Mobiiz ?</span>
              <h2 id="pourquoiTitle">
                Les gros ont les prix des gros. <span className="accent-underline">À plusieurs, on en est un.</span>
              </h2>
              <div className="histoire">
                <p>Dans le bâtiment, on l&apos;a tous vu : un excellent tarif quand le volume suit, et des conditions très différentes pour quelques palettes. Un artisan seul pèse peu face à son négoce.</p>
                <p>Mobiiz est né de ce constat : mettre nos achats en commun, département par département, pour que chaque artisan profite du volume de tous. Des demandes claires pour les négoces, plus de poids pour les artisans.</p>
              </div>
              <p className="histoire-signature">Mobiiz. Par des artisans, pour les artisans.</p>
            </div>
          </div>
        </section>

        {/* 9. LES PRIX, lus au serveur comme sur la page Tarifs */}
        <section className="mz2-offre" id="prix" aria-labelledby="offreTitle">
          <div className="wrap">
            <h2 id="offreTitle" className="mz3-titre-prix">
              Les prix
            </h2>
            <div className="mz3-formules">
              <section className="mz2-offre-carte mz3-formule" aria-labelledby="f-gratuit">
                <span className="label">Sans carte bancaire</span>
                <h3 id="f-gratuit">Gratuit</h3>
                <p className="mz3-prix">
                  <strong>0 €</strong> sans limite de temps
                </p>
                <ul className="mz3-points">
                  {["Les achats groupés", "Ta liste saisie à la main, sans limite", "L'envoi à 5 négoces par demande", "3 analyses offertes : devis, photo ou liste", "Ton site, à construire"].map((x) => (
                    <li key={x}>
                      <Icone id="i-check" /> {x}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="mz2-offre-carte mz3-formule mz3-formule-pro" aria-labelledby="f-pro">
                <div className="mz3-pro-tete">
                  <span className="label">{prix.lancement ? "Offre de lancement" : "Sans engagement"}</span>
                  <p className="mz3-pro-cent" aria-hidden="true">
                    {CONTENU_PRO.pourcent}
                  </p>
                  <h3 id="f-pro">
                    Pro <span className="mz3-pro-titre">{CONTENU_PRO.titre}</span>
                  </h3>
                  <p className="mz3-pro-sous">{CONTENU_PRO.sousTitre}</p>
                  <p className="mz3-prix">
                    <strong>{mois}</strong> {moisDetail}
                    {prix.moisBarre ? (
                      <>
                        {" "}
                        <s aria-label={`au lieu de ${prix.moisBarre}`}>{enDeux(prix.moisBarre)[0]}</s>
                      </>
                    ) : null}
                  </p>
                  {prix.annee ? (
                    <p className="mz3-prix-an">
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
                  {prix.lancement ? <p className="mz3-garantie">{PHRASE_PRIX_GARANTI}</p> : null}
                  <Link className="btn btn-yellow" href="/commencer">
                    {CTA_PRINCIPAL.bouton} <Icone id="i-arrow" className="arrow" />
                  </Link>
                </div>
                <ContenuPro className="mz3-pro-liste" />
              </section>
            </div>
            <p className="mz3-metiers">
              <strong>Mobiiz s&apos;ouvre métier par métier.</strong> Ton métier n&apos;est pas encore ouvert ? <Link href="/commencer">Inscris-toi</Link> : on te prévient dès qu&apos;il l&apos;est. Tous les détails sur la page <Link href="/tarifs">Tarifs</Link>.
            </p>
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
              <small>{CTA_PRINCIPAL.sous}</small>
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
                  <p>{x.r}</p>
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
              <img src="/marque/logo-mobiiz-sombre.png" alt="Mobiiz" width={129} height={34} loading="lazy" />
            </a>
            <nav className="footer-links" aria-label="Liens utiles">
              <Link href="/tarifs">Tarifs</Link>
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
