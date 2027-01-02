/**
 * FIGER LA PAGE DERRIÈRE UN ÉCRAN PLEIN (Greg, 12 décembre 2026, iPhone : « la liste ne descend plus »). Avant, chaque écran
 * posait `overflow: hidden` et remettait « la valeur d'avant » en partant : deux écrans ouverts l'un dans l'autre (la
 * discussion des questions et son fil) se rendaient « hidden » l'un à l'autre, et la page restait bloquée après leur
 * fermeture. Ici un seul compte : la page est figée tant qu'un écran au moins la fige, et rendue telle qu'elle était quand le
 * dernier se ferme, dans n'importe quel ordre. La position de la page est rendue aussi (Greg, 14 décembre 2026 : après les
 * suggestions, l'écran avait défilé derrière et l'artisan ne voyait plus le haut de sa liste).
 */
const etats = new Map<"body" | "html", { n: number; avant: string; y: number }>();

export function figerLaPage(cible: "body" | "html" = "body"): () => void {
  const el = cible === "html" ? document.documentElement : document.body;
  const e = etats.get(cible) ?? { n: 0, avant: el.style.overflow, y: 0 };
  if (e.n === 0) {
    e.avant = el.style.overflow;
    e.y = window.scrollY;
  }
  e.n += 1;
  etats.set(cible, e);
  el.style.overflow = "hidden";
  let rendu = false;
  return () => {
    if (rendu) return;
    rendu = true;
    e.n -= 1;
    if (e.n <= 0) {
      e.n = 0;
      el.style.overflow = e.avant === "hidden" ? "" : e.avant;
      // Safari fait défiler la page derrière un écran plein (clavier, glissé au bout d'une zone qui défile) : elle est
      // rendue à sa place, sans animation (Greg, 14 décembre 2026, iPhone).
      if (Math.abs(window.scrollY - e.y) > 1) window.scrollTo({ top: e.y, behavior: "instant" });
    }
  };
}
