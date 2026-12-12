"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * LE DEVIS DEVIENT LA DEMANDE DE PRIX, FILMÉ EN UN SEUL PLAN (Greg, 12 décembre 2026 : « la base est bonne, pas assez pro,
 * surtout le zoom »). Une CAMÉRA continue survole un petit monde en HTML (le devis, la vraie demande de prix Mobiiz, le
 * bouton d'envoi et trois négoces) : jamais de saut, uniquement des transform et des opacités pilotés image par image.
 *
 *  - Plan 1 (0 → 2,4 s) : le devis entre en léger travelling, un peu de perspective qui se redresse ; ses lignes
 *    s'allument au surligneur, la main-d'œuvre reste grise.
 *  - Plan 2 (2,4 → 6,5 s) : la caméra glisse vers la demande de prix, en gros plan sur le tableau jaune, et DESCEND avec
 *    chaque ligne qui s'écrit (désignation en fondu, quantité en compteur).
 *  - Plan 3 (6,5 → 8 s) : dézoom lent sur la page entière, la mise au point se fait, la page se pose avec son ombre.
 *  - Plan 4 (8 → 10 s) : « Envoyer à mes négoces » s'enfonce, trois miniatures partent vers les négoces, qui s'allument ;
 *    pause sur l'état final, fondu, boucle.
 *
 * Tout est mesuré dans le monde (offsetLeft / offsetTop, que les transform ne changent pas), la caméra cadre des boîtes :
 * la même scène marche sur ordinateur (monde en ligne) et sur téléphone (monde en colonne). Le texte reste du HTML : net à
 * chaque échelle. L'animation ne tourne qu'à l'écran ; sous « réduire les animations », l'état final d'emblée. Quantités
 * de l'exemple (Greg, 12 décembre 2026) : 2 203 ardoises ; un crochet à pointe pour 5 (environ 441 à pointe, 1 762 à
 * agrafe), en boîtes de 500 ; 12 ml de gouttière = 3 longueurs de 4 m. Entreprise fictive.
 */

const DEVIS = [
  { texte: "Couverture ardoise naturelle 40×25", mesure: "80 m²", sans: false },
  { texte: "Fixation au crochet inox", mesure: "compris", sans: false },
  { texte: "Gouttière zinc demi-ronde dév. 25", mesure: "12 ml", sans: false },
  { texte: "Dépose et évacuation", mesure: "1 forfait", sans: true },
] as const;
const LISTE = [
  { nom: "Ardoises naturelles Espagne 1er choix 40×25", qte: 2203, unite: "pièces" },
  { nom: "Crochets d'ardoise inox à agrafe standard, longueur 10 cm", qte: 4, unite: "boîtes de 500" },
  { nom: "Crochets d'ardoise inox à pointe standard, longueur 10 cm", qte: 1, unite: "boîte de 500" },
  { nom: "Gouttière zinc demi-ronde dév. 25", qte: 3, unite: "longueurs de 4 m" },
] as const;
const NEGOCES = ["Négoce n° 1", "Négoce n° 2", "Négoce n° 3"] as const;

/* Le minutage, en millisecondes. */
const DEVIS_ENTRE = [0, 1100] as const;
const LIGNES_DEVIS = [700, 1150, 1600, 2050];
const VERS_FEUILLE = [2400, 3250] as const;
const FEUILLE_PARAIT = 2400;
const LIGNES = [3350, 4100, 4850, 5600];
const COMPTEUR_MS = 520;
const DEZOOM = [6500, 8000] as const;
const NET = [6500, 7500] as const;
const PRESSE = [8150, 8330] as const;
const MINIS = [8450, 8700, 8950];
const VOL_MS = 720;
const FONDU = [11300, 11750] as const;
const BOUCLE = 11950;
const FINAL = 10800;
/** Pour les tests : le numéro de l'étape (13 = les trois négoces ont reçu la demande). */
const ETAPES = [200, ...LIGNES_DEVIS, FEUILLE_PARAIT, ...LIGNES, DEZOOM[0], PRESSE[0], MINIS[2]! + VOL_MS - 60];

/** cubic-bezier(.65,0,.35,1) : départ et arrivée doux, aucun rebond. */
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
const milliers = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

type Boite = { x: number; y: number; w: number; h: number };
type Plan = { cx: number; cy: number; s: number };

/** La boîte d'un élément dans les coordonnées du monde (sans tenir compte des transform). */
function boite(el: HTMLElement | null, monde: HTMLElement): Boite {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== monde) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0 };
}
const union = (a: Boite, b: Boite): Boite => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

