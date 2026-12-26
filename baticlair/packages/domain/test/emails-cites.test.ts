import { describe, expect, it } from "vitest";
import { apercuEmail, estImageDeSignature, initialesExpediteur, lireEmail, morceauxDuTexte, paragraphesDuTexte, SEPARATEUR_CITATION, texteDuHtml } from "../src/messagerie/citation.js";

/**
 * UN E-MAIL LU COMME DANS MAIL OU OUTLOOK (Greg, 12 décembre 2026) : le texte nouveau seul, la citation et la signature
 * repliées ; une citation de chaque messagerie (Apple Mail, Gmail, Outlook web et appli, Orange / Wanadoo).
 * Règle de sûreté : jamais le texte nouveau caché.
 */
const DEMANDE = [
  "[Mobiiz] Bonjour,",
  "Pouvez-vous me chiffrer la liste jointe ? Voir la ligne<https://test.mobiiz.fr/negoce/abc>",
  "Merci, BATI invest",
].join("\n");

describe("la citation repliée, messagerie par messagerie", () => {
  it("Apple Mail (iPhone) : « Le … a écrit : » puis des lignes « > »", () => {
    const t = `Test réponses\n\nEnvoyé de mon iPhone\n\n> Le 11 déc. 2026 à 21:38, BATI invest via Mobiiz <bati-invest.k2@mobiiz.fr> a écrit :\n>\n> ${DEMANDE.split("\n").join("\n> ")}`;
    const lu = lireEmail(t);
    expect(lu.nouveau).toBe("Test réponses");
    expect(lu.signature).toBe("Envoyé de mon iPhone");
    expect(lu.cite).toContain("Pouvez-vous me chiffrer");
  });

  it("Apple Mail : l'en-tête sans chevron, le texte cité dessous", () => {
    const t = `Test réponses\n\nLe 11 déc. 2026 à 21:38, BATI invest via Mobiiz <bati-invest.k2@mobiiz.fr> a écrit :\n\n> ${DEMANDE}`;
    const lu = lireEmail(t);
    expect(lu.nouveau).toBe("Test réponses");
    expect(lu.cite).toMatch(/^Le 11 déc\./);
  });

  it("Gmail : la ligne « Le … a écrit : » coupée sur deux lignes", () => {
    const t = `Bonjour, voici notre prix.\nCordialement\n\nLe jeu. 11 déc. 2026 à 21:38, BATI invest via Mobiiz <\nbati-invest.k2@mobiiz.fr> a écrit :\n\n> Bonjour,\n> Pouvez-vous me chiffrer…`;
    const lu = lireEmail(t);
    expect(lu.nouveau).toBe("Bonjour, voici notre prix.\nCordialement");
    expect(lu.cite).toContain("Pouvez-vous");
  });

  it("Gmail en HTML : le bloc gmail_quote", () => {
    const html = `<div dir="ltr">Prix joint.<div><b>Livraison jeudi</b></div></div><br><div class="gmail_quote"><div dir="ltr" class="gmail_attr">Le jeu. 11 déc. 2026 à 21:38, BATI invest a écrit :<br></div><blockquote class="gmail_quote">Bonjour,<br>Pouvez-vous me chiffrer…</blockquote></div>`;
    const texte = texteDuHtml(html)!;
    expect(texte).toContain(SEPARATEUR_CITATION);
    const lu = lireEmail(texte);
    expect(lu.nouveau).toBe("Prix joint.\n*Livraison jeudi*");
    expect(lu.cite).toContain("Pouvez-vous me chiffrer");
  });

  it("Outlook (appli et web) en texte : le trait, puis De, Envoyé, À, Objet", () => {
    const t = `Ci-joint notre devis.\n\nCordialement,\nJean\n\n________________________________\nDe : BATI invest via Mobiiz <bati-invest.k2@mobiiz.fr>\nEnvoyé : jeudi 11 décembre 2026 21:38\nÀ : contact@negoce.fr\nObjet : [Mobiiz] Demande de prix\n\n${DEMANDE}`;
    const lu = lireEmail(t);
    expect(lu.nouveau).toBe("Ci-joint notre devis.\n\nCordialement,\nJean");
    expect(lu.cite).toMatch(/^_{8,}/);
    expect(lu.cite).not.toContain("[Mobiiz]");
  });

  it("Outlook en anglais : -----Original Message-----", () => {
    const lu = lireEmail(`OK for Thursday.\n\n-----Original Message-----\nFrom: BATI invest\nSent: Thursday\nSubject: Demande`);
    expect(lu.nouveau).toBe("OK for Thursday.");
    expect(lu.cite).toContain("From: BATI invest");
  });

  it("Outlook en HTML : divRplyFwdMsg, lignes en div collées (la cause du fil illisible)", () => {
    const html = `<div>Test réponses</div><div id="appendonsend"></div><hr style="display:inline-block;width:98%"><div id="divRplyFwdMsg"><b>De :</b> BATI invest via Mobiiz<br><b>Envoyé :</b> jeudi 11 décembre 2026 21:38<br><b>Objet :</b> [Mobiiz] Demande de prix</div><div>Bonjour,</div><div>Pouvez-vous me chiffrer…</div>`;
    const lu = lireEmail(texteDuHtml(html));
    expect(lu.nouveau).toBe("Test réponses");
    expect(lu.cite).toContain("Pouvez-vous me chiffrer");
  });

  it("Outlook iPhone : un texte déjà gardé sans retour à la ligne avant « Le … a écrit : »", () => {
    const lu = lireEmail("Test réponsesLe 11 déc. à 21:38, BATI invest via Mobiiz a écrit :\nBonjour,\nPouvez-vous me chiffrer…");
    expect(lu.nouveau).toBe("Test réponses");
    expect(lu.cite).toMatch(/^Le 11 déc\. à 21:38/);
  });

  it("Orange / Wanadoo : « > Message du … » puis « > De : »", () => {
    const t = `Bonjour, c'est noté.\n\n> Message du 11/12/26 21:38\n> De : "BATI invest via Mobiiz" <bati-invest.k2@mobiiz.fr>\n> A : contact@wanadoo.fr\n> Objet : [Mobiiz] Demande de prix\n>\n> Bonjour,`;
    const lu = lireEmail(t);
    expect(lu.nouveau).toBe("Bonjour, c'est noté.");
    expect(lu.cite).toContain("Message du 11/12/26");
  });

  it("Orange en HTML (blockquote) et Free / Zimbra (----- Mail original -----)", () => {
    expect(lireEmail(texteDuHtml(`<p>Bien reçu.</p><blockquote type="cite"><p>Bonjour,</p></blockquote>`)).nouveau).toBe("Bien reçu.");
    expect(lireEmail("Prix ci-joint.\n\n----- Mail original -----\nDe: BATI invest\nÀ: x\nEnvoyé: jeudi").nouveau).toBe("Prix ci-joint.");
  });
});

