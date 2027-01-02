import { ouvrirDepuisLaListe, parlerDepuisLaListe } from "./modifier-ma-liste";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { confirmerAnalyseDoffice } from "./confirmer-analyse";
import { continuerSansSuggestionParApi, conversation } from "./discussion";

// Le cache de l'appli passerait devant les fausses réponses du serveur de la voix.
test.use({ serviceWorkers: "block" });
/** Le serveur dit : la conversation à voix haute est là (le transport, lui, est un double). */
const voixLa = (page: Page) => page.route("**/v1/voix/etat", async (r) => r.fulfill({ response: await r.fetch(), status: 200, json: { conversation: true } }));

test.beforeEach(async ({ page }) => {
  await confirmerAnalyseDoffice(page);
});

/**
 * L'ASSISTANT MOBIIZ (Greg, 31 octobre 2026, « Refonte de l'expérience de création des quantitatifs, assistant IA et PDF
 * interactif ») : les questions qui manquent dans un seul message, plusieurs réponses d'un coup, une consigne dictée ou
 * écrite (retirer, ajouter), « Annuler », une ligne modifiée depuis le PDF, « Passer », le PDF en plein écran sur
 * téléphone, et la conversation, la liste et le PDF toujours d'accord. Aucun appel IA (l'interprète est du code).
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function apiJson<T = unknown>(page: Page, method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: res.status, body: (await res.json().catch(() => null)) as T };
    },
    { method, url, body },
  );
}

type Ecran = { purchase: { toBuy: { key: string; label: string; quantity: string | null }[]; toQuote: { label: string }[] }; chantier?: { adresse: string | null; livraison: string | null } };

async function compteEtListe(page: Page) {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Alex Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`assistant-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Alex/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible({ timeout: 20_000 });
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    lignes: [
      { libelle: "Ardoise naturelle 32×22", quantite: "1200", unite: "pièces" },
      { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
      { libelle: "Vis inox 4×40", quantite: "2", unite: "boîtes" },
    ],
  });
  expect(q.status).toBe(201);
  // Règle changée (Greg, 21 novembre 2026) : une couverture sans sortie de toit écrite propose la case « Sortie de ventilation
  // (VMC, extraction d'air) » ; rien de coché, la liste reste telle qu'écrite (avant : aucune étape « Suggestions » ici).
  await continuerSansSuggestionParApi(page, q.body.id);
  return q.body;
}

const ecran = async (page: Page, id: string) => (await apiJson<{ ecran: Ecran }>(page, "GET", `/v1/quantitatifs/${id}?ecran=1`)).body.ecran;


// « Décris ton chantier » (31 octobre 2026) est devenu LA conversation de départ (Greg, 7 novembre 2026) : e2e
// `deux-parcours.spec.ts` (plusieurs articles par phrase, « J'ai compris », rien d'ajouté sans le bouton).

test("Le clavier ouvert (iPhone SE) : la barre de saisie reste visible au-dessus, le dernier message aussi", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "le clavier simulé est celui du téléphone");
  test.setTimeout(120_000);
  const { projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await ouvrirDepuisLaListe(page);
  const a = conversation(page);
  await a.getByLabel("Ton message").click();
  // Le clavier natif rétrécit la zone visible : 375 × 330 (comme `clavier.spec.ts`).
  await page.setViewportSize({ width: 375, height: 330 });
  await expect(a.getByLabel("Ton message")).toBeInViewport({ ratio: 1 });
  // UN SEUL MICRO (Greg, 24 décembre 2026) : case vide, le gros micro jaune (« Parler avec Mobiiz ») à la place de l'envoi.
  // RÈGLE CHANGÉE : avant, un micro gris (« Dicter ») et un rond noir aux ondes côte à côte.
  await expect(a.getByRole("button", { name: "Parler avec Mobiiz", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(a.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(1);
  await expect(a.getByRole("button", { name: "Dicter" })).toHaveCount(0);
  await expect(a.getByRole("button", { name: "Envoyer le message" })).toHaveCount(0);
  // Le champ grandit avec le texte, jusqu'à cinq lignes environ, puis défile.
  const h1 = (await a.getByLabel("Ton message").boundingBox())!.height;
  await a.getByLabel("Ton message").fill("ligne 1\nligne 2\nligne 3\nligne 4\nligne 5\nligne 6\nligne 7");
  const h2 = (await a.getByLabel("Ton message").boundingBox())!.height;
  expect(h2).toBeGreaterThan(h1 * 3);
  expect(h2).toBeLessThan(h1 * 6);
  await a.getByLabel("Ton message").fill("75011 Paris");
  await a.getByRole("button", { name: "Envoyer le message" }).click();
  // Le fil descend tout seul : le dernier message est visible, la barre aussi.
  await expect(a.getByText("75011 Paris", { exact: true }).last()).toBeInViewport();
  await expect(a.getByLabel("Ton message")).toBeInViewport({ ratio: 1 });
});

test("un point non réglé reste dans l'app (Greg, 5 décembre 2026) : bloc rouge « À valider avant l'envoi (1) », puis à l'envoi « 1 point n'est pas encore réglé », « Le régler maintenant » ou « Envoyer sans »", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Alex Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`point-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Alex/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible({ timeout: 20_000 });
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    lignes: [
      { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
      { libelle: "Closoir ventilé", quantite: null, unite: null },
    ],
  });
  expect(q.status).toBe(201);
  await continuerSansSuggestionParApi(page, q.body.id);
  await page.goto(`/chantiers/${q.body.projetId}`);
  const bloc = page.getByRole("region", { name: "À valider avant l'envoi" });
  await expect(bloc.getByRole("heading", { name: "À valider avant l'envoi (1)" })).toBeVisible();
  await expect(bloc.getByRole("list", { name: "Points à valider" }).getByRole("listitem").filter({ hasText: /Closoir/ })).toHaveCount(1);
  // Le point n'est que dans le bloc rouge : jamais aussi dans la liste du négoce.
  await expect(page.getByRole("region", { name: "Liste des fournitures" }).getByRole("listitem").filter({ hasText: /Closoir/ })).toHaveCount(1);
  const envoyer = page.getByRole("button", { name: "Demander les prix à mes négoces" });
  await envoyer.click();
  const avertir = page.getByRole("alertdialog", { name: "Point non réglé" });
  await expect(avertir.getByText("1 point n'est pas encore réglé : il ne partira pas au négoce.")).toBeVisible();
  await avertir.getByRole("button", { name: "Le régler maintenant" }).click();
  await expect(avertir).toHaveCount(0);
  await expect(bloc).toBeInViewport();
  await envoyer.click();
  await avertir.getByRole("button", { name: "Envoyer sans" }).click();
  await expect(avertir).toHaveCount(0);
});

test("après l'envoi, ce qui n'est pas parti se voit (Greg, 13 décembre 2026) : « 1 article pas encore envoyé », un toucher pour le compléter", async ({ page }) => {
  test.setTimeout(150_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Alex Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`reste-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Alex/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible({ timeout: 20_000 });
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: `Négoce ${unique()}`, email: `ventes-${unique()}@negoce.example` })).status).toBe(201);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    adresse: "12 rue de Siam, 29200 Brest",
    lignes: [
      { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
      { libelle: "Closoir ventilé", quantite: null, unite: null },
    ],
  });
  expect(q.status).toBe(201);
  await continuerSansSuggestionParApi(page, q.body.id);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await page.getByRole("alertdialog", { name: "Point non réglé" }).getByRole("button", { name: "Envoyer sans" }).click();
  // « Envoyer sans » coche ce qui est prêt : seul le crochet part, le closoir reste.
  await page.getByRole("region", { name: "Envoyer la sélection" }).getByRole("button", { name: "Envoyer", exact: true }).click();
  // Juste après l'envoi, sans rien toucher : ce qui n'est pas parti se dit en haut de la liste, et encore après un rechargement.
  await expect(page.getByText("Toute la liste est partie.")).toHaveCount(0);
  for (const recharger of [false, true]) {
    if (recharger) await page.reload();
  const bloc = page.getByRole("region", { name: "Pas encore envoyés" });
  await expect(bloc.getByRole("heading", { name: "1 article pas encore envoyé" })).toBeVisible();
  await expect(bloc.getByRole("list", { name: "Articles à compléter" }).getByRole("listitem").filter({ hasText: /Closoir/ })).toHaveCount(1);
  await expect(bloc.getByRole("button", { name: "Les compléter" })).toBeVisible();
  // L'ancien bloc « À valider avant l'envoi » ne s'affiche plus une fois la liste partie : un même problème, une seule fois.
  await expect(page.getByRole("region", { name: "À valider avant l'envoi" })).toHaveCount(0);
  }
});

test("tout parti par parties (Greg, 26 décembre 2026, iPhone) : la barre ne redemande plus les prix, elle mène aux réponses", async ({ page }) => {
  test.setTimeout(150_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Alex Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`parti-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Alex/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible({ timeout: 20_000 });
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: `Négoce ${unique()}`, email: `ventes-${unique()}@negoce.example` })).status).toBe(201);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    adresse: "12 rue de Siam, 29200 Brest",
    lignes: [
      { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
      { libelle: "Pointes inox 2,7 x 30", quantite: "2", unite: "kg" },
    ],
  });
  expect(q.status).toBe(201);
  await continuerSansSuggestionParApi(page, q.body.id);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: "Envoyer une partie" }).click();
  await page.getByRole("region", { name: "Envoyer la sélection" }).getByRole("button", { name: "Envoyer", exact: true }).click();
  const voir = page.getByRole("link", { name: "Voir les réponses des négoces" });
  await expect(voir).toBeVisible();
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(0);
  await voir.click();
  await expect(page).toHaveURL(/onglet=offres/);
});

test("Le micro toujours rendu (Greg, 14 décembre 2026, iPhone Safari) : jamais tout seul, libéré à chaque arrêt, retouché il repart ; le vrai nombre de lignes", async ({ page }) => {
  test.setTimeout(180_000);
  // Comme Safari : une seule écoute à la fois ; mode « muette » : start() ne rend RIEN (ni début, ni fin, ni erreur), le cas
  // qui laissait « Je t'écoute » à l'écran et le micro allumé.
  await page.addInitScript(() => {
    const w = window as unknown as { actif: unknown; demarrages: number; liberees: number };
    w.actif = null;
    w.demarrages = 0;
    w.liberees = 0;
    class DicteeSafari {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        w.demarrages += 1;
        w.actif = this;
        if (localStorage.getItem("fausse-dictee") === "muette") return;
        setTimeout(() => this.onstart?.(), 10);
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "ajoute 4 sacs de mortier" }], { isFinal: true })] });
        }, 60);
      }
      stop() {
        if (w.actif === this) {
          w.actif = null;
          w.liberees += 1;
        }
        this.onend?.();
      }
      abort() {
        if (w.actif === this) {
          w.actif = null;
          w.liberees += 1;
        }
      }
    }
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = DicteeSafari;
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = DicteeSafari;
  });
  const etat = () => page.evaluate(() => {
    const w = window as unknown as { actif: unknown; demarrages: number };
    return { actif: w.actif !== null, demarrages: w.demarrages };
  });
  const { projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  const nbLignes = Number((await page.getByRole("heading", { name: /^\d+ fournitures?$/ }).first().textContent())?.match(/\d+/)?.[0]);
  for (let tour = 0; tour < 3; tour++) {
    // Jamais tout seul : sur la liste, aucune écoute avant le toucher.
    const { actif, demarrages: avant } = await etat();
    expect(actif).toBe(false);
    await parlerDepuisLaListe(page);
    const assistant = conversation(page);
    // Le vrai nombre de lignes : à l'en-tête du téléphone (le tableau, sur ordinateur).
    if ((page.viewportSize()?.width ?? 0) < 1024) await expect(assistant.getByRole("button", { name: `Mon chantier · ${nbLignes}` })).toBeVisible();
    // Le toucher du micro : l'écoute part ; « Arrêter » met la phrase dans la case, puis le micro est rendu.
    await expect(assistant.getByLabel("Ce que tu dis")).toHaveText("ajoute 4 sacs de mortier");
    await assistant.getByRole("button", { name: "Arrêter la dictée" }).click();
    await expect(assistant.getByLabel("Ton message")).toHaveValue("ajoute 4 sacs de mortier");
    // Le micro est rendu : plus d'écoute ; la case pleine, le micro jaune laisse la place à « Envoyer ».
    await expect(assistant.getByRole("button", { name: "Arrêter la dictée" })).toHaveCount(0, { timeout: 5000 });
    await expect(assistant.getByRole("button", { name: "Envoyer le message" })).toBeVisible();
    await expect(assistant.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(0);
    expect((await etat()).demarrages).toBe(avant + 1);
    await expect.poll(async () => (await etat()).actif).toBe(false);
    // Safari muet : le micro ne démarre pas, l'écran le dit et le bouton n'est jamais mort.
    await assistant.getByLabel("Ton message").fill("");
    await page.evaluate(() => localStorage.setItem("fausse-dictee", "muette"));
    await assistant.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    await expect(assistant.getByText("Le micro n'a pas démarré, touche à nouveau.")).toBeVisible({ timeout: 8000 });
    expect((await etat()).actif).toBe(false);
    // Arrêté en pleine écoute muette : libéré tout de suite.
    await assistant.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    await assistant.getByRole("button", { name: "Arrêter la dictée" }).click();
    await expect(assistant.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible({ timeout: 3000 });
    expect((await etat()).actif).toBe(false);
    // Retouché, il repart.
    await page.evaluate(() => localStorage.removeItem("fausse-dictee"));
    await assistant.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    await expect(assistant.getByLabel("Ce que tu dis")).toHaveText("ajoute 4 sacs de mortier");
    await assistant.getByRole("button", { name: "Arrêter la dictée" }).click();
    await expect(assistant.getByLabel("Ton message")).toHaveValue("ajoute 4 sacs de mortier");
    // Fermé pendant une écoute : le micro est rendu (la case vidée, le micro jaune revient).
    await expect(assistant.getByRole("button", { name: "Arrêter la dictée" })).toHaveCount(0, { timeout: 5000 });
    await assistant.getByLabel("Ton message").fill("");
    await page.evaluate(() => localStorage.setItem("fausse-dictee", "muette"));
    await assistant.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    await assistant.getByRole("button", { name: "Retour" }).click();
    await expect(assistant).toHaveCount(0);
    expect((await etat()).actif).toBe(false);
    await page.evaluate(() => localStorage.removeItem("fausse-dictee"));
  }
});

/** La voix du téléphone et la dictée, simulées : chaque écoute rend le morceau suivant, Mobiiz note ce qu'il dit. */
async function voixSimulee(page: Page, morceaux: string[]) {
  await page.addInitScript((morceaux: string[]) => {
    const w = window as unknown as { ditParMobiiz: string[] };
    w.ditParMobiiz = [];
    // La voix du téléphone, simulée : chaque phrase est notée et finit tout de suite.
    const synthese = {
      speak(u: { text: string; onend?: () => void }) {
        if (u.text.trim()) w.ditParMobiiz.push(u.text);
        setTimeout(() => u.onend?.(), 30);
      },
      cancel() {},
      getVoices: () => [],
    };
    Object.defineProperty(window, "speechSynthesis", { value: synthese, configurable: true });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      text: string;
      lang = "";
      rate = 1;
      volume = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    };
    let n = 0;
    class FausseDictee {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        const t = morceaux[n++] ?? "";
        setTimeout(() => this.onstart?.(), 10);
        // « !network » : Safari coupe l'écoute sur une erreur (rien d'entendu), comme sur l'iPhone de Greg.
        if (t.startsWith("!")) {
          setTimeout(() => {
            this.onerror?.({ error: t.slice(1) });
            this.onend?.();
          }, 60);
          return;
        }
        if (t) setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }), 80);
      }
      stop() {
        setTimeout(() => this.onend?.(), 20);
      }
      abort() {
        this.onend?.();
      }
    }
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FausseDictee;
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FausseDictee;
  }, morceaux);
}

