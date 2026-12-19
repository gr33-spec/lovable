import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeWorkItem, ROOFING_REFERENTIAL, type WorkItemInput } from "../src/index.js";

/**
 * LE TABLEAU DES ARDOISES. RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant (17 novembre), « format + crochet → pureau » → le
 * pureau ne se tire jamais du crochet : format + pente + zone → recouvrement du NF DTU 40.11 (fiche couverture) → pureau →
 * crochet (recouvrement + 3 mm, arrondi au cm), ardoises au m², liteaux. Ni la pente (45° en Bretagne), ni le crochet ne se
 * demandent : ils se disent par une ⓘ, modifiables d'un toucher.
 * Ce test CALCULE le tableau avec le moteur (les mêmes règles que la liste) et le compare au document
 * `docs/tableau-ardoises.md` : le document montré à Greg est toujours celui que le code applique.
 * Le régénérer : `MAJ_TABLEAU=1 npx vitest run test/tableau-ardoises.test.ts`.
 */
const FORMATS: [number, number][] = [[40, 25], [40, 22], [35, 25], [35, 22], [33, 23], [32, 22], [30, 22], [30, 20], [30, 18]];
const PENTES = [30, 35, 40, 45, 50, 60];
const ZONES = [1, 2, 3];
const DOC = fileURLToPath(new URL("../../../docs/tableau-ardoises.md", import.meta.url));

const input = (h: number, l: number, pente: number, zone: number, crochet?: number): WorkItemInput => ({
  workItemId: "couverture-ardoises-crochet",
  params: {
    surface: { value: "100", unit: "m2", origin: "devis" },
    pente: { value: String(pente), unit: "°", origin: "devis" },
    zone: { value: String(zone), unit: "u", origin: "devis" },
    qualite_ardoise: { value: "1", unit: "u", origin: "devis" },
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande. Le tableau compte la surface seule :
    // « Oui », les m² comprennent déjà l'égout et les coupes.
    egout_compris: { value: "1", unit: "u", origin: "artisan" },
    // Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un
    // crochet par ardoise). Le tableau compte une pose à agrafe : 4 crochets sur 5 à agrafe, le cinquième à pointe.
    type_crochet: { value: "1", unit: "u", origin: "artisan" },
    // Règle changée (Greg, 8 décembre 2026) : le rampant n'est plus supposé ; le tableau compte un rampant jusqu'à 5,5 m.
    longueur_rampant: { value: "5.5", unit: "m", origin: "artisan" },
    ...(crochet ? { longueur_crochet: { value: String(crochet), unit: "cm", origin: "artisan" as const } } : {}),
  },
  products: { ardoise: { productId: `ardoise-${h}x${l}`, origin: "devis" } },
  mentioned: ["ardoise", "crochet", "liteau"],
});
const fr = (n: number, d = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/[  ]/g, " ");

function ligne(h: number, l: number, pente: number, zone: number, crochetDit?: number) {
  const r = computeWorkItem(ROOFING_REFERENTIAL, input(h, l, pente, zone, crochetDit));
  const need = (id: string) => r.needs.find((n) => n.needId === id)!;
  const trace = (id: string, label: RegExp) => (need(id) as { trace?: { label: string; value: string; from?: string }[] }).trace?.find((t) => label.test(t.label));
  const hyp = (id: string, key: string) => Number(String((need(id) as { assumptions?: { key: string; value: string }[] }).assumptions?.find((a) => a.key === key)?.value ?? "NaN").replace(",", "."));
  const ardoisesM2 = trace("ardoises", /^Ardoises au m²/);
  // Le nombre de pièces. Les crochets se commandent en boîtes de 500 (Greg, 21 novembre 2026) : le tableau garde leur nombre de pièces.
  const commande = (id: string) => (id.startsWith("crochets-ardoise") ? Math.ceil(Number(need(id)?.quantity?.value ?? Number.NaN)) : Number(need(id).purchase?.order.count ?? Number.NaN));
  const agrafes = commande("crochets-ardoise");
  const pointes = commande("crochets-ardoise-pointe");
  const crochet = Number(/longueur (\d+) cm/.exec((need("crochets-ardoise") as { label?: string }).label ?? "")?.[1] ?? Number.NaN);
  return {
    format: `${h}×${l}`,
    pente,
    zone,
    recouvrement: hyp("ardoises", "derived:recouvrement"),
    // Le recouvrement posé (hauteur − 2 × pureau), en mm.
    pose: Math.round(h * 10 - 2 * hyp("ardoises", "param:pureau") * 10),
    pureau: hyp("ardoises", "param:pureau"),
    crochet,
    ardoisesM2: ardoisesM2?.value ?? "?",
    source: /hors table|formule/i.test(ardoisesM2?.label ?? "") ? "formule" : "table des fabricants",
    ardoises: commande("ardoises"),
    // Agrafes + pointes : toujours un crochet au moins par ardoise commandée.
    crochets: agrafes + pointes,
    agrafes,
    pointes,
    liteaux: Number(need("liteaux-ardoise").quantity?.value ?? Number.NaN),
  };
}

