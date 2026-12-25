/** Une origine factice : elle ne sert qu'à vérifier que le chemin, lu comme le navigateur le lit, reste chez nous. */
const ORIGINE = "https://interne.invalid";

/**
 * N'accepte qu'un chemin interne (« /chantiers?q=… ») : pas de redirection vers un autre site.
 * Recette de nuit, 25 décembre 2026 : le navigateur RETIRE les tabulations et les retours à la ligne d'une adresse
 * (« /\t/site » devient « //site », un autre site) et lit « \ » comme « / ». On refuse donc tout caractère de contrôle
 * et tout « \ », puis on relit la valeur comme le navigateur : si l'origine change, retour à l'accueil.
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  // eslint-disable-next-line no-control-regex -- c'est justement les caractères de contrôle qu'on refuse
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  try {
    const lue = new URL(value, ORIGINE);
    if (lue.origin !== ORIGINE) return "/";
    // « /.//site » se simplifie en « //site » : le chemin RENDU ne doit pas non plus commencer par deux barres.
    if (lue.pathname.startsWith("//")) return "/";
    return lue.pathname + lue.search + lue.hash;
  } catch {
    return "/";
  }
}