/**
 * LE MICRO DE LA LISTE (Greg, 25 décembre 2026) : le même que le gros micro jaune de la conversation. La conversation en direct
 * a ses parcours plus bas ; ici elle n'est pas disponible (pas de clé) : la dictée part toute seule dans la discussion du
 * chantier, rien ne part sans « Envoyer », puis la liste suit. RÈGLE CHANGÉE : avant, l'ancienne conversation plein écran à la
 * boule (21 décembre 2026).
 */
test("Le micro de la liste, sans conversation en direct : la dictée part seule, « Envoyer », la liste suit", async ({ page }) => {
  test.setTimeout(120_000);
  await voixSimulee(page, ["c'est pas 32x22 c'est 30x20"]);
  const { id, projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await parlerDepuisLaListe(page);
  const assistant = conversation(page);
  await expect(assistant.getByLabel("Ce que tu dis")).toHaveText("c'est pas 32x22 c'est 30x20", { timeout: 20_000 });
  await assistant.getByRole("button", { name: "Arrêter la dictée" }).click();
  await expect(assistant.getByLabel("Ton message")).toHaveValue("c'est pas 32x22 c'est 30x20");
  await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toHaveCount(0);
  await assistant.getByRole("button", { name: "Envoyer le message" }).click();
  await expect.poll(async () => (await ecran(page, id)).purchase.toBuy.map((b) => b.label).join(" | "), { timeout: 30_000 }).toMatch(/30\s?[x×]\s?20/);
});

/**
 * « PHOTO OU VOIX » (Greg, 24 décembre 2026) : un seul gros micro. La conversation à voix haute n'est pas disponible ici (pas
 * de clé) : la dictée part toute seule, au même endroit. RÈGLE CHANGÉE : avant, un second écran plein à la boule. Gardé :
 * « je ne te coupe pas » (rien ne part sur un silence), le micro coupé par Safari repart, le réseau coupé ne perd rien.
 */
test("Photo ou voix : le micro dicte quand la conversation n'est pas là ; une coupure de Safari ne perd rien ; rien ne part sans « Envoyer »", { tag: "@safari" }, async ({ page }) => {
  test.setTimeout(120_000);
  await voixSimulee(page, ["80 m² d'ardoise 32x22", "!network", "et 12 m de gouttière zinc à Paimpol"]);
  await compteEtListe(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  const creations: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/v1\/quantitatifs(\?|$)/.test(r.url())) creations.push(r.url());
  });
  const ecran = conversation(page);
  await ecran.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  const ecoute = ecran.getByRole("group", { name: "Dictée en cours" });
  await expect(ecoute.getByLabel("Ce que tu dis")).toContainText("ardoise", { timeout: 10_000 });
  // Un silence ne coupe ni n'envoie rien ; une pause puis la suite s'ajoute.
  await page.waitForTimeout(3000);
  await expect(ecoute).toBeVisible();
  await ecoute.getByRole("button", { name: "Mettre la dictée en pause" }).click();
  await ecoute.getByRole("button", { name: "Reprendre la dictée" }).click();
  await expect(ecoute.getByLabel("Ce que tu dis")).toContainText("Paimpol", { timeout: 15_000 });
  await ecoute.getByRole("button", { name: "Arrêter la dictée" }).click();
  const champ = ecran.getByRole("textbox", { name: "Ton message" });
  await expect(champ).toHaveValue(/ardoise[\s\S]*gouttière[\s\S]*Paimpol/);
  expect(creations).toEqual([]);
  await ecran.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/, { timeout: 40_000 });
  await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toHaveCount(0);
});

