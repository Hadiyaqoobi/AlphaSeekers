-- Existing records remain untouched; historical layout and verification unchanged.
ALTER TABLE "AppreciationCertificate" ADD COLUMN "recipientEmail" VARCHAR(254),
    ADD COLUMN "emailDeliveryState" VARCHAR(16);
ALTER TABLE "BookReaderCertificate" ADD COLUMN "recipientEmail" VARCHAR(254),
    ADD COLUMN "emailDeliveryState" VARCHAR(16);
