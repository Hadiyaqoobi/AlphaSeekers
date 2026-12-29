CREATE TABLE "TeamRosterState" (
  "id" TEXT NOT NULL,
  "initialized" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "TeamRosterState_pkey" PRIMARY KEY ("id")
);
INSERT INTO "TeamRosterState" ("id", "initialized") VALUES ('public-team', false);
CREATE TABLE "TeamRosterMember" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "nameDari" VARCHAR(120) NOT NULL,
  "role" VARCHAR(160) NOT NULL,
  "roleDari" VARCHAR(160) NOT NULL,
  "bio" TEXT NOT NULL,
  "bioDari" TEXT NOT NULL,
  "legacyPhotoPath" VARCHAR(240),
  "photo" BYTEA,
  "order" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeamRosterMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TeamRosterMember_order_check" CHECK ("order" BETWEEN 1 AND 1000),
  CONSTRAINT "TeamRosterMember_version_check" CHECK ("version" >= 0),
  CONSTRAINT "TeamRosterMember_photo_check" CHECK ("photo" IS NULL OR octet_length("photo") <= 524288)
);
CREATE INDEX "TeamRosterMember_order_id_idx" ON "TeamRosterMember"("order", "id");
