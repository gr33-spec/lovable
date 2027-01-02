/**
 * LE SIRET SE VÉRIFIE D'ABORD PAR SA CLÉ (recette du 1er janvier 2027, G6) : quatorze chiffres et la clé de Luhn, la même règle
 * que le serveur (`siretBienForme`, `siret-verifier.ts` ; les SIRET de La Poste, 356000000…, font exception). Un numéro faux
 * est refusé tout de suite, avec la vraie phrase ; jamais « C'est bien mon numéro » pour lui.
 */
export const PHRASE_SIRET_FAUX = "Ce SIRET n'existe pas. Vérifie les 14 chiffres, sur ton Kbis ou une facture.";

export function siretBienForme(siret: string): boolean {
  if (!/^\d{14}$/.test(siret)) return false;
  if (siret.startsWith("356000000")) return [...siret].reduce((s, c) => s + Number(c), 0) % 5 === 0;
  let somme = 0;
  for (let i = 0; i < 14; i++) {
    let d = Number(siret[13 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    somme += d;
  }
  return somme % 10 === 0;
}
