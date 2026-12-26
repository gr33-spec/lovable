import { writeFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import {
  calculerLaFiche,
  comprendreEnCode,
  controleFinal,
  ficheDeLaDictee,
  ouvrageNomme,
  unTour,
  ROOFING_REFERENTIAL as ref,
  type EngineAnswer,
  type FicheDeChantier,
  type LectureDevis,
} from "../src/index.js";
import { CONVERSATIONS, type Conversation, type Entree } from "./banc-conversationnel/conversations.js";

/**
 * LE BANC CONVERSATIONNEL (Greg, 29 novembre 2026). Pour chaque conversation : la liste finale attendue, ligne par ligne,
 * RÈGLE CHANGÉE (Greg, 14 décembre 2026) : les ardoises se comptent par la table Cupa, format ET crochet ; les attendus
 * des conversations d'ardoise ont bougé d'environ 3 % (crochet arrondi au cm, recouvrement posé = celui du crochet).
 * IDENTIQUE à celle de la fiche corrigée donnée directement ; par le lecteur en code et par l'IA enregistrée (relue par le
 * code) ; jamais une phrase dite dans la liste ; le contrôle final passe avant l'envoi.
 */
const AFFICHE = process.env.BANC_AFFICHE === "1";
const SORTIES: Record<string, string[]> = {};
if (AFFICHE) afterAll(() => writeFileSync(process.env.BANC_SORTIE ?? "/dev/null", JSON.stringify(SORTIES, null, 1)));

/** Un devis écrit, lu par le code comme le moteur lit une ligne « fourniture et pose » (sans IA). */
function lectureDuDevis(lignes: { designation: string; quantite: string | null; unite: string | null }[]): LectureDevis {
  return {
    metier: "roofing",
    lots: [],
    fiche: { donnees: [] },
    bref: [],
    questions: [],
    contexte: null,
    notes: [],
    lignes: lignes.map((l, i) => ({
      ref: String(i + 1),
      role: "fourniture_et_pose",
      designation: l.designation,
      quantite: l.quantite,
      unite: l.unite,
      fournitures: [{ nom: l.designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }],
    })),
  };
}

const ficheDeLEntree = (e: Entree): FicheDeChantier => ("devis" in e ? { lecture: lectureDuDevis(e.devis), donnees: {} } : ficheDeLaDictee(ref, "voix" in e ? e.voix : e.texte));

/** L'artisan répond aux questions : la réponse dite par la conversation, sinon le premier bouton, sinon « Je ne sais pas ». */
function repondre(c: Conversation, f: FicheDeChantier, posees: { cle: string; fiche: FicheDeChantier }[] = []): FicheDeChantier {
  let fiche = f;
  for (let i = 0; i < 40; i++) {
    const q = calculerLaFiche(ref, fiche).questions[0];
    if (!q) break;
    posees.push({ cle: q.key, fiche });
    const dite = c.reponses?.find(([re]) => re.test(q.key))?.[1];
    // Un produit se choisit par son identifiant ; une donnée, par sa valeur et son unité.
    const premier: EngineAnswer = !q.options?.length ? null : q.key.startsWith("product:") ? q.options[0]!.value : { value: q.options[0]!.value, unit: q.unit ?? "u" };
    fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: dite !== undefined ? dite : premier } };
  }
  return fiche;
}

const finale = (f: FicheDeChantier) => calculerLaFiche(ref, { ...f, donnees: { ...f.donnees, "suggestions:choisies": "aucune" } });
const lignes = (f: FicheDeChantier) => {
  const p = finale(f).purchase;
  return [...p.toBuy.map((b) => `${b.label} = ${b.quantity}`), ...p.toQuote.map((b) => `À chiffrer : ${b.label}${b.measure ? ` (${b.measure})` : ""}`)];
};

