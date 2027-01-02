/**
 * CHECK UX, POINT 12 (Greg, 8 décembre 2026) : « titre du chantier tiré du devis (client ou commune) au lieu de « Nouveau
 * chantier » ». RGPD (règle du 24 octobre 2026) : jamais le nom du client ; la commune, lue à l'adresse ou, sans adresse,
 * à la ville du chantier.
 */
import { describe, expect, it } from "vitest";
import { communeOf, siteNameFromQuote } from "@baticlair/domain";
import { quoteIdentity } from "../src/modules/takeoff/application/takeoff.service.js";

describe("le titre du chantier vient du devis : la commune, jamais le client", () => {
  it("sans adresse, la ville du chantier lue au devis nomme le chantier", () => {
    const lu = quoteIdentity({ Client: "M. Dupont", Ville: "Paimpol" });
    expect(lu.commune).toBe("Paimpol");
    expect(siteNameFromQuote({ client: null, commune: communeOf(lu.address) ?? communeOf(lu.commune ?? null) })).toBe("Chantier Paimpol");
  });
  it("avec une adresse, la commune de l'adresse ; le client n'est jamais pris", () => {
    const lu = quoteIdentity({ Client: "M. Dupont", Adresse: "3 rue du Port, 22620 Ploubazlanec" });
    const nom = siteNameFromQuote({ client: null, commune: communeOf(lu.address) ?? communeOf(lu.commune ?? null) });
    expect(nom).toBe("Chantier Ploubazlanec");
    expect(nom).not.toMatch(/Dupont/);
  });
});
