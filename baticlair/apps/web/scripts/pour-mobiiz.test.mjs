import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// SEULEMENT LUI (Greg, 27 décembre 2026 : un dessin animé derrière lui, « Oh merde ! » écrit comme son message).
const { enClair, sansLaTele, estOui, phraseEnSuspens, pourMobiiz } = await import("../src/lib/pour-mobiiz.ts");
const QUESTIONS = ["Décris-moi ton chantier, prends ton temps.", "Modèle de gouttière ? Demi-ronde, nantaise, havraise, ou autre.", "Combien de descentes ?", "Ta liste est prête. Tu veux changer quelque chose ? Dis-le-moi.", "Comme d'habitude : Taille des crochets 11 cm, zinc naturel. C'est bon, ou tu changes quoi ?"];

const TELE = [
  // Les trois phrases de Greg.
  "Oh merde !", "J'ai besoin de", "Voici le contexte.",
  // Dessin animé, film.
  "Attention, il arrive !", "Viens vite, on va se cacher.", "Ha ha ha, tu ne m'auras jamais !", "Mais où est passé le petit chat ?", "Je suis le plus fort du monde !", "Oh non, pas encore lui.", "Regarde là-bas !", "Tu crois qu'il est parti ?", "Courez, courez !", "C'est magique !", "On a réussi, on est les meilleurs !", "Et maintenant, une nouvelle aventure commence.", "Ne t'inquiète pas, je suis là.", "Dépêche-toi, on va être en retard !", "Qui a mangé mon gâteau ?",
  // Radio, journal, publicité.
  "Il est huit heures, bonjour à tous.", "Le ministre a annoncé une réforme.", "Nous retrouvons tout de suite notre envoyé spécial.", "La météo reste perturbée sur le nord du pays.", "Et tout de suite, la suite de votre programme.", "Une victoire importante pour les Bleus hier soir.", "Appelez vite, l'offre est limitée.", "Merci d'avoir regardé cette vidéo.", "Sous-titrage Société Radio-Canada",
  // Quelqu'un d'autre dans la pièce.
  "Chéri, tu viens manger ?", "Tu as pensé au pain ?", "Les enfants, à table !", "Baisse un peu le son s'il te plaît.", "On part à quelle heure demain ?", "Attends, j'arrive.", "Il est où ton frère ?",
];
test("ce qui se dit autrement est compris ; dans le bruit, seule une réponse entière passe", () => {
  assert.equal(enClair("Ch'sais pas."), "Je ne sais pas.");
  assert.equal(enClair("Euh, j'sais pas"), "Euh, je ne sais pas");
  assert.equal(enClair("Je sais pas."), "Je ne sais pas.");
  assert.equal(enClair("Je ne sais pas."), "Je ne sais pas.");
  assert.equal(enClair("Demironde."), "Demi-ronde.");
  const c = { question: "Modèle de gouttière ? Zinc demi-ronde, ou PVC.", fond: true };
  for (const t of ["Non, tout va bien.", "tout à la porte l'on sonne.", "Le modèle?", "Un modèle courant.", "Voici une gouttière."]) assert.notEqual(pourMobiiz(t, c), "oui", t);
  assert.equal(pourMobiiz("La gouttière, elle est grise.", { ...c, niveau: 1 }), "oui");
  for (const t of ["Ch'sais pas", "Oui, c'est bon.", "Non merci.", "Demironde.", "Demi-ronde en zinc", "Finalement, mets huit mètres de gouttière en plus.", "Non merci, mon chantier est complet.", "Pourquoi tu as mis autant de pointes ?", "Tout.", "J'achète tout fait.", "PVC"]) assert.equal(pourMobiiz(t, c), "oui", t);
});

test("la télé collée devant sa phrase est retirée, ses mots à lui restent", () => {
  const c = { question: "Crochets : chevrons ou bandeau ? Sur les chevrons, ou en façade." };
  assert.equal(sansLaTele("Bien ostoir, tiens-toi bien, en façade sur le bandeau.", c), "En façade sur le bandeau.");
  assert.equal(sansLaTele("Soudain, je façonne tout moi-même.", c), "Je façonne tout moi-même.");
  for (const t of ["Finalement, mets huit mètres de gouttière en plus.", "Non, en façade.", "Oui, c'est bon."]) assert.equal(sansLaTele(t, c), t);
});

