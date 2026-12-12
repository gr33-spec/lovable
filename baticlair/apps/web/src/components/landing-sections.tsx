"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * LES TROIS PILIERS QUI BOUGENT (Greg, 12 décembre 2026, refonte ciblée de la landing) : la liste de matériaux tirée d'un
 * devis, le site pro sur un ordinateur et un téléphone, et le « Préviens-moi » de Missions (bientôt disponible).
 *
 * Règles communes : une animation ne part qu'à l'écran et se met en pause dès qu'elle en sort (`useALEcran`) ; sous
 * « réduire les animations », l'état final d'emblée, sans minuterie. Rien de vidéo, rien d'extérieur : HTML, CSS et les
 * vraies captures de `public/landing/v5/`. Les styles sont dans `app/(public)/decouvrir/premium.css` (`.mz4-…`).
 */

function animationsReduites() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Vrai tant que l'élément est (au moins un peu) à l'écran. */
function useALEcran<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* 1. TON DEVIS DEVIENT TA LISTE                                                                                        */
/* ------------------------------------------------------------------------------------------------------------------ */

/**
 * LE DEVIS DEVIENT LA DEMANDE DE PRIX, EN UNE SCÈNE (Greg, 12 décembre 2026 : « le PDF entre dans l'animation ») : le devis
 * du client s'allume ligne à ligne, la vraie demande de prix Mobiiz (même en-tête, même « Le chantier en bref », même
 * tableau jaune que le PDF reçu par le négoce) se construit en GROS PLAN sur son tableau, puis se montre en entier, et part
 * chez trois négoces. Quantités de l'exemple corrigées par Greg : 2 203 ardoises, un crochet à pointe pour 5 (environ 441
 * à pointe, 1 762 à agrafe), en boîtes de 500 ; 12 ml de gouttière font 3 longueurs de 4 m. La ligne de main-d'œuvre ne
 * donne rien à commander : elle s'allume en gris. Entreprise fictive.
 */
const DEVIS = [
  { texte: "Couverture ardoise naturelle 40×25", mesure: "80 m²", donne: [0] },
  { texte: "Fixation au crochet inox", mesure: "compris", donne: [1, 2] },
  { texte: "Gouttière zinc demi-ronde dév. 25", mesure: "12 ml", donne: [3] },
  { texte: "Dépose et évacuation", mesure: "1 forfait", donne: [] },
] as const;
const LISTE = [
  { nom: "Ardoises naturelles Espagne 1er choix 40×25", qte: "2 203", unite: "pièces" },
  { nom: "Crochets d'ardoise inox à agrafe standard, longueur 10 cm", qte: "4", unite: "boîtes de 500" },
  { nom: "Crochets d'ardoise inox à pointe standard, longueur 10 cm", qte: "1", unite: "boîte de 500" },
  { nom: "Gouttière zinc demi-ronde dév. 25", qte: "3", unite: "longueurs de 4 m" },
] as const;
const NEGOCES = ["Négoce n° 1", "Négoce n° 2", "Négoce n° 3"] as const;

/**
 * Le déroulé, environ 10 s, en boucle : le devis arrive (1) ; ses lignes s'allument et, à chacune, sa ligne du tableau
 * apparaît dans la demande de prix vue en gros plan (2 à 8) ; dézoom sur la page entière (9) ; « Envoyer à mes négoces »
 * (10) ; trois négoces reçoivent la demande (11 à 13).
 */
const ETAPES_LISTE: readonly [number, number][] = [
  [0, 0],
  [250, 1],
  [900, 2],
  [1400, 3],
  [2000, 4],
  [2500, 5],
  [3100, 6],
  [3600, 7],
  [4200, 8],
  [5000, 9],
  [6900, 10],
  [7400, 11],
  [7800, 12],
  [8200, 13],
];
const DUREE_LISTE = 10400;
const FIN_LISTE = 13;
const DEZOOM = 9;
const ENVOI = 10;

/** Quand la ligne `i` du devis s'allume, et quand la ligne `j` du tableau apparaît. */
const ALLUME_DEVIS = [2, 4, 6, 8];
const ALLUME_LISTE = [3, 5, 5, 7];

