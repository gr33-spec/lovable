import { describe, expect, it } from "vitest";
import { effacementListeAttente, moisApres, paragraphesRappelGarde, phraseGardeSurLaListe, SUJET_GARDE_LISTE_ATTENTE, texteRappelGarde } from "../src/index.js";

/** LISTE D'ATTENTE SANS OUVERTURE (Greg, 6 décembre 2026) : 12 mois au plus, l'e-mail du 11e mois. */
describe("liste d'attente : garde de 12 mois et e-mail du 11e mois", () => {
  it("les dates : même jour, ramené au dernier jour d'un mois plus court", () => {
    expect(moisApres(new Date("2026-01-10T09:00:00Z"), 11).toISOString()).toBe("2026-12-10T09:00:00.000Z");
    expect(effacementListeAttente(new Date("2026-01-10T09:00:00Z")).toISOString()).toBe("2027-01-10T09:00:00.000Z");
    expect(moisApres(new Date("2026-03-31T00:00:00Z"), 11).toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(moisApres(new Date("2027-12-10T00:00:00Z"), -11).toISOString()).toBe("2027-01-10T00:00:00.000Z");
  });

  it("l'e-mail : la question, le bouton, la date d'effacement, la désinscription en dernière ligne ; aucune date d'ouverture promise", () => {
    const r = { metier: "drywall", departement: "22", effacementLe: "10 janvier 2027", lienGarder: "https://x/liste-attente/garder?jeton=a", lienDesinscription: "https://x/liste-attente/desinscription?jeton=a" };
    expect(SUJET_GARDE_LISTE_ATTENTE).toBe("Tu veux qu'on te garde sur la liste ?");
    expect(paragraphesRappelGarde(r)).toHaveLength(5);
    const t = texteRappelGarde(r);
    expect(t).toContain("les plaquistes du 22. Ce n'est pas encore le cas.");
    expect(t).toContain("Un clic suffit, on te garde 12 mois de plus : https://x/liste-attente/garder?jeton=a");
    expect(t).toContain("Sans réponse de ta part, ton inscription sera effacée le 10 janvier 2027.");
    expect(t.split("\n\n").at(-1)).toBe("Ne plus recevoir ces e-mails : https://x/liste-attente/desinscription?jeton=a");
    expect(t).not.toMatch(/bientôt ouvert|ouvrira le|prochainement/i);
    expect(phraseGardeSurLaListe("6 décembre 2027")).toBe("C'est noté : on te garde sur la liste. On t'écrit dès que Mobiiz ouvre pour ton métier. Sans nouvelle de notre part, on te reposera la question avant le 6 décembre 2027.");
  });
});
