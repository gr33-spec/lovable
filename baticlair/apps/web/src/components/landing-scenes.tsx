"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Deux scènes de la landing (dossier « MOBIIZ_Animations_Missions_Messagerie », Greg, 12 décembre 2026) :
 * Missions (deux cartes qui se rapprochent, un lien jaune, « Mise en relation ») et la messagerie (un téléphone, trois
 * notifications qui arrivent puis se rangent dans la vraie liste des messages). Les textes restent en HTML. Les portraits
 * des maquettes sont générés : ici, aucun visage, seulement des icônes. Une seule fois, à l'entrée dans l'écran, environ
 * 4 secondes, puis un état final fixe ; sous « réduire les animations », l'état final tout de suite.
 */

function reduit() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** L'étape de la scène : 0 avant l'entrée dans l'écran, puis chaque étape à son heure, une seule fois. */
function useEtapes(heures: readonly number[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [etape, setEtape] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const minuteries: number[] = [];
    const io = new IntersectionObserver(
      (entrees) => {
        if (!entrees.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (reduit()) {
          minuteries.push(window.setTimeout(() => setEtape(heures.length), 0));
          return;
        }
        heures.forEach((h, k) => minuteries.push(window.setTimeout(() => setEtape(k + 1), h)));
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      minuteries.forEach((m) => window.clearTimeout(m));
    };
  }, [heures]);
  return [ref, etape] as const;
}

const HEURES_MISSIONS = [100, 700, 1500, 2300, 3200] as const;

function Personne({ deux = false }: { deux?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx={deux ? 9 : 12} cy="8" r="3.6" />
      <path d={deux ? "M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6" : "M5 20.5c.7-4 3.5-6.2 7-6.2s6.3 2.2 7 6.2"} />
      {deux ? (
        <>
          <path d="M15.6 4.6a3.4 3.4 0 0 1 0 6.6" />
          <path d="M17.6 14.6c2 .6 3.4 2.4 3.9 5.4" />
        </>
      ) : null}
    </svg>
  );
}

/** Missions : « Je suis disponible » et « Besoin de renfort » se rapprochent, le lien jaune s'allume, puis « Mise en relation ». */
export function SceneMissions() {
  const [ref, etape] = useEtapes(HEURES_MISSIONS);
  return (
    <div ref={ref} className="mz9-missions" data-etape={etape}>
      <div className="mz9-plateau">
      <ul className="mz9-cartes">
        <li className="mz9-carte a">
          <span className="mz9-photo">
            <picture>
              <source type="image/avif" srcSet="/landing/missions/artisan-disponible-480.avif 480w, /landing/missions/artisan-disponible-800.avif 800w" sizes="(max-width: 900px) 45vw, 300px" />
              <img src="/landing/missions/artisan-disponible-480.webp" srcSet="/landing/missions/artisan-disponible-480.webp 480w, /landing/missions/artisan-disponible-800.webp 800w" sizes="(max-width: 900px) 45vw, 300px" alt="Un artisan en casque de chantier, souriant" width={480} height={360} loading="lazy" decoding="async" />
            </picture>
            <span className="mz9-visuel">
              <Personne />
            </span>
          </span>
          <span className="mz9-tag">Je suis disponible</span>
          <h3>Tu te lances à ton compte&nbsp;?</h3>
          <p>Trouve des missions près de chez toi.</p>
          <small>Artisan · Finistère</small>
        </li>
        <li className="mz9-carte b">
          <span className="mz9-photo">
            <picture>
              <source type="image/avif" srcSet="/landing/missions/renfort-toiture-480.avif 480w, /landing/missions/renfort-toiture-800.avif 800w" sizes="(max-width: 900px) 45vw, 300px" />
              <img src="/landing/missions/renfort-toiture-480.webp" srcSet="/landing/missions/renfort-toiture-480.webp 480w, /landing/missions/renfort-toiture-800.webp 800w" sizes="(max-width: 900px) 45vw, 300px" alt="Deux couvreurs posent la couverture d'un toit" width={480} height={360} loading="lazy" decoding="async" />
            </picture>
            <span className="mz9-visuel">
              <Personne deux />
            </span>
          </span>
          <span className="mz9-tag">Besoin de renfort</span>
          <h3>Carnet de commandes plein&nbsp;?</h3>
          <p>Trouve du renfort.</p>
          <small>Chantier de toiture</small>
        </li>
      </ul>
      <span className="mz9-trait" aria-hidden="true" />
      <span className="mz9-lien" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
          <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
        </svg>
      </span>
      </div>
      <p className="mz9-relation">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
        Mise en relation
      </p>
      <p className="mz9-exemple">Exemple illustratif.</p>
    </div>
  );
}

/** Le plus récent en haut, comme dans l'appli : la demande du client arrive d'abord (en bas), l'offre groupée en dernier. */
const MESSAGES = [
  { sorte: "groupe", titre: "Ton offre groupée est arrivée", sous: "Ardoise 32 × 22 · Espagne 1er choix", heure: "9:41" },
  { sorte: "negoce", titre: "Ton négoce a répondu", sous: "Chantier Paimpol · devis en PDF", heure: "9:40" },
  { sorte: "client", titre: "Nouvelle demande de devis", sous: "Réfection de toiture à Ploubazlanec", heure: "9:39" },
] as const;

function Pastille({ sorte }: { sorte: (typeof MESSAGES)[number]["sorte"] }) {
  return (
    <span className={`mz9-pastille ${sorte}`} aria-hidden="true">
      {sorte === "negoce" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 6.5h11v9h-11z" />
          <path d="M13.5 9.5h4l3 3.2v2.8h-7" />
          <circle cx="6.5" cy="17" r="1.8" />
          <circle cx="16.8" cy="17" r="1.8" />
        </svg>
      ) : sorte === "client" ? (
        <Personne />
      ) : (
        <Personne deux />
      )}
    </span>
  );
}

