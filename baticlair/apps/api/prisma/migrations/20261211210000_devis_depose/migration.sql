-- Greg, 11 décembre 2026 : le négoce dépose son devis PDF (ou une photo) sur la page de la demande. Additive.
ALTER TABLE "price_request_recipient" ADD COLUMN "devis_depose_le" TIMESTAMPTZ(3);
