import { describe, expect, it } from "vitest";
import { nombresDits } from "../src/lecture/nombres-dits.js";
import { neSaitPas, nombresPermis } from "../src/conversation/conversation.js";

/** PASSE AVANT LANCEMENT (1er janvier 2027) : les nombres dits à la voix et « mets en attente » en réponse à une question. */
describe("nombres dits à la voix", () => {
  it.each([
    ["quatre-vingts mètres carrés", "80 mètres carrés"],
    ["six mètres dix de rampant", "6,10 m de rampant"],
    ["un mètre quatre-vingts de rampant", "1,80 m de rampant"],
    ["huit mètres et demi de gouttière", "8,5 m de gouttière"],
    ["un mètre et demi de large", "1,5 m de large"],
    ["2 m et demi", "2,5 m"],
    ["quatre-vingt-dix ardoises", "90 ardoises"],
  ])("« %s » → « %s »", (dit, attendu) => expect(nombresDits(dit)).toBe(attendu));

  it("ne touche ni « un toit », ni « un rouleau et demi », ni « un liteau neuf »", () => {
    for (const t of ["un toit en ardoise", "un rouleau et demi", "un liteau neuf", "une descente"]) expect(nombresDits(t)).toBe(t);
  });

  it("« trois fois deux mètres » : le 6 du cerveau est un nombre permis, pas un nombre inventé", () => {
    const permis = nombresPermis("trois fois deux mètres de gouttière");
    expect(permis(6)).toBe(true);
    expect(permis(37)).toBe(false);
  });
});

describe("« mets en attente » en réponse à une question : case abandonnée, sans appel au cerveau", () => {
  it.each(["mets en attente", "mets ça en attente", "en attente", "plus tard", "on verra plus tard", "j'en sais rien", "je te confirmerai", "je te dirai ça plus tard", "à voir", "je sais pas encore", "laisse tomber", "je sais pas"])("« %s »", (p) => expect(neSaitPas(p)).toBe(true));
  it.each(["mets de l'ardoise", "en zinc", "plus tard je veux aussi une gouttière de 12 m", "je te confirme 80 m²", "à voir avec 12 crochets"])("« %s » n'est pas un abandon", (p) => expect(neSaitPas(p)).toBe(false));
});
