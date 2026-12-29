CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "className" TEXT NOT NULL,
    "teacherDisplayName" TEXT NOT NULL,
    "studentDisplayName" TEXT NOT NULL,
    "achievementDate" DATE NOT NULL,
    "driveUrl" TEXT NOT NULL,
    "consentConfirmedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Achievement_publish_requires_consent" CHECK ("publishedAt" IS NULL OR "consentConfirmedAt" IS NOT NULL)
);

CREATE INDEX "Achievement_publishedAt_achievementDate_idx" ON "Achievement"("publishedAt", "achievementDate");
