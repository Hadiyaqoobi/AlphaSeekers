CREATE TABLE "AppreciationCertificate" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(26) NOT NULL,
    "layoutVersion" INTEGER NOT NULL,
    "recipientFirstName" VARCHAR(80) NOT NULL,
    "recipientLastName" VARCHAR(80) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "instructorName" VARCHAR(120),
    "awardDate" DATE NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" VARCHAR(300),

    CONSTRAINT "AppreciationCertificate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppreciationCertificate_code_namespace" CHECK (
        "code" ~ '^AS-APP-[1-9][0-9]{3}(-[0-9A-HJKMNP-TV-Z]{4}){3}$'
    ),
    CONSTRAINT "AppreciationCertificate_layout_version" CHECK ("layoutVersion" >= 1)
);

CREATE UNIQUE INDEX "AppreciationCertificate_code_key" ON "AppreciationCertificate"("code");
