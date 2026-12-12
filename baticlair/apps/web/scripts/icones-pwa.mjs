// LES ICÔNES DE L'APPLICATION (Greg, 12 décembre 2026, version A : les deux casques du logo officiel, en noir, sur le jaune
// Mobiiz). Tirées du logo officiel (`scripts/sources/logo-mobiiz-officiel-clair.png`, fond transparent) : on garde ses deux
// artisans casqués (les « ii », seuls pixels jaunes), passés en noir, centrés sur le jaune #FED206.
// `NODE_PATH=../api/node_modules node scripts/icones-pwa.mjs` (sharp vient de l'API) ; les fichiers sont commités dans public/.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const ici = path.dirname(fileURLToPath(import.meta.url));
const out = (nom) => path.join(ici, "../public", nom);
const JAUNE = "#FED206";
const NOIR = { r: 0x11, g: 0x11, b: 0x11 };

// 1. Les deux casques : les pixels jaunes du logo, passés en noir, le reste transparent, rognés au plus près.
const logo = await sharp(path.join(ici, "sources/logo-mobiiz-officiel-clair.png")).trim().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: L, height: H } = logo.info;
const px = Buffer.alloc(L * H * 4);
for (let i = 0; i < L * H * 4; i += 4) {
  const [r, g, b, a] = [logo.data[i], logo.data[i + 1], logo.data[i + 2], logo.data[i + 3]];
  const jaune = a > 20 && r > 170 && g > 120 && b < 140;
  if (jaune) [px[i], px[i + 1], px[i + 2], px[i + 3]] = [NOIR.r, NOIR.g, NOIR.b, a];
}
const casques = await sharp(px, { raw: { width: L, height: H, channels: 4 } }).trim().png().toBuffer();

/** Une icône carrée : les casques centrés, à `part` du côté, sur le jaune plein (sans transparence). */
async function icone(taille, part) {
  const c = await sharp(casques).resize({ width: Math.round(taille * part), height: Math.round(taille * part), fit: "inside" }).png().toBuffer();
  return sharp({ create: { width: taille, height: taille, channels: 3, background: JAUNE } }).composite([{ input: c, gravity: "center" }]).png({ compressionLevel: 9 }).toBuffer();
}

writeFileSync(out("marque/icone-1024.png"), await icone(1024, 0.62));
for (const taille of [192, 512]) writeFileSync(out(`icon-${taille}.png`), await icone(taille, 0.62));
// Maskable : Android découpe en cercle ou en goutte ; les casques tiennent dans la zone sûre (le disque de 80 %).
writeFileSync(out("icon-512-maskable.png"), await icone(512, 0.5));
// iPhone : 180 px, sans transparence (iOS arrondit lui-même les coins).
writeFileSync(out("apple-touch-icon.png"), await icone(180, 0.62));

// Le favicon : un .ico qui contient trois PNG (16, 32, 48 px), casques plus grands pour rester lisibles.
const tailles = [16, 32, 48];
const pngs = await Promise.all(tailles.map((t) => icone(t, 0.8)));
const entete = Buffer.alloc(6 + 16 * tailles.length);
entete.writeUInt16LE(0, 0);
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

// La pastille du pied « Site créé avec Mobiiz » des sites d'artisans : la même icône, coins arrondis (64 px pour 14-16 affichés).
const masque = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="14"/></svg>');
writeFileSync(out("marque/pastille-mobiiz.png"), await sharp(await icone(64, 0.68)).ensureAlpha().composite([{ input: masque, blend: "dest-in" }]).png({ compressionLevel: 9 }).toBuffer());
console.log("icônes écrites : favicon.ico, icon-192.png, icon-512.png, icon-512-maskable.png, apple-touch-icon.png, marque/icone-1024.png, marque/pastille-mobiiz.png");
