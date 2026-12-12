import sharp from "sharp";
import type { PrismaService } from "../database/prisma.service.js";

/**
 * LE LOGO MOBIIZ N'EST JAMAIS LE LOGO D'UN ARTISAN (Greg, 6 décembre 2026 : sur le site de test, le profil BATI INVEST
 * portait le logo de Mobiiz). Le logo envoyé est comparé aux logos et icônes de Mobiiz (`apps/web/public/marque`, icônes
 * de l'appli, et les anciens logos gardés dans `test/fixtures/anciens-logos-mobiiz`) par une empreinte d'image (dHash 64 bits) : fond blanc et fond noir, avec et sans ses marges. Il reconnaît le
 * fichier de Mobiiz même redimensionné ou recompressé ; des logos d'artisans (lettres, initiales, fond jaune) restent loin.
 * Les empreintes de référence sont recalculées par le test `logo-mobiiz.test.ts` à partir des fichiers.
 */
export const EMPREINTES_MOBIIZ: readonly string[] = ["4c14131393535353","13f3f3d353139393","3351333371317133","0c2c2c0c0c8c4c2c","cc8acccc8e8e8ecc","93ebebeceeb7acac","a2dc949292f27290","4c14133313135353","45dc949292f27255","9669696969696996","ccaecccc8ece8ecc","cc8ecccc8e8e8ecc","1428696969696814","cc8eccccae8e8ecc","141493b393d37373","1414132393536353","83b3635353339393","7755333333333333","0c1c9cac8c4c4c4c","88aacccccccccccc","a3eb6b4d6f2b8d8c","abebecdc6eab9c8c","1414133393536373","1414133313536353","1313139313131313","1313121353135393","2c0c0c2c2c0cac4c","2c0c0c0c2c8cac4c","93ebebecdeea9cac","1c14133315546353","23a3002121245101","84148584a2a2821a","32c8c869c88c9669","ccccccd4cc8e9696","32cccc69c8cc9669","ccccccd4cc8e9796","14686969e8cccc23","ccccccd4cc8e9797","33ccc869c88c9669"];

/** À cette distance (bits différents sur 64) ou moins, c'est le logo de Mobiiz. Les essais : Mobiiz ≤ 10, autres ≥ 15. */
export const SEUIL_LOGO_MOBIIZ = 10;

export async function empreintesImage(octets: Uint8Array): Promise<bigint[]> {
  const out: bigint[] = [];
  for (const fond of ["#ffffff", "#000000"]) {
    const plat = await sharp(octets).flatten({ background: fond }).png().toBuffer();
    const rogne = await sharp(plat).trim({ threshold: 20 }).png().toBuffer().catch(() => plat);
    for (const image of [plat, rogne]) {
      const px = await sharp(image).resize(9, 8, { fit: "fill" }).grayscale().raw().toBuffer();
      let h = 0n;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h = (h << 1n) | (px[y * 9 + x]! > px[y * 9 + x + 1]! ? 1n : 0n);
      out.push(h);
    }
  }
  return out;
}

const bits = (x: bigint) => {
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
};

/** La plus petite distance entre l'image et un logo de Mobiiz (0 : identique). */
export async function distanceAuLogoMobiiz(octets: Uint8Array): Promise<number> {
  const refs = EMPREINTES_MOBIIZ.map((h) => BigInt(`0x${h}`));
  let min = 64;
  for (const h of await empreintesImage(octets)) for (const r of refs) min = Math.min(min, bits(h ^ r));
  return min;
}

/** Vrai si l'image est le logo de Mobiiz. Une image illisible n'est pas le logo de Mobiiz. */
export async function estLogoMobiiz(octets: Uint8Array): Promise<boolean> {
  try {
    return (await distanceAuLogoMobiiz(octets)) <= SEUIL_LOGO_MOBIIZ;
  } catch {
    return false;
  }
}

/** La phrase dite à l'artisan : dans le profil, et au refus d'un envoi. */
export const PHRASE_LOGO_MOBIIZ = "C'est le logo de Mobiiz : ajoute ton propre logo. En attendant, ton site affiche le nom de ton entreprise.";

/**
 * Le logo de l'entreprise est-il celui de Mobiiz ? Le résultat est gardé (`company.logo_mobiiz`) ; un logo jamais regardé
 * (envoyé avant le 6 décembre 2026) l'est au premier affichage, sans changer la date de mise à jour de l'entreprise.
 */
export async function logoDeMobiiz(prisma: PrismaService, companyId: string, connu: boolean | null | undefined): Promise<boolean> {
  if (connu != null) return connu;
  const c = await prisma.company.findUnique({ where: { id: companyId }, select: { logo: true } });
  if (!c?.logo) return false;
  const oui = await estLogoMobiiz(new Uint8Array(c.logo));
  await prisma.$executeRaw`UPDATE "company" SET "logo_mobiiz" = ${oui} WHERE "id" = ${companyId}::uuid AND "logo_mobiiz" IS NULL`.catch(() => 0);
  return oui;
}