test("Photo ou voix : rien d'entendu, une phrase claire et la case pour écrire", async ({ page }) => {
  test.setTimeout(120_000);
  await voixSimulee(page, []);
  await compteEtListe(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  const ecran = conversation(page);
  await ecran.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await ecran.getByRole("button", { name: "Arrêter la dictée" }).click();
  await expect(ecran.getByText("Je n'ai rien entendu", { exact: false })).toBeVisible();
  await ecran.getByRole("textbox", { name: "Ton message" }).fill("80 m² d'ardoise 32x22 à Paimpol");
  await ecran.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/, { timeout: 40_000 });
});

test("Photo ou voix : le réseau coupe, rien n'est perdu ; il le redit et le chantier se fait", async ({ page }) => {
  test.setTimeout(120_000);
  await compteEtListe(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  let coupe = true;
  await page.route("**/v1/quantitatifs/parler", async (route) => {
    if (!coupe) return route.continue();
    coupe = false;
    return route.abort("failed");
  });
  const phrase = "80 m² d'ardoise 32x22 à Paimpol";
  for (const _ of [1, 2]) {
    await page.getByRole("textbox", { name: "Ton message" }).fill(phrase);
    await page.getByRole("button", { name: "Envoyer le message" }).click();
    if (_ === 1) await expect(page.getByText("Le réseau a coupé. Redis-le-moi, rien n'est perdu.")).toBeVisible();
  }
  await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/, { timeout: 40_000 });
});

