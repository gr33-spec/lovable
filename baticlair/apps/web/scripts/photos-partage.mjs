// L'image de partage de chaque photo par défaut des sites (Greg, 8 décembre 2026) : JPEG 1200 × 630, recadrée au centre,
// lue par WhatsApp, SMS, Facebook et Messenger (ils ne lisent pas toujours le WebP ni l'AVIF). À relancer quand une photo
// par défaut est ajoutée : `node scripts/photos-partage.mjs` (sharp vient avec Next, aucune dépendance de plus).
import { readdirSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(realpathSync(join(process.cwd(), "node_modules", "next", "package.json")));
const sharp = require("sharp");
const dossier = join(process.cwd(), "public", "site", "photos");
const ids = readdirSync(dossier).filter((f) => /^[a-z0-9-]+\.webp$/.test(f) && !f.endsWith("-800.webp")).map((f) => f.replace(/\.webp$/, ""));
for (const id of ids) {
  await sharp(join(dossier, `${id}.webp`)).resize(1200, 630, { fit: "cover", position: "centre" }).jpeg({ quality: 74, mozjpeg: true }).toFile(join(dossier, `${id}-partage.jpg`));
}
console.log(`${ids.length} images de partage`);
