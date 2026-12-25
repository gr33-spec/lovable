/**
 * L'INTERRUPTEUR DES PACKS (décision de Greg, 24 décembre 2026) : au lancement, Mobiiz reste en couverture. Les autres
 * métiers sont préparés et CACHÉS. Ils ne se voient que si l'interrupteur est allumé ET que le compte est un compte de test.
 * Fermé par défaut : un doute, une panne de réglage, une liste vide = personne ne voit rien.
 */
export interface OuvertureDesPacks {
  /** L'interrupteur général (réglage admin, coupé par défaut). */
  actif: boolean;
  /** Les e-mails des comptes de test, en minuscules. */
  comptesDeTest: readonly string[];
}

export const PACKS_FERMES: OuvertureDesPacks = { actif: false, comptesDeTest: [] };

/** Un e-mail par ligne ou séparés par des virgules ; en minuscules, sans doublon, sans ligne vide. */
export function lireLesComptesDeTest(texte: string | null | undefined): string[] {
  return [...new Set((texte ?? "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))];
}

/** Les packs se voient-ils pour ce compte ? L'e-mail doit être vérifié : sinon n'importe qui s'inscrirait avec l'adresse d'un testeur. */
export function packsVisibles(o: OuvertureDesPacks, compte: { email: string | null | undefined; emailVerifie: boolean }): boolean {
  if (!o.actif || !compte.emailVerifie || !compte.email) return false;
  return o.comptesDeTest.includes(compte.email.trim().toLowerCase());
}
