/** Le prénom à saluer : celui de l'artisan s'il est connu, sinon le premier mot du nom du compte ; null sinon. */
export function prenomAffiche(prenomEntreprise: string | null | undefined, nomCompte: string | null | undefined): string | null {
  const p = (prenomEntreprise ?? "").trim() || ((nomCompte ?? "").trim().split(/\s+/)[0] ?? "");
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : null;
}