/**
 * La messagerie (Greg, 13 décembre 2026 : « une véritable présentation produit ») : un iPhone incliné en perspective sur le
 * jaune, trois notifications ivoire qui arrivent (gauche, droite, devant), flottent un instant, puis rejoignent chacune sa
 * ligne de la vraie liste ; les compteurs de non-lus montent de 0 à 3. Une fois, à l'entrée dans l'écran, environ 5 s.
 * Étapes : 1 le téléphone, 2 à 4 les notifications, 5 à 7 chacune se range, 8 état final.
 */
const HEURES_BOITE = [150, 1050, 1650, 2250, 3350, 3750, 4150, 5000] as const;
/** Dans l'ordre d'arrivée : client (gauche), négoce (droite), groupé (devant). Leur ligne : m3, m2, m1. */
const ARRIVEES = [2, 1, 0] as const;

export function SceneMessagerie() {
  const [ref, etape] = useEtapes(HEURES_BOITE);
  const notifs = useRef<(HTMLDivElement | null)[]>([]);
  const lignes = useRef<(HTMLLIElement | null)[]>([]);
  const ranges = etape >= 8 ? 3 : Math.max(0, Math.min(3, etape - 4));
  // Juste avant de se ranger, chaque notification mesure le chemin jusqu'à sa ligne (téléphone déjà posé).
  useEffect(() => {
    if (etape !== 4 || !ref.current) return;
    const scene = ref.current.getBoundingClientRect();
    ARRIVEES.forEach((ligne, k) => {
      const n = notifs.current[k];
      const l = lignes.current[ligne];
      if (!n || !l) return;
      const r = l.getBoundingClientRect();
      const cx = n.offsetLeft + n.offsetWidth / 2;
      const cy = n.offsetTop + n.offsetHeight / 2;
      n.style.setProperty("--dx", `${(r.left + r.width / 2 - scene.left - cx).toFixed(1)}px`);
      n.style.setProperty("--dy", `${(r.top + r.height / 2 - scene.top - cy).toFixed(1)}px`);
      n.style.setProperty("--s", (r.width / n.offsetWidth).toFixed(3));
    });
  }, [etape, ref]);
  const compteur = ranges > 0 ? String(ranges) : "";
  return (
    <div ref={ref} className="mz9-messagerie" data-etape={etape} data-ranges={ranges} role="img" aria-label="Exemple de messagerie Mobiiz : une demande de devis d'un client, la réponse d'un négoce et une offre groupée.">
      <div className="mz9-plan" aria-hidden="true">
        <span className="mz9-ombre" />
        <div className="mz9-tel">
          <span className="mz9-tel-b1" />
          <span className="mz9-tel-b2" />
          <span className="mz9-tel-b3" />
          <div className="mz9-tel-vitre">
            <div className="mz9-tel-haut">
              <span className="mz9-etat">
                <b>9:41</b>
                <i />
                <span className="mz9-icones">
                  <svg viewBox="0 0 18 12" width="17" height="11"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
                  <svg viewBox="0 0 16 12" width="15" height="11"><path d="M8 2.2c2.4 0 4.6.9 6.3 2.5l1.3-1.4A10.8 10.8 0 0 0 8 .3 10.8 10.8 0 0 0 .4 3.3l1.3 1.4A9 9 0 0 1 8 2.2Zm0 3.7c1.4 0 2.7.5 3.7 1.4l1.3-1.4A7.2 7.2 0 0 0 8 4a7.2 7.2 0 0 0-5 1.9l1.3 1.4c1-.9 2.3-1.4 3.7-1.4Zm0 3.6c.5 0 1 .2 1.3.5L8 11.8 6.7 10c.3-.3.8-.5 1.3-.5Z" /></svg>
                  <span className="mz9-batterie"><span /></span>
                </span>
              </span>
              <span className="mz9-appbar">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/marque/logo-mobiiz-sombre-334.webp" alt="" aria-hidden="true" width={334} height={88} className="mz9-logo" />
                <span className="mz9-cloche">
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
                  {compteur && <i key={compteur}>{compteur}</i>}
                </span>
                <span className="mz9-avatar">LG</span>
              </span>
            </div>
            <div className="mz9-ecran">
              <p className="mz9-titre">Messages</p>
              <p className="mz9-recherche">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                Rechercher
              </p>
              <p className="mz9-dossiers">
                <span className="on">Reçus{compteur && <em key={compteur}>{compteur}</em>}</span>
                <span>Envoyés</span>
                <span>Indésirables</span>
              </p>
              <ul className="mz9-liste">
                {MESSAGES.map((m, k) => (
                  <li key={m.titre} ref={(el) => { lignes.current[k] = el; }} className={`mz9-msg m${k + 1}${ranges > ARRIVEES.indexOf(k as 0 | 1 | 2) ? " range" : ""}`}>
                    <Pastille sorte={m.sorte} />
                    <span className="mz9-texte">
                      <b>{m.titre}</b>
                      <span>{m.sous}</span>
                    </span>
                    <span className="mz9-heure">
                      {m.heure}
                      <i className="mz9-point" />
                    </span>
                  </li>
                ))}
                <li className="mz9-ancien" />
                <li className="mz9-ancien" />
              </ul>
            </div>
            <div className="mz9-nav">
              <span><svg viewBox="0 0 24 24"><path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" /></svg>Accueil</span>
              <span><svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7" /></svg>Demandes</span>
              <span className="plus"><b>+</b></span>
              <span><svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="3.5" /><circle cx="17" cy="10" r="2.6" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M15.5 15c3 0 5.5 1.8 5.5 5" /></svg>Groupés</span>
              <span className="on"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z" /></svg>{compteur && <i key={compteur}>{compteur}</i>}Messages</span>
            </div>
            <span className="mz9-barre-home" />
          </div>
        </div>
      </div>
      {ARRIVEES.map((ligne, k) => {
        const m = MESSAGES[ligne];
        const etat = ranges > k ? "range" : etape >= k + 2 ? "la" : "cache";
        return (
          <div key={m.titre} ref={(el) => { notifs.current[k] = el; }} className={`mz9-notif n${k + 1}`} data-etat={etat} aria-hidden="true">
            <div className="mz9-notif-corps">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon-192.png" alt="" aria-hidden="true" width={192} height={192} className="mz9-notif-icone" />
              <span className="mz9-notif-texte">
                <span className="mz9-notif-app">Mobiiz<small>maintenant</small></span>
                <b>{m.titre}</b>
                <span>{m.sous}</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Le haut de page « couteau suisse » (Greg, 12 décembre 2026 : « qu'on ne voie l'animation qu'en scrollant ») : les
 * animations CSS de `.mz10` restent en pause jusqu'à ce que la scène entre dans l'écran (classe `vu`), puis jouent une
 * fois. Sans JavaScript, la balise `noscript` de la page montre l'état final.
 */
export function DeclencheAuDefilement({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [vu, setVu] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entrees) => {
        if (!entrees.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setVu(true);
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`${className}${vu ? " vu" : ""}`}>
      {children}
    </div>
  );
}
