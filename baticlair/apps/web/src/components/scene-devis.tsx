"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * LE DEVIS DEVIENT LA DEMANDE DE PRIX (Greg, 12 décembre 2026, 2e version : « vraiment pas top, je te fais confiance »).
 * Plus de caméra ni de zoom : tout est lisible d'emblée, à taille réelle, sur un plateau noir (comme la scène du site).
 *
 *  - Le devis du client, posé de biais à gauche (en haut sur téléphone) ; une barre de lecture jaune le parcourt, chaque
 *    ligne s'allume au surligneur, la main-d'œuvre reste grise (« sans fourniture »).
 *  - De chaque ligne lue part une pastille (« Ardoises 40×25 »…) qui traverse le plateau, passe par Mobiiz et se pose
 *    dans le tableau jaune de la vraie demande de prix ; la ligne apparaît, sa quantité monte en compteur.
 *  - « Envoyer à mes négoces » s'enfonce, trois négoces s'allument l'un après l'autre (coche qui se dessine).
 *  - Pause sur l'état final, fondu, boucle (≈ 8 s).
 *
 * Mouvements en transform et opacité seulement, courbes douces, aucun rebond. Les trajets des pastilles sont mesurés sur
 * la mise en page (téléphone et ordinateur). L'animation ne tourne qu'à l'écran ; sous « réduire les animations », l'état
 * final d'emblée. Quantités de l'exemple (Greg, 12 décembre 2026) : 2 203 ardoises ; un crochet à pointe pour 5, en boîtes
 * de 500 (4 à agrafe, 1 à pointe) ; 12 ml de gouttière = 3 longueurs de 4 m. Entreprise fictive.
 */

const DEVIS = [
  { texte: "Couverture ardoise naturelle 40×25", mesure: "80 m²", sans: false },
  { texte: "Fixation au crochet inox", mesure: "compris", sans: false },
  { texte: "Gouttière zinc demi-ronde dév. 25", mesure: "12 ml", sans: false },
  { texte: "Dépose et évacuation", mesure: "1 forfait", sans: true },
] as const;
const LISTE = [
  { nom: "Ardoises naturelles Espagne 1er choix 40×25", qte: 2203, unite: "pièces", puce: "Ardoises 40×25", de: 0 },
  { nom: "Crochets d'ardoise inox à agrafe standard, longueur 10 cm", qte: 4, unite: "boîtes de 500", puce: "Crochets à agrafe", de: 1 },
  { nom: "Crochets d'ardoise inox à pointe standard, longueur 10 cm", qte: 1, unite: "boîte de 500", puce: "Crochets à pointe", de: 1 },
  { nom: "Gouttière zinc demi-ronde dév. 25", qte: 3, unite: "longueurs de 4 m", puce: "Gouttière zinc", de: 2 },
] as const;
const NEGOCES = ["Négoce n° 1", "Négoce n° 2", "Négoce n° 3"] as const;

/* Le minutage, en millisecondes. */
const ENTREE = [0, 800] as const;
const SCAN = [700, 3300] as const;
const LIGNES_DEVIS = [1000, 1650, 2300, 2950];
const VOLS = [1250, 1900, 2050, 2550];
const VOL_MS = 760;
const COMPTEUR_MS = 560;
const ENVOYER = 3750;
const PRESSE = [4250, 4430] as const;
const NEGOCES_ON = [4650, 4900, 5150];
const FONDU = [7500, 7900] as const;
const BOUCLE = 8100;
const FINAL = 6200;
const LIGNES_ON = VOLS.map((v) => v + VOL_MS - 80);
/** Pour les tests : le numéro de l'étape (13 = les trois négoces ont reçu la demande). */
const ETAPES = [...LIGNES_DEVIS, ...LIGNES_ON, ENVOYER, PRESSE[0], ...NEGOCES_ON];

