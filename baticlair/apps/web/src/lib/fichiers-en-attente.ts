/**
 * « Déposer mon devis » (Greg, 13 décembre 2026) : le fichier choisi sur l'écran « Nouveau quantitatif » passe à
 * l'analyse sans écran entre deux. Il attend ici, dans la page (jamais sur le serveur ni sur l'appareil), le temps
 * d'ouvrir l'assistant, qui le reprend une seule fois.
 */
let attente: File[] | null = null;

export function mettreEnAttente(fichiers: File[]): void {
  attente = fichiers;
}

export function fichiersEnAttente(): boolean {
  return !!attente?.length;
}

export function reprendreLesFichiers(): File[] | null {
  const f = attente;
  attente = null;
  return f;
}
