/**
 * QUI COMPTE DANS UN GROUPÉ (Greg, 26 décembre 2026). Du code pur, testé.
 *
 * - Une même personne ou une même entreprise ne compte qu'une fois : deux comptes au même SIREN, au même portable vérifié,
 *   au même compte utilisateur ou à la même adresse e-mail (« greg+2@… » compris) sont UN artisan.
 * - Un négoce consulté ne peut pas être un artisan du groupe : même e-mail, même domaine professionnel ou même entreprise.
 *   Il verrait les quantités des autres.
 */

/** Messageries grand public et domaines réservés aux tests : partager le même ne dit rien sur l'entreprise. */
const DOMAINES_PARTAGES: readonly string[] = [
  "gmail.com", "googlemail.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "neuf.fr", "laposte.net", "bbox.fr", "aliceadsl.fr", "club-internet.fr",
  "hotmail.fr", "hotmail.com", "outlook.fr", "outlook.com", "live.fr", "live.com", "msn.com", "yahoo.fr", "yahoo.com", "ymail.com", "icloud.com", "me.com", "mac.com",
  "aol.com", "gmx.fr", "gmx.com", "numericable.fr", "proton.me", "protonmail.com", "nordnet.fr", "cegetel.net", "9online.fr", "mobiiz.fr",
  "example.com", "example.org", "example.net", "example.fr", "exemple.fr",
];

/** L'adresse sans ce qui ne change pas la boîte : majuscules, « +mot », points de Gmail. */
export function emailCanonique(email: string): string {
  const [boite = "", domaine = ""] = email.trim().toLowerCase().split("@");
  const nue = boite.split("+")[0]!;
  const gmail = domaine === "gmail.com" || domaine === "googlemail.com";
  return `${gmail ? nue.replace(/\./g, "") : nue}@${gmail ? "gmail.com" : domaine}`;
}

/** Le domaine propre à une entreprise (« toitures-martin.fr »), `null` pour une messagerie grand public ou un domaine de test. */
export function domaineDEntreprise(email: string): string | null {
  const d = email.trim().toLowerCase().split("@")[1] ?? "";
  if (!d.includes(".") || DOMAINES_PARTAGES.includes(d) || /\.(test|invalid|example|localhost)$/.test(d)) return null;
  return d;
}

const siren = (siret: string | null | undefined) => {
  const s = (siret ?? "").replace(/\D/g, "");
  return s.length >= 9 ? s.slice(0, 9) : null;
};

export interface ArtisanDuGroupe {
  companyId: string;
  siret: string | null;
  /** Le portable vérifié par SMS seulement. */
  telephone: string | null;
  /** Les personnes du compte. */
  personnes: readonly string[];
  /** Les adresses des personnes et de l'entreprise. */
  emails: readonly string[];
}

const sansTests = (siret: string | null, deTest: readonly string[]) => (siret && deTest.includes(siret.replace(/\D/g, "")) ? null : siret);

/**
 * À quel artisan réel appartient chaque compte : deux comptes liés de proche en proche rendent la même clé.
 * `siretsDeTest` : les SIRET fictifs partagés par les comptes du site de test, jamais en production.
 */
export function artisansReels(comptes: readonly ArtisanDuGroupe[], siretsDeTest: readonly string[] = []): Map<string, string> {
  const parent = new Map(comptes.map((c) => [c.companyId, c.companyId]));
  const racine = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const vus = new Map<string, string>();
  for (const c of comptes) {
    const s = siren(sansTests(c.siret, siretsDeTest));
    const tel = (c.telephone ?? "").replace(/\D/g, "").replace(/^33/, "0");
    for (const trait of [s && `siren:${s}`, tel.length >= 9 && `tel:${tel}`, ...c.personnes.map((p) => `personne:${p}`), ...c.emails.map((e) => `email:${emailCanonique(e)}`)]) {
      if (!trait) continue;
      const deja = vus.get(trait);
      if (deja) parent.set(racine(c.companyId), racine(deja));
      else vus.set(trait, c.companyId);
    }
  }
  return new Map(comptes.map((c) => [c.companyId, racine(c.companyId)]));
}

export const nombreDArtisans = (reels: ReadonlyMap<string, string>): number => new Set(reels.values()).size;

/** Ce négoce est-il un des artisans du groupe (même e-mail, même domaine professionnel, même entreprise) ? */
export function estUnArtisanDuGroupe(negoce: { email?: string | null; siret?: string | null }, artisans: readonly Pick<ArtisanDuGroupe, "siret" | "emails">[], siretsDeTest: readonly string[] = []): boolean {
  const email = negoce.email ? emailCanonique(negoce.email) : null;
  const domaine = negoce.email ? domaineDEntreprise(negoce.email) : null;
  const s = siren(sansTests(negoce.siret ?? null, siretsDeTest));
  return artisans.some(
    (a) => (!!s && siren(sansTests(a.siret, siretsDeTest)) === s) || a.emails.some((e) => (!!email && emailCanonique(e) === email) || (!!domaine && domaineDEntreprise(e) === domaine)),
  );
}

export const PHRASE_NEGOCE_EST_TOI = "Cette adresse est celle de ton entreprise : un négoce invité ne peut pas être un artisan du groupé.";