// Le cache de l'appli (service worker) passerait devant la fausse réponse de `/v1/voix/etat` : coupé pour ce parcours.
test.describe("la conversation en direct depuis « Photo ou voix »", () => {
  test.use({ serviceWorkers: "block" });
  test("Photo ou voix : la conversation en direct s'ouvre du micro, sous la conversation, la liste reste visible (ordinateur : à droite)", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      (window as unknown as { __transportVoix: () => unknown }).__transportVoix = () => ({ envoyer: () => undefined, surEvenement: () => undefined, micro: () => undefined, fermer: () => undefined });
    });
    await page.route("**/v1/voix/etat", async (r) => {
      const response = await r.fetch();
      await r.fulfill({ response, status: 200, json: { conversation: true } });
    });
    await compteEtListe(page);
    await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
    await page.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect(panneau.getByRole("button", { name: "Mettre la conversation en pause" })).toBeVisible();
    const p = (await panneau.boundingBox())!;
    const vue = page.viewportSize()!;
    expect(p.height).toBeLessThanOrEqual(110);
    if (vue.width >= 1024) {
      const l = (await page.getByRole("complementary", { name: "Mon chantier" }).boundingBox())!;
      expect(p.x + p.width).toBeLessThanOrEqual(l.x + 1);
    }
    await panneau.getByRole("button", { name: "Fermer la conversation" }).click();
    await expect(page.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible();
  });
});

/**
 * LE MICRO DE SAFARI (test réel de Greg, 26 décembre 2026) : le gros micro jaune ne donnait que la dictée. Safari refuse le
 * micro tant que la page est en « playback » (`navigator.audioSession`) ; les parcours passaient, parce qu'un double du transport
 * remplaçait tout le vrai chemin. Ici, le VRAI chemin, avec la règle de Safari : l'ouverture doit atteindre le serveur ; puis,
 * si le serveur ne peut vraiment pas, la dictée part et le dit, une seule fois. Sans la correction, la première attente échoue.
 */