function jouer(c: Conversation, par: "code" | "ia") {
  const posees: { cle: string; fiche: FicheDeChantier }[] = [];
  let fiche = repondre(c, ficheDeLEntree(c.entree), posees);
  const messages: string[] = [];
  for (const t of c.tours) {
    const u = unTour(ref, fiche, t.dit, (vue) => (par === "code" ? comprendreEnCode(ref, vue, t.dit) : t.ia));
    messages.push(u.message);
    fiche = repondre(c, u.fiche, posees);
  }
  return { fiche, messages, lignes: lignes(fiche), posees };
}

/**
 * RÈGLE ABSOLUE (Greg, 29 novembre 2026 : « j'avais dit 54 m² dans ma dictée, et Mobiiz m'a redemandé la surface ») : une info
 * déjà donnée n'est jamais redemandée. Au moment où une question se pose, sa donnée n'est ni dans la fiche, ni dans la
 * mesure d'un élément : une surface quand une couverture a ses m², une longueur quand l'ouvrage a ses mètres.
 */
function dejaDonnee(cle: string, fiche: FicheDeChantier): string | null {
  const base = cle.replace(/^engine:/, "");
  if (fiche.donnees[base] != null) return `« ${base} » est déjà répondue`;
  const nom = /^param:([a-z_]+)/.exec(base)?.[1];
  if (!nom) return null;
  for (const l of fiche.lecture.lignes) {
    const w = ref.workItems.find((x) => x.id === (l.fournitures.find((f) => f.ouvrage)?.ouvrage ?? ouvrageNomme(ref, l.designation)?.id));
    const p = w?.params.find((x) => x.key === nom && x.fromLineQuantity);
    if (!p || !l.quantite) continue;
    const u = l.unite === "m²" ? "m2" : l.unite === "ml" ? "m" : l.unite;
    if (p.unit === u) return `« ${nom} » est la mesure dite de « ${l.designation} » (${l.quantite} ${l.unite})`;
  }
  return null;
}

function directe(c: Conversation): FicheDeChantier {
  const f = ficheDeLEntree(c.direct.entree);
  return repondre(c, { ...f, donnees: { ...f.donnees, ...(c.direct.donnees ?? {}) } });
}