describe("la sûreté : jamais le texte nouveau caché", () => {
  it("une réponse glissée entre deux citations reste entière", () => {
    const t = "> Vous avez les ardoises ?\nOui, en stock.\n> Et le zinc ?\nSur commande.";
    expect(lireEmail(t)).toEqual({ nouveau: t, cite: null, signature: null });
  });

  it("un transfert sans texte nouveau s'affiche en entier", () => {
    const t = "-----Original Message-----\nFrom: x\nSent: y\nBonjour";
    expect(lireEmail(t).nouveau).toBe(t);
    expect(lireEmail(t).cite).toBeNull();
  });

  it("« De : » dans une phrase n'est pas un en-tête", () => {
    const t = "Bonjour,\nDe : notre côté, livraison jeudi.\nCordialement";
    expect(lireEmail(t).nouveau).toBe(t);
  });

  it("un message qui n'est QUE des mentions reste affiché", () => {
    const t = "Ce message et toutes les pièces jointes sont confidentiels.";
    expect(lireEmail(t).nouveau).toBe(t);
  });
});

describe("la signature et les mentions légales", () => {
  it("« -- », mentions de confidentialité, « Envoyé depuis Outlook pour iOS »", () => {
    expect(lireEmail("Prix joint.\n-- \nJean Dupont\n06 12 34 56 78")).toEqual({ nouveau: "Prix joint.", cite: null, signature: "-- \nJean Dupont\n06 12 34 56 78" });
    const lu = lireEmail("Prix joint.\n\nCordialement, Jean\n\nCe message et toutes les pièces jointes sont confidentiels et établis à l'intention exclusive de ses destinataires.");
    expect(lu.nouveau).toBe("Prix joint.\n\nCordialement, Jean");
    expect(lu.signature).toMatch(/^Ce message/);
    expect(lireEmail("OK\n\nEnvoyé depuis Outlook pour iOS<https://aka.ms/o0ukef>").signature).toMatch(/^Envoyé depuis Outlook/);
  });

  it("« Cordialement » et le nom restent (on ne sait pas les reconnaître sans risque)", () => {
    expect(lireEmail("Prix joint.\nCordialement,\nJean Dupont").signature).toBeNull();
  });
});