test.describe("la conversation à voix haute avec la règle du micro de Safari", () => {
  test.use({ serviceWorkers: "block" });
  test("le micro ouvre vraiment la conversation ; en cas de vraie panne, la dictée le dit une seule fois", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      const son = { type: "auto" };
      Object.defineProperty(navigator, "audioSession", { value: son, configurable: true });
      const flux = async () => {
        if (son.type !== "auto" && son.type !== "play-and-record") throw new DOMException("AudioSession category is not compatible with audio capture.", "InvalidStateError");
        const c = new AudioContext();
        return c.createMediaStreamDestination().stream;
      };
      if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { value: {}, configurable: true });
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: flux, configurable: true });
      class Pc {
        localDescription: { sdp: string } | null = null;
        iceConnectionState = "new";
        ontrack = null;
        addTrack() {}
        createDataChannel() {
          return { readyState: "connecting", close() {} };
        }
        async createOffer() {
          return { type: "offer", sdp: "v=0\r\no=- offre de test du telephone" };
        }
        async setLocalDescription(d: { sdp: string }) {
          this.localDescription = d;
        }
        async setRemoteDescription() {}
        close() {}
      }
      Object.defineProperty(window, "RTCPeerConnection", { value: Pc, configurable: true, writable: true });
      class Dictee {
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          (window as unknown as { dictees: number }).dictees = ((window as unknown as { dictees?: number }).dictees ?? 0) + 1;
          window.setTimeout(() => this.onstart?.(), 20);
        }
        stop() {
          this.onend?.();
        }
        abort() {}
      }
      (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = Dictee;
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = Dictee;
    });
    await page.route("**/v1/voix/etat", async (r) => {
      const response = await r.fetch();
      await r.fulfill({ response, status: 200, json: { conversation: true } });
    });
    const offres: string[] = [];
    const echecs: string[] = [];
    await page.route("**/v1/voix/conversation", async (r) => {
      offres.push((r.request().postDataJSON() as { sdp: string }).sdp);
      await r.fulfill({ status: 200, json: { raison: "panne" } });
    });
    await page.route("**/v1/voix/conversation/echec", async (r) => {
      echecs.push((r.request().postDataJSON() as { etape: string }).etape);
      await r.fulfill({ status: 204 });
    });
    await compteEtListe(page);
    await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
    await page.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    // Le micro s'est ouvert et l'ouverture est arrivée au serveur (la panne de Greg : jamais).
    await expect.poll(() => offres.length).toBe(1);
    expect(offres[0]).toMatch(/^v=0/);
    // Vraie panne : la dictée prend la suite, l'artisan le sait, et la raison est écrite au serveur.
    const avis = page.getByText("Conversation vocale indisponible, je passe en dictée.");
    await expect(avis).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { dictees?: number }).dictees ?? 0)).toBeGreaterThan(0);
    expect(echecs).toEqual(["panne"]);
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(avis).toHaveCount(0, { timeout: 12_000 });
    // Au toucher suivant, la conversation se réessaie (un échec ne l'éteint pas) ; l'avis ne se redit pas.
    await page.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    await expect.poll(() => offres.length).toBe(2);
    await expect.poll(() => echecs.length).toBe(2);
    await expect(avis).toHaveCount(0);
  });
});

/**
 * LA CONVERSATION EN DIRECT (Greg, 24 décembre 2026 : « un compagnon de travail, une seule conversation »). Un double du
 * transport temps réel joue OpenAI : il « entend » une phrase et appelle l'outil `agir` ; Mobiiz passe par le chemin de la
 * liste (fiche chantier, moteur), la liste change en direct DERRIÈRE un panneau compact, puis le résultat repart au modèle.
 * Une phrase écrite dans la case suit le même fil. Rien n'est calculé par le modèle.
 */
/** Ce que Mobiiz a fait lire à la voix, mot pour mot, dans l'ordre. */
const phrasesLues = (page: Page) =>
  page.evaluate(() => (window as unknown as { envoyesVoix: { response?: { instructions?: string } }[] }).envoyesVoix.flatMap((e) => e.response?.instructions?.match(/« ([\s\S]+) »$/)?.[1] ?? []));
