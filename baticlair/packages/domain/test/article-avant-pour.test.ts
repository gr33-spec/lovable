import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";
import type { LectureDevis } from "../src/lecture/lecture.js";

// Banc vraie IA du 11 décembre 2026, D46 : la vraie lecture a rangé « Liteaux bois pour ardoises, 200 m² » sur les ardoises.
describe("l'article est ce qui précède « pour » : « Liteaux bois pour ardoises » sont des liteaux", () => {
  const ref = referentialFor("roofing")!;
  const brut = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  const lecture: LectureDevis = brut.lecture ?? brut;
  const commeLaVraieIa: LectureDevis = {
    ...lecture,
    lignes: lecture.lignes.map((l, i) => (i === 0 ? { ...l, fournitures: l.fournitures.map((f) => ({ ...f, nom: "Ardoises", emplacement: "ardoise" })) } : l)),
  };
  it("la fourniture revient sur les liteaux ; les ardoises restent sur leur seule ligne", () => {
    const lu = lectureParLeCode(ref, commeLaVraieIa);
    expect(lu.lignes[0]!.fournitures.map((f) => f.emplacement)).toEqual(["liteau"]);
    const surArdoises = lu.lignes.filter((l) => l.fournitures.some((f) => f.ouvrage === "couverture-ardoises-crochet" && f.emplacement === "ardoise" && /m/.test(f.unite ?? "")));
    expect(surArdoises.map((l) => l.designation)).toEqual(["Ardoises naturelles 30x22"]);
  });
  it("une ligne sans « pour » ne bouge pas", () => {
    expect(lectureParLeCode(ref, lecture).lignes[1]!.fournitures[0]!.emplacement).toBe("ardoise");
  });
});
