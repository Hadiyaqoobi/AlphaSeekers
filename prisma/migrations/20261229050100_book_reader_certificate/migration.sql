CREATE TABLE "BookReaderCertificate" (
  "id" TEXT NOT NULL,
  "code" VARCHAR(27) NOT NULL,
  "layoutVersion" INTEGER NOT NULL,
  "recipientFirstName" VARCHAR(80) NOT NULL,
  "recipientLastName" VARCHAR(80) NOT NULL,
  "bookTitle" VARCHAR(180) NOT NULL,
  "authorName" VARCHAR(120) NOT NULL,
  "readingMonth" VARCHAR(7) NOT NULL,
  "awardDate" DATE NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "issuedById" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedReason" VARCHAR(300),
  CONSTRAINT "BookReaderCertificate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BookReaderCertificate_month_check" CHECK ("readingMonth" ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$')
);
CREATE UNIQUE INDEX "BookReaderCertificate_code_key" ON "BookReaderCertificate"("code");
