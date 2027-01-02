import { ANALYSES_OFFERTES } from "@baticlair/domain";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/platform/config/config.js";

/** 3 ANALYSES OFFERTES PARTOUT (Greg, 26 décembre 2026) : en ligne, aucune variable ne change ce nombre. */
describe("analyses offertes", () => {
  const base = { ...process.env, LECTURES_IA_GRATUIT_TOTAL: "60" };
  it("en ligne (Vercel), 3 même si une ancienne variable dit 60 ; un banc local peut l'élever", () => {
    expect(ANALYSES_OFFERTES).toBe(3);
    expect(loadConfig({ ...base, VERCEL_ENV: "preview" }).groupe.negocie.lecturesIaGratuitTotal).toBe(3);
    expect(loadConfig({ ...base, VERCEL_ENV: undefined }).groupe.negocie.lecturesIaGratuitTotal).toBe(60);
  });
});