export function ListeAnimee() {
  const [ref, aLEcran] = useALEcran<HTMLDivElement>();
  const [etapeEnCours, setEtape] = useState(FIN_LISTE);
  const anime = aLEcran && !animationsReduites();
  const etape = anime ? etapeEnCours : FIN_LISTE;
  const nbAffiches = LISTE.filter((_, j) => etape >= ALLUME_LISTE[j]!).length;
  useEffect(() => {
    if (!anime) return;
    let minuteries: number[] = [];
    const tour = () => {
      minuteries = ETAPES_LISTE.map(([t, e]) => window.setTimeout(() => setEtape(e), t));
      minuteries.push(window.setTimeout(tour, DUREE_LISTE));
    };
    tour();
    return () => minuteries.forEach((m) => window.clearTimeout(m));
  }, [anime]);
  return (
    <div
      ref={ref}
      className="mz4-liste-anim"
      data-etape={etape}
      role="img"
      aria-label="Exemple : le devis d'un chantier d'ardoise à Paimpol devient une demande de prix (2 203 ardoises, 4 boîtes de 500 crochets à agrafe, 1 boîte de 500 crochets à pointe, 3 longueurs de 4 m de gouttière zinc), envoyée à trois négoces."
    >
      <div className={`mz4-devis${etape >= 1 ? " on" : ""}`}>
        <div className="mz4-devis-tete">
          <span className="mz4-devis-pdf">PDF</span>
          <div>
            <strong>Devis client</strong>
            <span>Chantier à Paimpol · exemple</span>
          </div>
        </div>
        <ol className="mz4-devis-lignes">
          {DEVIS.map((l, i) => (
            <li key={l.texte} className={`${etape >= ALLUME_DEVIS[i]! ? "on" : ""}${l.donne.length ? "" : " sans"}`}>
              <span className="mz4-surligne">{l.texte}</span>
              <span className="mz4-mesure">{l.mesure}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mz4-fleche">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </div>
      <div className="mz4-demande">
        <div className="mz4-demande-barre">
          <span>Demande de prix · PDF</span>
          {/* Le compteur suit les lignes vraiment affichées (Greg, 12 décembre 2026 : jamais « 0 articles » sous 4 lignes). */}
          {nbAffiches > 0 ? <span className="mz4-compte">{nbAffiches} {nbAffiches > 1 ? "articles" : "article"}</span> : null}
        </div>
        <div className="mz4-cadre">
          <div className={`mz4-feuille${etape >= 2 ? " on" : ""}${etape >= DEZOOM ? " entiere" : ""}`}>
            <div className="mz4-f-tete">
              <div>
                <span className="mz4-f-logo">GC</span>
                <b>Le Goff Couverture</b>
                <small>Paimpol · 06 12 34 56 78</small>
              </div>
              <div className="mz4-f-titre">
                <b>Demande de prix — Matériaux</b>
                <small>Chantier Paimpol (22500)</small>
                <small>Réf. CH-378884</small>
              </div>
            </div>
            <p className="mz4-f-chantier">
              <small>Chantier</small>
              Livraison sur chantier à Paimpol (22500). Merci d&apos;indiquer le prix de la livraison sur une ligne séparée.
            </p>
            <div className="mz4-f-bref">
              <small>Le chantier en bref</small>
              Couverture en ardoises, 80 m², rampant 5,5 m, pente 45°.
            </div>
            <b className="mz4-f-h">1. Fournitures à chiffrer</b>
            <table className="mz4-f-table">
              <thead>
                <tr>
                  <th>Désignation</th>
                  <th>Quantité</th>
                  <th>Unité</th>
                </tr>
              </thead>
              <tbody>
                {LISTE.map((l, j) => (
                  <tr key={l.nom} className={etape >= ALLUME_LISTE[j]! ? "on" : ""}>
                    <td>{l.nom}</td>
                    <td className="mz4-qte">{l.qte}</td>
                    <td>{l.unite}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <span className={`mz4-envoyer${etape >= ENVOI ? " on" : ""}`}>Envoyer à mes négoces</span>
        <ul className="mz4-negoces">
          {NEGOCES.map((n, k) => (
            <li key={n} className={etape >= ENVOI + 1 + k ? "on" : ""}>
              <span className="mz4-coche">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12 5 5 9-10" />
                </svg>
              </span>
              <span>
                <b>{n}</b>
                Demande reçue
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* 2. TON SITE PRO                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------------ */

/** Cinq vrais modèles de Mon site, avec une entreprise de démonstration (captures de l'app, `public/landing/v5/`). */
export const MODELES_LANDING = [
  { id: "horizon", nom: "Horizon" },
  { id: "heritage", nom: "Héritage" },
  { id: "atelier", nom: "Original" },
  { id: "impact", nom: "Impact" },
  { id: "relief", nom: "Relief" },
] as const;
const PAS_SITE = 3000;
/** La notification « Nouvelle demande de devis » arrive sur le téléphone pendant ces modèles-là. */
const NOTIF_SUR = new Set([1, 3]);

export function SitesDefilants() {
  const [ref, aLEcran] = useALEcran<HTMLDivElement>();
  const [i, setI] = useState(0);
  const [notifPour, setNotifPour] = useState(-1);
  const notif = notifPour === i;
  const [arret, setArret] = useState(false);
  useEffect(() => {
    if (!aLEcran || arret || animationsReduites()) return;
    const m = window.setInterval(() => setI((x) => (x + 1) % MODELES_LANDING.length), PAS_SITE);
    return () => window.clearInterval(m);
  }, [aLEcran, arret]);
  useEffect(() => {
    if (!NOTIF_SUR.has(i) || animationsReduites()) return;
    const t = window.setTimeout(() => setNotifPour(i), 700);
    return () => window.clearTimeout(t);
  }, [i]);
  return (
    <div ref={ref} className="mz4-sites">
      <div className="mz4-ecrans">
        <figure className="mz4-ordi">
          <div className="mz4-ordi-cadre">
            <div className="mz4-ordi-barre" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div className="mz4-ordi-ecran">
              {MODELES_LANDING.map((m, k) => (
                // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
                <img
                  key={m.id}
                  className={k === i ? "on" : ""}
                  src={`/landing/v5/site-${m.id}-ordi-640.webp`}
                  srcSet={`/landing/v5/site-${m.id}-ordi-640.webp 640w, /landing/v5/site-${m.id}-ordi-1100.webp 1100w`}
                  sizes="(max-width: 900px) 86vw, 640px"
                  alt={k === i ? `Exemple : le site d'une entreprise de couverture, modèle ${m.nom}, sur ordinateur.` : ""}
                  aria-hidden={k === i ? undefined : true}
                  width={640}
                  height={400}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </div>
          <div className="mz4-ordi-pied" aria-hidden="true" />
        </figure>
        <figure className="mz4-tel">
          <div className="mz4-tel-ecran">
            {MODELES_LANDING.map((m, k) => (
              // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
              <img
                key={m.id}
                className={k === i ? "on" : ""}
                src={`/landing/v5/site-${m.id}-tel-240.webp`}
                srcSet={`/landing/v5/site-${m.id}-tel-240.webp 240w, /landing/v5/site-${m.id}-tel-420.webp 420w`}
                sizes="(max-width: 900px) 120px, 200px"
                alt={k === i ? `Le même site, modèle ${m.nom}, sur téléphone.` : ""}
                aria-hidden={k === i ? undefined : true}
                width={240}
                height={519}
                loading="lazy"
                decoding="async"
              />
            ))}
            <div className={`mz4-notif${notif ? " on" : ""}`} aria-hidden="true">
              <span className="mz4-notif-ico">M</span>
              <span>
                <b>Nouvelle demande de devis</b>
                Réfection de toiture à Ploubazlanec
              </span>
            </div>
          </div>
        </figure>
      </div>
      <div className="mz4-modele">
        Modèle <b>{MODELES_LANDING[i]!.nom}</b>
        <span className="mz4-points">
          {MODELES_LANDING.map((m, k) => (
            <button
              key={m.id}
              type="button"
              className={k === i ? "on" : ""}
              aria-label={`Voir le modèle ${m.nom}`}
              aria-pressed={k === i}
              onClick={() => {
                setArret(true);
                setI(k);
              }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* 3. MISSIONS : « PRÉVIENS-MOI »                                                                                       */
/* ------------------------------------------------------------------------------------------------------------------ */

/**
 * Missions n'ouvre pas au lancement (Greg, 12 décembre 2026) : « Préviens-moi » inscrit l'e-mail sur la liste d'attente,
 * comme pour un métier pas encore ouvert (`POST /v1/public/liste-attente`, « métier » `missions`, case cochée par le
 * visiteur). Rien d'autre : ni compte, ni département obligatoire.
 */
export function PrevenirMissions() {
  const [ouvert, setOuvert] = useState(false);
  const [email, setEmail] = useState("");
  const [etat, setEtat] = useState<"saisie" | "envoi" | "fait" | "erreur" | "email">("saisie");
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ouvert) champ.current?.focus();
  }, [ouvert]);
  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setEtat("email");
    setEtat("envoi");
    try {
      const r = await fetch("/v1/public/liste-attente", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), metier: "missions", source: "landing-missions", consentement: true }),
      });
      setEtat(r.ok ? "fait" : "erreur");
    } catch {
      setEtat("erreur");
    }
  }
  if (etat === "fait")
    return (
      <p className="mz4-prevenir-fait" role="status">
        C&apos;est noté. On t&apos;écrit dès que Missions ouvre.
      </p>
    );
  if (!ouvert)
    return (
      <button type="button" className="btn btn-outline mz4-prevenir-btn" onClick={() => setOuvert(true)}>
        Préviens-moi
      </button>
    );
  return (
    <form className="mz4-prevenir" onSubmit={envoyer} noValidate>
      <label htmlFor="email-missions">Ton e-mail, pour être prévenu de l&apos;ouverture</label>
      <div className="mz4-prevenir-ligne">
        <input
          ref={champ}
          id="email-missions"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (etat === "email" || etat === "erreur") setEtat("saisie");
          }}
          aria-invalid={etat === "email" || undefined}
          aria-describedby={etat === "email" || etat === "erreur" ? "email-missions-erreur" : undefined}
        />
        <button type="submit" className="btn btn-yellow" disabled={etat === "envoi"}>
          {etat === "envoi" ? "Envoi…" : "Me prévenir"}
        </button>
      </div>
      {etat === "email" ? (
        <p id="email-missions-erreur" className="mz4-prevenir-erreur">
          Vérifie ton adresse e-mail.
        </p>
      ) : etat === "erreur" ? (
        <p id="email-missions-erreur" className="mz4-prevenir-erreur">
          Ça n&apos;est pas passé. Réessaie dans un instant.
        </p>
      ) : null}
      <p className="mz4-prevenir-note">
        Ton e-mail sert uniquement à te prévenir de l&apos;ouverture.{" "}
        <Link href="/confidentialite">Confidentialité</Link>
      </p>
    </form>
  );
}