/** Mobiiz a fini de dire ses phrases, une par une. */
const seTait = async (page: Page) => {
  for (let avant = -1, n = (await phrasesLues(page)).length; avant !== n; ) {
    avant = n;
    await page.evaluate(() => {
      const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void };
      w.recevoirVoix({ type: "response.done", response: { output: [] } });
      w.recevoirVoix({ type: "output_audio_buffer.stopped" });
    });
    await page.waitForTimeout(900);
    n = (await phrasesLues(page)).length;
  }
};
test("Conversation en direct sur la liste : un panneau compact, « ajoute deux descentes en zinc » passe par le moteur, la liste suit, le résultat repart", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as unknown as { envoyesVoix: Record<string, unknown>[]; recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown; microOuvert: boolean };
    w.envoyesVoix = [];
    w.microOuvert = true;
    w.__transportVoix = () => ({
      envoyer: (e: Record<string, unknown>) => w.envoyesVoix.push(e),
      surEvenement: (f: (e: Record<string, unknown>) => void) => {
        w.recevoirVoix = f;
      },
      micro: (o: boolean) => {
        w.microOuvert = o;
      },
      fermer: () => undefined,
    });
  });
  await voixLa(page);
  const { id, projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await parlerDepuisLaListe(page);
  const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
  await expect(panneau).toBeVisible();
  // Compact : la liste reste visible au-dessus du panneau.
  await expect(panneau.getByRole("button", { name: "Mettre la conversation en pause" })).toBeVisible();
  const boite = await panneau.boundingBox();
  const vue = page.viewportSize()!;
  if (vue.width < 1024) expect(boite!.height).toBeLessThanOrEqual(vue.height * 0.36);
  // L'ouverture est dite par la voix du modèle (la phrase de Mobiiz, à lire mot pour mot), et l'écran est annoncé.
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as { envoyesVoix: unknown[] }).envoyesVoix))).toMatch(/\[Écran\].*MOT POUR MOT/s);
  await seTait(page);
  // Ses mots, une fois reconnus, vont au moteur.
  await page.evaluate(() => {
    const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void };
    w.recevoirVoix({ type: "input_audio_buffer.speech_started" });
    w.recevoirVoix({ type: "input_audio_buffer.speech_stopped" });
    w.recevoirVoix({ type: "conversation.item.input_audio_transcription.completed", transcript: "Ajoute-moi deux descentes en zinc de 3 mètres" });
  });
  // Ce qu'il dit s'écrit dans la conversation, comme un message.
  await expect(conversation(page).getByText("Ajoute-moi deux descentes en zinc de 3 mètres", { exact: true })).toHaveCount(1);
  // Le résultat du moteur est lu, mot pour mot.
  await expect.poll(() => phrasesLues(page).then((x) => x.length), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
  await seTait(page);
  // La liste a changé (le moteur, pas le modèle) : une descente est là.
  await expect.poll(async () => (await ecran(page, id)).purchase.toBuy.map((b) => b.label).join(" | "), { timeout: 30_000 }).toMatch(/descente|tube/i);
  // Le texte écrit suit le même fil (une seule conversation).
  await panneau.getByRole("button", { name: "Agrandir la conversation" }).click();
  await panneau.getByLabel("Écrire à Mobiiz").fill("finalement prévois six coudes");
  await panneau.getByRole("button", { name: "Envoyer à Mobiiz" }).click();
  // (Le grand mode redit le dernier échange : on compte dans le fil.)
  await expect(page.locator("[data-fil-voix]").getByText("finalement prévois six coudes", { exact: true })).toHaveCount(1);
  await panneau.getByRole("button", { name: "Réduire la conversation" }).click();
  // Pause : le micro se coupe, sans fermer ; « Reprendre » le rend.
  await panneau.getByRole("button", { name: "Mettre la conversation en pause" }).click();
  expect(await page.evaluate(() => (window as unknown as { microOuvert: boolean }).microOuvert)).toBe(false);
  await panneau.getByRole("button", { name: "Reprendre la conversation" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { microOuvert: boolean }).microOuvert)).toBe(true);
  // Couper la voix d'un geste (Greg, 26 décembre 2026) : Mobiiz répond par écrit, il écoute toujours ; un geste la rend.
  await panneau.getByRole("button", { name: "Couper la voix de Mobiiz" }).click();
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as { envoyesVoix: unknown[] }).envoyesVoix))).toContain('"output_modalities":["text"]');
  await panneau.getByRole("button", { name: "Rendre la voix de Mobiiz" }).click();
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as { envoyesVoix: unknown[] }).envoyesVoix))).toContain('"output_modalities":["audio"]');
  await panneau.getByRole("button", { name: "Fermer la conversation" }).click();
  await expect(panneau).toHaveCount(0);
});

/**
 * DEUX RÉPONSES DITES À LA SUITE, DEUX CHEMINS (24 décembre 2026) : la conversation en direct branchait le chemin de l'écran
 * une seule fois, à l'ouverture ; dès la deuxième phrase, elle parlait encore au premier. Elle appelle maintenant le dernier
 * chemin de l'écran (`conversation-en-direct.tsx`). Sur la liste : deux phrases dites, deux passages par le moteur, chacun
 * avec SA phrase et SON résultat.
 */
test("Conversation en direct sur la liste : deux phrases dites à la suite vont chacune au moteur, avec leur propre résultat", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as unknown as { envoyesVoix: Record<string, unknown>[]; recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown };
    w.envoyesVoix = [];
    w.__transportVoix = () => ({
      envoyer: (e: Record<string, unknown>) => w.envoyesVoix.push(e),
      surEvenement: (f: (e: Record<string, unknown>) => void) => {
        w.recevoirVoix = f;
      },
      micro: () => undefined,
      fermer: () => undefined,
    });
  });
  const dites: string[] = [];
  await page.route("**/v1/quantitatifs/parler", async (r) => {
    dites.push((r.request().postDataJSON() as { texte: string }).texte);
    await r.continue();
  });
  await voixLa(page);
  const { id, projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await parlerDepuisLaListe(page);
  const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
  await expect(panneau.getByRole("button", { name: "Mettre la conversation en pause" })).toBeVisible();
  await expect.poll(() => phrasesLues(page).then((x) => x.length)).toBe(1);
  const sorties = async () => (await phrasesLues(page)).slice(1);
  const dire = (texte: string) =>
    page.evaluate((texte) => {
      const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void };
      w.recevoirVoix({ type: "input_audio_buffer.speech_started" });
      w.recevoirVoix({ type: "input_audio_buffer.speech_stopped" });
      w.recevoirVoix({ type: "conversation.item.input_audio_transcription.completed", transcript: texte });
    }, texte);
  await seTait(page);
  await dire("Ajoute-moi deux descentes en zinc de 3 mètres");
  await expect.poll(async () => (await sorties()).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await seTait(page);
  const une = (await sorties()).join(" ");
  const n = (await sorties()).length;
  await dire("Ajoute aussi deux fenêtres de toit 78x98");
  await expect.poll(async () => (await sorties()).length, { timeout: 30_000 }).toBeGreaterThan(n);
  await seTait(page);
  const deux = (await sorties()).slice(n).join(" ");
  // Chaque phrase est partie telle quelle, une fois, et a sa propre réponse ; la liste dit que les deux sont faites.
  expect(dites).toEqual(["Ajoute-moi deux descentes en zinc de 3 mètres", "Ajoute aussi deux fenêtres de toit 78x98"]);
  expect(deux).not.toBe(une);
  await expect.poll(async () => (await ecran(page, id).then((e) => [...e.purchase.toBuy, ...e.purchase.toQuote])).map((b) => b.label).join(" | "), { timeout: 30_000 }).toMatch(/^(?=.*(?:descente|tube)).*fenêtres? de toit/i);
});


