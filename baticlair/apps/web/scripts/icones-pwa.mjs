// LES ICÔNES DE L'APPLICATION (Greg, 12 décembre 2026) : l'icône d'origine, le pictogramme jaune aux deux bonhommes casqués
// qui forment une maison. Seul le LOGO (« Mobiiz » aux « ii » casqués) a changé ; l'icône reste celle-ci.
// Source : `scripts/sources/icone-mobiiz-1024.png` (l'icône d'origine, reprise de l'historique). Les fichiers commités dans
// public/ sont les originaux ; ce script les refait à l'identique ou presque (même dessin, même jaune, même cadrage).
// `NODE_PATH=../api/node_modules node scripts/icones-pwa.mjs` (sharp vient de l'API).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const ici = path.dirname(fileURLToPath(import.meta.url));
const out = (nom) => path.join(ici, "../public", nom);
const source = readFileSync(path.join(ici, "sources/icone-mobiiz-1024.png"));
const JAUNE = "#FFC800";

const taille = (t) => sharp(source).resize(t, t).png({ compressionLevel: 9 }).toBuffer();

writeFileSync(out("marque/icone-1024.png"), source);
for (const t of [192, 512]) writeFileSync(out(`icon-${t}.png`), await taille(t));
// iPhone : 180 px, sans transparence (iOS arrondit lui-même les coins).
writeFileSync(out("apple-touch-icon.png"), await taille(180));
// Maskable (Android la découpe en rond ou en goutte) : le pictogramme réduit à 80 %, centré sur le même jaune.
const interieur = await sharp(source).resize(410, 410).png().toBuffer();
writeFileSync(out("icon-512-maskable.png"), await sharp({ create: { width: 512, height: 512, channels: 3, background: JAUNE } }).composite([{ input: interieur, gravity: "center" }]).png({ compressionLevel: 9 }).toBuffer());

// Le favicon : un .ico qui contient trois PNG (16, 32, 48 px).
const tailles = [16, 32, 48];
const pngs = await Promise.all(tailles.map(taille));
const entete = Buffer.alloc(6 + 16 * tailles.length);
entete.writeUInt16LE(1, 2);
entete.writeUInt16LE(tailles.length, 4);
let decalage = entete.length;
tailles.forEach((t, i) => {
  const e = 6 + 16 * i;
  entete.writeUInt8(t, e);
  entete.writeUInt8(t, e + 1);
  entete.writeUInt16LE(1, e + 4);
  entete.writeUInt16LE(32, e + 6);
  entete.writeUInt32LE(pngs[i].length, e + 8);
  entete.writeUInt32LE(decalage, e + 12);
  decalage += pngs[i].length;
});
writeFileSync(out("favicon.ico"), Buffer.concat([entete, ...pngs]));

// La pastille du pied « Site créé avec Mobiiz » des sites d'artisans : la même icône, coins arrondis (64 px pour 14 à 16 affichés).
const masque = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="14"/></svg>');
writeFileSync(out("marque/pastille-mobiiz.png"), await sharp(await taille(64)).ensureAlpha().composite([{ input: masque, blend: "dest-in" }]).png({ compressionLevel: 9 }).toBuffer());
console.log("icônes écrites : favicon.ico, icon-192.png, icon-512.png, icon-512-maskable.png, apple-touch-icon.png, marque/icone-1024.png, marque/pastille-mobiiz.png");
