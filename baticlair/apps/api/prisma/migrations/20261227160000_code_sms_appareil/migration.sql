-- Additive (Greg, 27 décembre 2026) : le code SMS du groupé vaut 30 jours PAR APPAREIL. On garde, à côté du code validé,
-- l'empreinte de la connexion (jamais l'identifiant en clair) ; nul pour les codes d'avant, qui ne valent pour aucun appareil.
ALTER TABLE "code_sms" ADD COLUMN IF NOT EXISTS "appareil" TEXT;