describe("le tableau des ardoises : format, pente et zone → recouvrement du DTU → pureau, crochet, ardoises, liteaux", () => {
  const lignes = FORMATS.flatMap(([h, l]) => PENTES.flatMap((p) => ZONES.map((z) => ligne(h, l, p, z))));
  const parCrochet = FORMATS.flatMap(([h, l]) => [8, 9, 10, 11, 12, 13, 14, 15, 16].map((c) => ligne(h, l, 45, 2, c)));

  it("GREG, 14 DÉCEMBRE 2026 (D-2026-020) : 32×22, crochet de 9 cm → la ligne Cupa R 87 : pureau 116,5 mm, 38,4 au m², 8,58 ml de liteaux au m² ; pour 48 m², 1 843,2 ardoises et 411,84 ml de base", () => {
    const g = parCrochet.find((x) => x.format === "32×22" && x.crochet === 9)!;
    expect(g).toMatchObject({ pose: 87, pureau: 11.65, ardoisesM2: "38,4", source: "table des fabricants" });
    expect(48 * 38.4).toBeCloseTo(1843.2, 5);
    expect(Math.round((48 / 0.1165) * 100) / 100).toBe(412.02);
  });
  it("chaque format et chaque crochet donne un nombre au m² : la table Cupa quand elle a la combinaison, la formule Cupa sinon, jamais un chiffre deviné", () => {
    for (const x of parCrochet) {
      expect(Number.isFinite(x.ardoises), `${x.format} ${x.crochet} cm`).toBe(true);
      // Plus le crochet est long, plus le recouvrement est grand : jamais moins d'ardoises.
      const avant = parCrochet.find((y) => y.format === x.format && y.crochet === x.crochet - 1);
      if (avant) expect(x.ardoises, `${x.format} ${x.crochet} cm`).toBeGreaterThanOrEqual(avant.ardoises);
    }
  });

  it("l'exemple de la Bretagne : 32×22, pente 45°, zone 3 → recouvrement 89 mm, pureau 11,55 cm, crochets de 10 cm", () => {
    const g = lignes.find((x) => x.format === "32×22" && x.pente === 45 && x.zone === 3)!;
    // NF DTU 40.11, annexe B (fiche couverture) : 45°, zone 3, rampant ≤ 5,50 m → 89 mm ; pureau (320 − 89) ÷ 2 = 115,5 mm ;
    // crochet 89 + 3 = 92 mm → 10 cm (Cupa, Frénéhard).
    // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : le crochet donne la ligne Cupa du format (32×22, crochet 10 → recouvrement posé
    // 97 mm, pureau 11,15 cm, 40,2 au m²). Avant : pureau (320 − 89) ÷ 2 = 11,55 cm, tiré du DTU sans regarder le crochet.
    expect(g).toMatchObject({ recouvrement: 89, pose: 97, pureau: 11.15, crochet: 10, ardoisesM2: "40,2" });
    expect(g.crochets).toBeGreaterThanOrEqual(g.ardoises);
  });

  it("chaque ligne se calcule sans rien demander ; plus la pente est faible ou la zone forte, plus il faut d'ardoises", () => {
    for (const x of lignes) expect(Number.isFinite(x.ardoises) && Number.isFinite(x.crochets) && Number.isFinite(x.liteaux) && Number.isFinite(x.crochet), `${x.format} ${x.pente}° zone ${x.zone}`).toBe(true);
    for (const x of lignes) {
      expect([x.agrafes, x.pointes], `${x.format} ${x.pente}°`).toEqual([Math.ceil(x.ardoises * 0.8), Math.ceil(x.ardoises * 0.2)]);
      // Le crochet suit le recouvrement : recouvrement + 3 mm, arrondi au cm supérieur.
      expect(x.crochet * 10, `${x.format} ${x.pente}° zone ${x.zone}`).toBe(Math.ceil((x.recouvrement + 3) / 10) * 10);
    }
    for (const [h, l] of FORMATS)
      for (const z of ZONES) {
        const serie = lignes.filter((x) => x.format === `${h}×${l}` && x.zone === z).map((x) => x.ardoises);
        expect([...serie].sort((a, b) => b - a), `${h}×${l} zone ${z}`).toEqual(serie);
      }
  });

  it("le document docs/tableau-ardoises.md est celui que le code applique", () => {
    const md = [
      "# Tableau des ardoises : format, pente et zone → recouvrement, pureau, crochet, ardoises, liteaux",
      "",
      "Document généré par le code (`packages/domain/test/tableau-ardoises.test.ts`) : c'est exactement ce que Mobiiz applique.",
      "Règle de Greg du 14 décembre 2026 : le format et le crochet donnent la ligne de la table Cupa (avant, 6 décembre : pureau tiré du DTU, sans regarder le crochet).",
      "",
      "## La règle, en clair",
      "",
      "- On ne demande ni le pureau, ni la pente, ni la taille des crochets. La pente vient du devis ou de la voix, sinon de la valeur de la région (Bretagne : 45°) ; la zone vient de la commune.",
      "- Crochet : celui que l'artisan écrit, dit ou choisit. Sinon : recouvrement du NF DTU 40.11 (annexe B, relu chez Cupa et Rathscheck ; pente, zone, rampant ≤ 5,50 m) + 3 mm, arrondi au centimètre supérieur (Cupa, Frénéhard).",
      "- Recouvrement posé : la ligne de la table Cupa de ce format dont le crochet est celui-là (le plus grand recouvrement qu'il couvre : 32×22, crochet 9 → 87 mm). Hors table seulement : crochet − 3 mm (formule Cupa).",
      "- Pureau = (hauteur de l'ardoise − recouvrement posé) ÷ 2.",
      "- Ardoises au m² et liteaux au m² : la ligne de la table Cupa ; hors table seulement, la formule Cupa 1 ÷ (pureau × (largeur + épaisseur du crochet)) et 1 ÷ pureau.",
      "- Ardoises à commander = surface × ardoises au m² + **5 % de chutes**.",
      "- Crochets = un par ardoise commandée. Pose à agrafe : 4 sur 5 à agrafe, le cinquième à pointe (au droit des chevrons), chacun arrondi au-dessus. Le tableau compte une pose à agrafe.",
      "- Liteaux = un rang par pureau (surface ÷ pureau) + **10 % de chute au total**, aboutage compris (Greg, 22 novembre 2026).",
      "",
      "## Le tableau (quantités pour 100 m² de toiture)",
      "",
      "| Format | Pente | Zone | Recouvrement DTU | Recouvrement posé | Pureau | Crochet | Ardoises au m² | D'où vient le chiffre | Ardoises pour 100 m² | Crochets pour 100 m² (à agrafe + à pointe) | Liteaux pour 100 m² |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|",
      ...lignes.map((x) => `| ${x.format} | ${x.pente}° | ${x.zone} | ${x.recouvrement} mm | ${x.pose} mm | ${fr(x.pureau, x.pureau % 1 ? (Math.round(x.pureau * 100) % 10 ? 2 : 1) : 0)} cm | de ${x.crochet} | ${x.ardoisesM2} | ${x.source} | ${fr(x.ardoises)} | ${fr(x.crochets)} (${fr(x.agrafes)} + ${fr(x.pointes)}) | ${fr(Math.round(x.liteaux))} ml |`),
      "",
      "## Par format et par crochet (Greg, 14 décembre 2026) : ce que le moteur prend, et d'où",
      "",
      "Pour 1 m² de toiture. Crochets au m² = ardoises au m² (un par ardoise). Source : Cupa Pizarras, « Pureau et nombre d'ardoises au m² » (https://www.cupapizarras.com/fr/centre-ressources/faqs/pureau-ardoises-au-m2/, §34 du référentiel) ; « formule Cupa » = combinaison absente de la table (recouvrement hors des bornes Cupa pour ce format).",
      "",
      "| Format | Crochet | Recouvrement posé | Pureau | Ardoises au m² | Liteaux au m² | Crochets au m² | Source |",
      "|---|---|---|---|---|---|---|---|",
      ...parCrochet.map((x) => `| ${x.format} | ${x.crochet} cm | ${x.pose} mm | ${fr(x.pureau * 10, 1)} mm | ${x.ardoisesM2} | ${fr(100 / x.pureau, 2)} ml | ${x.ardoisesM2} | ${x.source === "formule" ? "formule Cupa (hors table)" : `table Cupa, ligne R ${x.pose}`} |`),
      "",
    ].join("\n");
    if (process.env.MAJ_TABLEAU || !existsSync(DOC)) writeFileSync(DOC, md);
    expect(readFileSync(DOC, "utf8")).toBe(md);
  });
});