describe("le banc conversationnel : la liste suit la fiche, quelles que soient les corrections", () => {
  it("au moins 15 conversations, par le devis, le texte et la voix", () => {
    expect(CONVERSATIONS.length).toBeGreaterThanOrEqual(15);
    for (const k of ["devis", "texte", "voix"]) expect(CONVERSATIONS.some((c) => k in c.entree)).toBe(true);
  });

  for (const c of CONVERSATIONS) {
    // Chaque conversation se rejoue en plusieurs secondes : 20 s de marge quand la chaîne complète charge la machine.
    describe(`${c.id} · ${c.titre}`, { timeout: 20_000 }, () => {
      it("par le lecteur en code : la liste attendue, la même que la fiche corrigée donnée directement", () => {
        const r = jouer(c, "code");
        const direct = lignes(directe(c));
        if (AFFICHE) SORTIES[c.id] = r.lignes;
        if (AFFICHE) console.log(`### ${c.id} ${c.titre}\n${c.tours.map((t, i) => `> ${t.dit}\n  ${r.messages[i]}`).join("\n")}\n  ${r.lignes.join("\n  ")}\n  DIRECT :\n  ${direct.join("\n  ")}`);
        expect(r.lignes).toEqual(direct);
        if (!AFFICHE) expect(r.lignes).toEqual(c.attendu);
        c.tours.forEach((t, i) => expect(r.messages[i]!.startsWith(t.compris), `${c.id}, tour ${i + 1} : « ${r.messages[i]} »`).toBe(true));
      });

      it("par l'IA enregistrée, relue par le code : la même liste", () => {
        expect(jouer(c, "ia").lignes).toEqual(lignes(directe(c)));
      });

      it("une info déjà donnée n'est jamais redemandée", () => {
        for (const par of ["code", "ia"] as const) {
          // Une surface dite (« 54 m² », « 54 mètres carrés ») dans ce que l'artisan a dit ou écrit : jamais « Surface du toit ? ».
          const dits = [JSON.stringify(c.entree), ...c.tours.map((t) => t.dit)].join(" ");
          const surfaceDite = /\d+(?:[.,]\d+)?\s*(?:m²|m2|m[eè]tres?\s+carr[ée]s?)/i.test(dits);
          const redemandees = jouer(c, par).posees.flatMap((q) => {
            if (surfaceDite && /param:surface\b/.test(q.cle)) return [`${q.cle} : la surface est dite`];
            const d = dejaDonnee(q.cle, q.fiche);
            return d ? [`${q.cle} : ${d}`] : [];
          });
          expect(redemandees, par).toEqual([]);
        }
      });

      // NE JAMAIS REDEMANDER CE QUI EST DÉJÀ DIT (Greg, 26 décembre 2026) : la longueur de gouttière, des rives ou du faîtage
      // se tire de la fiche chantier (longueur du pan, rampant) ; sa question ne se pose jamais.
      if (c.jamais?.length) it("aucune question redondante (donnée déductible de la fiche)", () => {
        for (const par of ["code", "ia"] as const) {
          const posees = jouer(c, par).posees.map((q) => q.cle);
          expect(posees.filter((k) => c.jamais!.some((re) => re.test(k))), par).toEqual([]);
        }
      });

      // LE MOTEUR CALCULE (Greg, 26 décembre 2026) : une quantité que le moteur sait calculer, ou qui a sa valeur standard dans
      // la base (coudes par descente, développé de la bande, pointes), ne se demande jamais, dans aucune conversation.
      it("jamais une question sur une quantité que le moteur calcule (coudes, développé, pointes)", () => {
        for (const par of ["code", "ia"] as const) {
          const posees = jouer(c, par).posees.map((q) => q.cle);
          expect(posees.filter((k) => /coudes_par_descente|^param:developpe(?:@|$)|pointes?/.test(k)), par).toEqual([]);
        }
      });

      it("jamais une phrase dite dans la liste, et le contrôle final passe", () => {
        const { fiche, lignes: l } = jouer(c, "code");
        for (const t of c.tours) expect(l.join(" | ")).not.toContain(t.dit);
        const controle = controleFinal(ref, fiche, finale(fiche));
        if (!AFFICHE) expect(controle.map((p) => p.texte)).toEqual([]);
      });
    });
  }
});

