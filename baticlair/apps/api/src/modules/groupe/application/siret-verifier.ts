/**
 * Section 5 du parcours groupé : « SIRET vérifié (API INSEE) avant tout accès au groupé ». Le port dit seulement si
 * l'établissement existe et est actif ; l'adaptateur INSEE l'interroge, les tests le remplacent.
 */
/** Achat groupé (27 octobre 2026) : le code d'activité (NAF) de l'établissement, quand l'INSEE le donne. */
export type ResultatSiret = { statut: "actif"; naf?: string | null; /** Les noms officiels (dénomination, nom et prénom, enseigne, sigle) : la correspondance avec le nom déclaré. */ noms?: string[] } | { statut: "inconnu" } | { statut: "ferme" } | { statut: "indisponible" };

export interface SiretVerifier {
  verifier(siret: string): Promise<ResultatSiret>;
}

export const SIRET_VERIFIER = Symbol("SIRET_VERIFIER");

/** En test (vérification « par la forme ») : un SIRET de commerce de gros (NAF 46.73A), refusé aux achats groupés. */
export const SIRET_TEST_GROSSISTE = "46730000000008";

/** Quatorze chiffres et la clé de Luhn (les SIRET de La Poste, 356000000…, font exception : somme multiple de 5). */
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

/**
 * Le strict nécessaire de `fetch`, typé ici : le compilateur de Vercel ne voit pas toujours les types web de Node
 * (`Response.ok` absent), comme pour l'envoi Resend.
 */
type HttpGet = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

/** API Sirene de l'INSEE (clé d'intégration) ; sans clé configurée, la vérification est indisponible. */
export class InseeSiretVerifier implements SiretVerifier {
  constructor(
    private readonly apiKey: string | null,
    private readonly fetchImpl: HttpGet = fetch as unknown as HttpGet,
  ) {}

  async verifier(siret: string): Promise<ResultatSiret> {
    if (!this.apiKey) return { statut: "indisponible" };
    try {
      const res = await this.fetchImpl(`https://api.insee.fr/api-sirene/3.11/siret/${siret}`, {
        headers: { "X-INSEE-Api-Key-Integration": this.apiKey, accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) return { statut: "inconnu" };
      if (!res.ok) return { statut: "indisponible" };
      type Ul = { denominationUniteLegale?: string | null; nomUniteLegale?: string | null; prenom1UniteLegale?: string | null; sigleUniteLegale?: string | null; denominationUsuelle1UniteLegale?: string | null };
      const body = (await res.json()) as { etablissement?: { uniteLegale?: Ul; periodesEtablissement?: { etatAdministratifEtablissement?: string; activitePrincipaleEtablissement?: string | null; enseigne1Etablissement?: string | null; denominationUsuelleEtablissement?: string | null }[] } };
      const periode = body.etablissement?.periodesEtablissement?.[0];
      const ul = body.etablissement?.uniteLegale;
      const noms = [ul?.denominationUniteLegale, ul?.denominationUsuelle1UniteLegale, ul?.sigleUniteLegale, [ul?.nomUniteLegale, ul?.prenom1UniteLegale].filter(Boolean).join(" "), periode?.enseigne1Etablissement, periode?.denominationUsuelleEtablissement].filter((x): x is string => !!x && x.trim().length > 0);
      return periode?.etatAdministratifEtablissement === "A" ? { statut: "actif", naf: periode.activitePrincipaleEtablissement ?? null, noms } : { statut: "ferme" };
    } catch {
      return { statut: "indisponible" };
    }
  }
}