/**
 * « RÉSONANCE » (Greg, 26 décembre 2026) : l'animation suit les vrais événements de la conversation, prend l'intensité de la
 * voix en cours, tient dans le panneau (jamais sur les boutons), suit le thème, et disparaît avec la conversation.
 */
for (const theme of ["sombre", "clair"] as const)
  test(`Résonance, thème ${theme} : repos, écoute, réflexion, réponse au bon moment, dans le panneau, et plus rien à la sortie @safari`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.addInitScript((theme) => {
      localStorage.setItem("mobiiz-theme", theme);
      const w = window as unknown as { recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown; demandes: string[]; force: number };
      w.demandes = [];
      w.force = 0.6;
      // L'onde en soie dorée, même sans carte graphique (le navigateur des tests).
      (window as unknown as { __dessinOnde: string }).__dessinOnde = "soie";
      w.__transportVoix = () => ({
        envoyer: () => undefined,
        surEvenement: (f: (e: Record<string, unknown>) => void) => {
          w.recevoirVoix = f;
        },
        micro: () => undefined,
        niveau: (de: string) => {
          if (w.demandes[w.demandes.length - 1] !== de) w.demandes.push(de);
          return w.force;
        },
        fermer: () => undefined,
      });
    }, theme);
    await voixLa(page);
  const { projetId } = await compteEtListe(page);
    await page.goto(`/chantiers/${projetId}`);
    await parlerDepuisLaListe(page);
    const panneau = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    const onde = panneau.locator("[data-resonance]");
    const recevoir = (...types: string[]) => page.evaluate((types) => types.forEach((type) => (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type, response: { output: [] } })), types);
    const etat = async (e: string, texte: string) => {
      await expect(onde).toHaveAttribute("data-state", e, { timeout: 1_000 });
      await expect(panneau.getByText(texte, { exact: true })).toBeVisible();
      if (process.env.CAPTURES_RESONANCE) {
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(process.env.CAPTURES_RESONANCE, `${process.env.APPAREIL ?? info.project.name}-${theme}-${e}.png`) });
      }
    };
    // Ouverte : Mobiiz prépare sa première phrase.
    await etat("think", "Je réfléchis");
    await expect(onde).toHaveAttribute("data-theme-resonance", theme);
    await expect(onde).toHaveAttribute("data-dessin", "soie");
    await expect(onde.locator("canvas")).toHaveCount(1);
    await expect(onde.locator("svg")).toHaveCount(0);
    // Il répond ; la réponse est « finie » pour le serveur bien avant que sa voix se taise : l'animation reste sur la réponse.
    await recevoir("output_audio_buffer.started", "response.done");
    await etat("speak", "Je réponds");
    await recevoir("output_audio_buffer.stopped");
    await etat("idle", "Je t'écoute");
    // L'artisan parle (Mobiiz s'est tu), puis se tait.
    await page.waitForTimeout(500);
    await recevoir("input_audio_buffer.speech_started");
    await etat("listen", "Je t'écoute");
    await recevoir("input_audio_buffer.speech_stopped");
    await etat("think", "Je réfléchis");
    // Un toucher sur l'onde coupe Mobiiz ; puis l'artisan parle.
    const derniereDemande = () => page.evaluate(() => (window as unknown as { demandes: string[] }).demandes.at(-1));
    await recevoir("output_audio_buffer.started");
    await expect.poll(derniereDemande).toBe("mobiiz");
    await panneau.getByRole("button", { name: "Agrandir la conversation" }).click();
    await expect(onde).toHaveAttribute("data-state", "speak");
    if (process.env.CAPTURES_RESONANCE) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(process.env.CAPTURES_RESONANCE, `${process.env.APPAREIL ?? info.project.name}-${theme}-grand.png`) });
    }
    await panneau.getByRole("button", { name: "Couper Mobiiz et parler" }).click();
    await panneau.getByRole("button", { name: "Réduire la conversation" }).click();
    await etat("idle", "Je t'écoute");
    await recevoir("input_audio_buffer.speech_started", "output_audio_buffer.cleared", "response.done");
    await expect(onde).toHaveAttribute("data-state", "listen");
    // L'intensité demandée est celle de la voix qui parle : Mobiiz, puis l'artisan ; rien au repos ni pendant la réflexion.
    await expect.poll(derniereDemande).toBe("artisan");
    // Plus la voix est forte, plus l'onde est ample.
    const hauteur = async (force: number) => {
      await page.evaluate((f) => void ((window as unknown as { force: number }).force = f), force);
      await page.waitForTimeout(700);
      // Ce qui est vraiment à l'écran : les lignes de points où l'onde se voit (le fond du panneau est uni).
      let somme = 0;
      for (let i = 0; i < 8; i++) {
        const photo = (await onde.screenshot()).toString("base64");
        somme += await page.evaluate(async (b64) => {
          const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
          const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
          c.drawImage(img, 0, 0);
          const { data } = c.getImageData(0, 0, img.width, img.height);
          let vues = 0;
          for (let y = 0; y < img.height; y++) {
            for (let x = 0; x < img.width; x++) {
              const k = (y * img.width + x) * 4;
              if (Math.max(data[k]!, data[k + 1]!) - data[k + 2]! > 110) {
                vues++;
                break;
              }
            }
          }
          return vues;
        }, photo);
        await page.waitForTimeout(90);
      }
      return somme / 8;
    };
    expect(await hauteur(0.9)).toBeGreaterThan((await hauteur(0)) * 1.3);
    // Dans le panneau : au-dessus du fil et de la saisie, jamais sur un bouton, aucun débordement.
    const o = (await onde.boundingBox())!;
    const p = (await panneau.boundingBox())!;
    const largeur = page.viewportSize()!.width;
    expect(o.x).toBeGreaterThanOrEqual(0);
    expect(o.x + o.width).toBeLessThanOrEqual(largeur + 0.5);
    expect(o.width / o.height).toBeCloseTo(720 / 280, 1);
    expect(o.y).toBeGreaterThanOrEqual(p.y);
    // Sur la même rangée que les boutons, jamais dessus. (L'onde est elle-même un bouton : elle ouvre le grand mode.)
    for (const b of await panneau.locator("button:not(:has([data-resonance]))").all()) {
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(o.x + o.width - 1);
      expect(r.x + r.width).toBeLessThanOrEqual(largeur);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (page.viewportSize()!.width < 1024) expect(p.height).toBeLessThanOrEqual(page.viewportSize()!.height * 0.36);
    // La sortie : tout disparaît, plus aucune mesure de voix demandée.
    await panneau.getByRole("button", { name: "Fermer la conversation" }).click();
    await expect(page.locator("[data-resonance]")).toHaveCount(0);
    await page.evaluate(() => void ((window as unknown as { demandes: string[] }).demandes = []));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { demandes: string[] }).demandes)).toEqual([]);
  });

