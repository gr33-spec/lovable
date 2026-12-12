/**
 * FIGER LA PAGE DERRIÈRE UN ÉCRAN PLEIN (Greg, 12 décembre 2026, iPhone : « la liste ne descend plus »). Avant, chaque écran
 * posait `overflow: hidden` et remettait « la valeur d'avant » en partant : deux écrans ouverts l'un dans l'autre (la
 * discussion des questions et son fil) se rendaient « hidden » l'un à l'autre, et la page restait bloquée après leur
 * fermeture. Ici un seul compte : la page est figée tant qu'un écran au moins la fige, et rendue telle qu'elle était quand le
 * dernier se ferme, dans n'importe quel ordre.
 */
const etats = new Map<"body" | "html", { n: number; avant: string }>();

export function figerLaPage(cible: "body" | "html" = "body"): () => void {
  const el = cible === "html" ? document.documentElement : document.body;
  const e = etats.get(cible) ?? { n: 0, avant: el.style.overflow };
  if (e.n === 0) e.avant = el.style.overflow;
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
    }
  };
}