test("par-dessus la voix de Mobiiz, l'écho mêlé à la télé ne passe jamais ; une vraie phrase, oui (vraie conversation, 27 décembre 2026)", () => {
  const c = { question: "Je prends : Lignes de gouttière 1 côté. C'est bon, ou tu changes quoi ?", niveau: null, parDessus: true };
  for (const t of ["Ligne de basses américaine", "Aucun point.", "Tout ce qui est commencé est garanti.", "Ça dépend.", "C'est", "Très bien c'est", "Le chat dort sur le canapé."]) assert.notEqual(pourMobiiz(t, c), "oui", t);
  for (const t of ["Oui, c'est bon.", "Non !", "Stop", "Ajoute deux descentes de trois mètres.", "Mets-en quarante mètres", "En zinc.", "J'achète tout fait.", "Je ne sais pas."]) assert.equal(pourMobiiz(t, c), "oui", t);
});

test("la télé, la radio, quelqu'un d'autre : jamais pris pour lui, quelle que soit la question", () => {
  for (const question of QUESTIONS) for (const t of TELE) assert.notEqual(pourMobiiz(t, { question, niveau: 0.3 }), "oui", `${t} / ${question}`);
});
test("même aussi forte que sa voix, la télé n'est jamais une réponse (au pire, « C'est à moi que tu parles ? »)", () => {
  const passe = TELE.filter((t) => QUESTIONS.some((question) => pourMobiiz(t, { question, niveau: null }) === "oui"));
  assert.deepEqual(passe, []);
});
test("un fragment court ne demande rien", () => {
  for (const t of ["Oh merde !", "J'ai besoin de", "Voici le contexte.", "Regarde là-bas !"]) assert.equal(pourMobiiz(t, { question: QUESTIONS[1] }), "non", t);
});

test("l'artisan est toujours entendu", () => {
  const dits = [
    ["Oui, c'est bon.", 4], ["Non, plutôt du 9 cm.", 4], ["Demi-ronde.", 1], ["Nantaise", 1], ["Deux.", 2], ["Une seule.", 2], ["Je ne sais pas.", 1], ["Rien, vas-y.", 3], ["Ajoute deux Velux.", 3], ["Enlève la dernière ligne.", 3],
    ["Descente 3 m de hauteur, 3 coudes, 1 dauphin, colliers.", 0], ["Tu m'entends ?", 0], ["Pourquoi tu as mis autant de pointes ?", 3], ["C'est tout.", 0], ["Je me suis trompé.", 1], ["Soixante-dix mètres carrés.", 0], ["Le rampant fait sept mètres.", 0], ["Calcule.", 3], ["J'achète tout fait.", 1], ["Pourquoi t'as mis autant de pointes ?", 1], ["D'accord, c'est parfait, merci.", 1], ["Je les commande.", 1], ["Bah les deux.", 1], ["Non merci, mon chantier est complet.", 3],
  ];
  for (const [t, i] of dits) assert.equal(pourMobiiz(t, { question: QUESTIONS[i] }), "oui", t);
  // Un nom que personne ne peut deviner, quand la question l'attend.
  for (const [t, question] of [["Ploubazlanec", "Commune du chantier ?"], ["Volnay", "Quel modèle de tuile ?"], ["C'est à Paimpol", "Commune du chantier ?"], ["Vert sapin", "Teinte ?"]]) assert.equal(pourMobiiz(t, { question }), "oui", t);
});
test("il parle plus loin du téléphone : le chantier passe ; un « oui » faible attend qu'il le répète", () => {
  assert.equal(pourMobiiz("Dix mètres de gouttière zinc", { question: "", niveau: 0.2 }), "oui");
  assert.equal(pourMobiiz("Oui.", { question: "C'est bon ?", niveau: 0.2 }), "non");
  assert.equal(pourMobiiz("Oui.", { question: "C'est bon ?", niveau: 0.2, insiste: true }), "oui");
});
test("une phrase commencée attend sa suite", () => {
  for (const t of ["J'ai besoin de", "Dix mètres de", "Et avec"]) assert.equal(phraseEnSuspens(t), true, t);
  for (const t of ["Dix mètres de gouttière", "Deux", "C'est tout"]) assert.equal(phraseEnSuspens(t), false, t);
  assert.equal(estOui("Oui oui, c'est à toi."), true);
  assert.equal(estOui("Non."), false);
});