/** cubic-bezier : départ et arrivée doux, aucun rebond. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const fx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dfx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = dfx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (fx(t) - x) / d;
    }
    return ((ay * t + by) * t + cy) * t;
  };
}
const doux = bezier(0.65, 0, 0.35, 1);
const sortie = bezier(0.22, 1, 0.36, 1);
const avance = (t: number, [a, b]: readonly [number, number]) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const entre = (a: number, b: number, p: number) => a + (b - a) * p;
const milliers = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

function animationsReduites() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

type Point = { x: number; y: number };

export function SceneDevis() {
  const racine = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const trajets = useRef<{ de: Point; vers: Point; pont: Point }[] | null>(null);
  const dessiner = useRef<(t: number) => void>(() => {});

  useLayoutEffect(() => {
    const r = racine.current!, sc = scene.current!;
    const q = <T extends Element>(s: string) => sc.querySelector<T>(s)!;
    const qa = <T extends Element>(s: string) => [...sc.querySelectorAll<T>(s)];
    const devis = q<HTMLElement>(".mz8-devis");
    const scan = q<HTMLElement>(".mz8-scan");
    const lignesDevis = qa<HTMLElement>(".mz8-devis li");
    const demande = q<HTMLElement>(".mz4-feuille");
    const lignes = qa<HTMLElement>(".mz4-f-table tbody tr");
    const quantites = qa<HTMLElement>(".mz4-f-table tbody td:nth-child(2)");
    const puces = qa<HTMLElement>(".mz8-puce");
    const pont = q<HTMLElement>(".mz8-pont-marque");
    const envoyer = q<HTMLElement>(".mz4-envoyer");
    const negoces = qa<HTMLElement>(".mz4-negoces li");
    const compte = q<HTMLElement>(".mz4-compte");
    const plateau = q<HTMLElement>(".mz8-plateau");

    // Les trajets sont mesurés sur la mise en page au repos, sans les décalages d'entrée.
    const mesurer = () => {
      const base = plateau.getBoundingClientRect();
      if (!base.width) return;
      const anciens = [devis.style.transform, demande.style.transform];
      devis.style.transform = demande.style.transform = "";
      const centre = (el: Element, fx: number): Point => {
        const b = el.getBoundingClientRect();
        return { x: b.left - base.left + b.width * fx, y: b.top - base.top + b.height / 2 };
      };
      trajets.current = LISTE.map((l, j) => ({
        de: centre(lignesDevis[l.de]!.querySelector(".mz8-texte")!, 0.4),
        vers: centre(lignes[j]!.querySelector("td")!, 0.32),
        pont: centre(pont, 0.5),
      }));
      [devis.style.transform, demande.style.transform] = anciens as [string, string];
    };

    let derniereEtape = -1;
    const basculer = (el: HTMLElement, cl: string, oui: boolean) => {
      if (el.classList.contains(cl) !== oui) el.classList.toggle(cl, oui);
    };

    dessiner.current = (t: number) => {
      if (!trajets.current) mesurer();
      plateau.style.opacity = String(t < FONDU[0] ? 1 : 1 - doux(avance(t, FONDU)));
      // L'entrée : le devis se pose, la demande monte juste après.
      const e = sortie(avance(t, ENTREE));
      devis.style.opacity = String(e);
      devis.style.transform = `translateY(${entre(18, 0, e).toFixed(2)}px)`;
      const d = sortie(avance(t, [150, 950]));
      demande.style.opacity = String(d);
      demande.style.transform = `translateY(${entre(22, 0, d).toFixed(2)}px)`;
      // La barre de lecture parcourt le devis, de haut en bas.
      const s = avance(t, SCAN);
      scan.style.opacity = String(s <= 0 || s >= 1 ? 0 : Math.min(1, s * 8, (1 - s) * 8));
      scan.style.transform = `translateY(${entre(-100, 0, doux(s)).toFixed(2)}%)`;
      lignesDevis.forEach((li, i) => basculer(li, "on", t >= LIGNES_DEVIS[i]!));
      // Les pastilles volent du devis vers la demande, en passant par Mobiiz (courbe de Bézier à trois points).
      const tr = trajets.current;
      puces.forEach((p, j) => {
        const v = avance(t, [VOLS[j]!, VOLS[j]! + VOL_MS]);
        if (!tr || v <= 0 || v >= 1) {
          if (p.style.opacity !== "0") p.style.opacity = "0";
          return;
        }
        const { de, vers, pont: m } = tr[j]!;
        const k = doux(v);
        const x = (1 - k) * (1 - k) * de.x + 2 * (1 - k) * k * m.x + k * k * vers.x;
        const y = (1 - k) * (1 - k) * de.y + 2 * (1 - k) * k * m.y + k * k * vers.y;
        p.style.opacity = String(Math.min(1, v * 7, (1 - v) * 6));
        p.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${entre(1, 0.92, k).toFixed(3)})`;
      });
      basculer(pont, "on", VOLS.some((a) => t >= a + VOL_MS * 0.25 && t < a + VOL_MS * 0.75));
      // Les lignes du tableau et leurs compteurs.
      let n = 0;
      lignes.forEach((ligne, j) => {
        const on = t >= LIGNES_ON[j]!;
        basculer(ligne, "on", on);
        if (on) n++;
        const val = milliers(Math.round(LISTE[j]!.qte * sortie(avance(t, [LIGNES_ON[j]!, LIGNES_ON[j]! + COMPTEUR_MS]))));
        if (quantites[j]!.textContent !== val) quantites[j]!.textContent = val;
      });
      const txt = n ? `${n} ${n > 1 ? "articles" : "article"}` : "";
      if (compte.textContent !== txt) compte.textContent = txt;
      // L'envoi.
      basculer(envoyer, "on", t >= ENVOYER);
      basculer(envoyer, "presse", t >= PRESSE[0] && t < PRESSE[1]);
      negoces.forEach((li, k) => basculer(li, "on", t >= NEGOCES_ON[k]!));
      const etape = ETAPES.filter((x) => t >= x).length;
      if (etape !== derniereEtape) {
        derniereEtape = etape;
        r.dataset.etape = String(etape);
      }
    };

    const ro = new ResizeObserver(() => {
      trajets.current = null;
    });
    ro.observe(plateau);
    dessiner.current(FINAL);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const r = racine.current!;
    if (animationsReduites() || typeof IntersectionObserver === "undefined") return;
    let image = 0, debut = 0;
    const tourne = (now: number) => {
      if (!debut) debut = now;
      dessiner.current((now - debut) % BOUCLE);
      image = requestAnimationFrame(tourne);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !image) {
          debut = 0;
          image = requestAnimationFrame(tourne);
        } else if (!e?.isIntersecting && image) {
          cancelAnimationFrame(image);
          image = 0;
        }
      },
      { threshold: 0.25 },
    );
    io.observe(r);
    return () => {
      io.disconnect();
      if (image) cancelAnimationFrame(image);
    };
  }, []);

  return (
    <div
      ref={racine}
      className="mz4-liste-anim"
      data-etape="13"
      role="img"
      aria-label="Exemple : le devis d'un chantier d'ardoise à Paimpol devient une demande de prix (2 203 ardoises, 4 boîtes de 500 crochets à agrafe, 1 boîte de 500 crochets à pointe, 3 longueurs de 4 m de gouttière zinc), envoyée à trois négoces."
    >
      <div ref={scene} className="mz8-scene" aria-hidden="true">
        <div className="mz8-lueur" />
        <div className="mz8-plateau">
          <div className="mz8-devis">
            <div className="mz8-devis-tete">
              <span className="mz8-pdf">PDF</span>
              <span>
                <b>Devis client</b>
                Chantier à Paimpol · exemple
              </span>
            </div>
            <ol>
              {DEVIS.map((l) => (
                <li key={l.texte} className={`on${l.sans ? " sans" : ""}`}>
                  <span className="mz8-texte">{l.texte}</span>
                  <span className="mz8-mesure">{l.sans ? "sans fourniture" : l.mesure}</span>
                </li>
              ))}
            </ol>
            <span className="mz8-scan" />
          </div>

          <div className="mz8-pont">
            <span className="mz8-pont-ligne" />
            <span className="mz8-pont-marque">
              <i />
              Mobiiz
            </span>
            <span className="mz8-pont-ligne" />
          </div>

          <div className="mz4-feuille on">
            <div className="mz8-f-tete">
              <span className="mz8-f-logo">GC</span>
              <span className="mz8-f-qui">
                <b>Le Goff Couverture</b>
                Paimpol · 06 12 34 56 78
              </span>
              <span className="mz8-f-titre">
                <b>Demande de prix — Matériaux</b>
                Chantier Paimpol (22500)
              </span>
            </div>
            <div className="mz8-f-bref">
              <small>Le chantier en bref</small>
              Couverture en ardoises, 80 m², rampant 5,5 m, pente 45°.
            </div>
            <div className="mz8-f-h">
              <b>1. Fournitures à chiffrer</b>
              <span className="mz4-compte">4 articles</span>
            </div>
            <table className="mz4-f-table">
              <thead>
                <tr>
                  <th>Désignation</th>
                  <th>Quantité</th>
                  <th>Unité</th>
                </tr>
              </thead>
              <tbody>
                {LISTE.map((l) => (
                  <tr key={l.nom} className="on">
                    <td>{l.nom}</td>
                    <td className="mz4-qte">{milliers(l.qte)}</td>
                    <td>{l.unite}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mz8-envoi">
              <span className="mz4-envoyer on">Envoyer à mes négoces</span>
              <ul className="mz4-negoces">
                {NEGOCES.map((n) => (
                  <li key={n} className="on">
                    <span className="mz4-coche">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 5 5 9-10" pathLength={1} />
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

          {LISTE.map((l) => (
            <span key={l.nom} className="mz8-puce">
              {l.puce}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
