/**
 * L'INSCRIPTION GARDÉE LE TEMPS DE L'ONGLET (recette « nouvel artisan », 25 décembre 2026 ; RÈGLE CHANGÉE : avant, un
 * rafraîchissement, un précédent / suivant du navigateur ou un détour par les CGU remettait `/commencer` à zéro) : le
 * département, le métier et ce qui est tapé dans le formulaire sont retenus dans le stockage de l'onglet, effacés une fois
 * le compte créé (et avec l'onglet). JAMAIS le mot de passe : il n'est gardé nulle part. Navigation privée ou stockage
 * refusé : rien n'est gardé, l'inscription marche quand même.
 */
const CLE = "mobiiz.inscription";

export type InscriptionGardee = {
  departement?: { code: string; nom: string };
  metier?: string;
  nom?: string;
  email?: string;
  telephone?: string;
  cgu?: boolean;
  prevenir?: boolean;
};

const texte = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.length <= max ? v : undefined);

export function lireInscription(): InscriptionGardee {
  try {
    const brut: unknown = JSON.parse(sessionStorage.getItem(CLE) ?? "{}");
    if (!brut || typeof brut !== "object") return {};
    const g = brut as Record<string, unknown>;
    const d = g.departement as { code?: unknown; nom?: unknown } | undefined;
    const code = texte(d?.code, 3);
    const nomDepartement = texte(d?.nom, 60);
    return {
      departement: code && nomDepartement ? { code, nom: nomDepartement } : undefined,
      metier: texte(g.metier, 60),
      nom: texte(g.nom, 200),
      email: texte(g.email, 320),
      telephone: texte(g.telephone, 30),
      cgu: g.cgu === true,
      prevenir: g.prevenir === true,
    };
  } catch {
    return {};
  }
}

export function garderInscription(partie: InscriptionGardee): void {
  try {
    sessionStorage.setItem(CLE, JSON.stringify({ ...lireInscription(), ...partie }));
  } catch {
    /* navigation privée : rien n'est gardé */
  }
}

export function oublierInscription(): void {
  try {
    sessionStorage.removeItem(CLE);
  } catch {
    /* rien à effacer */
  }
}