function animationsReduites() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function SceneDevis() {
  const racine = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const monde = useRef<HTMLDivElement>(null);
  const plans = useRef<{ devis: Plan; lignes: Plan[]; feuille: Plan; fin: Plan; minis: { dx: number; dy: number }[] } | null>(null);
  const dessiner = useRef<(t: number) => void>(() => {});

  useLayoutEffect(() => {
    const r = racine.current!, sc = scene.current!, m = monde.current!;
    const q = <T extends Element>(s: string) => m.querySelector<T>(s)!;
    const qa = <T extends Element>(s: string) => [...m.querySelectorAll<T>(s)];
    const devis = q<HTMLElement>(".mz5-devis");
    const feuille = q<HTMLElement>(".mz4-feuille");
    const ombre = q<HTMLElement>(".mz5-ombre");
    const table = q<HTMLElement>(".mz4-f-table");
    const lignesDevis = qa<HTMLElement>(".mz4-devis-lignes li");
    const lignes = qa<HTMLElement>(".mz4-f-table tbody tr");
    const quantites = qa<HTMLElement>(".mz4-f-table tbody td:nth-child(2)");
    const envoyer = q<HTMLElement>(".mz4-envoyer");
    const negoces = qa<HTMLElement>(".mz4-negoces li");
    const minis = qa<HTMLElement>(".mz5-mini");
    const compte = r.querySelector<HTMLElement>(".mz4-compte")!;

    const mesurer = () => {
      const W = sc.clientWidth, H = sc.clientHeight;
      if (!W || !H) return;
      const cadre = (b: Boite, marge: number): Plan => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2, s: Math.min(W / (b.w + 2 * marge), H / (b.h + 2 * marge)) });
      const bFeuille = boite(feuille, m);
      const bFin = union(bFeuille, boite(q<HTMLElement>(".mz5-envoi"), m));
      const fin = cadre(bFin, 26);
      const bTable = boite(table, m);
      // Gros plan : 1,8 fois la page entière, sans jamais couper la largeur du tableau.
      const sGros = Math.min(fin.s * 1.8, W / (bTable.w + 28));
      const lignesPlans = lignes.map((tr) => {
        const b = boite(tr, m);
        return { cx: bTable.x + bTable.w / 2, cy: b.y + b.h / 2, s: sGros };
      });
      const bDevis = boite(devis, m);
      const pDevis = cadre(bDevis, Math.max(24, bDevis.w * 0.07));
      // Les miniatures sortent du bord de la page le plus proche de leur négoce, jamais du milieu du texte.
      const bord = (x: number, y: number) => ({ x: Math.min(Math.max(x, bFeuille.x + 30), bFeuille.x + bFeuille.w - 30), y: Math.min(Math.max(y, bFeuille.y + 40), bFeuille.y + bFeuille.h - 40) });
      plans.current = {
        devis: { ...pDevis, s: Math.min(pDevis.s, fin.s * 1.9) },
        lignes: lignesPlans,
        feuille: fin,
        fin,
        minis: negoces.map((li) => {
          const b = boite(li, m);
          const cible = { x: b.x + 26, y: b.y + b.h / 2 };
          const depart = bord(cible.x, cible.y);
          return { dx: depart.x - cible.x, dy: depart.y - cible.y };
        }),
      };
      minis.forEach((mi, k) => {
        const b = boite(negoces[k]!, m);
        mi.style.left = `${b.x + 26 - 23}px`;
        mi.style.top = `${b.y + b.h / 2 - 30}px`;
      });
    };

    let derniereEtape = -1;
    const basculer = (el: HTMLElement, cl: string, oui: boolean) => {
      if (el.classList.contains(cl) !== oui) el.classList.toggle(cl, oui);
    };
    const camera = (t: number): Plan => {
      const p = plans.current!;
      // Plan 1 : une poussée lente sur le devis.
      const pousse = { ...p.devis, s: p.devis.s * entre(0.94, 1, doux(avance(t, [0, 2400]))) };
      if (t < VERS_FEUILLE[0]) return pousse;
      const segments: [number, number, Plan, Plan][] = [[VERS_FEUILLE[0], VERS_FEUILLE[1], pousse, p.lignes[0]!]];
      for (let j = 1; j < LIGNES.length; j++) segments.push([LIGNES[j]! - 560, LIGNES[j]! - 40, p.lignes[j - 1]!, p.lignes[j]!]);
      segments.push([DEZOOM[0], DEZOOM[1], p.lignes[LIGNES.length - 1]!, p.fin]);
      let courant = p.fin;
      for (const [a, b, de, vers] of segments) {
        if (t < a) {
          courant = de;
          break;
        }
        if (t <= b) {
          const e = doux(avance(t, [a, b]));
          // Le zoom se fait en échelle logarithmique : un mouvement de caméra régulier à l'œil.
          return { cx: entre(de.cx, vers.cx, e), cy: entre(de.cy, vers.cy, e), s: Math.exp(entre(Math.log(de.s), Math.log(vers.s), e)) };
        }
        courant = vers;
      }
      return courant;
    };

    dessiner.current = (t: number) => {
      if (!plans.current) mesurer();
      if (!plans.current) return;
      const W = sc.clientWidth, H = sc.clientHeight;
      const c = camera(t);
      m.style.transform = `translate(${W / 2}px, ${H / 2}px) scale(${c.s}) translate(${-c.cx}px, ${-c.cy}px)`;
      m.style.opacity = String(t < FONDU[0] ? 1 : 1 - doux(avance(t, FONDU)));
      // Plan 1 : le devis entre.
      const d = doux(avance(t, DEVIS_ENTRE));
      // Le devis s'efface pendant le dézoom : jamais un bout coupé au bord du cadre final.
      devis.style.opacity = String(sortie(avance(t, [0, 650])) * (1 - doux(avance(t, [DEZOOM[0], DEZOOM[0] + 900]))));
      devis.style.transform = `perspective(900px) translateX(${entre(-46, 0, d)}px) rotateY(${entre(9, 0, d)}deg) rotateZ(-1.2deg)`;
      lignesDevis.forEach((li, i) => basculer(li, "on", t >= LIGNES_DEVIS[i]!));
      // Plan 2 : la feuille et ses lignes.
      basculer(feuille, "on", t >= FEUILLE_PARAIT);
      basculer(feuille, "entiere", t >= DEZOOM[0]);
      let n = 0;
      lignes.forEach((tr, j) => {
        const on = t >= LIGNES[j]!;
        basculer(tr, "on", on);
        if (on) n++;
        const p = sortie(avance(t, [LIGNES[j]!, LIGNES[j]! + COMPTEUR_MS]));
        const v = milliers(Math.round(LISTE[j]!.qte * p));
        if (quantites[j]!.textContent !== v) quantites[j]!.textContent = v;
      });
      const txt = n ? `${n} ${n > 1 ? "articles" : "article"}` : "";
      if (compte.textContent !== txt) compte.textContent = txt;
      // Plan 3 : la mise au point, la page se pose.
      const net = avance(t, NET);
      feuille.style.filter = t >= NET[0] && net < 1 ? `blur(${(1.6 * (1 - doux(net))).toFixed(2)}px)` : "";
      const pose = doux(avance(t, DEZOOM));
      ombre.style.opacity = String(entre(0.35, 1, pose));
      ombre.style.transform = `translateY(${entre(6, 22, pose)}px) scale(${entre(0.96, 1, pose)})`;
      // Plan 4 : l'envoi.
      basculer(envoyer, "on", t >= DEZOOM[1]);
      basculer(envoyer, "presse", t >= PRESSE[0] && t < PRESSE[1]);
      negoces.forEach((li, k) => basculer(li, "on", t >= MINIS[k]! + VOL_MS - 60));
      minis.forEach((mi, k) => {
        const a = MINIS[k]!;
        const v = avance(t, [a, a + VOL_MS]);
        const { dx, dy } = plans.current!.minis[k]!;
        const e = doux(v);
        mi.style.opacity = String(v <= 0 || v >= 1 ? 0 : Math.min(1, v * 6) * (v > 0.82 ? (1 - v) / 0.18 : 1));
        mi.style.transform = `translate(${entre(dx, 0, e)}px, ${entre(dy, 0, e) - Math.sin(e * Math.PI) * 30}px) scale(${entre(1.15, 0.5, e)})`;
      });
      const etape = ETAPES.filter((x) => t >= x).length;
      if (etape !== derniereEtape) {
        derniereEtape = etape;
        r.dataset.etape = String(etape);
      }
    };

    const ro = new ResizeObserver(() => {
      plans.current = null;
      mesurer();
    });
    ro.observe(sc);
    ro.observe(m);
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
          r.classList.add("anime");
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
      <div className="mz4-demande-barre" aria-hidden="true">
        <span>Du devis à la demande de prix</span>
        <span className="mz4-compte">4 articles</span>
      </div>
      <div ref={scene} className="mz5-scene" aria-hidden="true">
        <div ref={monde} className="mz5-monde">
          <div className="mz5-devis mz4-devis on">
            <div className="mz4-devis-tete">
              <span className="mz4-devis-pdf">PDF</span>
              <div>
                <strong>Devis client</strong>
                <span>Chantier à Paimpol · exemple</span>
              </div>
            </div>
            <ol className="mz4-devis-lignes">
              {DEVIS.map((l) => (
                <li key={l.texte} className={`on${l.sans ? " sans" : ""}`}>
                  <span className="mz4-surligne">{l.texte}</span>
                  <span className="mz4-mesure">{l.mesure}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="mz5-page">
            <div className="mz5-ombre" />
            <div className="mz4-feuille on entiere">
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
                  {LISTE.map((l) => (
                    <tr key={l.nom} className="on">
                      <td>{l.nom}</td>
                      <td className="mz4-qte">{milliers(l.qte)}</td>
                      <td>{l.unite}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mz5-pied">Merci d&apos;envoyer votre proposition par retour d&apos;e-mail.</p>
            </div>
          </div>
          <div className="mz5-envoi">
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
          {NEGOCES.map((n) => (
            <span key={n} className="mz5-mini">
              <i />
              <i />
              <i />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