/**
 * LA FLUIDITÉ (Greg, 26 décembre 2026) : pendant une réponse à pleine voix, sur un appareil normal, puis (Chromium) un téléphone
 * moyen et un téléphone d'entrée de gamme simulés (processeur 4 et 6 fois plus lent). Les mesures sortent dans le journal
 * (`MESURE`) ; le test ne refuse qu'une vraie lenteur, le navigateur des tests dessinant sans carte graphique.
 */
test("Résonance reste fluide pendant une réponse, même sur un petit téléphone @safari", async ({ page, browserName }, info) => {
  test.setTimeout(120_000);
  // Le navigateur des tests n'a pas de carte graphique : on mesure les filaments de secours, le dessin des téléphones lents.
  await page.addInitScript(() => {
    (window as unknown as { __dessinOnde: string }).__dessinOnde = "fils";
    const w = window as unknown as { recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown };
    w.__transportVoix = () => ({ envoyer: () => undefined, surEvenement: (f: (e: Record<string, unknown>) => void) => void (w.recevoirVoix = f), micro: () => undefined, niveau: () => 0.5 + 0.5 * Math.sin(performance.now() / 180), fermer: () => undefined });
  });
  await voixLa(page);
  const { projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await parlerDepuisLaListe(page);
  await expect(page.locator("[data-resonance]")).toBeVisible();
  await page.evaluate(() => (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type: "output_audio_buffer.started" }));
  const cdp = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  await cdp?.send("Performance.enable");
  const temps = async () => (cdp ? Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])) : {}) as Record<string, number>;
  for (const [appareil, frein] of (cdp ? [["normal", 1], ["moyen", 4], ["entrée de gamme", 6]] : [["normal", 1]]) as [string, number][]) {
    await cdp?.send("Emulation.setCPUThrottlingRate", { rate: frein });
    await page.waitForTimeout(500);
    const avant = await temps();
    const m = await page.evaluate(async () => {
      const fil = document.querySelector("[data-resonance] [data-k]")!;
      const dates: number[] = [];
      const suivi = new MutationObserver(() => dates.push(performance.now()));
      suivi.observe(fil, { attributes: true, attributeFilter: ["d"] });
      const debut = performance.now();
      await new Promise((ok) => setTimeout(ok, 4_000));
      suivi.disconnect();
      const duree = performance.now() - debut;
      const ecarts = dates.slice(1).map((d, i) => d - dates[i]!).sort((a, b) => a - b);
      return { duree, images: dates.length, median: ecarts[Math.floor(ecarts.length / 2)] ?? 0, p95: ecarts[Math.floor(ecarts.length * 0.95)] ?? 0 };
    });
    const apres = await temps();
    const part = (n: string) => (cdp ? Math.round((((apres[n] ?? 0) - (avant[n] ?? 0)) * 100_000) / m.duree) : null);
    console.log(`MESURE ${info.project.name} · ${appareil} : ${((m.images * 1000) / m.duree).toFixed(0)} images/s, une image toutes les ${m.median.toFixed(0)} ms (95 % sous ${m.p95.toFixed(0)} ms)${cdp ? `, processeur ${part("TaskDuration")} % dont calcul ${part("ScriptDuration")} %` : ""}`);
    expect((m.images * 1000) / m.duree).toBeGreaterThan(cdp && frein === 1 ? 15 : 6);
  }
});

test("Résonance : la puce graphique lâche en pleine conversation, les 35 filaments reprennent au même état @safari", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __dessinOnde: string; recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown };
    w.__dessinOnde = "soie";
    w.__transportVoix = () => ({ envoyer: () => undefined, surEvenement: (f: (e: Record<string, unknown>) => void) => void (w.recevoirVoix = f), micro: () => undefined, niveau: () => 0.6, fermer: () => undefined });
  });
  await voixLa(page);
  const { projetId } = await compteEtListe(page);
  await page.goto(`/chantiers/${projetId}`);
  await parlerDepuisLaListe(page);
  const onde = page.locator("[data-resonance]");
  await expect(onde).toHaveAttribute("data-dessin", "soie");
  await page.evaluate(() => (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type: "output_audio_buffer.started" }));
  await expect(onde).toHaveAttribute("data-state", "speak");
  await onde.locator("canvas").evaluate((c) => (c as HTMLCanvasElement).getContext("webgl")!.getExtension("WEBGL_lose_context")!.loseContext());
  await expect(onde).toHaveAttribute("data-dessin", "fils");
  await expect(onde.locator("canvas")).toHaveCount(0);
  await expect(onde.locator("[data-k]")).toHaveCount(35);
  await expect(onde).toHaveAttribute("data-state", "speak");
  const trace = () => onde.locator("[data-k]").first().getAttribute("d");
  const avant = await trace();
  await expect.poll(trace).not.toBe(avant);
});