describe("le contrôle final, avant tout envoi : chaque défaut revient aux questions", () => {
  const avec = (f: FicheDeChantier, donnees: Record<string, EngineAnswer>) => ({ ...f, donnees: { ...f.donnees, ...donnees } });
  const repondue = (texte: string) => repondre(CONVERSATIONS[0]!, ficheDeLaDictee(ref, texte));
  const controle = (f: FicheDeChantier) => controleFinal(ref, f, finale(f));

  it("la phrase dite envoyée telle quelle (le défaut du 29 novembre) est arrêtée, avec « Oui, retire-la »", () => {
    const f = repondue("50 m² d'ardoise 32x22");
    // L'ancienne conversation ajoutait la phrase comme un article.
    const brute = { ...f, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, { ...f.lecture.lignes[0]!, ref: "dit1:1", designation: "Finalement la pente est à 45°", quantite: null, unite: null, fournitures: [{ ...f.lecture.lignes[0]!.fournitures[0]!, nom: "Finalement la pente est à 45°" }] }] } };
    const p = controle(brute);
    expect(p.map((x) => x.code)).toContain("texte_brut");
    const bouton = p.find((x) => x.code === "texte_brut")!.doute.boutons[0]!;
    expect(bouton.label).toBe("Oui, retire-la");
    const apres = unTour(ref, { ...brute, donnees: { ...brute.donnees, "conversation:doute": JSON.stringify(p[0]!.doute) } }, "Oui, retire-la", () => ({ modifications: [], doute: null }));
    expect(controle(apres.fiche)).toEqual([]);
  });

  // RÈGLE CHANGÉE (Greg, 13 décembre 2026 : « avertir sans imposer ») : avant, le contrôle bloquait l'envoi et redemandait la
  // pente (« il faut 25° au moins », 30° / 35° / 45°) → la pente dite est gardée, le pureau déduit (aucune question), les ardoises calculées.
  it("une pente dite ne bloque rien et ne compte plus : rien au contrôle, la liste est calculée", () => {
    const f = repondue("60 m² d'ardoise 32x22 avec une pente de 20°");
    expect(controle(f)).toEqual([]);
    expect(lignes(f).some((l) => /^Ardoises naturelles .*32×22 = \d/.test(l))).toBe(true);
    expect(lignes(f).some((l) => /^Crochets.*m²/.test(l))).toBe(false);
  });

  it("deux surfaces pour la même couverture : une question, « En tout » ou l'une des deux", () => {
    const f = repondue("50 m² d'ardoise 32x22");
    const deux = { ...f, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, { ...f.lecture.lignes[0]!, ref: "dit1:1", quantite: "20" }] } };
    const q = controle(deux).find((x) => x.code === "deux_surfaces")!.doute;
    expect(q.boutons.map((b) => b.label)).toEqual(["En tout (70 m²)", "Seulement 50 m²", "Seulement 20 m²"]);
  });

  it("un article en double : « C'est le même ? »", () => {
    const f = repondue("2 chatières, 2 chatières");
    const p = controle(avec(f, {}));
    expect(p.map((x) => x.code)).toContain("doublon");
  });
});

/**
 * HABITUDE APPLIQUÉE, JAMAIS REDEMANDÉE (Greg, 6 décembre 2026, iPhone : « Taille des crochets : 9 cm, comme d'habitude », puis
 * « Tes crochets d'ardoise font quelle taille ? »). Chaque conversation est rejouée avec une habitude d'entreprise sur CHAQUE
 * choix de l'artisan de la fiche (son premier bouton), dans le parcours (les choix `demandee` s'y posent) : une question sur
 * une donnée qui a son habitude est un échec.
 */
describe("le banc conversationnel : une habitude n'est jamais redemandée", () => {
  const habitudes: Record<string, string> = {};
  for (const w of ref.workItems) for (const d of w.params) if (d.kind === "artisan_preference" && d.choices?.length && habitudes[d.key] === undefined) habitudes[d.key] = d.choices[0]!.value;

  it("aucune question sur une donnée qui a son habitude, dans aucune conversation", () => {
    expect(Object.keys(habitudes)).toContain("longueur_crochet");
    const fautes: string[] = [];
    for (const c of CONVERSATIONS) {
      let fiche = ficheDeLEntree(c.entree);
      for (let i = 0; i < 40; i++) {
        const q = calculerLaFiche(ref, fiche, { demanderLaCommune: true, preferences: { params: habitudes } }).purchase.questions.find((x) => x.question)?.question;
        if (!q) break;
        const nom = /^(?:engine:)?param:([a-z0-9_]+)/.exec(q.key)?.[1];
        if (nom && habitudes[nom] !== undefined) fautes.push(`${c.id} : « ${q.text} » (${q.key}) alors que l'habitude est ${habitudes[nom]}`);
        const o = q.options?.[0];
        fiche = { ...fiche, donnees: { ...fiche.donnees, [q.key]: o ? (q.key.startsWith("product:") ? o.value : { value: o.value, unit: q.unit ?? "u" }) : q.unit === "m" || q.unit === "m2" ? { value: "10", unit: q.unit } : null } };
      }
    }
    expect(fautes).toEqual([]);
  }, 60_000);
});
