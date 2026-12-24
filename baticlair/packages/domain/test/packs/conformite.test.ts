import { describe, expect, it } from "vitest";
import { PACKS, calculerLaListe, ficheVide, sansAccent } from "../../src/packs/index.js";

/** Marques et références : une désignation de pack est générique, jamais une référence inventée. */
const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|ursa|rockwool|velux|legrand|schneider|hager|weber|parexlanko|lafarge|vicat|geberit|grohe|nicoll|wavin|somfy|tollens|zolpan|dulux|ripolin|vmzinc|rheinzink|wurth|spit|fischer|simpson|sika|bostik|tarkett|gerflor|soprema|siplast|atlantic|thermor|wago|rehau|comap|pam|bubendorff|k-?line|lapeyre|placomix|optima|stil|prégy|pregy)\b/i;

describe("chaque pack respecte le contrat commun", () => {
  it("identifiants uniques, mots en minuscules sans accent, questions lisibles", () => {
    expect(new Set(PACKS.map((p) => p.id)).size).toBe(PACKS.length);
    for (const p of PACKS) {
      expect(p.ouvrages.length, p.id).toBeGreaterThan(0);
      expect(p.lexique.length, p.id).toBeGreaterThan(0);
      expect(p.questionsTypes.length, p.id).toBeGreaterThan(0);
      expect(new Set(p.ouvrages.map((o) => o.id)).size, p.id).toBe(p.ouvrages.length);
      for (const o of p.ouvrages) {
        const ou = `${p.id}/${o.id}`;
        expect(o.mots.length, ou).toBeGreaterThan(0);
        for (const m of o.mots) expect(m, ou).toBe(sansAccent(m));
        expect(new Set(o.champs.map((c) => c.cle)).size, ou).toBe(o.champs.length);
        expect(o.besoins.length, ou).toBeGreaterThan(0);
        for (const c of o.champs) {
          expect(c.question.trim().endsWith("?"), `${ou}.${c.cle} : ${c.question}`).toBe(true);
          expect(c.question.length, `${ou}.${c.cle}`).toBeLessThanOrEqual(110);
          for (const m of c.mots ?? []) expect(m, `${ou}.${c.cle}`).toBe(sansAccent(m));
          if (c.type === "choix") {
            expect((c.choix ?? []).length, `${ou}.${c.cle}`).toBeGreaterThanOrEqual(2);
            for (const x of c.choix ?? []) {
              expect(x.mots.length, `${ou}.${c.cle}=${x.valeur}`).toBeGreaterThan(0);
              for (const m of x.mots) expect(m, `${ou}.${c.cle}=${x.valeur}`).toBe(sansAccent(m));
            }
          } else expect(c.unite, `${ou}.${c.cle}`).toBeDefined();
        }
        for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${ou} : dépend de ${d}`).toBe("nombre");
      }
    }
  });

  it("un même ouvrage ou un même mot n'appartient pas à deux packs (une fiche peut mêler les métiers)", () => {
    const vus = new Map<string, string>();
    for (const p of PACKS) for (const o of p.ouvrages) for (const m of o.mots) {
      expect(vus.get(m) === undefined || vus.get(m) === p.id, `« ${m} » déclenche ${vus.get(m)} et ${p.id}`).toBe(true);
      vus.set(m, p.id);
    }
    // Une forme du lexique d'un pack ne réécrit pas un mot d'un autre pack.
    for (const p of PACKS) for (const l of p.lexique) for (const f of l.formes) {
      const autre = vus.get(sansAccent(f));
      expect(autre === undefined || autre === p.id, `la forme « ${f} » de ${p.id} est un mot de ${autre}`).toBe(true);
    }
  });

  it("aucune désignation ne porte de marque, de « undefined » ni de « NaN », même quand l'artisan ne sait rien", () => {
    for (const p of PACKS) for (const o of p.ouvrages) {
      const fiche = ficheVide();
      fiche.ouvrages.push({ n: 1, pack: p.id, ouvrage: o.id, donnees: {}, inconnus: o.champs.map((c) => c.cle), confirmes: [] });
      const liste = calculerLaListe(PACKS, fiche);
      for (const l of liste.lignes) {
        const texte = `${l.designation} | ${l.texte} | ${l.calcul} | ${l.aPreciser ?? ""}`;
        expect(texte, `${p.id}/${o.id}`).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, `${p.id}/${o.id}`).not.toMatch(MARQUES);
        // Sans donnée, aucune quantité : Mobiiz ne calcule pas sur du vide.
        expect(l.quantite, `${p.id}/${o.id} : ${l.designation}`).toBeNull();
      }
      for (const r of liste.rappels) expect(r).not.toMatch(MARQUES);
    }
  });

  it("chaque choix donne une liste propre : ni marque ni trou, et une quantité entière positive", () => {
    for (const p of PACKS) for (const o of p.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      // Chaque valeur de chaque choix, les autres choix au premier, les nombres à 7.
      const variantes = choix.length === 0 ? [{}] : choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })));
      for (const v of variantes) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        const fiche = ficheVide();
        fiche.ouvrages.push({ n: 1, pack: p.id, ouvrage: o.id, donnees, inconnus: [], confirmes: [] });
        for (const l of calculerLaListe(PACKS, fiche).lignes) {
          const ou = `${p.id}/${o.id} ${JSON.stringify(v)} : ${l.designation}`;
          expect(`${l.designation} ${l.texte} ${l.calcul} ${l.aPreciser ?? ""}`, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(`${l.designation} ${l.texte}`, ou).not.toMatch(MARQUES);
          if (l.quantite !== null) {
            // Entière, sauf ce qui se vend au détail sous une unité (0,24 m³ de béton).
            expect(Number.isInteger(l.quantite) || (l.quantite! < 1 && l.unite === "m³"), ou).toBe(true);
            expect(l.quantite, ou).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});