describe("l'affichage", () => {
  it("le préfixe « [Mobiiz] » ne se montre jamais", () => {
    expect(lireEmail("[Mobiiz] Demande de prix").nouveau).toBe("Demande de prix");
  });

  it("les liens : nus, « www. », et « libellé<url> » d'Outlook ; le gras « *mot* »", () => {
    expect(morceauxDuTexte("Voir la ligne<https://test.mobiiz.fr/n/abc> merci.")).toEqual([
      { sorte: "texte", texte: "Voir la " },
      { sorte: "lien", texte: "ligne", url: "https://test.mobiiz.fr/n/abc" },
      { sorte: "texte", texte: " merci." },
    ]);
    expect(morceauxDuTexte("Site : www.negoce.fr.")).toEqual([
      { sorte: "texte", texte: "Site : " },
      { sorte: "lien", texte: "negoce.fr", url: "https://www.negoce.fr" },
      { sorte: "texte", texte: "." },
    ]);
    expect(morceauxDuTexte("Livraison *jeudi matin* 2*3")).toEqual([
      { sorte: "texte", texte: "Livraison " },
      { sorte: "gras", texte: "jeudi matin" },
      { sorte: "texte", texte: " 2*3" },
    ]);
    expect(paragraphesDuTexte("Un\ndeux\n\nTrois")).toHaveLength(2);
    expect(texteDuHtml(`<p>Bonjour,</p><p>Voir <a href="https://negoce.fr/devis">le devis</a> &amp; <strong>merci</strong></p><div>A</div><div>B</div><div><br></div><div>C</div>`)).toBe("Bonjour,\n\nVoir le devis<https://negoce.fr/devis> & *merci*\n\nA\nB\n\nC");
  });

  it("l'aperçu d'un message replié : le début du texte nouveau, jamais la citation", () => {
    expect(apercuEmail("Test réponses\n\n> Le 11 déc. à 21:38, X a écrit :\n> Bonjour")).toBe("Test réponses");
  });

  it("les initiales de l'avatar", () => {
    expect(initialesExpediteur("Gregory Roy")).toBe("GR");
    expect(initialesExpediteur("Tuilerie de l'Ouest")).toBe("TO");
    expect(initialesExpediteur("contact@negoce.fr")).toBe("C");
  });

  it("une image de signature n'est pas une pièce jointe ; une photo ou un PDF, si", () => {
    expect(estImageDeSignature({ nom: "image001.png", type: "image/png", taille: 25_000 })).toBe(true);
    expect(estImageDeSignature({ nom: "logo.gif", type: "image/gif", taille: 4_000 })).toBe(true);
    expect(estImageDeSignature({ nom: "IMG_2034.jpg", type: "image/jpeg", taille: 2_400_000 })).toBe(false);
    expect(estImageDeSignature({ nom: "devis.pdf", type: "application/pdf", taille: 3_000 })).toBe(false);
  });
});

describe("un e-mail hostile ne gèle jamais la lecture (recette de nuit, 25 décembre 2026)", () => {
  it("une entité numérique qui n'existe pas est retirée, sans erreur", () => {
    expect(texteDuHtml("<p>A&#x110000;B&#1114112;C&#xD800;D&#0;E&#233;</p>")).toBe("ABCDEé");
  });

  it("des milliers de balises ouvertes jamais fermées et des suites d'espaces se lisent sans geler", () => {
    const cas = [
      "<a href='https://exemple.fr/x'>".repeat(20000) + "<!--".repeat(20000) + "<b>".repeat(20000),
      "<div ".repeat(40000),
      "<".repeat(200000),
      "<p>fin</p>" + " ".repeat(190000) + "x",
      "<script>".repeat(30000),
      "<a href='https://exemple.fr/".repeat(8000),
    ];
    for (const html of cas) {
      const t = Date.now();
      texteDuHtml(html);
      expect(Date.now() - t).toBeLessThan(3000);
    }
  });

  it("le lien, le gras, le commentaire et le style d'un vrai e-mail sont lus comme avant", () => {
    expect(texteDuHtml(`<head><style>p{color:red}</style></head><!-- caché --><p>Voir <A HREF="https://negoce.fr/devis">le devis</A> et <STRONG>merci</STRONG></p>`)).toBe("Voir le devis<https://negoce.fr/devis> et *merci*");
  });
});
