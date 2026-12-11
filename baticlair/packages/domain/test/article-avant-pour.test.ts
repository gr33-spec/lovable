import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { referentialFor } from "../src/index.js";
import { lectureParLeCode } from "../src/lecture/par-le-code.js";
import type { LectureDevis } from "../src/lecture/lecture.js";
import { calculerLaFiche, ficheDe } from "../src/fiche-chantier/fiche-de-chantier.js";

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

// Même banc, la lecture rejouée : « Entourage de cheminée zinc et solin » en deux fournitures, l'abergement et un « Solin »
// sans ouvrage ni quantité, qui partait « Solin · sans quantité ».
describe("un article de la ligne va à l'ouvrage de sa ligne : le solin de l'entourage de cheminée", () => {
  const ref = referentialFor("roofing")!;
  const brut = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  const lecture: LectureDevis = brut.lecture ?? brut;
  const vide = { nom: "", quantite: null, unite: null, donnees: {}, attend: [], aPreciser: [], precision: null };
  const commeLaVraieIa: LectureDevis = {
    ...lecture,
    lignes: lecture.lignes.map((l) => (/cheminée/.test(l.designation) ? { ...l, fournitures: [{ ...vide, nom: "Entourage de cheminée zinc", ouvrage: "abergement-cheminee", emplacement: "abergement" }, { ...vide, nom: "Solin", ouvrage: null, emplacement: null }] } : l)),
  };
  it("le solin devient les bandes porte-solin de l'abergement, comptées ; plus de « Solin » sans quantité", () => {
    const lu = lectureParLeCode(ref, commeLaVraieIa);
    const cheminee = lu.lignes.find((l) => /cheminée/.test(l.designation))!;
    expect(cheminee.fournitures.map((f) => `${f.ouvrage}/${f.emplacement}`)).toEqual(["abergement-cheminee/abergement", "abergement-cheminee/porte_solin"]);
    const liste = calculerLaFiche(ref, ficheDe(commeLaVraieIa, {})).purchase;
    expect([...liste.toBuy, ...liste.toQuote].map((i) => i.label).filter((x) => /^Solin$/.test(x))).toEqual([]);
  });
});

// Banc vraie IA du 11 décembre 2026, exécution 7 : la même ligne lue en « fourniture et pose », bien rangée sur les
// liteaux par la lecture ; le code la rangeait sur les ardoises (« ardoises » après « pour ») : 16 795 ardoises.
describe("une ligne « fourniture et pose » : ce qui suit « pour » n'est jamais l'article", () => {
  const ref = referentialFor("roofing")!;
  const brut = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
  const lecture: LectureDevis = brut.lecture ?? brut;
  const fep: LectureDevis = { ...lecture, lignes: lecture.lignes.map((l) => ({ ...l, role: l.role === "fourniture" ? "fourniture_et_pose" : l.role, fournitures: l.fournitures.map((f) => ({ ...f, quantite: null, unite: null })) })) };
  it("les liteaux restent des liteaux, une seule surface d'ardoises", () => {
    const lu = lectureParLeCode(ref, fep);
    expect(lu.lignes[0]!.fournitures.map((f) => f.emplacement)).toEqual(["liteau"]);
    const surArdoises = lu.lignes.filter((l) => l.fournitures.some((f) => f.emplacement === "ardoise"));
    expect(surArdoises.map((l) => l.designation)).toEqual(["Ardoises naturelles 30x22"]);
  });
});
