import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { boutonsDeLaQuestion, carteHabitudes, carteSuggestions, calculerMaListe, zoneDesQuestions } from "./discussion";
import { confirmerAnalyseDoffice } from "./confirmer-analyse";

/**
 * RECETTE DE LANCEMENT, LES 3 PROFILS (Greg, 12 décembre 2026) : le parcours complet sur un écran d'iPhone, du devis à
 * l'envoi au négoce, joué par un artisan pressé, un débutant et un couvreur de 60 ans peu à l'aise avec le téléphone.
 * Chaque écran est photographié et passé au crible (débordement, cibles de moins de 44 px, texte de moins de 14 px) ; le
 * relevé part dans `RECETTE_PROFILS` (dossier). Lancé seulement à la demande (`RECETTE_PROFILS=<dossier>`). Lecture
 * enregistrée du vrai devis de Greg (JEU-D2026-020) : aucun appel IA.
 */
const DOSSIER = process.env.RECETTE_PROFILS ?? "";
test.skip(!DOSSIER, "recette à la demande seulement");

type Releve = { profil: string; etape: string; ms: number; touchers: number; debordement: boolean; petitesCibles: string[]; petitTexte: string[]; note?: string };
const releves: Releve[] = [];

const PROFILS = [
  { nom: "presse", titre: "Artisan pressé", viewport: { width: 390, height: 844 }, zoom: 1, repond: "defaut" as const },
  { nom: "debutant", titre: "Débutant", viewport: { width: 390, height: 844 }, zoom: 1, repond: "jenesaispas" as const },
  { nom: "senior", titre: "Couvreur de 60 ans (iPhone SE, texte agrandi 125 %)", viewport: { width: 375, height: 667 }, zoom: 1.25, repond: "defaut" as const },
];