// LES VRAIES PHRASES DE CHANTIER DU DÉPÔT (dictées de Greg et du banc) : aucune ne se perd.
// La première phrase raconte le chantier ; les suivantes répondent à Mobiiz, qui vient de demander ou de proposer quelque chose.
const EN_COURS = "Il manque peut-être les crochets et les naissances : je les ajoute ?";
const PIEGES = /disqueuse|mes clés|maman|Amara\.org|regardé cette vidéo/;
test("enlever ou ajouter un petit article se comprend toujours (perdus sans un mot jusqu'au 2 janvier 2027)", () => {
  for (const t of ["Enlève un angle.", "Enlève le mastic.", "Ajoute deux talons.", "Mets une baguette d'étain.", "Tu as oublié quelque chose ?"]) for (const question of QUESTIONS) assert.equal(pourMobiiz(t, { question }), "oui", `${t} / ${question}`);
});

test("toutes les dictées du banc passent", () => {
  const dossier = new URL("../../api/test/passe-lancement/scenarios/", import.meta.url);
  const rates = [];
  let n = 0;
  for (const f of readdirSync(dossier).filter((x) => x.endsWith(".json"))) {
    const s = JSON.parse(readFileSync(new URL(f, dossier), "utf8"));
    const dits = [...(s.etapes ?? []).filter((e) => typeof e.dire === "string").map((e, i) => [e.dire, i === 0 ? QUESTIONS[0] : EN_COURS]), ...(s.reponses ?? []).flatMap((r) => (typeof r.dire === "string" ? [[r.dire, `Laquelle ? ${String(r.valeur).replace(/-/g, " ")}. ${r.si.replace(/\W+/g, " ")} ?`]] : []))];
    for (const [t, question] of dits) {
      n++;
      // Ce qui n'est pas le chantier (la météo, une recette) : à voix haute, il l'ignore sans un mot.
      if (/météo|recette/.test(t)) continue;
      // Les scénarios de bruit (B24 à B26) : la radio, l'ouvrier, la famille. Ce sont des pièges, pas ses mots.
      if (PIEGES.test(t)) continue;
      // « Voilà. » tout seul ne demande rien et se dit sans arrêt à la radio : l'ignorer ne perd rien.
      if (/^voilà\.?$/i.test(t)) continue;
      if (pourMobiiz(t, { question }) !== "oui") rates.push(`${f} : ${t} / ${question}`);
    }
  }
  assert.ok(n > 20, `${n} phrases lues`);
  assert.deepEqual(rates, []);
});

// LES VRAIES CONVERSATIONS DU 27 DÉCEMBRE 2026 : « Vas-y, mets-les » attendait trois secondes une suite, « Une rive à gauche » et
// « C'est à Lannion ? » recevaient « C'est à moi que tu parles ? », « Et les pointes ? » se perdait.
test("un ordre fini n'attend pas de suite ; dans le calme, ses mots du chantier passent", () => {
  for (const t of ["Vas-y, mets-les.", "Enlève-la.", "Ajoute-les", "Garde-le."]) assert.equal(phraseEnSuspens(t), false, t);
  for (const t of ["Mets", "Ajoute les", "Avec les"]) assert.equal(phraseEnSuspens(t), t !== "Mets" && t !== "Ajoute les", t);
  for (const t of ["Une rive à gauche.", "C'est à Lannion?", "Et les pointes ?", "Il me faut les pattes aussi.", "Voilà, c'est bon."])
    for (const niveau of [null, 0.7, 1]) assert.equal(pourMobiiz(t, { question: "Voilà ta liste.", niveau }), "oui", `${t} ${niveau}`);
});

// LES DEUX PHRASES RESTÉES SANS RÉPONSE (50 vraies réponses du 27 décembre 2026) : « Et les pointes. », la télé crue allumée ; « Une seule. »
// écrit « Une salle » (remis en « Une seule » par `motsEntendus`, puis pris).
test("les deux phrases restées sans réponse passent", () => {
  assert.equal(pourMobiiz("Et les pointes ?", { question: "Ces voliges : 18 × 200 ?", niveau: 0.7, fond: true }), "oui");
  assert.notEqual(pourMobiiz("Et les pointes ?", { question: "Ces voliges : 18 × 200 ?", niveau: 0.3, fond: true }), "oui");
  assert.equal(pourMobiiz("Une seule.", { question: "Combien de descentes ?", niveau: 1 }), "oui");
});
