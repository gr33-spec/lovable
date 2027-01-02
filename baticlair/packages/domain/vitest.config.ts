import { defineConfig } from "vitest/config";

// Audit du 18 décembre 2026 (paquet 1, point 1) : les longs calculs du moteur (banc conversationnel, chantiers complets)
// dépassaient 5 secondes quand la vérification GitHub fait tourner le moteur, l'API et le site en même temps. Même limite
// que l'API (20 s) ; aucun test retiré ni sauté.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"], testTimeout: 20_000 },
});
