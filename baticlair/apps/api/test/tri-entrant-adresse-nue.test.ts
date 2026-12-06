import { describe, expect, it } from "vitest";
import { adresseNue } from "@baticlair/domain";
import * as contact from "../src/platform/email/contact-entrant.js";

/**
 * LE TRI DES E-MAILS REÇUS LIT LA VRAIE ADRESSE (audit de nuit du 28 novembre 2026, accord de Greg) : avant, le renvoi de
 * contact@ prenait le PREMIER « <…> » de l'expéditeur ; un nom affiché « <contact@mobiiz.fr> » cachait la vraie adresse.
 * Maintenant, une seule fonction, celle du moteur, qui lit le dernier « <…> » hors guillemets.
 */
describe("tri des e-mails reçus : l'adresse nue", () => {
  it("le serveur n'a plus sa propre copie : c'est celle du moteur", () => {
    expect("adresseNue" in contact).toBe(false);
  });

  it("un nom affiché qui contient une adresse ne trompe pas", () => {
    expect(adresseNue('"<contact@mobiiz.fr>" <pirate@exemple.test>')).toBe("pirate@exemple.test");
    expect(adresseNue("Négoce Dupont <Ventes@Dupont.fr>")).toBe("ventes@dupont.fr");
    expect(adresseNue("ventes@dupont.fr")).toBe("ventes@dupont.fr");
  });
});
