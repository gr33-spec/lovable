/** L'AVANT / APRÈS (Greg, 10 décembre 2026) : le cadrage borné, un seul en vedette, l'instantané. */
import { describe, expect, it } from "vitest";
import { avantApresInstantane, cadrageLu, instantaneLu, vedetteEtCarrousel } from "../src/page-entreprise/index.js";

describe("avant / après", () => {
  it("le cadrage est ramené dans ses bornes ; illisible, le cadre neutre", () => {
    expect(cadrageLu({ x: -5, y: 120, zoom: 7 })).toEqual({ x: 0, y: 100, zoom: 3 });
    expect(cadrageLu({ x: 33.333, y: 50, zoom: 0.2 })).toEqual({ x: 33.33, y: 50, zoom: 1 });
    expect(cadrageLu("n'importe quoi")).toEqual({ x: 50, y: 50, zoom: 1 });
  });
  it("au plus UN avant / après en vedette (le premier) ; le reste dans le carrousel, dans l'ordre", () => {
    const aa = { avant: {}, apres: {} } as never;
    const r: { id: string; avantApres?: never }[] = [{ id: "a" }, { id: "b", avantApres: aa }, { id: "c", avantApres: aa }, { id: "d" }];
    const { vedette, carrousel } = vedetteEtCarrousel(r);
    expect(vedette?.id).toBe("b");
    expect(carrousel.map((x) => x.id)).toEqual(["a", "c", "d"]);
    expect(vedetteEtCarrousel([{ id: "a" } as { id: string; avantApres?: never }]).vedette).toBeNull();
  });
  it("l'instantané garde l'interrupteur et les cadrages ; un instantané d'avant n'a rien", () => {
    expect(avantApresInstantane({ avantApres: false, cadrageAvant: { x: 1, y: 1, zoom: 1 } })).toEqual({});
    const lu = instantaneLu({ version: 1, champs: {}, photos: [], realisations: [{ id: "r", titre: "T", avantApres: true, cadrageAvant: { x: 20, y: 30, zoom: 2 } }, { id: "s", titre: "Ancien" }] });
    expect(lu?.realisations[0]).toMatchObject({ avantApres: true, cadrageAvant: { x: 20, y: 30, zoom: 2 }, cadrageApres: { x: 50, y: 50, zoom: 1 } });
    expect(lu?.realisations[1]).not.toHaveProperty("avantApres");
  });
});
