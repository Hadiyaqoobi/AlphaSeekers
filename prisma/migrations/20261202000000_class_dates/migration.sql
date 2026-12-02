-- Optional, display-only calendar dates. Existing classes are not backfilled.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE "Class"
    ADD COLUMN "startDate" DATE,
    ADD COLUMN "endDate" DATE,
    ADD CONSTRAINT "Class_date_order_check"
      CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "startDate" <= "endDate");
COMMIT;
