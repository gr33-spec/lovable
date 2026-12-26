// LE CERVEAU JOUÉ PAR UN AGENT (faux couvreur, tests en local) : ce que le modèle reçoit et ses outils, par le dossier de
// relais du serveur (`CERVEAU_RELAIS`). Les outils sont exécutés par le vrai serveur.
//   node scripts/relais-cerveau.mjs <relais> <dossier-couvreur> consigne | etat <conv> | outil <conv> <nom> <json> | repondre <conv> <texte>
import { existsSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { CERVEAU_SYSTEME, OUTILS_CERVEAU } from "@baticlair/domain";

const [relais, couvreur, commande, conv, ...reste] = process.argv.slice(2);
const sortir = (t) => process.stdout.write(`${t}\n`);
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const projet = () => JSON.parse(readFileSync(join(couvreur, `${conv.replace(/[^\w-]/g, "_")}.projet`), "utf8"));
const f = (x) => join(relais, `${projet()}.${x}.json`);

switch (commande) {
  case "consigne":
    sortir(`${CERVEAU_SYSTEME}\n\nOUTILS (nom : description ; schéma d'entrée) :\n${OUTILS_CERVEAU.map((o) => `- ${o.name} : ${o.description}\n  ${JSON.stringify(o.input_schema)}`).join("\n")}`);
    break;
  case "etat": {
    const projetPret = () => existsSync(join(couvreur, `${conv.replace(/[^\w-]/g, "_")}.projet`));
    for (let i = 0; i < 2000 && !projetPret(); i++) await attendre(300);
    const fini = () => existsSync(join(couvreur, `${conv.replace(/[^\w-]/g, "_")}.termine`));
    for (let i = 0; i < 2000 && !existsSync(f("tour")) && !fini(); i++) await attendre(300);
    if (!existsSync(f("tour"))) {
      sortir("FIN : l'artisan a terminé, plus aucun tour. Arrête-toi et rends « ok ».");
      break;
    }
    sortir(JSON.parse(readFileSync(f("tour"), "utf8")).message);
    break;
  }
  case "outil": {
    const [nom, json] = reste;
    let entree = {};
    try { entree = json ? JSON.parse(json) : {}; } catch { entree = { illisible: json }; }
    const id = `${Date.now()}`;
    writeFileSync(f("appel"), JSON.stringify({ id, nom, entree }));
    for (let i = 0; i < 600 && !existsSync(f(`resultat-${id}`)); i++) await attendre(150);
    const r = JSON.parse(readFileSync(f(`resultat-${id}`), "utf8"));
    rmSync(f(`resultat-${id}`), { force: true });
    appendFileSync(join(couvreur, `${projet()}.journal.jsonl`), `${JSON.stringify({ outil: nom, entree, resultat: r.resultat })}\n`);
    appendFileSync(join(couvreur, `${conv.replace(/[^\w-]/g, "_")}.cerveau.jsonl`), `${JSON.stringify({ outil: nom, entree })}\n`);
    sortir(r.resultat);
    break;
  }
  case "repondre":
    writeFileSync(f("fin"), JSON.stringify({ texte: reste.join(" ") }));
    appendFileSync(join(couvreur, `${conv.replace(/[^\w-]/g, "_")}.cerveau.jsonl`), `${JSON.stringify({ reponse: reste.join(" ") })}\n`);
    sortir("Réponse envoyée.");
    break;
  default:
    throw new Error(`commande inconnue : ${commande}`);
}