for (const p of PROFILS) {
  test.describe(p.titre, () => {
    // Texte agrandi comme le zoom de Safari (« aA », 125 %) : l'écran garde sa taille, la page voit une fenêtre plus petite
    // (375 × 667 → 300 × 534), dessinée plus grande. Le zoom CSS de Chrome, lui, laissait 100dvh trop haut d'un quart.
    test.use({ viewport: { width: Math.round(p.viewport.width / p.zoom), height: Math.round(p.viewport.height / p.zoom) }, deviceScaleFactor: 2 * p.zoom, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

    test(`parcours complet : ${p.titre}`, async ({ page }) => {
      test.setTimeout(600_000);
      await confirmerAnalyseDoffice(page);
      await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
        await page.getByRole("button", { name: "Passer", exact: true }).first().click();
      });
      await page.addLocatorHandler(page.getByRole("dialog", { name: "Avant d'envoyer" }), async () => {
        const d = page.getByRole("dialog", { name: "Avant d'envoyer" });
        await d.getByLabel("SIRET de ton entreprise").fill("73282932000074");
        if (!(await d.getByLabel("Ton prénom").inputValue())) await d.getByLabel("Ton prénom").fill("Jean");
        await d.getByLabel("Ton portable").fill("06 12 34 56 78");
        await d.getByRole("button", { name: "Continuer" }).click();
        await d.waitFor({ state: "detached" });
      });
      let touchers = 0;
      const debut = Date.now();
      const touche = async (l: ReturnType<Page["getByRole"]>) => {
        touchers++;
        await l.click();
      };
      const releve = async (etape: string, note?: string) => {
        await page.waitForTimeout(500);
        fs.mkdirSync(DOSSIER, { recursive: true });
        await page.screenshot({ path: path.join(DOSSIER, `${p.nom}-${String(releves.filter((r) => r.profil === p.nom).length + 1).padStart(2, "0")}-${etape}.png`) });
        const audit = await page.evaluate((ZOOM) => {
          const vis = (e: Element) => {
            const r = e.getBoundingClientRect();
            const s = getComputedStyle(e);
            return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && r.bottom > 0 && r.top < innerHeight;
          };
          const nom = (e: Element) => ((e.getAttribute("aria-label") || (e as HTMLElement).innerText || "").trim().replace(/\s+/g, " ").slice(0, 50));
          const petites = [...document.querySelectorAll("button, a, input, [role=button], select")]
            .filter(vis)
            .filter((e) => !(e as HTMLInputElement).type || !["hidden", "file"].includes((e as HTMLInputElement).type))
            .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
            .map((e) => `${nom(e) || e.tagName} (${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)})`);
          const textes: string[] = [];
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            const t = w.currentNode.textContent?.trim();
            const el = w.currentNode.parentElement;
            if (!t || t.length < 3 || !el || !vis(el)) continue;
            const z = ZOOM;
            const taille = parseFloat(getComputedStyle(el).fontSize) * z;
            if (taille < 14) textes.push(`${t.slice(0, 40)} (${taille.toFixed(1)} px)`);
          }
          return { debordement: document.documentElement.scrollWidth > innerWidth + 1, petites: [...new Set(petites)], textes: [...new Set(textes)] };
        }, p.zoom);
        releves.push({ profil: p.nom, etape, ms: Date.now() - debut, touchers, debordement: audit.debordement, petitesCibles: audit.petites, petitTexte: audit.textes, ...(note ? { note } : {}) });
      };

      // Compte (inscription complète, servie à /inscription).
      await page.goto("/inscription?metier=roofing");
      await page.getByLabel("Prénom et nom").fill("Jean Martin");
      await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${p.nom}`);
      await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
      await page.getByLabel("E-mail professionnel").fill(`recette-${p.nom}-${Date.now()}@example.fr`);
      await page.getByLabel("Mot de passe").fill("motdepasse-solide");
      await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
      await page.getByRole("button", { name: "Créer mon compte" }).click();
      await page.getByRole("button", { name: "C'est compris" }).click();
      await expect(page.getByRole("heading", { name: /^Bonjour Jean/ })).toBeVisible();
      await releve("accueil");

      // Le départ : « Commencer » (nouvel artisan), puis « Mobiiz m'aide », puis le devis.
      await touche(page.getByRole("region", { name: "Fais ton premier quantitatif" }).getByRole("link", { name: "Nouveau quantitatif" }));
      await releve("nouveau-quantitatif");
      await touche(page.getByRole("link", { name: /Mobiiz m'aide/ }));
      await releve("mobiiz-m-aide");
      touchers++;
      await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
      await expect(zoneDesQuestions(page).or(page.getByRole("region", { name: "Page des fournitures" })).first()).toBeVisible({ timeout: 60_000 });
      await releve("lecture-puis-questions");

      // Les questions, comme le profil y répondrait.
      const questions: string[] = [];
      for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(400);
        if (await page.getByRole("region", { name: "Page des fournitures" }).isVisible()) break;
        if (await carteHabitudes(page).isVisible()) {
          await releve("carte-habitudes");
          await touche(page.getByRole("button", { name: "Oui, c'est bon", exact: true }));
          continue;
        }
        if (await carteSuggestions(page).isVisible()) {
          await releve("suggestions");
          const c = carteSuggestions(page).last().getByRole("button", { name: "Continuer" });
          if (await c.isVisible().catch(() => false)) await touche(c);
          continue;
        }
        if (await calculerMaListe(page).isVisible()) {
          await touche(calculerMaListe(page));
          continue;
        }
        const b = boutonsDeLaQuestion(page);
        if ((await b.count()) === 0) continue;
        const q = (await b.getAttribute("aria-label").catch(() => null)) ?? "";
        if (!q || questions.at(-1) === q) continue;
        questions.push(q);
        await releve(`question-${questions.length}`, q);
        const jns = b.getByRole("button", { name: "Je ne sais pas", exact: true });
        const faconne = b.getByRole("button", { name: /^Je façonne/ });
        if (q === "Commune du chantier ?") {
          await page.getByRole("textbox").fill("Paimpol");
          touchers++;
          await page.keyboard.press("Enter");
        } else if (p.repond === "jenesaispas" && (await jns.count()) > 0) await touche(jns);
        else if ((await faconne.count()) > 0) await touche(faconne.first());
        else await touche(b.getByRole("button").first());
      }
      const liste = page.getByRole("region", { name: "Page des fournitures" });
      await expect(liste).toBeVisible({ timeout: 60_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await releve("liste-haut", `questions posées : ${questions.length} (${questions.join(" | ")})`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await releve("liste-bas");

      // Les lignes encore à vérifier : le profil les règle une à une (« Valider », ou « Préciser » puis le premier choix).
      const aRegler: string[] = [];
      for (let i = 0; i < 12; i++) {
        const valider = liste.getByRole("button", { name: /^Valider/ }).first();
        const preciser = liste.getByRole("button", { name: /^(À préciser|Préciser)/ }).first();
        if (await valider.isVisible().catch(() => false)) {
          aRegler.push((await valider.getAttribute("aria-label")) ?? "Valider");
          await touche(valider);
        } else if (await preciser.isVisible().catch(() => false)) {
          aRegler.push((await preciser.getAttribute("aria-label")) ?? "Préciser");
          await touche(preciser);
          await page.waitForTimeout(400);
          await releve(`ligne-a-preciser-${aRegler.length}`);
          const fiche = page.getByRole("dialog").last();
          const choix = fiche.getByRole("button").filter({ hasText: /C'est bon|Au choix du fournisseur|^[0-9]|Zinc|Acier|Oui/ }).first();
          const quantite = fiche.getByPlaceholder(/^Ex\. :/).first();
          if (await choix.isVisible().catch(() => false)) await touche(choix);
          else if (await quantite.isVisible().catch(() => false)) {
            // « Pas encore de quantité » : il tape ce qu'il sait (60 m² de toit), comme au comptoir.
            await quantite.fill("60");
            await fiche.getByPlaceholder(/pièces/).first().fill("m²");
            await touche(fiche.getByRole("button", { name: /^OK$/ }).first());
            await page.waitForTimeout(600);
            if (await fiche.isVisible().catch(() => false)) await page.keyboard.press("Escape");
          } else await page.keyboard.press("Escape");
          await expect(page.getByRole("button", { name: "Fermer la ligne ouverte" })).toHaveCount(0, { timeout: 10_000 });
        } else break;
        await page.waitForTimeout(500);
      }
      if (aRegler.length) await releve("lignes-reglees", `lignes à vérifier réglées : ${aRegler.length} (${aRegler.join(" | ")})`);

      // L'aperçu, puis la demande de prix.
      const apercu = page.getByRole("button", { name: /^Aperçu/ }).first();
      if (await apercu.isVisible()) {
        await touche(apercu);
        await releve("apercu");
        await touche(page.getByRole("button", { name: /Revenir à (ma|la) liste/ }).first());
      }
      await touche(page.getByRole("button", { name: /^Demander les prix/ }).last());
      await page.waitForTimeout(800);
      // Ce qui peut s'ouvrir avant « À qui j'envoie ? », dans n'importe quel ordre : la commune, les lignes à vérifier
      // (jamais un blocage : « Tout est bon, envoyer » les garde), les points non réglés (« Envoyer sans »).
      const commune = page.getByRole("dialog").filter({ hasText: "Commune du chantier" });
      const lignesAVerifier = page.getByRole("alertdialog", { name: /Lignes à vérifier/ });
      const sans = page.getByRole("button", { name: "Envoyer sans" });
      const qui = page.getByRole("dialog", { name: "À qui j'envoie ?" });
      for (let i = 0; i < 6 && !(await qui.isVisible().catch(() => false)); i++) {
        if (await commune.isVisible().catch(() => false)) {
          await releve("commune-avant-envoi");
          await commune.getByRole("textbox").fill("Paimpol");
          await touche(commune.getByRole("button").filter({ hasText: /Continuer|Valider|OK/ }).first());
        } else if (await lignesAVerifier.isVisible().catch(() => false)) {
          await releve("lignes-a-verifier-avant-envoi");
          await touche(lignesAVerifier.getByRole("button", { name: /Tout est bon, envoyer/ }));
        } else if (await sans.isVisible().catch(() => false)) {
          await releve("points-non-regles");
          await touche(sans);
        }
        await page.waitForTimeout(1000);
      }
      // Deux chemins mènent au négoce : la feuille « À qui j'envoie ? » (liste prête), ou, quand des points ne sont pas réglés,
      // « Envoyer une partie » (les lignes prêtes cochées, puis les négoces).
      const partie = page.getByRole("region", { name: "Envoyer la sélection" });
      await expect(qui.or(partie).first()).toBeVisible({ timeout: 20_000 });
      if (await partie.isVisible().catch(() => false)) {
        await releve("envoyer-une-partie");
        // Carnet vide : le formulaire est déjà ouvert ; sinon « Ajouter un fournisseur » l'ouvre.
        if (!(await partie.getByPlaceholder("Nom du fournisseur").isVisible().catch(() => false))) {
          await touche(partie.getByRole("button", { name: /négoces?$/ }).first());
          await touche(partie.getByRole("button", { name: /Ajouter un fournisseur/ }).first());
        }
        await partie.getByPlaceholder("Nom du fournisseur").fill("Négoce du Port");
        await partie.getByPlaceholder("E-mail du fournisseur").fill("negoce-du-port@example.fr");
        await touche(partie.getByRole("button", { name: /^Ajouter$/ }).first());
        await expect(partie.getByPlaceholder("Nom du fournisseur")).toBeHidden({ timeout: 20_000 });
        await releve("negoce-ajoute");
        await touche(partie.getByRole("button", { name: /^Envoyer$/ }).last());
        await expect(page.getByText(/Commande répartie|Envoyé|envoyée/i).first()).toBeVisible({ timeout: 30_000 });
      } else {
        const feuille = qui;
        await releve("a-qui-j-envoie");
        await touche(feuille.getByRole("button", { name: /Ajouter (un négoce|un fournisseur)/ }).first());
        await releve("ajouter-un-negoce");
        await feuille.getByLabel("Société").fill("Négoce du Port");
        await feuille.getByLabel(/^E-mail de ton commercial/).fill("negoce-du-port@example.fr");
        await touche(feuille.getByRole("button", { name: /^(Ajouter|Enregistrer)$/ }).first());
        await expect(feuille.getByLabel("Société")).toBeHidden({ timeout: 20_000 });
        await releve("negoce-ajoute");
        await touche(feuille.getByRole("button", { name: /^Continuer$/ }).last());
        const apercuEnvoi = page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" });
        await touche(apercuEnvoi.getByRole("button", { name: /^Envoyer$/ }).last());
        await expect(page.getByText(/Demande envoyée|envoyée à 1 négoce/i).first()).toBeVisible({ timeout: 30_000 });
      }
      await releve("envoye", `durée totale ${Math.round((Date.now() - debut) / 1000)} s, ${touchers} touchers`);
    });
  });
}

test.afterAll(() => {
  if (!DOSSIER || releves.length === 0) return;
  const f = path.join(DOSSIER, "releves.json");
  const avant = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Releve[]) : [];
  fs.writeFileSync(f, JSON.stringify([...avant.filter((r) => !releves.some((x) => x.profil === r.profil)), ...releves], null, 1));
});
